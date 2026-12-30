// Tests for the one state folder. Run: node --test plugins/khubaib/lib/
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkSessionId, prune, readJson, repoKey, setAside, STATE_VERSION, StateError, stateDir, writeJsonAtomic } from './state.mjs';
import './test-temp.mjs';

const EMAIL = ['t', 'example.invalid'].join('@');
const tmp = (prefix = 'state-') => realpathSync(mkdtempSync(join(tmpdir(), prefix)));
const MARKER = '.outerkit-state';
const DAY = 86_400_000;

/** Runs fn with HOME pointed at a temp folder, so the default form never touches the real home. */
function withHome(fn) {
  const saved = process.env.HOME;
  const home = tmp('home-');
  process.env.HOME = home;
  try {
    return fn(home);
  } finally {
    process.env.HOME = saved;
  }
}

test('stateDir takes OUTERKIT_STATE_DIR first', () => {
  const dir = join(tmp(), 'mine');
  assert.equal(stateDir({ OUTERKIT_STATE_DIR: dir, XDG_STATE_HOME: tmp() }), dir);
});

test('stateDir takes XDG_STATE_HOME/outerkit second', () => {
  const xdg = tmp();
  assert.equal(stateDir({ XDG_STATE_HOME: xdg }), join(xdg, 'outerkit'));
});

test('stateDir falls back to ~/.local/state/outerkit', () => {
  withHome((home) => assert.equal(stateDir({}), join(home, '.local', 'state', 'outerkit')));
});

test('an empty or relative XDG_STATE_HOME reads as not set', () => {
  withHome((home) => {
    const want = join(home, '.local', 'state', 'outerkit');
    assert.equal(stateDir({ XDG_STATE_HOME: '' }), want);
    assert.equal(stateDir({ XDG_STATE_HOME: 'relative/state' }), want);
  });
});

test('a relative or empty OUTERKIT_STATE_DIR throws', () => {
  assert.throws(() => stateDir({ OUTERKIT_STATE_DIR: 'state' }), /OUTERKIT_STATE_DIR/);
  assert.throws(() => stateDir({ OUTERKIT_STATE_DIR: '' }), /OUTERKIT_STATE_DIR/);
});

test('stateDir refuses / and the home folder', () => {
  assert.throws(() => stateDir({ OUTERKIT_STATE_DIR: '/' }), /refus/);
  assert.throws(() => stateDir({ OUTERKIT_STATE_DIR: homedir() }), /refus/);
  assert.throws(() => stateDir({ OUTERKIT_STATE_DIR: `${homedir()}/` }), /refus/);
});

test('a created folder has mode 0700 and holds the marker', () => {
  const dir = join(tmp(), 'new', 'state');
  stateDir({ OUTERKIT_STATE_DIR: dir });
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  assert.ok(existsSync(join(dir, MARKER)));
});

test('an existing empty folder gets the marker; one with files is left as it is', () => {
  const empty = tmp();
  stateDir({ OUTERKIT_STATE_DIR: empty });
  assert.ok(existsSync(join(empty, MARKER)));
  const used = tmp();
  writeFileSync(join(used, 'other'), 'x');
  stateDir({ OUTERKIT_STATE_DIR: used });
  assert.ok(!existsSync(join(used, MARKER)));
});

test('checkSessionId keeps a safe id and refuses an unexpanded variable', () => {
  assert.equal(checkSessionId('abc-123_DEF'), 'abc-123_DEF');
  assert.throws(() => checkSessionId('${CLAUDE_SESSION_ID}'), /session id/);
  assert.throws(() => checkSessionId(''), /session id/);
  assert.throws(() => checkSessionId('a'.repeat(129)), /session id/);
  assert.throws(() => checkSessionId('../x'), /session id/);
  assert.throws(() => checkSessionId(42), /session id/);
});

test('readJson returns null for a missing file', () => {
  assert.equal(readJson(join(tmp(), 'none.json')), null);
});

