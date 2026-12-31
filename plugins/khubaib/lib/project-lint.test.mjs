import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

import { findLint, runLint } from './project-lint.mjs';
import './test-temp.mjs';

const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function folder(files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'lint-')));
  made.push(root);
  mkdirSync(join(root, '.git'));
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof value === 'string' ? value : JSON.stringify(value));
  }
  return root;
}

const pkg = (lint, extra = {}) => ({ name: 'fixture', scripts: { lint }, ...extra });
const COMMAND = ['npm', 'run', 'lint', '--'];

test('no package.json: findLint is null and runLint never passes', () => {
  const root = folder();
  assert.equal(findLint(root), null);
  assert.throws(() => runLint(root), /no lint command/);
});

test('a package.json with no lint script is null', () => {
  assert.equal(findLint(folder({ 'package.json': { name: 'fixture', scripts: { test: 'true' } } })), null);
});

test('the search stops at the git root', () => {
  const outer = folder({ 'package.json': pkg('exit 0'), 'inner/.git/HEAD': '' });
  assert.equal(findLint(join(outer, 'inner')), null);
});

test('outside a git repository only the folder itself is read', () => {
  const root = folder({ 'package.json': pkg('exit 0'), 'sub/x.txt': '' });
  rmSync(join(root, '.git'), { recursive: true });
  assert.equal(findLint(join(root, 'sub')), null);
  assert.deepEqual(findLint(root), { command: COMMAND, root });
});

test('the nearest package wins in a monorepo, from a folder below it', () => {
  const root = folder({ 'package.json': pkg('echo ROOT'), 'packages/a/package.json': pkg('echo NEAREST'), 'packages/a/src/x.js': '' });
  const cwd = join(root, 'packages/a/src');
  assert.deepEqual(findLint(cwd), { command: COMMAND, root: join(root, 'packages/a') });
  const result = runLint(cwd);
  assert.equal(result.ok, true);
  assert.match(result.output, /^NEAREST$/m);
  assert.doesNotMatch(result.output, /^ROOT$/m);
});

test('a nearest package with no lint script does not fall back to the root', () => {
  const root = folder({ 'package.json': pkg('exit 0'), 'packages/a/package.json': { name: 'a' } });
  assert.equal(findLint(join(root, 'packages/a')), null);
});

test('a lint that passes is ok', () => {
  assert.equal(runLint(folder({ 'package.json': pkg('exit 0') })).ok, true);
});

test('violations found are not ok and both streams are kept', () => {
  const say = "console.log('out-line'); console.error('err-line'); process.exitCode = 1;";
  const result = runLint(folder({ 'package.json': pkg('node say.js'), 'say.js': say }));
  assert.equal(result.ok, false);
  assert.match(result.output, /out-line/);
  assert.match(result.output, /err-line/);
});

test('changed files are appended as absolute paths, taken from cwd', () => {
  const root = folder({ 'package.json': pkg('node show.js'), 'show.js': 'console.log(JSON.stringify(process.argv.slice(2)))', 'src/x.js': '' });
  const result = runLint(join(root, 'src'), ['x.js', '-odd name.js']);
  assert.ok(result.output.includes(JSON.stringify([join(root, 'src/x.js'), join(root, 'src/-odd name.js')])), result.output);
});

for (const [name, script] of [
  ['a linter configuration error (2)', 'echo broken-config; exit 2'],
  ['a command that does not exist (127)', 'outerkit-no-such-linter'],
  ['a linter that is killed', 'kill -9 $$'],
]) {
  test(`${name} is a fault that names the command`, () => {
    const root = folder({ 'package.json': pkg(script) });
    assert.throws(() => runLint(root), /npm run lint --/);
  });
}

test('the output is what the linter wrote, with nothing from npm that could land inside it', () => {
  const root = folder({ 'package.json': pkg('node say.js'), 'say.js': "console.log('a-violation'); process.exitCode = 1;" });
  assert.equal(runLint(root).output, 'a-violation\n');
});

test('violations with nothing printed still say how to see why', () => {
  const result = runLint(folder({ 'package.json': pkg('exit 1') }));
  assert.equal(result.ok, false);
  assert.match(result.output, /printed nothing.*npm run lint/s);
});

