import './test-temp.mjs';

import assert from 'node:assert/strict';
import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { TOPICS } from './interview.mjs';
import { parseProfile, PROFILE_VERSION, writeProfile } from './profile.mjs';

const at = '2026-01-02T03:04:05Z';
const yes = { questionSetId: 'q-1', at, channel: 'app' };
const deps = { verifyConfirmation: () => true };

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'repo-'));
  writeFileSync(join(root, 'package.json'), 'one\ntwo\nthree\n');
  return root;
}

function profile(change = {}) {
  const topic = (key) => ({ answer: key === 'scope' ? { shortTerm: 'a', longTerm: 'b' } : 'a', status: 'confirmed', sources: [], confirmedAt: at });
  return { version: PROFILE_VERSION, topics: { ...Object.fromEntries(TOPICS.map(({ key }) => [key, topic(key)])), ...change } };
}

const backend = (change) => profile({ backend: { answer: 'a', status: 'confirmed', sources: [], confirmedAt: at, ...change } });
const fileOf = (root) => join(root, '.outerkit', 'profile.json');
const read = (root) => readFileSync(fileOf(root), 'utf8');

function refuses(value, message, confirmation = yes, dependencies = deps) {
  const root = repo();
  assert.throws(() => writeProfile(root, value, confirmation, dependencies), message);
  assert.equal(existsSync(join(root, '.outerkit')), false);
}

test('a full profile round-trips, with the channel of the confirmation', () => {
  const root = repo();
  const value = backend({ sources: [{ file: 'package.json', line: 3 }, { file: 'package.json', from: 1, to: 2 }, { commit: 'abc1234' }] });
  value.topics.data = { answer: '', status: 'not-decided', sources: [], confirmedAt: at };
  writeProfile(root, value, { ...yes, channel: 'question-tool' }, deps);
  assert.deepEqual(parseProfile(read(root), 'profile.json'), { ...value, channel: 'question-tool' });
  const written = JSON.parse(read(root));
  assert.deepEqual(Object.keys(written), ['version', 'topics', 'channel']);
  assert.deepEqual(Object.keys(written.topics), TOPICS.map(({ key }) => key));
  assert.deepEqual(readdirSync(join(root, '.outerkit')), ['profile.json']);
});

test('nothing is written without a valid confirmation that the adapter accepts', () => {
  refuses(profile(), /there is no confirmation/, null);
  refuses(profile(), /questionSetId/, { ...yes, questionSetId: '' });
  refuses(profile(), /confirmation\.at/, { ...yes, at: 'today' });
  refuses(profile(), /confirmation\.channel/, { ...yes, channel: 'chat' });
  refuses(profile(), /not accepted/, yes, { verifyConfirmation: () => false });
  refuses(profile(), /not accepted/, yes, { verifyConfirmation: () => 'yes' });
  refuses(profile(), /verifyConfirmation/, yes, {});
});

test('an open or missing topic and bad fields are refused, naming file, topic and field', () => {
  refuses(backend({ status: 'open' }), /profile\.json: topics\.backend\.status/);
  const { backend: _, ...rest } = profile().topics;
  refuses({ version: 1, topics: rest }, /profile\.json: topics\.backend is missing/);
  refuses(profile({ extra: {} }), /topics\.extra/);
  refuses({ ...profile(), note: 'x' }, /unknown key "note"/);
  refuses({ ...profile(), version: 2 }, /"version"/);
  refuses(backend({ answer: ' ' }), /topics\.backend\.answer/);
  refuses(backend({ status: 'not-decided' }), /topics\.backend\.answer/);
  refuses(profile({ scope: { answer: 'x', status: 'confirmed', sources: [], confirmedAt: at } }), /topics\.scope\.answer/);
  refuses(backend({ confirmedAt: '2026-13-01T00:00:00Z' }), /topics\.backend\.confirmedAt/);
  refuses(backend({ quote: 'x' }), /topics\.backend\.quote/);
});

