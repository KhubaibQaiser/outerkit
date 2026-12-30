import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

function scope(change, base = 'HEAD^1') {
  const dir = mkdtempSync(join(tmpdir(), 'test-scope-'));
  git(dir, 'init', '-q');
  for (const name of ['README.md', 'docs/a.md', 'docs/b.md', 'home/CLAUDE.md', 'app.mjs']) write(dir, name, `${name}\n`);
  commit(dir);
  change(dir);
  commit(dir);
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
