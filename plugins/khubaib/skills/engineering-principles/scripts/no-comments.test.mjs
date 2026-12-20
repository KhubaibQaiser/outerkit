import assert from 'node:assert/strict';
import { test } from 'node:test';

import { newViolations } from '../../../lib/quality-guard.mjs';
import { analyze, guard } from './no-comments.mjs';

const lines = (text) => analyze(text).map((v) => v.line);

test('every kind of comment is flagged on its own line', () => {
  assert.deepEqual(lines('// a\nf();'), [1]);
  assert.deepEqual(lines('f();\n/* a */'), [2]);
  assert.deepEqual(lines('/**\n * doc\n */\nexport const a = 1;'), [1]);
  assert.deepEqual(lines('const a = 1; // why'), [1]);
  assert.deepEqual(lines('// @ts-ignore\nf();'), [1]);
});

test('each comment is one violation with its text in the detail', () => {
  const found = analyze('// first\nf();\n// second');
  assert.equal(found.length, 2);
  assert.equal(found[0].rule, 'no-comment');
  assert.match(found[0].detail, /^comment: \/\/ first/);
  assert.match(found[1].detail, /^comment: \/\/ second/);
});

test('strings, templates and text that looks like a comment are not comments', () => {
  assert.deepEqual(lines('const u = "http://x";'), []);
  assert.deepEqual(lines('const t = `a // b ${x}`;'), []);
  assert.deepEqual(lines("const s = '/* not */';"), []);
});

test('code without comments passes', () => {
  assert.deepEqual(lines('export function total(items) { return items.length; }'), []);
});

test('only added comments count: an old comment is not flagged, a new one is', () => {
  const view = (before, after) => newViolations(guard, 'a.ts', before, after, '/a.ts').map((v) => v.line);
  const old = '// old\nf();\n';
  assert.deepEqual(view(old, `${old}g();\n`), [], 'an old comment stays old');
  assert.deepEqual(view('f();\n', 'f();\n// new\n'), [2], 'a new comment is flagged');
});

test('JavaScript and TypeScript source is read; other files and folders are not', () => {
  for (const [name, path, read] of [
    ['a.ts', '/p/src/a.ts', true],
    ['a.tsx', '/p/src/a.tsx', true],
    ['a.mjs', '/p/a.mjs', true],
    ['a.test.ts', '/p/a.test.ts', true],
    ['a.d.ts', '/p/a.d.ts', false],
    ['a.min.js', '/p/a.min.js', false],
    ['a.ts', '/p/node_modules/x/a.ts', false],
    ['a.ts', '/p/dist/a.ts', false],
    ['README.md', '/p/README.md', false],
    ['data.json', '/p/data.json', false],
  ]) assert.equal(guard.files(name, path), read, path);
});
