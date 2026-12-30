import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GIT_TIMEOUT_MS } from './workflow-ask.mjs';
import './test-temp.mjs';

const EMAIL = ['fixture', 'example.invalid'].join('@');
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const HOOK = fileURLToPath(new URL('./workflow-ask.mjs', import.meta.url));
const REPLY_HOOKS = new URL('../skills/adhd-replies/scripts/', import.meta.url);
const run = (script, input) => spawnSync(process.execPath, [script, '--tool', 'claude'], { input: JSON.stringify(input), encoding: 'utf8' });

function git(cwd, ...args) {
  const env = { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined };
  const r = spawnSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', `user.email=${EMAIL}`, ...args], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
}

const markerOf = (root) => join(root, '.git/outerkit-work.json');
const MARKER = { planFolder: 'docs/plans/2026-01-01-x', role: 'builder' };

function worktree(marker) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-')));
  git(root, 'init', '--quiet');
  mkdirSync(join(root, 'docs/plans/2026-01-01-x'), { recursive: true });
  mkdirSync(join(root, 'src'));
  if (marker === undefined) return root;
  writeFileSync(markerOf(root), typeof marker === 'string' ? marker : JSON.stringify({ ...MARKER, checkout: root, ...marker }));
  return root;
}
const prompt = (cwd, event = 'UserPromptSubmit') => ({ hook_event_name: event, cwd, prompt: 'Fixture prompt' });

for (const event of ['UserPromptSubmit', 'SubagentStart']) {
  test(`with a marker, ${event} tells the agent to return questions as data`, () => {
    const root = worktree({});
    const r = run(HOOK, prompt(root, event));
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, event);
    assert.match(out.additionalContext, /`questions`/);
    assert.match(out.additionalContext, /AskUserQuestion/);
    assert.match(out.additionalContext, /builder/);
    assert.ok(out.additionalContext.includes(join(root, 'docs/plans/2026-01-01-x')), 'the plan folder is a full path');
  });
}

test('the marker is found from a folder inside the worktree', () => {
  const r = run(HOOK, prompt(join(worktree({}), 'src')));
  assert.match(r.stdout, /`questions`/);
});

test('a linked worktree has its own marker, and the main checkout does not see it', () => {
  const main = worktree();
  git(main, 'commit', '--quiet', '--allow-empty', '-m', 'Fixture');
  const linked = join(realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-linked-'))), 'tree');
  git(main, 'worktree', 'add', '--quiet', linked);
  mkdirSync(join(linked, 'plan'));
  writeFileSync(join(main, '.git/worktrees/tree/outerkit-work.json'), JSON.stringify({ planFolder: 'plan', role: 'builder', checkout: main }));
  const r = run(HOOK, prompt(linked));
  assert.ok(r.stdout.includes(join(linked, 'plan')), r.stderr);
  assert.deepEqual([run(HOOK, prompt(main)).status, run(HOOK, prompt(main)).stdout], [0, '']);
});

test('the marker is found when the git folder is kept elsewhere', () => {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-'))), 'tree');
  const gitFolder = join(realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-git-'))), 'folder');
  mkdirSync(join(root, 'plan'), { recursive: true });
  git(root, 'init', '--quiet', `--separate-git-dir=${gitFolder}`);
  writeFileSync(join(gitFolder, 'outerkit-work.json'), JSON.stringify({ planFolder: 'plan', role: 'builder', checkout: root }));
  assert.match(run(HOOK, prompt(root)).stdout, /`questions`/);
});

const amongTheFiles = [
  ['untracked', () => {}],
  ['tracked', (root, name) => git(root, 'add', '--force', name)],
  ['excluded', (root, name) => writeFileSync(join(root, '.git/info/exclude'), `${name}\n`)],
];
function withFile(name, prepare) {
  const root = worktree();
  mkdirSync(join(root, '.git/info'), { recursive: true });
  writeFileSync(join(root, name), JSON.stringify({ ...MARKER, checkout: root }));
  prepare(root, name);
  return root;
}
for (const name of ['.outerkit-work.json', 'outerkit-work.json']) {
  for (const [state, prepare] of amongTheFiles) {
    test(`${name} among the project's files is not a marker when it is ${state}`, () => {
      const r = run(HOOK, prompt(withFile(name, prepare)));
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
    });
  }
}

const inOther = (path) => join(worktree(), path);
for (const name of ['GIT_DIR', 'GIT_COMMON_DIR']) {
  test(`${name} in the environment does not bring in another repository's marker`, () => {
    const env = { ...process.env, [name]: join(worktree({}), '.git') };
    const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(worktree())), encoding: 'utf8', env });
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
  });
}

