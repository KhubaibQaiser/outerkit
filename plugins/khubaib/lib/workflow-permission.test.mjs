import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import './test-temp.mjs';

process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const HOOK = fileURLToPath(new URL('./workflow-permission.mjs', import.meta.url));

function repo(marker) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-permission-')));
  const env = { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined };
  assert.equal(spawnSync('git', ['-C', root, 'init', '--quiet'], { env }).status, 0);
  if (marker !== undefined) {
    const text = typeof marker === 'string' ? marker : JSON.stringify({ planFolder: 'docs/plans/2026-01-01-x', role: 'planner', checkout: root, ...marker });
    writeFileSync(join(root, '.git/outerkit-work.json'), text);
  }
  return root;
}

const request = (cwd, extra = {}) => ({
  hook_event_name: 'PermissionRequest',
  permission_mode: 'bypassPermissions',
  cwd,
  tool_name: 'Bash',
  tool_input: { command: 'npm install left-pad' },
  ...extra,
});

function run(input, projectDir) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: projectDir };
  const result = spawnSync(process.execPath, [HOOK, '--tool', 'claude'], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env });
  assert.doesNotMatch(result.stdout, /allow/);
  return result;
}

function denied(result) {
  assert.equal(result.status, 0, result.stderr);
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'PermissionRequest');
  assert.equal(hookSpecificOutput.decision.behavior, 'deny');
  assert.deepEqual(Object.keys(hookSpecificOutput.decision), ['behavior', 'message']);
  return hookSpecificOutput.decision.message;
}

const silent = (result) => assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);

test('in a workflow thread a permission request is refused, and the message says where it goes', () => {
  const message = denied(run(request(repo({}))));
  for (const part of ['inside a workflow', 'Do not try another way', '`questions`', '`installs`']) assert.ok(message.includes(part), part);
});

test('the marker of the session folder counts when the agent works in a copy outside it', () => {
  const marked = repo({});
  for (const elsewhere of [repo(), realpathSync(mkdtempSync(join(tmpdir(), 'copy-')))]) denied(run(request(elsewhere), marked));
});

test('a subagent of a workflow thread is refused too', () => {
  denied(run(request(repo({}), { agent_id: 'a1', agent_type: 'general-purpose' })));
});

test('outside a workflow the hook says and decides nothing, for any tool', () => {
  const plain = repo();
  for (const tool_name of ['Bash', 'Write', 'AskUserQuestion', 'ExitPlanMode', 'mcp__server__tool']) {
    silent(run(request(plain, { tool_name }), plain));
  }
  silent(run(request(realpathSync(mkdtempSync(join(tmpdir(), 'no-git-'))))));
});

test('in a workflow thread a question card or a plan prompt is refused as well, since nobody sees it', () => {
  const marked = repo({});
  for (const tool_name of ['AskUserQuestion', 'ExitPlanMode', 'Write', 'mcp__server__tool']) denied(run(request(marked, { tool_name })));
});

test('a broken marker warns, names the file and leaves the request to Claude Code', () => {
  for (const marker of ['{', JSON.stringify({ role: 'planner' })]) {
    const root = repo(marker);
    const result = run(request(root), root);
    assert.deepEqual([result.status, result.stdout], [1, '']);
    assert.match(result.stderr, /workflow-permission hook failed: .*outerkit-work\.json/);
  }
});

test('a session started outside a workflow is left alone after it moves into a workflow worktree', () => {
  const marked = repo({});
  for (const tool_name of ['Bash', 'AskUserQuestion']) silent(run(request(marked, { tool_name }), repo()));
});

test('the session folder decides, whatever marker the working folder holds', () => {
  denied(run(request(repo('{')), repo({})));
  const result = run(request(repo({})), repo('{'));
  assert.deepEqual([result.status, result.stdout], [1, '']);
});

test('a marked folder git cannot read warns and leaves the request to Claude Code', () => {
  const root = repo({});
  rmSync(join(root, '.git/HEAD'));
  const result = run(request(root), root);
  assert.deepEqual([result.status, result.stdout], [1, '']);
  assert.ok(result.stderr.includes(`marker for ${root}`), result.stderr);
});

test('unreadable input warns and decides nothing', () => {
  for (const input of ['{', 'null', JSON.stringify({ hook_event_name: 'PermissionRequest' })]) {
    const result = run(input, repo({}));
    assert.deepEqual([result.status, result.stdout], [1, ''], input);
    assert.match(result.stderr, /workflow-permission hook failed/);
  }
});

test('the plugin runs the hook on every permission request', () => {
  const { hooks } = JSON.parse(readFileSync(new URL('../hooks/hooks.json', import.meta.url), 'utf8'));
  assert.deepEqual(hooks.PermissionRequest, [
    { hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/lib/workflow-permission.mjs" --tool claude', timeout: 10 }] },
  ]);
});
