import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { versions } from './versions.mjs';
import './test-temp.mjs';

function fixture(t, content) {
  const root = mkdtempSync(join(tmpdir(), 'versions-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  if (content !== undefined) writeFileSync(join(root, 'version.json'), content);
  return root;
}

const namesTheFile = /version\.json/;

test('the repository has one version, the same for outerkit and the baseline', () => {
  const { outerkit, baseline } = versions();
  assert.match(outerkit, /^\d+\.\d+\.\d+$/);
  assert.equal(baseline, outerkit);
});

test('reads the version of the plugin folder it is given', (t) => {
  assert.deepEqual(versions(fixture(t, '{"version":"12.0.3"}')), { outerkit: '12.0.3', baseline: '12.0.3' });
});

test('finds its own plugin folder when called from another folder', (t) => {
  const before = process.cwd();
  const elsewhere = fixture(t);
  t.after(() => process.chdir(before));
  process.chdir(elsewhere);
  assert.match(versions().outerkit, /^\d+\.\d+\.\d+$/);
});

test('throws, naming the file, when there is no version.json', (t) => {
  assert.throws(() => versions(fixture(t)), namesTheFile);
});

test('throws, naming the file, when version.json is not JSON', (t) => {
  assert.throws(() => versions(fixture(t, '{')), namesTheFile);
});

test('throws, naming the file, when the version is missing or not major.minor.patch', (t) => {
  for (const content of ['null', '{}', '{"version":"latest"}', '{"version":"1.2"}', '{"version":"01.2.3"}', '{"version":"1.2.3-rc.1"}', '{"version":123}', '{"version":["1.2.3"]}', '{"version":"1.2.3 "}', '{"version":"1.2.3\\n"}']) {
    assert.throws(() => versions(fixture(t, content)), namesTheFile, content);
  }
});

test('plugin.json has no version field, because a fixed one stops installed copies getting later merges', () => {
  const manifest = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
  assert.equal(Object.hasOwn(manifest, 'version'), false);
});

test('the module imports no child process and no network module', () => {
  const source = readFileSync(new URL('./versions.mjs', import.meta.url), 'utf8');
  const imported = [...source.matchAll(/(?:\bfrom|\bimport|\brequire\()\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(imported.sort(), ['node:fs', 'node:path', 'node:url']);
});

test('two calls return equal values', () => {
  assert.deepEqual(versions(), versions());
});