for (const [name, value] of [['GIT_DIR', () => inOther('missing')], ['GIT_WORK_TREE', () => worktree()], ['GIT_COMMON_DIR', () => inOther('.git')]]) {
  test(`${name} in the environment does not hide the workflow's marker`, () => {
    const env = { ...process.env, [name]: value() };
    const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(worktree({}))), encoding: 'utf8', env });
    assert.match(r.stdout, /`questions`/, r.stderr);
  });
}

test('a git call that uses its whole time limit fits in every hook that reads the marker', () => {
  const { hooks } = JSON.parse(readFileSync(new URL('../hooks/hooks.json', import.meta.url), 'utf8'));
  const readers = Object.values(hooks).flat().flatMap((entry) => entry.hooks).filter(({ command }) => /workflow-ask|ask-via-tool|ask-evidence/.test(command));
  assert.ok(readers.length >= 3);
  for (const { command, timeout } of readers) assert.ok(GIT_TIMEOUT_MS <= timeout * 1000 - 3000, command);
  assert.ok(GIT_TIMEOUT_MS >= 2000);
});

test('a git that does not answer in time fails with a message that names the folder', () => {
  const root = worktree({});
  const bin = mkdtempSync(join(tmpdir(), 'workflow-ask-bin-'));
  writeFileSync(join(bin, 'git'), '#!/bin/sh\nexec sleep 30\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(root)), encoding: 'utf8', env, timeout: 9000 });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`marker for ${root}`), r.stderr);
});

test('a machine without git fails with a message that names the folder', () => {
  const root = worktree({});
  const env = { ...process.env, PATH: mkdtempSync(join(tmpdir(), 'workflow-ask-bin-')) };
  const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(root)), encoding: 'utf8', env });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`marker for ${root}`), r.stderr);
});

test('a repository git cannot read fails with a message that names the folder', () => {
  for (const root of [worktree({}), worktree()]) {
    rmSync(join(root, '.git/HEAD'));
    const r = run(HOOK, prompt(root));
    assert.deepEqual([r.status, r.stdout], [1, '']);
    assert.ok(r.stderr.includes(`marker for ${root}`), r.stderr);
  }
});

test('a marker in a repository git does not trust is not read, and the message says why', () => {
  const root = worktree({});
  const env = { ...process.env, GIT_TEST_ASSUME_DIFFERENT_OWNER: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(root)), encoding: 'utf8', env });
  assert.deepEqual([r.status, r.stdout], [1, '']);
  assert.match(r.stderr, /dubious ownership/);
});

test('a damaged repository inside a marked one does not get the outer marker, a colon in the path included', () => {
  for (const name of ['inner', 'in:ner/deep']) {
    const inner = join(worktree({}), name);
    mkdirSync(join(inner, '.git'), { recursive: true });
    const r = run(HOOK, prompt(inner));
    assert.deepEqual([r.status, r.stdout], [1, ''], name);
    assert.ok(r.stderr.includes(`marker for ${inner}`), r.stderr);
  }
});

test('a folder whose .git is damaged is not read as a bare repository', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-')));
  git(root, 'init', '--quiet', '--bare');
  mkdirSync(join(root, '.git'));
  mkdirSync(join(root, MARKER.planFolder), { recursive: true });
  writeFileSync(join(root, 'outerkit-work.json'), JSON.stringify({ ...MARKER, checkout: root }));
  const r = run(HOOK, prompt(root));
  assert.deepEqual([r.status, r.stdout], [1, '']);
  assert.ok(r.stderr.includes(`marker for ${root}`), r.stderr);
});

test("the marker is found when the git folder's path has line breaks and reads like git's own answer", () => {
  const root = worktree();
  const gitFolder = join(realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-git-'))), 'a\ntrue\nb');
  git(root, 'init', '--quiet', '--separate-git-dir', gitFolder);
  writeFileSync(join(gitFolder, 'outerkit-work.json'), JSON.stringify({ ...MARKER, checkout: root }));
  assert.match(run(HOOK, prompt(root)).stdout, /`questions`/);
});

test('outside a repository the hook does nothing and does not need git', () => {
  const env = { ...process.env, PATH: mkdtempSync(join(tmpdir(), 'workflow-ask-bin-')) };
  const input = JSON.stringify(prompt(mkdtempSync(join(tmpdir(), 'workflow-ask-plain-'))));
  const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input, encoding: 'utf8', env });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
});