test('readJson throws StateError parse for bad JSON, naming the file', () => {
  const file = join(tmp(), 'bad.json');
  writeFileSync(file, '{bad');
  assert.throws(() => readJson(file), (err) => err instanceof StateError && err.reason === 'parse' && err.message.includes('bad.json'));
});

test('readJson throws StateError version for v: 0 or no v', () => {
  const dir = tmp();
  for (const [name, body] of [['zero.json', { v: 0, a: 1 }], ['none.json', { a: 1 }], ['list.json', [1]], ['null.json', null]]) {
    writeFileSync(join(dir, name), JSON.stringify(body));
    assert.throws(() => readJson(join(dir, name)), (err) => err instanceof StateError && err.reason === 'version' && err.message.includes(name));
  }
});

test('readJson throws for a file it cannot read, rather than reading it as missing', { skip: process.getuid?.() === 0 && 'root reads any file' }, () => {
  // A folder without search permission: stat fails with EACCES, which existsSync would read as missing.
  const dir = tmp();
  const file = join(dir, 'locked.json');
  writeFileSync(file, JSON.stringify({ v: 1 }));
  chmodSync(dir, 0o000);
  try {
    assert.throws(() => readJson(file), { code: 'EACCES' });
  } finally {
    chmodSync(dir, 0o700);
  }
});

test('writeJsonAtomic refuses a value that carries its own v', () => {
  assert.throws(() => writeJsonAtomic(join(tmp(), 'x.json'), { v: 9 }), /\bv\b/);
});

test('setAside refuses to overwrite an earlier set-aside file', () => {
  const dir = tmp();
  const file = join(dir, 'mode.json');
  const now = new Date('2026-12-20T10:11:12.000Z');
  writeFileSync(file, 'first');
  setAside(file, now);
  writeFileSync(file, 'second');
  assert.throws(() => setAside(file, now), /exists/);
  assert.ok(existsSync(file));
});

test('setAside answers null for a file that is already gone', () => {
  assert.equal(setAside(join(tmp(), 'mode.json'), new Date()), null);
  const dir = tmp();
  const file = join(dir, 'mode.json');
  const now = new Date('2026-12-20T10:11:12.000Z');
  writeFileSync(file, 'first');
  setAside(file, now);
  assert.equal(setAside(file, now), null);
});

test('setAside throws any other rename error', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'mode.json'), 'x');
  chmodSync(dir, 0o500);
  try {
    assert.throws(() => setAside(join(dir, 'mode.json'), new Date()), { code: 'EACCES' });
  } finally {
    chmodSync(dir, 0o700);
  }
});

test('prune refuses an age that is not a non-negative number', () => {
  for (const days of [-1, Number.NaN, '30']) assert.throws(() => prune(tmp(), days, new Date()), /days/);
});

test('writeJsonAtomic then readJson round-trips without v and leaves no temp file', () => {
  const dir = tmp();
  const file = join(dir, 'sub', 'x.json');
  writeJsonAtomic(file, { mode: 'standard', n: 2 });
  assert.deepEqual(readJson(file), { mode: 'standard', n: 2 });
  assert.equal(STATE_VERSION, 1);
  assert.deepEqual(readdirSync(join(dir, 'sub')), ['x.json']);
});

test('setAside renames the file away and returns the new name', () => {
  const dir = tmp();
  const file = join(dir, 'mode.json');
  writeFileSync(file, '{bad');
  const moved = setAside(file, new Date('2026-12-20T10:11:12.000Z'));
  assert.ok(!existsSync(file));
  assert.ok(existsSync(moved));
  assert.match(moved, /mode\.json\.bad-2026-12-20T10-11-12/);
});