test('a source is one of three kinds, with no quoted text', () => {
  const bad = [
    { file: 'package.json', line: 0 },
    { file: 'package.json', line: 1, text: 'quoted' },
    { file: 'package.json', from: 2, to: 1 },
    { file: '../package.json', line: 1 },
    { file: '/etc/hosts', line: 1 },
    { commit: 'HEAD' },
    { file: 'package.json' },
  ];
  for (const source of bad) refuses(backend({ sources: [source] }), /topics\.backend\.sources\[0\]/);
  refuses(backend({ sources: 'package.json' }), /topics\.backend\.sources/);
});

test('a cited file must exist in the repository and hold the cited line', () => {
  refuses(backend({ sources: [{ file: 'missing.json', line: 1 }] }), /topics\.backend\.sources\[0\] .*ENOENT/);
  refuses(backend({ sources: [{ file: 'package.json', line: 4 }] }), /topics\.backend\.sources\[0\].*3 lines/);
  refuses(backend({ sources: [{ file: 'package.json', from: 3, to: 9 }] }), /3 lines/);
  const root = repo();
  const outside = join(repo(), 'package.json');
  symlinkSync(outside, join(root, 'linked.json'));
  assert.throws(() => writeProfile(root, backend({ sources: [{ file: 'linked.json', line: 1 }] }), yes, deps), /outside the repository/);
});

test('an existing profile is replaced only when the confirmation says so', () => {
  const root = repo();
  writeProfile(root, profile(), yes, deps);
  const before = read(root);
  assert.throws(() => writeProfile(root, backend({ answer: 'new' }), yes, deps), /profile\.json: .*replace/);
  assert.equal(read(root), before);
  let seen;
  writeProfile(root, backend({ answer: 'new' }), { ...yes, replace: true }, { verifyConfirmation: (_, context) => { seen = context; return true; } });
  assert.equal(seen.replaces, before);
  assert.equal(seen.text, read(root));
  assert.equal(JSON.parse(read(root)).topics.backend.answer, 'new');
});

test('a .outerkit that is a link is refused and nothing is written through it', () => {
  const root = repo();
  const elsewhere = join(repo(), 'folder');
  mkdirSync(elsewhere);
  symlinkSync(elsewhere, join(root, '.outerkit'));
  assert.throws(() => writeProfile(root, profile(), yes, deps), /must be a folder/);
  assert.deepEqual(readdirSync(elsewhere), []);
});

test('parseProfile names the file for text that is not a profile', () => {
  assert.throws(() => parseProfile('{', 'x/profile.json'), /x\/profile\.json: not JSON/);
  assert.throws(() => parseProfile('[]', 'x/profile.json'), /not a JSON object/);
  assert.throws(() => parseProfile('{"version":1,"version":1}', 'x/profile.json'), /duplicate key "version"/);
});

test('a message names the file and the topic and never a value', () => {
  const private_ = 'my private answer';
  const bad = [
    backend({ status: 'not-decided', answer: private_ }),
    backend({ status: private_ }),
    backend({ confirmedAt: private_ }),
    backend({ sources: private_ }),
    backend({ sources: [{ file: private_, line: 1 }] }),
    profile({ scope: { answer: private_, status: 'confirmed', sources: [], confirmedAt: at } }),
    { ...profile(), version: private_ },
  ];
  for (const value of bad) refuses(value, (error) => error.message.includes('profile.json') && !error.message.includes(private_));
  refuses(profile(), (error) => !error.message.includes(private_), { ...yes, channel: private_ });
  assert.throws(() => parseProfile(`{"a": ${private_}}`, 'p.json'), (error) => !error.message.includes(private_) && error.cause === undefined);
});

test('a duplicate key inside a topic names the file and the topic', () => {
  const root = repo();
  writeProfile(root, profile(), yes, deps);
  const text = read(root).replace('"backend": {', '"backend": { "answer": "x",');
  assert.throws(() => parseProfile(text, 'p.json'), /p\.json: duplicate key "answer" in topics\.backend/);
});

test('a huge answer is refused with the file named', () => {
  refuses(backend({ answer: 'a\n'.repeat(4_000_000) }), /profile\.json: too large to check for duplicate keys/);
});

