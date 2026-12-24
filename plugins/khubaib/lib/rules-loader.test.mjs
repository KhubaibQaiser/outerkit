import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs, { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LayerError } from './layers.mjs';
import { loadRules, MAX_RULE_BYTES, ruleKey } from './rules-loader.mjs';
import './test-temp.mjs';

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

function skips(input, layer, file, detail) {
  const got = load(input);
  assert.deepEqual(got.errors.map((error) => [error.layer, error.file]), [[layer, file]]);
  assert.match(got.errors[0].message, detail);
  assert.ok(got.errors[0].message.includes(file));
  return got;
}

const names = (got) => got.rules.map((rule) => rule.name);

function shippedRuleErrors(baselineDir) {
  assert.ok(existsSync(join(baselineDir, 'version.json')), `not the folder that holds rules/: ${baselineDir}`);
  return load({ baseline: baselineDir, maxBytes: MAX_RULE_BYTES }).errors;
}

function shipped(files) {
  const dir = layerDir(files);
  writeFileSync(join(dir, 'version.json'), '{}');
  return dir;
}

test('ruleKey is the file name, lower-cased and in NFC', () => {
  assert.equal(ruleKey(join('a', 'b', 'Style.md')), 'style.md');
  assert.equal(ruleKey('CAFE\u0301.md'), 'caf\u00e9.md');
  assert.equal(ruleKey('J\u030c.md'), ruleKey('\u01f0.md'));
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

test('a missing folder or a missing rules folder is an empty layer', () => {
  assert.deepEqual(load({ baseline: join(temp(), 'absent'), personal: temp() }), { rules: [], conflicts: [], errors: [] });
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

test('an empty file is a rule and replaces the farther one', () => {
  const got = load({ baseline: layerDir({ 'a.md': 'base' }), personal: layerDir({ 'a.md': '' }) });
  assert.deepEqual(got.rules, [{ name: 'a.md', layer: 'personal', text: '' }]);
});

test('names that differ only in letter case or Unicode form are one rule, and the nearest wins', () => {
  for (const [far, near] of [['style.md', 'Style.md'], ['caf\u00e9.md', 'cafe\u0301.md']]) {
    const got = load({ baseline: layerDir({ [far]: 'base' }), personal: layerDir({ [near]: 'mine' }) });
    assert.deepEqual(got.rules.map((r) => [r.layer, r.text]), [['personal', 'mine']]);
    assert.equal(ruleKey(got.rules[0].name), ruleKey(far));
    assert.deepEqual(got.conflicts, [{ name: got.rules[0].name, winner: 'personal', loser: 'baseline' }]);
  }
});

test('two names of one rule inside one layer: the first by sorted name loads', () => {
  const [upper] = paths(layerDir({ 'Style.md': '1' }), 'Style.md');
  const [lower] = paths(layerDir({ 'style.md': '2' }), 'style.md');
  for (const project of [[upper, lower], [lower, upper]]) {
    const got = skips({ project }, 'project', lower, /same rule as Style\.md/);
    assert.deepEqual(got.rules, [{ name: 'Style.md', layer: 'project', text: '1' }]);
    assert.deepEqual(got.conflicts, []);
  }
});

test('a bad first file of one rule leaves the next one to load', () => {
  const [upper] = paths(layerDir({ 'Style.md': Buffer.from([0xff]) }), 'Style.md');
  const [lower] = paths(layerDir({ 'style.md': '2' }), 'style.md');
  assert.deepEqual(names(skips({ project: [upper, lower] }, 'project', upper, /UTF-8/)), ['style.md']);
});

test('a bad nearer file leaves the farther rule in force with no conflict, and the rest load', () => {
  const personal = layerDir({ 'a.md': Buffer.from([0xff]), 'b.md': 'ok' });
  const got = skips({ baseline: layerDir({ 'a.md': 'base' }), personal }, 'personal', paths(personal, 'a.md')[0], /not valid UTF-8/);
  assert.deepEqual(got.rules, [{ name: 'a.md', layer: 'baseline', text: 'base' }, { name: 'b.md', layer: 'personal', text: 'ok' }]);
  assert.deepEqual(got.conflicts, []);
});

test('a bad farther file that is replaced is still reported', () => {
  const baseline = layerDir({ 'a.md': 'too long' });
  const got = skips({ baseline, personal: layerDir({ 'a.md': 'ok' }), maxBytes: 4 }, 'baseline', paths(baseline, 'a.md')[0], /over the limit/);
  assert.deepEqual(got.rules.map((r) => r.layer), ['personal']);
});

test('an unreadable rule file is skipped', { skip: process.getuid?.() === 0 }, () => {
  const baseline = layerDir({ 'a.md': 'x' });
  const [file] = paths(baseline, 'a.md');
  chmodSync(file, 0o000);
  skips({ baseline }, 'baseline', file, /cannot read/);
});

test('a listed project file that is gone is skipped, with or without its folder', () => {
  for (const [file] of [paths(layerDir(), 'gone.md'), paths(temp(), 'gone.md')]) skips({ project: [file] }, 'project', file, /cannot read/);
});

test('a folder where a file is expected is skipped, and so is a subfolder', () => {
  const personal = layerDir();
  const [folder] = paths(personal, 'a.md');
  mkdirSync(folder);
  skips({ personal }, 'personal', folder, /not a regular file/);
  skips({ project: [folder] }, 'project', folder, /not a regular file/);
  const other = layerDir();
  mkdirSync(join(other, 'rules', 'sub'));
  writeFileSync(join(other, 'rules', 'sub', 'deep.md'), 'x');
  skips({ personal: other }, 'personal', paths(other, 'sub')[0], /not a \.md rule file/);
  skips({ project: [join(other, 'rules', 'sub', 'deep.md')] }, 'project', join(other, 'rules', 'sub', 'deep.md'), /not directly inside rules/);
});

test('a symlink to a file outside the folder is skipped', () => {
  const outside = join(temp(), 'secret.md');
  writeFileSync(outside, 'x');
  const personal = layerDir();
  const [link] = paths(personal, 'a.md');
  symlinkSync(outside, link);
  assert.deepEqual(skips({ personal }, 'personal', link, /symbolic link/).rules, []);
  assert.deepEqual(skips({ project: [link] }, 'project', link, /symbolic link/).rules, []);
});

test('a file that is not valid UTF-8 is skipped', () => {
  const baseline = layerDir({ 'a.md': Buffer.from([0x61, 0xff, 0x62]) });
  skips({ baseline }, 'baseline', paths(baseline, 'a.md')[0], /not valid UTF-8/);
});

test('a byte order mark is not part of the text', () => {
  assert.equal(load({ baseline: layerDir({ 'a.md': '\ufeffx' }) }).rules[0].text, 'x');
});

test('a file exactly at the size limit loads and one byte over is skipped, counted in bytes', () => {
  assert.equal(load({ baseline: layerDir({ 'a.md': 'éé' }), maxBytes: 4 }).rules[0].text, 'éé');
  const baseline = layerDir({ 'a.md': 'ééx' });
  skips({ baseline, maxBytes: 4 }, 'baseline', paths(baseline, 'a.md')[0], /over the limit of 4 bytes/);
});

test('the size limit holds for the bytes read when a file grows after it was checked', () => {
  const baseline = layerDir({ 'a.md': 'ok' });
  const [file] = paths(baseline, 'a.md');
  const real = fs.fstatSync;
  mock.method(fs, 'fstatSync', (fd) => {
    const stat = real(fd);
    appendFileSync(file, 'grown');
    return stat;
  });
  syncBuiltinESMExports();
  try {
    skips({ baseline, maxBytes: 4 }, 'baseline', file, /over the limit/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test('a large file loads whole', () => {
  const text = 'abcdefg\n'.repeat(40000);
  assert.equal(load({ baseline: layerDir({ 'a.md': text }), maxBytes: text.length }).rules[0].text, text);
});

test('a file that is not a rule file is skipped', () => {
  for (const name of ['notes.txt', 'a.MD', 'README']) {
    const personal = layerDir({ [name]: 'x' });
    assert.deepEqual(skips({ personal }, 'personal', paths(personal, name)[0], /not a \.md rule file/).rules, []);
  }
});

test('a hidden file is ignored, but a hidden .md file is an error', () => {
  const baseline = layerDir({ '.DS_Store': Buffer.from([0, 0xff]), '.draft.md': 'x', 'a.md': 'y' });
  const [store, draft] = paths(baseline, '.DS_Store', '.draft.md');
  assert.deepEqual(names(skips({ baseline }, 'baseline', draft, /hidden/)), ['a.md']);
  assert.deepEqual(load({ project: [store] }).errors, []);
});

test('a wrong argument throws and is named', () => {
  const good = { baselineDir: temp(), personalDir: temp(), project: { files: [] }, maxBytes: 1 };
  assert.throws(() => loadRules(), /argument/);
  for (const [name, values] of [
    ['baselineDir', [undefined, 7, '', 'relative']],
    ['personalDir', [undefined, 7, '', 'relative']],
    ['project', [undefined, null, 7]],
    ['maxBytes', [null, 0, -1, 1.5, '10', Infinity]],
  ]) {
    for (const value of values) assert.throws(() => loadRules({ ...good, [name]: value }), { name: 'TypeError', message: new RegExp(`^${name} `) });
  }
  for (const files of [undefined, 'a.md', {}, [7], ['rules/a.md']]) {
    assert.throws(() => loadRules({ ...good, project: { files } }), { name: 'TypeError', message: /^project\.files / });
  }
});

test("outerkit's own rules load with no errors", () => {
  assert.deepEqual(shippedRuleErrors(fileURLToPath(new URL('..', import.meta.url))), []);
});

test("outerkit's own rules check fails on a wrong path, and passes a right one with no rules folder", () => {
  assert.throws(() => shippedRuleErrors(join(temp(), 'absent')), /not the folder that holds rules/);
  assert.throws(() => shippedRuleErrors(fileURLToPath(new URL('.', import.meta.url))), /not the folder that holds rules/);
  const dir = temp();
  writeFileSync(join(dir, 'version.json'), '{}');
  assert.deepEqual(shippedRuleErrors(dir), []);
});

test("outerkit's own rules check fails on a bad file and on two names that clash", () => {
  assert.equal(shippedRuleErrors(shipped({ 'a.md': Buffer.from([0xff]) })).length, 1);
  const clash = shipped({ 'a.md': 'x', 'A.md': 'x' });
  mock.method(fs, 'readdirSync', () => ['a.md', 'A.md']);
  syncBuiltinESMExports();
  try {
    assert.match(shippedRuleErrors(clash)[0].message, /same rule as A\.md/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
});

function skipsProject(project, folder, detail) {
  const baseline = layerDir({ 'a.md': 'base' });
  const personal = layerDir({ 'b.md': 'mine' });
  const got = skips({ baseline, personal, project: paths(project, 'a.md', 'c.md') }, 'project', folder, detail);
  assert.deepEqual(got.rules, [{ name: 'a.md', layer: 'baseline', text: 'base' }, { name: 'b.md', layer: 'personal', text: 'mine' }]);
  assert.deepEqual(got.conflicts, []);
}

test('a project rules folder that is a link is one error and the other layers load', () => {
  for (const target of [join(layerDir({ 'a.md': 'x', 'c.md': 'x' }), 'rules'), join(temp(), 'absent')]) {
    const project = temp();
    symlinkSync(target, join(project, 'rules'));
    skipsProject(project, join(project, 'rules'), /a link/);
  }
});

test('a project rules folder that is a file is one error and the other layers load', () => {
  const project = temp();
  writeFileSync(join(project, 'rules'), 'x');
  skipsProject(project, join(project, 'rules'), /cannot read/);
});

test('a project rules folder that cannot be read is one error and the other layers load', { skip: process.getuid?.() === 0 }, () => {
  for (const mode of [0o000, 0o600]) {
    const project = layerDir({ 'a.md': 'x', 'c.md': 'x' });
    const folder = join(project, 'rules');
    chmodSync(folder, mode);
    try {
      skipsProject(project, folder, /cannot read/);
    } finally {
      chmodSync(folder, 0o700);
    }
  }
});

test('a linked project rules folder is found however the path is written', () => {
  const project = temp();
  symlinkSync(join(layerDir({ 'a.md': 'x' }), 'rules'), join(project, 'rules'));
  for (const file of [`${project}/rules//a.md`, `${project}/rules/./a.md`]) {
    const got = skips({ project: [file] }, 'project', join(project, 'rules'), /a link/);
    assert.deepEqual(got.rules, []);
  }
});

test('names that differ only in capitals in any script are one rule', () => {
  for (const [far, near] of [['\u039f\u0394\u039f\u03a3.md', '\u03bf\u03b4\u03bf\u03c2.md'], ['STRASSE.md', 'stra\u00dfe.md'], ['\u017f.md', 's.md'], ['\u1e9e.md', '\u00df.md'], ['Style.md', 'style.md']]) {
    assert.equal(ruleKey(far), ruleKey(near), `${far} ${near}`);
    const got = load({ baseline: layerDir({ [far]: 'base' }), personal: layerDir({ [near]: 'mine' }) });
    assert.deepEqual(got.rules.map((r) => [r.layer, r.text]), [['personal', 'mine']]);
    assert.deepEqual(got.conflicts, [{ name: got.rules[0].name, winner: 'personal', loser: 'baseline' }]);
  }
});

test('the size limit is 16 KB unless the caller gives one', () => {
  assert.equal(MAX_RULE_BYTES, 16384);
  const baseline = layerDir({ 'a.md': 'x'.repeat(16384), 'b.md': 'x'.repeat(16385) });
  const got = loadRules({ baselineDir: baseline, personalDir: temp(), project: { files: [] } });
  assert.deepEqual(names(got), ['a.md']);
  assert.deepEqual(got.errors.map((e) => e.file), paths(baseline, 'b.md'));
  assert.match(got.errors[0].message, /over the limit of 16384 bytes/);
});

test('a named pipe in rules/ is skipped and does not hang the load', () => {
  const baseline = layerDir();
  const [pipe] = paths(baseline, 'a.md');
  execFileSync('mkfifo', [pipe]);
  const script = `import { loadRules } from ${JSON.stringify(new URL('rules-loader.mjs', import.meta.url).href)};
    console.log(loadRules(${JSON.stringify({ baselineDir: baseline, personalDir: temp(), project: { files: [] } })}).errors[0].message);`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 20000 });
  assert.equal(child.error, undefined);
  assert.match(child.stdout, /not a regular file/);
});

test('a personal rules folder whose files cannot be reached throws', { skip: process.getuid?.() === 0 }, () => {
  const personal = layerDir({ 'a.md': 'x' });
  const folder = join(personal, 'rules');
  chmodSync(folder, 0o600);
  try {
    refuses({ personal }, 'personal', folder, /cannot read/);
  } finally {
    chmodSync(folder, 0o700);
  }
});

test('names that are one file on disk are one rule', () => {
  for (const [a, b] of [
    ['\u03b1\u0345\u0301.md', '\u03b1\u0301\u0345.md'],
    ['a\u0345\u0301.md', 'a\u0301\u0345.md'],
    ['\u0130.md', 'i\u0307.md'],
    ['\u212a.md', 'k.md'],
    ['\u017f.md', 'S.md'],
    ['\u00c9.md', 'e\u0301.md'],
    ['KI\u015eA.md', 'ki\u015fa.md'],
  ]) assert.equal(ruleKey(a), ruleKey(b), `${a} ${b}`);
});

test('names that are two files on disk are two rules', () => {
  for (const [a, b] of [
    ['k\u0131sa.md', 'kisa.md'],
    ['\u0131.md', 'I.md'],
    ['\u0130.md', 'i.md'],
    ['\u0130.md', '\u0131\u0307.md'],
  ]) assert.notEqual(ruleKey(a), ruleKey(b), `${a} ${b}`);
  const got = load({ baseline: layerDir({ 'k\u0131sa.md': 'short' }), personal: layerDir({ 'kisa.md': 'mine' }) });
  assert.deepEqual(got.rules.map((r) => r.text), ['short', 'mine']);
  assert.deepEqual(got.conflicts, []);
});