test('prune deletes files past the age and keeps younger ones and the marker', () => {
  const dir = tmp();
  const now = new Date('2026-12-20T00:00:00Z');
  const age = (name, days) => {
    writeFileSync(join(dir, name), 'x');
    const t = new Date(now.getTime() - days * DAY);
    utimesSync(join(dir, name), t, t);
  };
  age('old', 31);
  age('young', 29);
  age(MARKER, 400);
  mkdirSync(join(dir, 'folder'));
  assert.equal(prune(dir, 30, now), 1);
  assert.deepEqual(readdirSync(dir).sort(), [MARKER, 'folder', 'young']);
});

test('prune skips a file that is gone by the time it is read', () => {
  const dir = tmp();
  symlinkSync(join(dir, 'gone'), join(dir, 'a-vanished'));
  writeFileSync(join(dir, 'b-old'), 'x');
  utimesSync(join(dir, 'b-old'), new Date(0), new Date(0));
  assert.equal(prune(dir, 30, new Date()), 1);
  assert.deepEqual(readdirSync(dir), ['a-vanished']);
});

test('prune still throws any other error on a file', () => {
  const dir = tmp();
  symlinkSync(join(dir, 'loop'), join(dir, 'loop'));
  assert.throws(() => prune(dir, 30, new Date()), { code: 'ELOOP' });
});

test('two processes pruning one folder at the same moment both succeed and empty it', async () => {
  const dir = tmp();
  for (let i = 0; i < 3000; i++) {
    writeFileSync(join(dir, `f${i}`), '');
    utimesSync(join(dir, `f${i}`), new Date(0), new Date(0));
  }
  const module = new URL('./state.mjs', import.meta.url).href;
  const start = Date.now() + 500;
  const script = `import { prune } from ${JSON.stringify(module)};
while (Date.now() < ${start});
process.stdout.write(String(prune(${JSON.stringify(dir)}, 30, new Date())));`;
  const results = await Promise.all([0, 1].map(() => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script]);
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, removed: Number(out), err }));
  })));
  assert.deepEqual(results.map(({ status, err }) => ({ status, err })), [{ status: 0, err: '' }, { status: 0, err: '' }]);
  assert.ok(results[0].removed + results[1].removed >= 3000);
  assert.deepEqual(readdirSync(dir), []);
});

test('prune of a missing folder returns 0', () => {
  assert.equal(prune(join(tmp(), 'none'), 30, new Date()), 0);
});

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: EMAIL, GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: EMAIL };
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: GIT_ENV });
  assert.equal(r.status, 0, r.stderr);
};

test('two worktrees of one repo give the same repoKey; another repo differs', () => {
  const root = tmp();
  const main = join(root, 'main');
  mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'commit', '-q', '--allow-empty', '-m', 'first');
  git(main, 'worktree', 'add', '-q', join(root, 'wt'), '-b', 'side');
  const key = repoKey(main);
  assert.match(key, /^[0-9a-f]{16}$/);
  assert.equal(repoKey(join(root, 'wt')), key);
  mkdirSync(join(main, 'deep'));
  assert.equal(repoKey(join(main, 'deep')), key);
  const other = join(root, 'other');
  mkdirSync(other);
  git(other, 'init', '-q');
  assert.notEqual(repoKey(other), key);
});

test('repoKey is null outside a repo and throws for other git failures', () => {
  assert.equal(repoKey(tmp()), null);
  assert.throws(() => repoKey(join(tmp(), 'missing')), /git/);
});

test('an empty or relative HOME throws and makes nothing in the current folder', () => {
  const script = `import { stateDir } from ${JSON.stringify(new URL('./state.mjs', import.meta.url).href)}; stateDir();`;
  const { OUTERKIT_STATE_DIR: _dir, XDG_STATE_HOME: _xdg, ...env } = process.env;
  for (const home of ['', 'relative-home']) {
    const cwd = tmp('cwd-');
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd, encoding: 'utf8', env: { ...env, HOME: home } });
    assert.deepEqual(readdirSync(cwd), [], `HOME=${JSON.stringify(home)} wrote into the current folder`);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /HOME must be an absolute path/);
  }
});
