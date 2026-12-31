import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import './test-temp.mjs';
import { swap } from './t3-install.mjs';

const script = fileURLToPath(new URL('./t3-install.mjs', import.meta.url));

const fakeT3 = `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const state = JSON.parse(readFileSync(process.env.FAKE_T3, 'utf8'));
const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
if (state.fail) { console.error(state.fail); process.exit(1); }
if (state.output !== undefined) { process.stdout.write(state.output); process.exit(0); }
const runs = state.runs.filter((run) => run.status === value('--status'));
const from = value('--before') ? runs.findIndex((run) => run.runId === value('--before')) + 1 : 0;
process.stdout.write(JSON.stringify(runs.slice(from, from + Number(value('--limit')))));
`;

const write = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

function machine() {
  const root = mkdtempSync(join(tmpdir(), 'install-'));
  const repo = join(root, 'repo');
  const home = join(root, 't3-home');
  const bin = join(root, 'bin');
  const target = join(home, 'workflows');
  const state = join(root, 'state.json');
  const copy = join(repo, 'plugins/khubaib/lib/t3-install.mjs');
  mkdirSync(dirname(copy), { recursive: true });
  copyFileSync(script, copy);
  copyFileSync(join(dirname(script), 'host.mjs'), join(dirname(copy), 'host.mjs'));
  write(join(bin, 't3'), fakeT3);
  chmodSync(join(bin, 't3'), 0o755);
  const release = (name, roles = 'roles-1') => {
    write(join(repo, 'workflows/outerkit-flow.ts'), `flow ${name}`);
    write(join(repo, 'workflows/outerkit-setup.ts'), `setup ${name}`);
    write(join(repo, 'workflows/outerkit-flow/machine.ts'), `helper ${name}`);
    write(join(repo, 'workflows/outerkit-flow/roles.json'), roles);
  };
  const t3 = (value) => writeFileSync(state, JSON.stringify({ runs: [], ...value }));
  release('one');
  t3({});
  const install = (env = {}) =>
    spawnSync(process.execPath, [copy], {
      encoding: 'utf8',
      env: { PATH: `${bin}:${dirname(process.execPath)}`, HOME: root, T3CODE_HOME: home, FAKE_T3: state, ...env },
    });
  const installed = () =>
    ['outerkit-flow.ts', 'outerkit-setup.ts', 'outerkit-flow/machine.ts', 'outerkit-flow/roles.json'].map((file) =>
      readFileSync(join(target, file), 'utf8'),
    );
  return { root, repo, bin, target, release, t3, install, installed };
}

const succeeds = (result) => assert.equal(result.status, 0, result.stderr);
const stops = (result, reason) => {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, reason);
};
const ONE = ['flow one', 'setup one', 'helper one', 'roles-1'];
const TWO = ['flow two', 'setup two', 'helper two', 'roles-1'];
const run = (status, workflow = 'outerkit-flow', runId = `${workflow}-${status}`) => ({ runId, status, workflow, title: 'Save cities' });

test('installs copies, says no restart is needed, and replaces them on the next run', () => {
  const m = machine();
  const first = m.install();
  succeeds(first);
  assert.match(first.stdout, /No restart is needed/);
  assert.deepEqual(m.installed(), ONE);
  m.release('two');
  succeeds(m.install());
  assert.deepEqual(m.installed(), TWO);
  assert.deepEqual(readdirSync(m.target).sort(), ['.outerkit-roles.json', 'outerkit-flow', 'outerkit-flow.ts', 'outerkit-setup.ts']);
});

for (const status of ['running', 'waiting', 'paused']) {
  for (const workflow of ['outerkit-flow', 'outerkit-setup']) {
    test(`replaces nothing while a ${workflow} run is ${status}, and names it`, () => {
      const m = machine();
      succeeds(m.install());
      m.release('two');
      m.t3({ runs: [run(status, workflow)] });
      const result = m.install();
      stops(result, new RegExp(`${workflow}-${status}`));
      assert.match(result.stderr, new RegExp(`t3 workflow cancel ${workflow}-${status}`));
      assert.deepEqual(m.installed(), ONE);
      assert.equal(existsSync(join(m.target, '.outerkit-install')), false);
    });
  }
}

test('ended runs and other workflows do not hold the install back', () => {
  const m = machine();
  m.t3({ runs: [run('completed'), run('cancelled'), run('stopped'), run('running', 'release')] });
  succeeds(m.install());
});

