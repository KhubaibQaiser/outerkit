import './test-temp.mjs';

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { readLayout, writeLayout } from './stack-layouts.mjs';

const folder = () => mkdtempSync(join(tmpdir(), 'layouts-'));
const yes = { questionSetId: 'set', at: '2026-01-02T03:04:05Z', channel: 'question-tool' };
const accepted = { verifyConfirmation: () => true };
const everyFile = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name);

test('a layout comes back as written, and the one file is the only write', () => {
  const dir = folder();
  assert.equal(readLayout(dir, 'django'), null);
  writeLayout(dir, 'django', { layout: 'one app per feature' }, yes, accepted);
  assert.deepEqual(readLayout(dir, 'django'), { layout: 'one app per feature' });
  assert.deepEqual(everyFile(dir), ['django.json']);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'stack-layouts/django.json'), 'utf8')), { version: 1, layout: 'one app per feature' });
});

test('a stack key that is no plain name is refused', () => {
  const dir = folder();
  for (const key of ['../x', 'a/b', '', 'Django', '-x', 'reactjs', 'react-js', 'next-js', 'nextjs', 'reactnative', 'expo', 'vite-react', 'react-vite', undefined]) {
    assert.throws(() => readLayout(dir, key), /stack key/);
    assert.throws(() => writeLayout(dir, key, { layout: 'x' }, yes, accepted), /stack key/);
  }
  assert.deepEqual(everyFile(dir), []);
});

test('React and Next.js keep the react-practices rules and are never written', () => {
  const dir = folder();
  for (const key of ['react', 'next', 'react-native']) {
    assert.deepEqual(readLayout(dir, key), { source: 'react-practices' });
    assert.throws(() => writeLayout(dir, key, { layout: 'x' }, yes, accepted), /react-practices/);
  }
  assert.deepEqual(everyFile(dir), []);
});

test('nothing is written without a whole confirmation and a layout', () => {
  const dir = folder();
  for (const confirmation of [undefined, {}, { ...yes, questionSetId: ' ' }, { ...yes, at: 'today' }, { ...yes, at: '2026' }, { ...yes, at: '2026-02-30T00:00:00Z' }, { ...yes, channel: 'agent' }, { ...yes, replace: 'yes' }]) {
    assert.throws(() => writeLayout(dir, 'django', { layout: 'x' }, confirmation, accepted), /confirmation/);
  }
  for (const layout of [undefined, {}, { layout: ' ' }, { layout: 'x', more: 1 }]) assert.throws(() => writeLayout(dir, 'django', layout, yes, accepted), /layout/);
  assert.deepEqual(everyFile(dir), []);
});

test('a saved layout is replaced only when the confirmation says so', () => {
  const dir = folder();
  writeLayout(dir, 'django', { layout: 'first' }, yes, accepted);
  assert.throws(() => writeLayout(dir, 'django', { layout: 'second' }, yes, accepted), /exists/);
  assert.deepEqual(readLayout(dir, 'django'), { layout: 'first' });
  writeLayout(dir, 'django', { layout: 'second' }, { ...yes, replace: true }, accepted);
  assert.deepEqual(readLayout(dir, 'django'), { layout: 'second' });
  assert.deepEqual(everyFile(dir), ['django.json']);
});

test('a broken layout file is an error that names it, never a missing layout', () => {
  const dir = folder();
  mkdirSync(join(dir, 'stack-layouts'));
  for (const text of ['{', '[]', '{"version":2,"layout":"private words"}', '{"version":1}', '{"version":1,"layout":"private words","x":1}']) {
    writeFileSync(join(dir, 'stack-layouts/django.json'), text);
    assert.throws(() => readLayout(dir, 'django'), (error) => /django\.json/.test(error.message) && !error.message.includes('private words'));
  }
});

test('the confirmation is verified, and a layout is written without control characters', () => {
  const dir = folder();
  assert.throws(() => writeLayout(dir, 'django', { layout: 'x' }, yes), /verifyConfirmation/);
  assert.throws(() => writeLayout(dir, 'django', { layout: 'x' }, yes, { verifyConfirmation: () => 'yes' }), /not accepted/);
  assert.deepEqual(everyFile(dir), []);
  const seen = [];
  writeLayout(dir, 'django', { layout: 'apps/\u001b[2K\u202e\nviews\u200b' }, yes, { verifyConfirmation: (confirmation, write) => seen.push(write) > 0 });
  assert.deepEqual(readLayout(dir, 'django'), { layout: 'apps/ [2K views' });
  assert.equal(seen[0].replaces, null);
  assert.equal(seen[0].text, readFileSync(seen[0].file, 'utf8'));
});

test('any other stack key in lower case is asked and saved', () => {
  const dir = folder();
  for (const key of ['remix', 'phoenix', 'symfony', 'asp-net-8']) {
    assert.equal(readLayout(dir, key), null);
    writeLayout(dir, key, { layout: 'x' }, yes, accepted);
  }
  assert.equal(everyFile(dir).length, 4);
});
