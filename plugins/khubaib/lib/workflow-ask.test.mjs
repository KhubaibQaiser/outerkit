import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GIT_TIMEOUT_MS } from './workflow-ask.mjs';

process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const HOOK = fileURLToPath(new URL('./workflow-ask.mjs', import.meta.url));
const REPLY_HOOKS = new URL('../skills/adhd-replies/scripts/', import.meta.url);
const run = (script, input) => spawnSync(process.execPath, [script, '--tool', 'claude'], { input: JSON.stringify(input), encoding: 'utf8' });

function git(cwd, ...args) {
  const env = { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined };
  const r = spawnSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
}

function exclude(root) {
  mkdirSync(join(root, '.git/info'), { recursive: true });
  writeFileSync(join(root, '.git/info/exclude'), '.outerkit-work.json\n');
}

function worktree(marker) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-')));
  git(root, 'init', '--quiet');
  mkdirSync(join(root, 'docs/plans/2026-01-01-x'), { recursive: true });
  mkdirSync(join(root, 'src'));
  if (marker === undefined) return root;
  exclude(root);
  writeFileSync(join(root, '.outerkit-work.json'), typeof marker === 'string' ? marker : JSON.stringify({ planFolder: 'docs/plans/2026-01-01-x', role: 'builder', mainCheckout: root, ...marker }));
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

test('the marker is found in a linked worktree, whose .git is a file', () => {
  const main = worktree();
  git(main, 'commit', '--quiet', '--allow-empty', '-m', 'Fixture');
  const linked = join(realpathSync(mkdtempSync(join(tmpdir(), 'workflow-ask-linked-'))), 'tree');
  git(main, 'worktree', 'add', '--quiet', linked);
  exclude(main);
  writeFileSync(join(linked, '.outerkit-work.json'), JSON.stringify({ planFolder: join(main, 'docs/plans/2026-01-01-x'), role: 'builder', mainCheckout: main }));
  assert.match(run(HOOK, prompt(linked)).stdout, /`questions`/);
});

for (const name of ['.outerkit-work.json', '.Outerkit-Work.json', '.outer\u212Ait-work.json', '.outerkit-work.j\u017Fon']) {
  test(`a marker that git tracks as ${JSON.stringify(name)} is refused and named`, () => {
    const root = worktree({});
    renameSync(join(root, '.outerkit-work.json'), join(root, name));
    git(root, 'add', '--force', name);
    const r = run(HOOK, prompt(root));
    if (!existsSync(join(root, '.outerkit-work.json'))) {
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
      return;
    }
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.ok(r.stderr.includes(`outerkit did not write the marker file ${join(root, '.outerkit-work.json')}`), r.stderr);
  });
}

const inOther = (path) => join(worktree(), path);
for (const [name, value] of [['GIT_DIR', () => inOther('.git')], ['GIT_INDEX_FILE', () => inOther('.git/index')], ['GIT_LITERAL_PATHSPECS', () => '1']]) {
  test(`${name} in the environment does not hide a tracked marker`, () => {
    const root = worktree({});
    git(root, 'add', '--force', '.outerkit-work.json');
    const env = { ...process.env, [name]: value() };
    const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(root)), encoding: 'utf8', env });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /outerkit did not write the marker file/);
  });
}

for (const [name, value] of [['GIT_DIR', () => inOther('.git')], ['GIT_WORK_TREE', () => worktree()], ['GIT_COMMON_DIR', () => inOther('.git')]]) {
  test(`${name} in the environment does not hide the workflow's marker`, () => {
    const env = { ...process.env, [name]: value() };
    const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(worktree({}))), encoding: 'utf8', env });
    assert.match(r.stdout, /`questions`/, r.stderr);
  });
}

for (const [name, prepare] of [
  ['is empty', (root) => writeFileSync(join(root, '.git/info/exclude'), '')],
  ['is missing', (root) => rmSync(join(root, '.git/info/exclude'))],
  ['is empty and a .gitignore lists it', (root) => {
    writeFileSync(join(root, '.git/info/exclude'), '');
    writeFileSync(join(root, '.gitignore'), '.outerkit-work.json\n');
  }],
]) {
  test(`an untracked marker is refused and named when info/exclude ${name}`, () => {
    const root = worktree({});
    prepare(root);
    const r = run(HOOK, prompt(root));
    assert.deepEqual([r.status, r.stdout], [1, '']);
    assert.ok(r.stderr.includes(join(root, '.outerkit-work.json')), r.stderr);
  });
}

test('two git calls that use their whole time limit fit in every hook that reads the marker', () => {
  const { hooks } = JSON.parse(readFileSync(new URL('../hooks/hooks.json', import.meta.url), 'utf8'));
  const readers = Object.values(hooks).flat().flatMap((entry) => entry.hooks).filter(({ command }) => /workflow-ask|ask-via-tool|ask-evidence/.test(command));
  assert.ok(readers.length >= 3);
  for (const { command, timeout } of readers) assert.ok(2 * GIT_TIMEOUT_MS <= timeout * 1000 - 3000, command);
  assert.ok(GIT_TIMEOUT_MS >= 2000);
});

test('a git that does not answer in time fails with a message that names the marker', () => {
  const root = worktree({});
  const bin = mkdtempSync(join(tmpdir(), 'workflow-ask-bin-'));
  writeFileSync(join(bin, 'git'), '#!/bin/sh\nexec sleep 30\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(root)), encoding: 'utf8', env, timeout: 9000 });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(join(root, '.outerkit-work.json')), r.stderr);
});

test('a machine without git fails with a message that names the marker', () => {
  const root = worktree({});
  const env = { ...process.env, PATH: mkdtempSync(join(tmpdir(), 'workflow-ask-bin-')) };
  const r = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: JSON.stringify(prompt(root)), encoding: 'utf8', env });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(join(root, '.outerkit-work.json')), r.stderr);
});

test('a marker in a repository git cannot read fails with a message that names the marker', () => {
  const root = worktree({});
  rmSync(join(root, '.git/HEAD'));
  const r = run(HOOK, prompt(root));
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.ok(r.stderr.includes(join(root, '.outerkit-work.json')), r.stderr);
});

test('the marker is found through a symlinked folder', () => {
  const link = join(mkdtempSync(join(tmpdir(), 'workflow-ask-link-')), 'link');
  symlinkSync(join(worktree({}), 'src'), link);
  assert.match(run(HOOK, prompt(link)).stdout, /`questions`/);
});

test('a marker that is a dangling link fails with a message that names the marker', () => {
  const root = worktree();
  symlinkSync('/nonexistent/marker', join(root, '.outerkit-work.json'));
  const r = run(HOOK, prompt(root));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(join(root, '.outerkit-work.json')), r.stderr);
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
  ['names a missing plan folder', { planFolder: 'docs/plans/gone' }],
  ['names a missing main checkout', { mainCheckout: '/nonexistent/checkout' }],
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
    assert.ok(r.stderr.includes(join(root, '.outerkit-work.json')), r.stderr);
  });
}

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
  test(`${script} behaves as before when git tracks the marker`, () => {
    const root = worktree({});
    git(root, 'add', '--force', '.outerkit-work.json');
    assert.match(run(path, input(root)).stdout, acted);
  });
  test(`${script} behaves as before when info/exclude does not list the marker`, () => {
    const root = worktree({});
    writeFileSync(join(root, '.git/info/exclude'), '');
    assert.match(run(path, input(root)).stdout, acted);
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
    const root = worktree({ planFolder: 'docs/plans/gone' });
    const message = faulted(run(path, input(root)));
    assert.ok(message.includes(join(root, '.outerkit-work.json')), message);
  });
}
