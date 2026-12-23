import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { versions } from './versions.mjs';

function fixture(t, manifest) {
  const root = mkdtempSync(join(tmpdir(), 'versions-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  if (manifest !== undefined) {
    mkdirSync(join(root, '.claude-plugin'));
    writeFileSync(join(root, '.claude-plugin', 'plugin.json'), manifest);
  }
  return root;
}

const namesTheFile = /\.claude-plugin\/plugin\.json/;

test('the repository has one version, the same for outerkit and the baseline', () => {
  const { outerkit, baseline } = versions();
  assert.match(outerkit, /^\d+\.\d+\.\d+$/);
  assert.equal(baseline, outerkit);
});

test('reads the version of the plugin folder it is given', (t) => {
  assert.deepEqual(versions(fixture(t, '{"version":"12.0.3"}')), { outerkit: '12.0.3', baseline: '12.0.3' });
});

test('throws, naming the file, when there is no plugin.json', (t) => {
  assert.throws(() => versions(fixture(t)), namesTheFile);
});

test('throws, naming the file, when plugin.json is not JSON', (t) => {
  assert.throws(() => versions(fixture(t, '{')), namesTheFile);
});

test('throws, naming the file, when the version is missing or not major.minor.patch', (t) => {
  for (const manifest of ['null', '{}', '{"version":"latest"}', '{"version":"1.2"}', '{"version":"01.2.3"}', '{"version":"1.2.3-rc.1"}', '{"version":123}', '{"version":["1.2.3"]}']) {
    assert.throws(() => versions(fixture(t, manifest)), namesTheFile, manifest);
  }
});

test('the module imports no child process and no network module', () => {
  const source = readFileSync(new URL('./versions.mjs', import.meta.url), 'utf8');
  const imported = [...source.matchAll(/(?:\bfrom|\bimport|\brequire\()\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(imported.sort(), ['node:fs', 'node:path', 'node:url']);
});

test('two calls return equal values', () => {
  assert.deepEqual(versions(), versions());
});