test('a fault with nothing printed still says how to see why', () => {
  assert.throws(() => runLint(folder({ 'package.json': pkg('exit 2') })), /exit code 2.*printed nothing.*npm run lint/s);
});

test('a fault keeps the linter output', () => {
  const say = "console.log('out-config'); console.error('broken-config'); process.exitCode = 2;";
  const root = folder({ 'package.json': pkg('node say.js'), 'say.js': say });
  assert.throws(() => runLint(root), (error) => error.message.includes('out-config') && error.message.includes('broken-config'));
});

test('npm that cannot start is a fault', () => {
  const root = folder({ 'package.json': pkg('exit 0') });
  const saved = process.env.PATH;
  process.env.PATH = root;
  try {
    assert.throws(() => runLint(root), /npm run lint --.*could not start/s);
  } finally {
    process.env.PATH = saved;
  }
});

for (const field of ['dependencies', 'devDependencies']) {
  test(`${field} with no node_modules is a fault that names the cause`, () => {
    const root = folder({ 'package.json': pkg('exit 0', { [field]: { eslint: '9' } }) });
    assert.throws(() => runLint(root), /node_modules is missing/);
  });
}

test('node_modules hoisted to the git root counts', () => {
  const root = folder({ 'packages/a/package.json': pkg('exit 0', { devDependencies: { eslint: '9' } }), 'node_modules/.keep': '' });
  assert.equal(runLint(join(root, 'packages/a')).ok, true);
});

test('a package.json that does not parse is an error that names it', () => {
  const root = folder({ 'package.json': '{ nope' });
  assert.throws(() => findLint(root), (error) => error.message.includes(join(root, 'package.json')));
});

test('a folder that does not exist is an error', () => {
  assert.throws(() => findLint(join(folder(), 'gone')), /ENOENT/);
});

test('output over one megabyte is kept, not a fault', () => {
  const root = folder({ 'package.json': pkg('node big.js'), 'big.js': "process.stdout.write('x'.repeat(3e6)); process.exitCode = 1;" });
  const result = runLint(root);
  assert.equal(result.ok, false);
  assert.ok(result.output.length >= 3e6);
});

test('a linter declared only at the root with no node_modules is a fault, whatever is on PATH', () => {
  const root = folder({ 'package.json': { name: 'root', devDependencies: { eslint: '9' } }, 'packages/a/package.json': pkg('exit 0') });
  assert.throws(() => runLint(join(root, 'packages/a')), /node_modules is missing/);
});

test("a nested package's own node_modules does not stand in for the root's", () => {
  const root = folder({
    'package.json': { name: 'root', devDependencies: { eslint: '9' } },
    'packages/a/package.json': pkg('exit 0'),
    'packages/a/node_modules/.keep': '',
  });
  assert.throws(() => runLint(join(root, 'packages/a')), /node_modules is missing/);
});

for (const value of [['eslint'], 5, false, null, { run: 'eslint' }]) {
  test(`a lint script of ${JSON.stringify(value)} is an error`, () => {
    const root = folder({ 'package.json': { scripts: { lint: value } } });
    assert.throws(() => findLint(root), (error) => error.message.includes(join(root, 'package.json')));
  });
}

test('a dangling package.json link is an error, not a move up to the root', () => {
  const root = folder({ 'package.json': pkg('exit 0'), 'packages/a/x.js': '' });
  symlinkSync(join(root, 'gone.json'), join(root, 'packages/a/package.json'));
  assert.throws(() => findLint(join(root, 'packages/a')), /packages\/a\/package\.json/);
});

test('a folder that cannot be searched is an error, not a move up to the root', () => {
  const root = folder({ 'package.json': pkg('exit 0'), 'packages/a/package.json': pkg('exit 1') });
  const locked = join(root, 'packages/a');
  chmodSync(locked, 0o000);
  try {
    assert.throws(() => findLint(locked), /EACCES/);
  } finally {
    chmodSync(locked, 0o755);
  }
});

