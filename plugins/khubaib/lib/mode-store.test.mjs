import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, test } from 'node:test';

import { getSession, lastForRepo, setSession } from './mode-store.mjs';

const NOW = new Date();
const DAY = 86_400_000;
const MODULE = new URL('./mode-store.mjs', import.meta.url).href;
const root = realpathSync(mkdtempSync(join(tmpdir(), 'mode-store-')));
after(() => rmSync(root, { recursive: true, force: true }));

const folder = () => mkdtempSync(join(root, 'f-'));
const state = (mode = 'standard', extra = {}) => ({ mode, overrides: {}, setAt: NOW.toISOString(), ...extra });
const sessions = (dir) => join(dir, 'mode', 'sessions');
const repos = (dir) => join(dir, 'mode', 'repos');
const list = (path) => (existsSync(path) ? readdirSync(path) : []);

function git(...args) {
  const run = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t', ...args], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
}

function repo() {
  const dir = folder();
  git('init', '-q', dir);
  return dir;
}

test('no file reads as not set', () => {
  assert.deepEqual(getSession(folder(), 's1', NOW), { state: null });
  assert.equal(lastForRepo(folder(), repo(), NOW).state, null);
});

test('a set mode round-trips, overrides and deadline included', () => {
  const dir = folder();
  const saved = state('yolo', { overrides: { reviews: 2 }, deadlineEnd: '2026-12-31T10:00:00.000Z', planFile: '/plan.md' });
  const file = setSession(dir, 's1', saved, folder(), NOW);
  assert.equal(file, join(sessions(dir), 's1.json'));
  assert.deepEqual(getSession(dir, 's1', NOW), { state: saved });
});

test('a session id that did not expand is refused and nothing is written', () => {
  const dir = folder();
  for (const id of ['${CLAUDE_SESSION_ID}', '', '../x', undefined]) {
    assert.throws(() => setSession(dir, id, state(), folder(), NOW), /session id/);
    assert.throws(() => getSession(dir, id, NOW), /session id/);
  }
  assert.deepEqual(readdirSync(dir), []);
});

test('a state that cannot be used is never written', () => {
  const dir = folder();
  assert.throws(() => setSession(dir, 's1', state('sprint'), repo(), NOW), { name: 'Error', message: /unknown mode "sprint"/ });
  assert.deepEqual(readdirSync(dir), []);
});

const UNUSABLE = {
  'text that does not parse': '{',
  'another version': '{"v":0,"mode":"poc"}',
  'an array': '[]',
  'no mode': '{"v":1}',
  'an unknown mode': '{"v":1,"mode":"sprint"}',
  'an unknown knob': '{"v":1,"mode":"poc","overrides":{"builder":"strong"}}',
  'a bad value': '{"v":1,"mode":"poc","overrides":{"tests":"lots"}}',
};

test('a saved mode that cannot be used is set aside and reads as not set', () => {
  for (const [name, text] of Object.entries(UNUSABLE)) {
    const dir = folder();
    mkdirSync(sessions(dir), { recursive: true });
    writeFileSync(join(sessions(dir), 's1.json'), text);
    const answer = getSession(dir, 's1', NOW);
    assert.equal(answer.state, null, name);
    const [kept, ...others] = readdirSync(sessions(dir));
    assert.deepEqual(others, [], name);
    assert.match(kept, /^s1\.json\.bad-/, name);
    assert.ok(answer.reason.includes(kept), `${name}: ${answer.reason}`);
    assert.equal(readFileSync(join(sessions(dir), kept), 'utf8'), text, name);
    assert.deepEqual(getSession(dir, 's1', NOW), { state: null }, name);
  }
});

test('a file that cannot be read reads as not set, is kept aside and gives the reason', () => {
  const dir = folder();
  mkdirSync(join(sessions(dir), 's1.json'), { recursive: true });
  const found = getSession(dir, 's1', NOW);
  assert.equal(found.state, null);
  assert.equal(found.code, 'unreadable');
  assert.match(found.reason, /EISDIR.*kept as s1\.json\.bad-/);
  assert.match(readdirSync(sessions(dir)).join(), /^s1\.json\.bad-/);
});

test('an unusable repo file is set aside and reads as none', () => {
  const dir = folder();
  const here = repo();
  setSession(dir, 's1', state(), here, NOW);
  const [name] = readdirSync(repos(dir));
  writeFileSync(join(repos(dir), name), '{');
  assert.equal(lastForRepo(dir, here, NOW).state, null);
  assert.match(readdirSync(repos(dir)).join(), new RegExp(`^${name}\\.bad-`));
});

test('setting a mode prunes session files older than 30 days and keeps newer ones', () => {
  const dir = folder();
  mkdirSync(sessions(dir), { recursive: true });
  for (const [name, days] of [['old', 31], ['new', 29]]) {
    const file = join(sessions(dir), `${name}.json`);
    writeFileSync(file, '{"v":1,"mode":"poc"}');
    const at = new Date(NOW.getTime() - days * DAY);
    utimesSync(file, at, at);
  }
  setSession(dir, 's1', state(), folder(), NOW);
  assert.deepEqual(readdirSync(sessions(dir)).sort(), ['new.json', 's1.json']);
});

test('a file that another session removes during the prune does not fail the set', () => {
  const dir = folder();
  mkdirSync(sessions(dir), { recursive: true });
  symlinkSync(join(dir, 'gone'), join(sessions(dir), 'vanished.json.tmp'));
  setSession(dir, 's1', state('poc'), folder(), NOW);
  assert.equal(getSession(dir, 's1', NOW).state.mode, 'poc');
});

