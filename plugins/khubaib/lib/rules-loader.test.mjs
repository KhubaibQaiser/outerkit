import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { LayerError } from './layers.mjs';
import { loadRules, ruleKey } from './rules-loader.mjs';

const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'rules-loader-'));
  made.push(dir);
  return dir;
}

function layerDir(files = {}) {
  const dir = temp();
  mkdirSync(join(dir, 'rules'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, 'rules', name), content);
  return dir;
}

const paths = (dir, ...names) => names.map((name) => join(dir, 'rules', name));

function load({ baseline = temp(), personal = temp(), project = [], maxBytes = 100 } = {}) {
  return loadRules({ baselineDir: baseline, personalDir: personal, project: { files: project }, maxBytes });
}

const refuses = (input, layer, file, detail) =>
  assert.throws(() => load(input), (err) => {
    assert.ok(err instanceof LayerError, String(err));
    assert.equal(err.layer, layer);
    assert.equal(err.file, file);
    assert.match(err.message, detail);
    assert.ok(err.message.includes(file));
    return true;
  });

test('ruleKey is the file name', () => {
  assert.equal(ruleKey(join('a', 'b', 'Style.md')), 'Style.md');
});

test('the same name in two layers gives one winner and one conflict', () => {
  const got = load({ baseline: layerDir({ 'a.md': 'base' }), personal: layerDir({ 'a.md': 'mine' }) });
  assert.deepEqual(got.rules, [{ name: 'a.md', layer: 'personal', text: 'mine' }]);
  assert.deepEqual(got.conflicts, [{ name: 'a.md', winner: 'personal', loser: 'baseline' }]);
});

test('the same name in all three layers: the project wins over both', () => {
  const project = layerDir({ 'a.md': 'repo' });
  const got = load({ baseline: layerDir({ 'a.md': 'base' }), personal: layerDir({ 'a.md': 'mine' }), project: paths(project, 'a.md') });
  assert.deepEqual(got.rules, [{ name: 'a.md', layer: 'project', text: 'repo' }]);
  assert.deepEqual(got.conflicts, [
    { name: 'a.md', winner: 'project', loser: 'baseline' },
    { name: 'a.md', winner: 'project', loser: 'personal' },
  ]);
});

test('files of different names all load, baseline then personal then project', () => {
  const project = layerDir({ 'a.md': '3' });
  const got = load({ baseline: layerDir({ 'c.md': '1' }), personal: layerDir({ 'b.md': '2' }), project: paths(project, 'a.md') });
  assert.deepEqual(got.rules.map((r) => [r.layer, r.name]), [['baseline', 'c.md'], ['personal', 'b.md'], ['project', 'a.md']]);
  assert.deepEqual(got.conflicts, []);
});

test('the order is by name inside a layer and does not depend on the order given', () => {
  const baseline = layerDir({ 'b.md': '', 'a.md': '', 'B.md2.md': '' });
  const project = layerDir({ 'z.md': '', 'y.md': '' });
  const one = load({ baseline, project: paths(project, 'z.md', 'y.md') });
  const two = load({ baseline, project: paths(project, 'y.md', 'z.md') });
  assert.deepEqual(one, two);
  assert.deepEqual(one.rules.map((r) => r.name), ['B.md2.md', 'a.md', 'b.md', 'y.md', 'z.md']);
});

test('names that differ only in letter case are two rules', () => {
  const got = load({ baseline: layerDir({ 'style.md': 'base' }), personal: layerDir({ 'Style.md': 'mine' }) });
  assert.deepEqual(got.rules.map((r) => r.name), ['style.md', 'Style.md']);
  assert.deepEqual(got.conflicts, []);
});

test('a missing folder or a missing rules folder is an empty layer', () => {
  assert.deepEqual(load({ baseline: join(temp(), 'absent'), personal: temp() }), { rules: [], conflicts: [] });
});

test('an unreadable rules folder throws', { skip: process.getuid?.() === 0 }, () => {
  const personal = layerDir({ 'a.md': 'x' });
  const folder = join(personal, 'rules');
  chmodSync(folder, 0o000);
  try {
    refuses({ personal }, 'personal', folder, /cannot read/);
  } finally {
    chmodSync(folder, 0o700);
  }
});