test('the marker is found through a symlinked folder', () => {
  const link = join(mkdtempSync(join(tmpdir(), 'workflow-ask-link-')), 'link');
  symlinkSync(join(worktree({}), 'src'), link);
  assert.match(run(HOOK, prompt(link)).stdout, /`questions`/);
});

test('a marker that is a dangling link fails with a message that names the marker', () => {
  const root = worktree();
  symlinkSync('/nonexistent/marker', markerOf(root));
  const r = run(HOOK, prompt(root));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(markerOf(root)), r.stderr);
});

test('with no marker the hook does nothing', () => {
  const r = run(HOOK, prompt(worktree()));
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
});

test('a marker above the worktree root does not count', () => {
  const outer = worktree({});
  const inner = join(outer, 'nested');
  mkdirSync(join(inner, '.git'), { recursive: true });
  assert.equal(run(HOOK, prompt(inner)).stdout, '');
});

for (const [name, marker] of [
  ['names a missing main checkout', { checkout: '/nonexistent/checkout' }],
  ['names a file as its main checkout', { checkout: process.execPath }],
  ['names a file as its plan folder', { planFolder: '.git/HEAD' }],
  ['lacks a main checkout', { checkout: '' }],
  ['lacks a plan folder', { planFolder: '' }],
  ['lacks a role', { role: '' }],
  ['has a role that is not one plain name', { role: 'builder\nmore text' }],
  ['is not JSON', '{'],
  ['is not an object', '[]'],
]) {
  test(`a marker that ${name} fails with a message that names the marker`, () => {
    const root = worktree(marker);
    const r = run(HOOK, prompt(root));
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.ok(r.stderr.includes(markerOf(root)), r.stderr);
  });
}

test('a plan folder that does not exist yet is named, not a fault', () => {
  const root = worktree({ planFolder: 'docs/plans/later' });
  const r = run(HOOK, prompt(root));
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.ok(JSON.parse(r.stdout).hookSpecificOutput.additionalContext.includes(join(root, 'docs/plans/later')));
});

test('an input with no cwd is a fault, not a silent pass', () => {
  const r = run(HOOK, { hook_event_name: 'UserPromptSubmit' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cwd/);
});

const stop = (cwd) => ({ hook_event_name: 'Stop', cwd, last_assistant_message: 'Should I merge it?' });
const question = (cwd) => ({
  hook_event_name: 'PreToolUse',
  tool_name: 'AskUserQuestion',
  cwd,
  tool_input: { questions: [{ question: 'Merge it?', header: 'Merge', options: [{ label: 'Merge' }] }] },
});

for (const [script, input, acted, faulted] of [
  ['ask-via-tool.mjs', stop, /goes through the AskUserQuestion tool/, (r) => JSON.parse(r.stdout).systemMessage],
  ['ask-evidence.mjs', question, /names no brief file/, (r) => r.stderr],
]) {
  const path = fileURLToPath(new URL(script, REPLY_HOOKS));
  test(`${script} does nothing in a marked thread`, () => {
    const r = run(path, input(worktree({})));
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
  });
  test(`${script} behaves as before without a marker`, () => {
    assert.match(run(path, input(worktree())).stdout, acted);
  });
  test(`${script} behaves as before with a marker among the project's files`, () => {
    for (const [, prepare] of amongTheFiles) assert.match(run(path, input(withFile('.outerkit-work.json', prepare))).stdout, acted);
  });
  test(`${script} behaves as before when git cannot read the repository`, () => {
    const root = worktree({});
    rmSync(join(root, '.git/HEAD'));
    assert.match(run(path, input(root)).stdout, acted);
  });
  test(`${script} behaves as before in a folder that is gone`, () => {
    assert.match(run(path, input('/nonexistent/folder')).stdout, acted);
  });
  test(`${script} warns about a broken marker instead of standing down silently`, () => {
    const root = worktree({ checkout: '/nonexistent/checkout' });
    const message = faulted(run(path, input(root)));
    assert.ok(message.includes(markerOf(root)), message);
  });
}