test('a date that does not exist is refused', () => {
  for (const confirmedAt of ['2026-02-31T00:00:00Z', '2026-01-01T24:00:00Z', '2026-04-31T10:00:00+02:00']) {
    refuses(backend({ confirmedAt }), /topics\.backend\.confirmedAt/);
    refuses(profile(), /confirmation\.at/, { ...yes, at: confirmedAt });
  }
  writeProfile(repo(), backend({ confirmedAt: '2028-02-29T23:59:59.5+02:00' }), yes, deps);
});

test('a folder is not a source, and the last line needs no final newline', () => {
  const root = repo();
  mkdirSync(join(root, 'sub'));
  assert.throws(() => writeProfile(root, backend({ sources: [{ file: 'sub', line: 1 }] }), yes, deps), /not a file/);
  writeFileSync(join(root, 'short.txt'), 'a\nb');
  writeProfile(root, backend({ sources: [{ file: 'short.txt', line: 2 }] }), yes, deps);
});

test('confirmation.replace and the parts of scope are checked strictly', () => {
  refuses(profile(), /confirmation\.replace/, { ...yes, replace: 'yes' });
  refuses(profile({ scope: { answer: { shortTerm: 'a', longTerm: 'b', more: 'c' }, status: 'confirmed', sources: [], confirmedAt: at } }), /topics\.scope\.answer must be an object/);
});

test('a replaced profile is a new file put in place, never rewritten where it is', () => {
  const root = repo();
  writeProfile(root, profile(), yes, deps);
  const before = statSync(fileOf(root)).ino;
  writeProfile(root, backend({ answer: 'new' }), { ...yes, replace: true }, deps);
  assert.notEqual(statSync(fileOf(root)).ino, before);
});

test('a profile that appears during the check is kept, and no temporary file stays', () => {
  const root = repo();
  const appear = () => {
    mkdirSync(join(root, '.outerkit'), { recursive: true });
    writeFileSync(fileOf(root), 'theirs');
    return true;
  };
  assert.throws(() => writeProfile(root, profile(), yes, { verifyConfirmation: appear }), /profile\.json: .*appeared/);
  assert.equal(read(root), 'theirs');
  assert.deepEqual(readdirSync(join(root, '.outerkit')), ['profile.json']);
});

test('a write that fails leaves no temporary file', () => {
  const root = repo();
  writeProfile(root, profile(), yes, deps);
  const block = () => {
    rmSync(fileOf(root));
    mkdirSync(fileOf(root));
    return true;
  };
  assert.throws(() => writeProfile(root, profile(), { ...yes, replace: true }, { verifyConfirmation: block }));
  assert.deepEqual(readdirSync(join(root, '.outerkit')), ['profile.json']);
});

test('a temporary file left by a killed write does not stop the next one', () => {
  const root = repo();
  mkdirSync(join(root, '.outerkit'));
  writeFileSync(`${fileOf(root)}.${process.pid}.tmp`, 'left over');
  writeProfile(root, profile(), yes, deps);
  assert.equal(JSON.parse(read(root)).version, 1);
});

test('a duplicate key outside the topics is not put on a topic', () => {
  const root = repo();
  writeProfile(root, profile(), yes, deps);
  const after = read(root).replace(/\n}\n$/, ',\n  "version": 1\n}\n');
  assert.throws(() => parseProfile(after, 'p.json'), (error) => /p\.json: duplicate key "version"/.test(error.message) && !error.message.includes('topics.'));
  const last = read(root).replace('"conventions": {', '"conventions": { "status": "x",');
  assert.throws(() => parseProfile(last, 'p.json'), /duplicate key "status" in topics\.conventions/);
});

test('a file system without hard links gives a message with the file and the cause', (context) => {
  context.mock.method(fs, 'linkSync', () => {
    throw Object.assign(new Error('refused'), { code: 'ENOTSUP', syscall: 'link' });
  });
  syncBuiltinESMExports();
  const root = repo();
  try {
    assert.throws(() => writeProfile(root, profile(), yes, deps), /profile\.json: not written: .*hard link.*ENOTSUP/);
  } finally {
    context.mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.deepEqual(readdirSync(join(root, '.outerkit')), []);
});