test('looks past the first page of runs', () => {
  const m = machine();
  const others = Array.from({ length: 500 }, (_, at) => run('waiting', 'release', `release-${at}`));
  m.t3({ runs: [...others, run('waiting')] });
  stops(m.install(), /outerkit-flow-waiting/);
});

for (const [name, state, reason] of [
  ['the server does not answer', { fail: 'The T3 Code server is not running.' }, /server is not running/],
  ['the output is not JSON', { output: 'r1  waiting  outerkit-flow' }, /Can't tell/],
  ['the output is not a list of runs', { output: '{"runs":[]}' }, /Can't tell/],
  ['a run lacks its fields', { output: '[{"id":"r1"}]' }, /Can't tell/],
]) {
  test(`replaces nothing when ${name}`, () => {
    const m = machine();
    succeeds(m.install());
    m.release('two');
    m.t3(state);
    stops(m.install(), reason);
    assert.deepEqual(m.installed(), ONE);
  });
}

test('stops when the t3 command is missing', () => {
  const m = machine();
  stops(m.install({ PATH: dirname(m.bin) }), /Can't tell/);
  assert.equal(existsSync(join(m.target, 'outerkit-flow.ts')), false);
});

test('stops when T3CODE_WORKFLOWS points the server elsewhere', () => {
  const m = machine();
  stops(m.install({ T3CODE_WORKFLOWS: join(m.root, 'elsewhere') }), /T3CODE_WORKFLOWS/);
  assert.equal(existsSync(m.target), false);
});

test('keeps an edited roles.json while outerkit ships the same one, however often it runs', () => {
  const m = machine();
  succeeds(m.install());
  writeFileSync(join(m.target, 'outerkit-flow/roles.json'), 'mine');
  for (const name of ['two', 'one']) {
    m.release(name);
    const result = m.install();
    succeeds(result);
    assert.match(result.stdout, /Kept your/);
    assert.equal(m.installed()[3], 'mine');
  }
});

test('replaces an untouched roles.json when outerkit ships a new one', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two', 'roles-2');
  succeeds(m.install());
  assert.equal(m.installed()[3], 'roles-2');
});

for (const [name, first] of [['edited after an install', true], ['copied there by hand', false]]) {
  test(`stops over a roles.json that was ${name} when the shipped one differs`, () => {
    const m = machine();
    if (first) succeeds(m.install());
    write(join(m.target, 'outerkit-flow/roles.json'), 'mine');
    m.release('two', 'roles-2');
    stops(m.install(), /Nothing was replaced/);
    assert.equal(readFileSync(join(m.target, 'outerkit-flow/roles.json'), 'utf8'), 'mine');
    assert.equal(existsSync(join(m.target, '.outerkit-install')), false);
  });
}

test('a copy that fails while staging leaves the old files', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two');
  chmodSync(join(m.repo, 'workflows/outerkit-setup.ts'), 0o000);
  stops(m.install(), /outerkit-setup\.ts/);
  assert.deepEqual(m.installed(), ONE);
  assert.equal(existsSync(join(m.target, '.outerkit-install')), false);
});

test('a swap that fails half way puts every old file back', () => {
  const m = machine();
  succeeds(m.install());
  const work = join(m.target, '.outerkit-install');
  for (const file of ['outerkit-flow.ts', 'outerkit-setup.ts', 'outerkit-flow/machine.ts', '.outerkit-roles.json']) write(join(work, 'new', file), 'new');
  mkdirSync(join(work, 'old'));
  let calls = 0;
  const failing = (from, to) => {
    calls += 1;
    if (calls === 4) throw new Error('disk full');
    renameSync(from, to);
  };
  assert.throws(() => swap(work, m.target, failing), /old files are back.*disk full/);
  assert.deepEqual(m.installed(), ONE);
});

test('keeps the old files and says where when they cannot be put back', () => {
  const m = machine();
  succeeds(m.install());
  const work = join(m.target, '.outerkit-install');
  write(join(work, 'new/outerkit-flow/machine.ts'), 'new');
  mkdirSync(join(work, 'old'));
  let calls = 0;
  const failing = (from, to) => {
    calls += 1;
    if (calls > 1) throw new Error('disk gone');
    renameSync(from, to);
  };
  assert.throws(() => swap(work, m.target, failing), (error) => error.keepWork && error.message.includes(join(work, 'old')));
});

test('does not start over an install that was interrupted', () => {
  const m = machine();
  write(join(m.target, '.outerkit-install/old/outerkit-flow.ts'), 'flow zero');
  stops(m.install(), /interrupted/);
  assert.equal(readFileSync(join(m.target, '.outerkit-install/old/outerkit-flow.ts'), 'utf8'), 'flow zero');
});
