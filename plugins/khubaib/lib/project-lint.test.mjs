import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

import { findLint, runLint } from './project-lint.mjs';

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
  const result = runLint(folder({ 'package.json': pkg('echo out-line; echo err-line >&2; exit 1') }));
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

test('a fault keeps the linter output', () => {
  assert.throws(() => runLint(folder({ 'package.json': pkg('echo broken-config; exit 2') })), /broken-config/);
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
