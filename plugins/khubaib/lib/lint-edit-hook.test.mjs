import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./lint-edit-hook.mjs', import.meta.url));

const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'leh-')));
  made.push(dir);
  return dir;
}

const home = temp();
const ENV = { ...process.env, HOME: home, OUTERKIT_STATE_DIR: join(home, 'state'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };

const ESLINT = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('--version')) {
  if (process.env.BROKEN_ESLINT) process.exit(2);
  if (process.env.OLD_ESLINT && args.includes('--no-warn-ignored')) process.exit(2);
  process.exit(0);
}
const files = args.filter((arg) => arg.startsWith('/'));
fs.appendFileSync(process.env.LINT_RUNS, JSON.stringify(args) + '\\n');
if (process.env.LINT_EXIT) {
  console.log('Oops!\\nSomething went wrong!');
  process.exit(Number(process.env.LINT_EXIT));
}
const bad = files.flatMap((file) => fs.readFileSync(file, 'utf8').split('\\n').flatMap((line, i) => (line.includes('BAD') ? [file + ':' + (i + 1) + ' error no-bad'] : [])));
if (bad.length > 0) {
  console.log(bad.join('\\n') + '\\n\\n✖ ' + bad.length + ' problems (' + bad.length + ' errors, 0 warnings)');
  process.exitCode = 1;
}
`;

function project({ lint = 'eslint', scripts = {}, files = {}, installed = true, env = {} } = {}) {
  const root = temp();
  const runs = join(temp(), 'runs');
  const write = (name, text) => {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  };
  write('package.json', JSON.stringify({ name: 'fixture', ...(lint === null ? {} : { scripts: { lint, ...scripts } }), devDependencies: { eslint: '9' } }));
  if (installed) {
    write('node_modules/.bin/eslint', ESLINT);
    chmodSync(join(root, 'node_modules/.bin/eslint'), 0o755);
  }
  for (const [name, text] of Object.entries(files)) write(name, text);
  assert.equal(spawnSync('git', ['-C', root, 'init', '-q'], { env: ENV }).status, 0);
  const ran = () => (existsSync(runs) ? readFileSync(runs, 'utf8').trim().split('\n').map(JSON.parse) : []);
  return { root, write, ran, env: { ...ENV, LINT_RUNS: runs, ...env } };
}

function hook(p, file = 'a.js', { tool = 'Edit', args = ['--tool', 'claude', '--hook'], stdin, cwd = p.root } = {}) {
  const input = stdin ?? JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: tool, cwd, tool_input: { file_path: join(p.root, file) } });
  const result = spawnSync(process.execPath, [HOOK, ...args], { input, encoding: 'utf8', env: p.env });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

function quiet(result) {
  assert.deepEqual(result, { code: 0, stdout: '', stderr: '' });
}

function reported(result) {
  assert.equal(result.code, 2, result.stderr);
  assert.equal(result.stdout, '');
  return result.stderr;
}

function fault(result) {
  assert.equal(result.code, 1, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trimEnd().split('\n').length, 1, result.stderr);
  return result.stderr;
}

const BAD = { files: { 'a.js': 'BAD\n' } };

test('a violation in the edited file is given back, for Edit and for Write', () => {
  for (const tool of ['Edit', 'Write']) {
    const p = project(BAD);
    const text = reported(hook(p, 'a.js', { tool }));
    assert.match(text, /a\.js:1 error no-bad/);
    assert.doesNotMatch(text, /> eslint|cut:/);
    assert.deepEqual(p.ran(), [['--no-warn-ignored', join(p.root, 'a.js')]]);
  }
});

test('a clean file is quiet', () => {
  const p = project({ files: { 'a.js': 'ok\n' } });
  quiet(hook(p));
  assert.equal(p.ran().length, 1);
});

for (const lint of [
  'eslint',
  'eslint --max-warnings 0',
  'eslint --max-warnings=0 --cache',
  'eslint --config eslint.ci.mjs',
  'eslint -c eslint.ci.mjs -f stylish --quiet',
  'eslint --ext .ts,.tsx --report-unused-disable-directives',
  "eslint --ignore-pattern 'scripts/*'",
  'eslint --ignore-pattern="scripts/*" --no-cache',
]) {
  test(`a script that names no path gets feedback: ${lint}`, () => {
    reported(hook(project({ lint, ...BAD })));
  });
}

for (const lint of [
  'eslint .',
  'eslint src',
  'eslint --max-warnings 0 .',
  'eslint --cache src',
  'eslint --max-warnings',
  'eslint --fix',
  'eslint --output-file report.txt',
  'eslint --unknown-option value',
  "eslint --rule 'no-console: error'",
  'eslint --cache=src',
  'eslint --ignore-pattern scripts/*',
  'eslint --ignore-pattern=scripts/*',
  'eslint --config eslint.?js',
  'eslint --ignore-pattern [ab].js',
  'eslint --ext {ts,tsx}',
  'eslint --config $CONFIG',
  'eslint && tsc',
  'eslint; true',
  'eslint --',
  'eslint $TARGET',
  'next lint',
  'turbo lint',
  'npx eslint',
  'CI=1 eslint',
]) {
  test(`any other script is quiet and runs no lint: ${lint}`, () => {
    const p = project({ lint, ...BAD });
    quiet(hook(p));
    assert.deepEqual(p.ran(), []);
  });
}

for (const name of ['prelint', 'postlint']) {
  test(`a project with a ${name} script is quiet, since npm would run it on every edit`, () => {
    const p = project({ scripts: { [name]: 'exit 1' }, ...BAD });
    quiet(hook(p));
    assert.deepEqual(p.ran(), []);
  });
}

test('an ESLint that cannot skip the ignored-file warning, such as 8 without flat config, is quiet', () => {
  const p = project({ env: { OLD_ESLINT: '1' }, ...BAD });
  quiet(hook(p));
  assert.deepEqual(p.ran(), []);
});

test('an ESLint that cannot run at all is a fault', () => {
  assert.match(fault(hook(project({ env: { BROKEN_ESLINT: '1' }, ...BAD }))), /eslint/);
});

test('a project without a lint script, a missing file and another file type are quiet', () => {
  quiet(hook(project({ lint: null, ...BAD })));
  quiet(hook(project(), 'gone.js'));
  quiet(hook(project({ files: { 'a.md': 'BAD\n' } }), 'a.md'));
});

test('another tool and a file under node_modules are quiet', () => {
  quiet(hook(project(BAD), 'a.js', { tool: 'Read' }));
  const p = project({ files: { 'node_modules/dep/index.js': 'BAD\n', 'node_modules/dep/package.json': '{"scripts":{"lint":"eslint"}}' } });
  quiet(hook(p, 'node_modules/dep/index.js'));
  assert.deepEqual(p.ran(), []);
});

test('a file outside any project, and a link that leaves the project, are quiet', () => {
  const outside = temp();
  writeFileSync(join(outside, 'x.js'), 'BAD\n');
  const p = project();
  symlinkSync(join(outside, 'x.js'), join(p.root, 'link.js'));
  quiet(hook(p, 'link.js'));
  quiet(hook({ ...p, root: outside }, 'x.js'));
  assert.deepEqual(p.ran(), []);
});

test('a long list says how many, shows the first ones and names the command for the rest', () => {
  const p = project({ files: { 'a.js': 'BAD\n'.repeat(200) } });
  const text = reported(hook(p));
  assert.match(text, /a\.js:1 error no-bad/);
  assert.doesNotMatch(text, /a\.js:100 /);
  assert.match(text, /200 problems in all/);
  assert.match(text, /npm run lint -- 'a\.js'/);
  assert.ok(text.length < 6000, String(text.length));
});

test('a lint that cannot run is one line and exit 1', () => {
  assert.match(fault(hook(project({ installed: false, ...BAD }))), /node_modules is missing/);
  assert.match(fault(hook(project({ env: { LINT_EXIT: '2' }, ...BAD }))), /exit code 2/);
});

test('bad input and a bad command line are one line and exit 1', () => {
  fault(hook(project(), 'a.js', { stdin: 'nope' }));
  fault(hook(project(), 'a.js', { args: ['--tool', 'claude'] }));
  fault(hook(project(), 'a.js', { args: ['--tool', 'other', '--hook'] }));
});

test('the lint-edit switch turns it off', () => {
  const p = project(BAD);
  p.write('.outerkit/guardrails.json', '{"version":1,"switches":{"lint-edit":"off"}}');
  quiet(hook(p));
  assert.deepEqual(p.ran(), []);
});
