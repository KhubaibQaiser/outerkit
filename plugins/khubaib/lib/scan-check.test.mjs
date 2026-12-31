import './test-temp.mjs';

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { checkStatements, NOT_FOUND } from './scan-check.mjs';

function repo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

const root = repo({ 'src/app.js': 'one\ntwo\n', '.env': 'x\n', 'logs/a.log': 'x\n', 'node_modules/a.js': 'x\n' });
const statement = (source, text = 'it renders on the server') => ({ topic: 'frontend', text, source });
const check = (source) => checkStatements([statement(source)], root)[0];

test('a statement that cites a real line passes', () => {
  assert.deepEqual(check({ file: 'src/app.js', line: 2 }), statement({ file: 'src/app.js', line: 2 }));
});

test('a statement without a source reads as not found', () => {
  assert.deepEqual(checkStatements([statement(null)], root), [{ topic: 'frontend', text: NOT_FOUND, source: null }]);
});

test('a source that the scans skip is refused', () => {
  const other = repo({ '.SSH/config': 'made up\n', 'nested/.git/HEAD': 'x\n', 'nested/x.js': 'one\n' });
  const problemOf = (file) => checkStatements([statement({ file, line: 1 })], other)[0].problem;
  assert.match(problemOf('.SSH/config'), /secrets folder/);
  assert.match(problemOf('nested/x.js'), /not a file that the scans read/);
});

test('a bad source comes back with its file and line only, and its problem', () => {
  const elsewhere = repo({ 'x.js': 'one\n' });
  symlinkSync(join(elsewhere, 'x.js'), join(root, 'linked.js'));
  symlinkSync(elsewhere, join(root, 'linked'));
  const bad = [
    [{ file: '../x.js', line: 1 }, /inside the repository/],
    [{ file: join(root, 'src/app.js'), line: 1 }, /inside the repository/],
    [{ file: 'linked.js', line: 1 }, /link/],
    [{ file: 'linked/x.js', line: 1 }, /link/],
    [{ file: 'missing.js', line: 1 }, /ENOENT/],
    [{ file: 'src', line: 1 }, /not a file/],
    [{ file: 'src/app.js', line: 0 }, /line/],
    [{ file: 'src/app.js', line: 3 }, /2 lines/],
    [{ file: 'src/app.js', line: 1.5 }, /line/],
    [{ file: 'src/app.js', line: 1, quote: 'one' }, /file, line/],
    [{ file: '.env', line: 1 }, /secrets/],
    [{ file: 'logs/a.log', line: 1 }, /log/],
    [{ file: 'node_modules/a.js', line: 1 }, /node_modules/],
  ];
  for (const [source, problem] of bad) {
    const result = check(source);
    assert.match(result.problem, problem, source.file);
    assert.deepEqual(result.source, { file: source.file, line: source.line });
  }
});

test('a secret-looking value in a statement is removed', () => {
  const planted = ['ab', 'Z9'.repeat(15)].join('');
  assert.ok(!JSON.stringify(checkStatements([statement({ file: 'src/app.js', line: 1 }, `the key is ${planted}`)], root)).includes(planted));
});

test('data that is not a statement stops with the field', () => {
  assert.throws(() => checkStatements({}, root), /statements must be a list/);
  assert.throws(() => checkStatements([{ ...statement(null), topic: 'x' }], root), /statements\[0\]\.topic/);
  assert.throws(() => checkStatements([statement(null, ' ')], root), /statements\[0\]\.text/);
  assert.throws(() => checkStatements([{ topic: 'data', text: 'x' }], root), /statements\[0\]\.source/);
});

test('a message never repeats what a statement holds', () => {
  const private_ = 'my private words';
  const bad = [{ ...statement(null), topic: private_ }, { ...statement(null), text: [private_] }, private_];
  for (const value of bad) assert.throws(() => checkStatements([value], root), (error) => !error.message.includes(private_));
  assert.throws(() => checkStatements(private_, root), (error) => !error.message.includes(private_));
  assert.ok(!check({ file: 'src/app.js', line: private_ }).problem.includes(private_));
});
