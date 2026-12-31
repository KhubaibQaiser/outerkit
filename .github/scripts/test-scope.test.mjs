import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./test-scope.mjs', import.meta.url));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };

const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', `user.email=${['t', 'example.invalid'].join('@')}`, ...args], { env }).status, 0);

function commit(dir) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'c', '--allow-empty');
}

function write(dir, name, text) {
  mkdirSync(dirname(join(dir, name)), { recursive: true });
  writeFileSync(join(dir, name), text);
}

function changed(change) {
  const dir = mkdtempSync(join(tmpdir(), 'test-scope-'));
  git(dir, 'init', '-q');
  for (const name of ['README.md', 'docs/a.md', 'docs/b.md', 'home/CLAUDE.md', 'app.mjs']) write(dir, name, `${name}\n`);
  commit(dir);
  change(dir);
  commit(dir);
  return dir;
}

function scope(change, base = 'HEAD^1') {
  const dir = changed(change);
  const r = spawnSync(process.execPath, [SCRIPT, base], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

const edit = (...names) => (dir) => names.forEach((name) => write(dir, name, 'new\n'));

for (const name of ['README.md', 'agent-guard/README.md', 'lint-config/README.md', 'lint-plugin/README.md', 'lint-plugin/docs/adopting.md', 'docs/a.md', 'docs/plans/new.md', 'docs/a b é.md']) {
  test(`a change to ${name} alone runs the document tests`, () => {
    assert.equal(scope(edit(name)), 'docs\n');
  });
}

for (const name of [
  'home/CLAUDE.md',
  'plugins/khubaib/commands/qa.md',
  'plugins/khubaib/skills/learn/SKILL.md',
  'plugins/khubaib/skills/react-practices/references/x.md',
  'plugins/khubaib/README.md',
  'gate/notes.md',
  'CHANGELOG.md',
  'docs/a.mjs',
  'docs/notes.MD',
  'app.mjs',
]) {
  test(`a change to ${name} runs everything`, () => {
    assert.equal(scope(edit(name)), 'full\n');
    assert.equal(scope(edit('docs/a.md', name)), 'full\n');
  });
}

test('a removed, renamed, linked or executable document runs everything', () => {
  assert.equal(scope((dir) => rmSync(join(dir, 'docs/a.md'))), 'full\n');
  assert.equal(scope((dir) => renameSync(join(dir, 'docs/a.md'), join(dir, 'docs/c.md'))), 'full\n');
  assert.equal(scope((dir) => renameSync(join(dir, 'home/CLAUDE.md'), join(dir, 'docs/c.md'))), 'full\n');
  assert.equal(scope((dir) => symlinkSync('../app.mjs', join(dir, 'docs/link.md'))), 'full\n');
  assert.equal(
    scope((dir) => {
      rmSync(join(dir, 'docs/a.md'));
      symlinkSync('b.md', join(dir, 'docs/a.md'));
    }),
    'full\n',
  );
  assert.equal(scope((dir) => chmodSync(join(dir, 'docs/a.md'), 0o755)), 'full\n');
});

test('an empty diff runs everything', () => {
  assert.equal(scope(() => {}), 'full\n');
});

test('a failed diff runs everything', () => {
  assert.equal(scope(edit('docs/a.md'), 'no-such-ref'), 'full\n');
});

const WORKFLOW = readFileSync(new URL('../workflows/ci.yml', import.meta.url), 'utf8');
const PICK = /id: pick\n +run: \|\n((?: {10}.*\n)+)/.exec(WORKFLOW)[1];

function pick(change, { event = 'pull_request', base = 'main' } = {}) {
  const dir = changed((at) => {
    write(at, '.github/scripts/test-scope.mjs', readFileSync(SCRIPT, 'utf8'));
    write(at, '.github/notes.md', 'notes\n');
    commit(at);
    change(at);
  });
  const out = join(dir, '.git', 'out');
  const r = spawnSync('bash', ['-c', PICK], { cwd: dir, env: { ...env, GITHUB_EVENT_NAME: event, GITHUB_BASE_REF: base, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: join(dir, '.git', 'summary') }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return /^scope=(.*)$/m.exec(readFileSync(out, 'utf8'))[1];
}

test('the workflow runs the document tests for a document change into main', () => {
  assert.equal(pick(edit('docs/a.md')), 'docs');
});

test('the workflow runs everything for a pull request into any other branch', () => {
  assert.equal(pick(edit('docs/a.md'), { base: 'feature/x' }), 'full');
  assert.equal(pick(edit('docs/a.md'), { base: '' }), 'full');
});

test('the workflow runs everything on a push', () => {
  assert.equal(pick(edit('docs/a.md'), { event: 'push', base: '' }), 'full');
});

for (const name of ['.github/notes.md', '.github/scripts/test-scope.mjs', '.github/workflows/ci.yml']) {
  test(`the workflow runs everything when ${name} changes, whatever the script says`, () => {
    const change = (dir) => {
      write(dir, '.github/scripts/test-scope.mjs', "console.log('docs');\n");
      write(dir, name, "console.log('docs');\n");
    };
    assert.equal(pick(change), 'full');
  });
}

test('the workflow runs everything when a file leaves .github', () => {
  assert.equal(pick((dir) => renameSync(join(dir, '.github/notes.md'), join(dir, 'docs/notes.md'))), 'full');
});