test('an unreadable rule file throws', { skip: process.getuid?.() === 0 }, () => {
  const baseline = layerDir({ 'a.md': 'x' });
  const [file] = paths(baseline, 'a.md');
  chmodSync(file, 0o000);
  refuses({ baseline }, 'baseline', file, /cannot read/);
});

test('a file where the rules folder is expected throws', () => {
  const baseline = temp();
  writeFileSync(join(baseline, 'rules'), 'x');
  refuses({ baseline }, 'baseline', join(baseline, 'rules'), /cannot read/);
});

test('a rules folder that is a link to nothing throws', () => {
  const personal = temp();
  symlinkSync(join(personal, 'absent'), join(personal, 'rules'));
  refuses({ personal }, 'personal', join(personal, 'rules'), /cannot read/);
});

test('a rules folder that is a link to a folder is read', () => {
  const personal = temp();
  symlinkSync(join(layerDir({ 'a.md': 'x' }), 'rules'), join(personal, 'rules'));
  assert.deepEqual(load({ personal }).rules, [{ name: 'a.md', layer: 'personal', text: 'x' }]);
});

test('a listed project file that does not exist throws', () => {
  const [file] = paths(temp(), 'gone.md');
  refuses({ project: [file] }, 'project', file, /cannot read/);
});

test('two listed project files of one name throw', () => {
  const [first] = paths(layerDir({ 'a.md': '1' }), 'a.md');
  const [second] = paths(layerDir({ 'a.md': '2' }), 'a.md');
  assert.throws(() => load({ project: [first, second] }), /two rule files named a\.md/);
});

test('a folder where a file is expected throws', () => {
  const personal = layerDir();
  const [folder] = paths(personal, 'a.md');
  mkdirSync(folder);
  refuses({ personal }, 'personal', folder, /not a regular file/);
  refuses({ project: [folder] }, 'project', folder, /not a regular file/);
});

test('a symlink to a file outside the folder throws', () => {
  const outside = join(temp(), 'secret.md');
  writeFileSync(outside, 'x');
  const personal = layerDir();
  const [link] = paths(personal, 'a.md');
  symlinkSync(outside, link);
  refuses({ personal }, 'personal', link, /symbolic link/);
  refuses({ project: [link] }, 'project', link, /symbolic link/);
});

test('a file that is not valid UTF-8 throws', () => {
  const baseline = layerDir({ 'a.md': Buffer.from([0x61, 0xff, 0x62]) });
  refuses({ baseline }, 'baseline', paths(baseline, 'a.md')[0], /not valid UTF-8/);
});

test('an empty file is a rule and replaces the farther one', () => {
  const got = load({ baseline: layerDir({ 'a.md': 'base' }), personal: layerDir({ 'a.md': '' }) });
  assert.deepEqual(got.rules, [{ name: 'a.md', layer: 'personal', text: '' }]);
});

test('a file exactly at the size limit loads and one byte over throws, counted in bytes', () => {
  assert.equal(load({ baseline: layerDir({ 'a.md': 'éé' }), maxBytes: 4 }).rules[0].text, 'éé');
  const baseline = layerDir({ 'a.md': 'ééx' });
  refuses({ baseline, maxBytes: 4 }, 'baseline', paths(baseline, 'a.md')[0], /5 bytes, over the limit of 4/);
});

test('a replaced file is still checked', () => {
  const baseline = layerDir({ 'a.md': 'too long' });
  refuses({ baseline, personal: layerDir({ 'a.md': 'ok' }), maxBytes: 4 }, 'baseline', paths(baseline, 'a.md')[0], /over the limit/);
});

test('the caller must give a size limit', () => {
  for (const maxBytes of [null, 0, -1, 1.5, '10', Infinity]) assert.throws(() => load({ maxBytes }), /maxBytes/);
});

test('a file that is not a rule file throws', () => {
  for (const name of ['notes.txt', 'a.MD', 'README']) {
    const personal = layerDir({ [name]: 'x' });
    refuses({ personal }, 'personal', paths(personal, name)[0], /not a \.md rule file/);
  }
});

test('a hidden file is left out', () => {
  const baseline = layerDir({ '.DS_Store': Buffer.from([0, 0xff]), '.draft.md': 'x', 'a.md': 'y' });
  assert.deepEqual(load({ baseline, project: paths(baseline, '.DS_Store') }).rules.map((r) => r.name), ['a.md']);
});