test('two worktrees of one repository share the last mode; another repository does not', () => {
  const dir = folder();
  const main = repo();
  git('-C', main, 'commit', '-q', '--allow-empty', '-m', 'start');
  const tree = join(folder(), 'tree');
  git('-C', main, 'worktree', 'add', '-q', tree);
  setSession(dir, 's1', state('critical'), tree, NOW);
  assert.equal(lastForRepo(dir, main, NOW).state.mode, 'critical');
  assert.equal(lastForRepo(dir, repo(), NOW).state, null);
});

test('outside a repository there is no last mode and setting still works', () => {
  const dir = folder();
  const here = folder();
  setSession(dir, 's1', state(), here, NOW);
  assert.equal(lastForRepo(dir, here, NOW).state, null);
  assert.deepEqual(list(repos(dir)), []);
  assert.equal(getSession(dir, 's1', NOW).state.mode, 'standard');
});

test('two sessions in one repository keep their own mode and the last one wins', () => {
  const dir = folder();
  const here = repo();
  setSession(dir, 'a', state('poc'), here, NOW);
  setSession(dir, 'b', state('yolo'), here, NOW);
  assert.equal(getSession(dir, 'a', NOW).state.mode, 'poc');
  assert.equal(getSession(dir, 'b', NOW).state.mode, 'yolo');
  assert.equal(lastForRepo(dir, here, NOW).state.mode, 'yolo');
  setSession(dir, 'a', state('critical'), here, NOW);
  assert.equal(lastForRepo(dir, here, NOW).state.mode, 'critical');
});

test('two sessions setting a mode at the same moment both succeed', async () => {
  const dir = folder();
  const here = repo();
  const start = Date.now() + 500;
  const results = await Promise.all(['poc', 'yolo'].map((mode) => new Promise((resolve, reject) => {
    const script = `import { setSession } from ${JSON.stringify(MODULE)};
while (Date.now() < ${start});
for (let i = 0; i < 150; i++) setSession(${JSON.stringify(dir)}, ${JSON.stringify(`${mode}-`)} + (i % 5), ${JSON.stringify(state(mode))}, ${JSON.stringify(here)}, new Date());`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stderr }));
  })));
  assert.deepEqual(results, [{ status: 0, stderr: '' }, { status: 0, stderr: '' }]);
  for (const mode of ['poc', 'yolo']) assert.equal(getSession(dir, `${mode}-4`, NOW).state.mode, mode);
  assert.ok(['poc', 'yolo'].includes(lastForRepo(dir, here, NOW).state.mode));
  assert.equal(list(sessions(dir)).length, 10);
  assert.equal(list(repos(dir)).length, 1, basename(here));
});

test('a set that cannot save says so and saves nothing', () => {
  const blocked = {
    'a folder where the repo file goes': (dir, here) => {
      setSession(dir, 'other', state(), here, NOW);
      const file = join(repos(dir), readdirSync(repos(dir))[0]);
      rmSync(file);
      mkdirSync(join(file, 'inside'), { recursive: true });
    },
    'a link loop among the sessions': (dir) => {
      mkdirSync(sessions(dir), { recursive: true });
      symlinkSync('loop', join(sessions(dir), 'loop'));
    },
    'a folder where the session file goes, outside a repository': (dir) => mkdirSync(join(sessions(dir), 's1.json', 'inside'), { recursive: true }),
  };
  for (const [name, block] of Object.entries(blocked)) {
    const dir = folder();
    const here = name.includes('outside') ? folder() : repo();
    block(dir, here);
    assert.throws(() => setSession(dir, 's1', state('poc'), here, NOW), { name: 'Error', message: /^nothing was saved: E[A-Z]+: .+mode/ }, name);
    assert.equal(list(sessions(dir)).includes('s1.json') && !name.includes('session file'), false, name);
  }
});

test('an error that is not from the file system is not reworded', () => {
  const overrides = Object.defineProperty({}, 'toJSON', { value: () => { throw new Error('broken value'); } });
  assert.throws(() => setSession(folder(), 's1', state('poc', { overrides }), folder(), NOW), { name: 'Error', message: 'broken value' });
});

test('a session file that cannot be written says the repository already remembers the mode', () => {
  const dir = folder();
  const here = repo();
  mkdirSync(join(sessions(dir), 's1.json', 'inside'), { recursive: true });
  assert.throws(() => setSession(dir, 's1', state('poc'), here, NOW), { message: /^saved as the last mode used in this repository, but not for this session: E[A-Z]+: .+s1\.json/ });
  assert.equal(lastForRepo(dir, here, NOW).state.mode, 'poc');
});

test('sessions that read one damaged file at the same moment all read it as not set', async () => {
  const dir = folder();
  const rounds = Array.from({ length: 100 }, () => folder());
  for (const round of rounds) {
    mkdirSync(sessions(round), { recursive: true });
    writeFileSync(join(sessions(round), 's1.json'), '{');
  }
  const start = Date.now() + 1000;
  const script = `import { getSession } from ${JSON.stringify(MODULE)};
for (const [i, round] of ${JSON.stringify(rounds)}.entries()) {
  while (Date.now() < ${start} + i * 5);
  const { state } = getSession(round, 's1', new Date());
  if (state !== null) throw new Error('read a state');
}`;
  const results = await Promise.all([1, 2, 3, 4].map(() => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stderr }));
  })));
  assert.deepEqual(results, Array(4).fill({ status: 0, stderr: '' }));
  for (const round of rounds) assert.equal(list(sessions(round)).filter((name) => name.startsWith('s1.json.bad-')).length, 1);
});