test('a file outside the package is an error', () => {
  const root = folder({ 'package.json': pkg('exit 0'), 'packages/a/package.json': pkg('exit 0'), 'packages/b/x.js': '' });
  for (const file of ['../b/x.js', join(root, 'packages/b/x.js'), '..']) {
    assert.throws(() => runLint(join(root, 'packages/a'), [file]), /outside/);
  }
});

test('a file reached through a link to the project is inside it', () => {
  const root = folder({ 'package.json': pkg('true'), 'x.js': '' });
  const link = join(folder(), 'link');
  symlinkSync(root, link);
  assert.equal(runLint(root, [join(link, 'x.js')]).ok, true);
});

test('an empty file name is an error, not a lint of the whole folder', () => {
  assert.throws(() => runLint(folder({ 'package.json': pkg('exit 0') }), ['']), /empty file name/);
});

test('output is kept when it overflows the buffer', () => {
  const big = "process.stdout.write('first-line\\n'); process.stdout.write('x'.repeat(70e6));";
  const root = folder({ 'package.json': pkg('node big.js'), 'big.js': big });
  assert.throws(() => runLint(root), (error) => error.message.includes('ENOBUFS') && error.message.includes('first-line'));
});

for (const text of ['null', '[]', '5']) {
  test(`a package.json holding ${text} is an error that names it`, () => {
    const root = folder({ 'package.json': text });
    assert.throws(() => findLint(root), (error) => error.constructor === Error && error.message.includes(join(root, 'package.json')));
  });
}

test('a package.json with a byte order mark is read, as npm reads it', () => {
  const root = folder({ 'package.json': `\uFEFF${JSON.stringify(pkg('exit 0'))}` });
  assert.equal(runLint(root).ok, true);
});

const named = (file, pattern) => (error) => error.message.includes('npm run lint --') && error.message.includes(file) && pattern.test(error.message);

test('a file in a deleted folder is an error that names the command and the file', () => {
  const root = folder({ 'package.json': pkg('true') });
  assert.throws(() => runLint(root, ['gone/x.js']), named('gone/x.js', /ENOENT/));
});

test('a link whose target is outside the package is refused', () => {
  const root = folder({ 'package.json': pkg('true'), 'packages/a/package.json': pkg('true'), 'packages/b/x.js': '' });
  symlinkSync(join(root, 'packages/b/x.js'), join(root, 'packages/a/link.js'));
  assert.throws(() => runLint(join(root, 'packages/a'), ['link.js']), named('link.js', /outside/));
});

test('a link whose target stays inside the package passes, under its own name', () => {
  const root = folder({ 'package.json': pkg('node show.js'), 'show.js': 'console.log(process.argv[2])', 'x.js': '' });
  symlinkSync(join(root, 'x.js'), join(root, 'link.js'));
  const result = runLint(root, ['link.js']);
  assert.equal(result.ok, true);
  assert.ok(result.output.includes(join(root, 'link.js')), result.output);
});

test('a dangling link is an error that names the command and the file', () => {
  const root = folder({ 'package.json': pkg('true') });
  symlinkSync(join(root, 'gone.js'), join(root, 'link.js'));
  assert.throws(() => runLint(root, ['link.js']), named('link.js', /ENOENT/));
});

test('a list mixing inside and outside files runs nothing and names the outside one', () => {
  const root = folder({
    'package.json': pkg('true'),
    'packages/a/package.json': pkg('node mark.js'),
    'packages/a/mark.js': "require('node:fs').writeFileSync('ran', '')",
    'packages/a/in.js': '',
    'packages/b/out.js': '',
  });
  const a = join(root, 'packages/a');
  assert.throws(() => runLint(a, ['in.js', '../b/out.js']), named('../b/out.js', /outside/));
  assert.equal(existsSync(join(a, 'ran')), false);
});

test('a link outside the package is refused, even when it points to a file inside it', () => {
  const root = folder({ 'package.json': pkg('true'), 'packages/a/package.json': pkg('true'), 'packages/a/x.js': '', 'packages/b/.keep': '' });
  symlinkSync(join(root, 'packages/a/x.js'), join(root, 'packages/b/link.js'));
  assert.throws(() => runLint(join(root, 'packages/a'), ['../b/link.js']), named('../b/link.js', /outside/));
});
