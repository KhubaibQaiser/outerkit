import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import './test-temp.mjs';

const script = fileURLToPath(new URL('./t3-install.mjs', import.meta.url));

const fakeT3 = `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const state = JSON.parse(readFileSync(process.env.FAKE_T3, 'utf8'));
const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
if (state.fail) { console.error(state.fail); process.exit(1); }
if (state.output !== undefined) { process.stdout.write(state.output); process.exit(0); }
const runs = state.runs;
const from = value('--before') ? runs.findIndex((run) => run.runId === value('--before')) + 1 : 0;
process.stdout.write(JSON.stringify(runs.slice(from, from + Number(value('--limit')))));
`;

const brokenRename = `const fs = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const real = fs.renameSync;
let calls = 0;
fs.renameSync = (from, to) => {
  calls += 1;
  const at = Number(process.env.BREAK_AT);
  if (process.env.BREAK === 'kill' && calls === at) process.kill(process.pid, 'SIGKILL');
  if (process.env.BREAK === 'once' && calls === at) throw new Error('disk full');
  if (process.env.BREAK === 'for-good' && calls >= at) throw new Error('disk gone');
  return real(from, to);
};
syncBuiltinESMExports();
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
    write(join(repo, 'workflows/outerkit-allow.ts'), `allow ${name}`);
    write(join(repo, 'workflows/outerkit-flow/machine.ts'), `helper ${name}`);
    write(join(repo, 'workflows/outerkit-flow/roles.json'), roles);
  };
  const t3 = (value) => writeFileSync(state, JSON.stringify({ runs: [run('completed', 'release')], ...value }));
  release('one');
  t3({});
  const preload = join(root, 'broken-rename.cjs');
  write(preload, brokenRename);
  const install = (env = {}, args = []) =>
    spawnSync(process.execPath, [...(env.BREAK ? ['--require', preload] : []), copy, ...args], {
      encoding: 'utf8',
      env: { PATH: `${bin}:${dirname(process.execPath)}`, HOME: root, T3CODE_HOME: home, FAKE_T3: state, ...env },
    });
  const installed = () =>
    ['outerkit-flow.ts', 'outerkit-setup.ts', 'outerkit-allow.ts', 'outerkit-flow/machine.ts', 'outerkit-flow/roles.json'].map((file) =>
      readFileSync(join(target, file), 'utf8'),
    );
  return { root, repo, home, bin, target, release, t3, install, installed };
}

const succeeds = (result) => assert.equal(result.status, 0, result.stderr);
const stops = (result, reason) => {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, reason);
};
const ONE = ['flow one', 'setup one', 'allow one', 'helper one', 'roles-1'];
const TWO = ['flow two', 'setup two', 'allow two', 'helper two', 'roles-1'];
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
  assert.deepEqual(readdirSync(m.target).sort(), ['.outerkit-installed.json', 'outerkit-allow.ts', 'outerkit-flow', 'outerkit-flow.ts', 'outerkit-setup.ts']);
});

for (const status of ['running', 'waiting', 'paused']) {
  for (const workflow of ['outerkit-flow', 'outerkit-setup', 'outerkit-allow']) {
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

for (const [name, status] of [['with a status it does not know', 'queued'], ['that moved on since it was first seen', 'running']]) {
  test(`replaces nothing for a run ${name}`, () => {
    const m = machine();
    m.t3({ runs: [run(status)] });
    stops(m.install(), new RegExp(`outerkit-flow-${status}`));
    assert.equal(existsSync(join(m.target, 'outerkit-flow.ts')), false);
  });
}

test('ended runs and other workflows do not hold the install back', () => {
  const m = machine();
  m.t3({ runs: [run('completed'), run('cancelled'), run('stopped'), run('skipped'), run('running', 'release')] });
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
  ['a run has no status', { output: '[{"runId":"r1","workflow":"outerkit-flow"}]' }, /Can't tell/],
  ['a page repeats', { output: '[{"runId":"r1","workflow":"release","status":"completed"}]' }, /Can't tell/],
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

test('stops when the t3 command is missing, and says what to do', () => {
  const m = machine();
  const result = m.install({ PATH: dirname(m.bin) });
  stops(result, /Can't tell/);
  assert.match(result.stderr, /Install it, or add it to PATH/);
  assert.equal(existsSync(join(m.target, 'outerkit-flow.ts')), false);
});

test('expands ~ in T3CODE_HOME, as T3 Code does', () => {
  const m = machine();
  succeeds(m.install({ T3CODE_HOME: '~/custom' }));
  assert.equal(readFileSync(join(m.root, 'custom/workflows/outerkit-flow.ts'), 'utf8'), 'flow one');
});

test('says what failed, without a stack, when it may not write', () => {
  const m = machine();
  mkdirSync(m.home);
  chmodSync(m.home, 0o500);
  const result = m.install();
  stops(result, /EACCES[\s\S]*run this again/);
  assert.doesNotMatch(result.stderr, /^\s+at /m);
});

test('stops over a roles.json it cannot read', () => {
  const m = machine();
  succeeds(m.install());
  writeFileSync(join(m.target, 'outerkit-flow/roles.json'), 'mine');
  chmodSync(join(m.target, 'outerkit-flow/roles.json'), 0o000);
  m.release('two');
  stops(m.install(), /EACCES/);
  assert.equal(readFileSync(join(m.target, 'outerkit-flow.ts'), 'utf8'), 'flow one');
});

test('stops over files of your own in outerkit-flow and names them', () => {
  const m = machine();
  succeeds(m.install());
  write(join(m.target, 'outerkit-flow/my-notes.md'), 'notes');
  write(join(m.target, 'outerkit-flow/old/roles.json.bak'), 'backup');
  m.release('two');
  const result = m.install();
  stops(result, /my-notes\.md/);
  assert.match(result.stderr, /roles\.json\.bak/);
  assert.deepEqual(m.installed(), ONE);
  assert.equal(readFileSync(join(m.target, 'outerkit-flow/my-notes.md'), 'utf8'), 'notes');
});

test('removes a file that an earlier version installed and this one does not have', () => {
  const m = machine();
  write(join(m.repo, 'workflows/outerkit-flow/gone.ts'), 'gone');
  succeeds(m.install());
  rmSync(join(m.repo, 'workflows/outerkit-flow/gone.ts'));
  write(join(m.target, 'outerkit-flow/.DS_Store'), 'finder');
  succeeds(m.install());
  assert.equal(existsSync(join(m.target, 'outerkit-flow/gone.ts')), false);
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
    assert.equal(m.installed()[4], 'mine');
  }
});

test('replaces an untouched roles.json when outerkit ships a new one', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two', 'roles-2');
  succeeds(m.install());
  assert.equal(m.installed()[4], 'roles-2');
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

for (const at of [2, 4, 6, 8, 10]) {
  test(`a swap that fails at rename ${at} puts every old file back`, () => {
    const m = machine();
    succeeds(m.install());
    m.release('two');
    stops(m.install({ BREAK: 'once', BREAK_AT: String(at) }), /old files are back[\s\S]*disk full/);
    assert.deepEqual(m.installed(), ONE);
    assert.equal(existsSync(join(m.target, '.outerkit-install')), false);
  });

  test(`a run killed at rename ${at} is put right by the next one`, () => {
    const m = machine();
    succeeds(m.install());
    writeFileSync(join(m.target, 'outerkit-flow/roles.json'), 'mine');
    m.release('two');
    assert.equal(m.install({ BREAK: 'kill', BREAK_AT: String(at) }).signal, 'SIGKILL');
    const result = m.install();
    succeeds(result);
    assert.deepEqual(m.installed(), ['flow two', 'setup two', 'allow two', 'helper two', 'mine']);
    assert.equal(existsSync(join(m.target, '.outerkit-install')), false);
  });
}

test('keeps the old files when they cannot be put back, and the next run restores them', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two');
  const work = join(m.target, '.outerkit-install');
  stops(m.install({ BREAK: 'for-good', BREAK_AT: '4' }), /could not be put back[\s\S]*Run this again/);
  assert.equal(existsSync(join(work, 'old')), true);
  m.t3({ runs: [run('waiting')] });
  stops(m.install(), /outerkit-flow-waiting/);
  assert.equal(existsSync(join(work, 'old')), true);
  m.t3({});
  succeeds(m.install());
  assert.deepEqual(m.installed(), TWO);
});

test('clears what a run killed before it replaced anything left behind', () => {
  const m = machine();
  write(join(m.target, '.outerkit-install/new/outerkit-flow.ts'), 'half');
  succeeds(m.install());
  assert.deepEqual(m.installed(), ONE);
});

test('does not touch an install that is still running', () => {
  const m = machine();
  write(join(m.target, '.outerkit-install/pid'), String(process.pid));
  stops(m.install(), /is running/);
  assert.equal(existsSync(join(m.target, '.outerkit-install/pid')), true);
});

const QUIET =
  'T3 Code lists no workflow runs. That can also mean that its workflow part did not start. Look under Open workflows in T3 Code. If nothing is open there, run the command again with --no-open-runs.';

test('a first install does not ask about an empty run list', () => {
  const m = machine();
  m.t3({ runs: [] });
  succeeds(m.install());
});

for (const file of ['outerkit-flow.ts', 'outerkit-setup.ts', 'outerkit-allow.ts']) {
  test(`asks you to look when ${file} is installed and no run is listed`, () => {
    const m = machine();
    write(join(m.target, file), 'by hand');
    m.t3({ runs: [] });
    const result = m.install();
    stops(result, /lists no workflow runs/);
    assert.equal(result.stderr.trim(), QUIET);
    assert.deepEqual(readdirSync(m.target), [file]);
  });
}

test('goes on over an empty run list with --no-open-runs', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two');
  m.t3({ runs: [] });
  succeeds(m.install({}, ['--no-open-runs']));
  assert.deepEqual(m.installed(), TWO);
});

test('--no-open-runs does not get past a run that is listed as open', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two');
  m.t3({ runs: [run('waiting')] });
  stops(m.install({}, ['--no-open-runs']), /outerkit-flow-waiting/);
  assert.deepEqual(m.installed(), ONE);
});

test('asks you to look before it restores an interrupted install over an empty run list', () => {
  const m = machine();
  succeeds(m.install());
  m.release('two');
  assert.equal(m.install({ BREAK: 'kill', BREAK_AT: '4' }).signal, 'SIGKILL');
  m.t3({ runs: [] });
  stops(m.install(), /lists no workflow runs/);
  assert.equal(existsSync(join(m.target, '.outerkit-install/old/outerkit-flow')), true);
  succeeds(m.install({}, ['--no-open-runs']));
  assert.deepEqual(m.installed(), TWO);
});

test('stops on an argument it does not know', () => {
  const m = machine();
  stops(m.install({}, ['--no-open-run']), /--no-open-run\b/);
  assert.equal(existsSync(m.target), false);
});

for (const record of ['{}', 'null', '{"files":1}', '{"files":[1],"roles":"x"}', '{"files":[],"roles":2}', 'not json']) {
  test(`calls the record ${record} damaged`, () => {
    const m = machine();
    succeeds(m.install());
    writeFileSync(join(m.target, '.outerkit-installed.json'), record);
    m.release('two');
    const result = m.install();
    stops(result, /\.outerkit-installed\.json is damaged[\s\S]*Delete it/);
    assert.doesNotMatch(result.stderr, /^\s+at /m);
    assert.deepEqual(m.installed(), ONE);
  });
}
