// Tests for the decision log. Run: node --test plugins/khubaib/lib/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { LAYERS } from './layers.mjs';
import { append, DECISIONS, FIELDS, hookName, lastSeen, LOG_LAYERS, MAX_BYTES, record } from './log.mjs';
import './test-temp.mjs';

const tmp = (prefix = 'log-') => realpathSync(mkdtempSync(join(tmpdir(), prefix)));
const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const lines = (dir, name = 'events.jsonl') => readFileSync(join(dir, name), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const DAY = 86_400_000;

const full = {
  ts: '2026-12-20T10:00:00.000Z',
  tool: 'claude',
  event: 'Stop',
  hook: 'summary-block',
  decision: 'sendback',
  rule: 'no-block',
  sessionId: 's1',
  promptId: 'p1',
  agentId: 'a1',
  model: 'm1',
  attended: 'unknown',
  attendedSource: 'unknown',
  launcher: 't3-code',
  toolVersion: '2.1.345',
  layer: 'project',
  weakened: 'ask',
};

test('a line round-trips with exactly the listed fields; any other key is dropped', () => {
  const dir = tmp();
  assert.equal(append({ ...full, prompt: 'secret prompt', command: 'rm -rf x' }, { OUTERKIT_STATE_DIR: dir }), true);
  const [line] = lines(dir);
  assert.deepEqual(line, full);
  assert.deepEqual(Object.keys(line).sort(), [...FIELDS].sort());
});

test('a decision outside the list drops the line; error is in the list, as are the host edge kinds', () => {
  const dir = tmp();
  assert.equal(append({ ...full, decision: 'no-such-decision' }, { OUTERKIT_STATE_DIR: dir }), false);
  assert.ok(!existsSync(join(dir, 'events.jsonl')));
  for (const d of ['allow', 'context', 'deny', 'ask', 'feedback', 'sendback', 'sendback-capped', 'stand', 'fault', 'error', 'switched-off']) assert.ok(DECISIONS.includes(d), d);
  assert.ok(!DECISIONS.includes('store-set-aside'));
});

test('a rule holding a path or a space, and a launcher that is not lower-case letters, digits and hyphens, are dropped', () => {
  const dir = tmp();
  append({ ...full, rule: 'src/a.ts:3 no-block', launcher: '/usr/bin/x' }, { OUTERKIT_STATE_DIR: dir });
  append({ ...full, rule: 'two words', launcher: 'T3 Code' }, { OUTERKIT_STATE_DIR: dir });
  for (const line of lines(dir)) {
    assert.equal(line.rule, undefined);
    assert.equal(line.launcher, undefined);
  }
});

test('a value that is not a string is dropped, so no object can carry content in', () => {
  const dir = tmp();
  append({ ...full, model: { name: 'x' }, sessionId: 7 }, { OUTERKIT_STATE_DIR: dir });
  const [line] = lines(dir);
  assert.equal(line.model, undefined);
  assert.equal(line.sessionId, undefined);
});

test('append never throws and returns false when the folder cannot be used', () => {
  assert.equal(append(full, { OUTERKIT_STATE_DIR: 'relative' }), false);
  const dir = tmp();
  chmodSync(dir, 0o500);
  try {
    assert.equal(append(full, { OUTERKIT_STATE_DIR: dir }), false);
  } finally {
    chmodSync(dir, 0o700);
  }
});

test('a file over 5 MB is rotated, and only one old file exists after two rotations', () => {
  const dir = tmp();
  const env = { OUTERKIT_STATE_DIR: dir };
  append(full, env);
  truncateSync(join(dir, 'events.jsonl'), MAX_BYTES + 1);
  append({ ...full, hook: 'second' }, env);
  truncateSync(join(dir, 'events.jsonl'), MAX_BYTES + 1);
  append({ ...full, hook: 'third' }, env);
  assert.deepEqual(readdirSync(dir).filter((n) => n.startsWith('events')).sort(), ['events.1.jsonl', 'events.jsonl']);
  assert.equal(lines(dir)[0].hook, 'third');
  assert.equal(statSync(join(dir, 'events.1.jsonl')).size > MAX_BYTES, true);
});

test('lastSeen returns the newest ts per hook across both files', () => {
  const dir = tmp();
  const env = { OUTERKIT_STATE_DIR: dir };
  writeFileSync(join(dir, 'events.1.jsonl'), `${JSON.stringify({ ...full, hook: 'a', ts: '2026-12-01T00:00:00.000Z' })}\n${JSON.stringify({ ...full, hook: 'b', ts: '2026-12-05T00:00:00.000Z' })}\n`);
  writeFileSync(join(dir, 'events.jsonl'), `${JSON.stringify({ ...full, hook: 'a', ts: '2026-12-03T00:00:00.000Z' })}\n`);
  assert.deepEqual(lastSeen(env), { a: '2026-12-03T00:00:00.000Z', b: '2026-12-05T00:00:00.000Z' });
});

test('lastSeen filters by tool and launcher together', () => {
  const dir = tmp();
  const env = { OUTERKIT_STATE_DIR: dir };
  append({ ...full, hook: 'x', tool: 'codex', launcher: 't3-code' }, env);
  append({ ...full, hook: 'y', tool: 'codex', launcher: 'cli' }, env);
  append({ ...full, hook: 'z', tool: 'claude', launcher: 't3-code' }, env);
  assert.deepEqual(Object.keys(lastSeen(env, { tool: 'codex', launcher: 't3-code' })), ['x']);
});

test('lastSeen since: a line 29 days old counts and one 31 days old does not', () => {
  const dir = tmp();
  const env = { OUTERKIT_STATE_DIR: dir };
  const now = Date.parse('2026-12-20T00:00:00.000Z');
  append({ ...full, hook: 'young', ts: new Date(now - 29 * DAY).toISOString() }, env);
  append({ ...full, hook: 'old', ts: new Date(now - 31 * DAY).toISOString() }, env);
  assert.deepEqual(Object.keys(lastSeen(env, { since: new Date(now - 30 * DAY) })), ['young']);
});

test('lastSeen of an empty or missing log is empty, and a line that does not parse is an error naming the file', () => {
  const dir = tmp();
  assert.deepEqual(lastSeen({ OUTERKIT_STATE_DIR: join(dir, 'none') }), {});
  writeFileSync(join(dir, 'events.jsonl'), '{bad\n');
  assert.throws(() => lastSeen({ OUTERKIT_STATE_DIR: dir }), /events\.jsonl line 1/);
});

test('record builds the line from the host edge input: ids and names only', () => {
  const dir = tmp();
  const input = { tool: 'claude', event: 'Stop', sessionId: 's', promptId: 'p', agentId: undefined, model: 'm', lastMessage: 'the reply text', raw: {} };
  record({ metaUrl: 'file:///x/summary-block.mjs', argv: ['--tool', 'claude'], event: 'Stop', decision: { kind: 'sendback', text: 'model text', notice: 'user notice', rule: 'no-block', attended: { state: 'unknown', source: 'unknown' } }, input }, { OUTERKIT_STATE_DIR: dir, CLAUDE_CODE_ENTRYPOINT: 'cli', AI_AGENT: 'claude-code_2-1-345_agent' });
  const [line] = lines(dir);
  assert.equal(line.decision, 'sendback');
  assert.equal(line.rule, 'no-block');
  assert.equal(line.sessionId, 's');
  assert.equal(line.attended, 'unknown');
  assert.equal(line.launcher, 'cli');
  assert.equal(line.toolVersion, '2.1.345');
  assert.match(line.ts, /^\d{4}-\d\d-\d\dT/);
  const text = readFileSync(join(dir, 'events.jsonl'), 'utf8');
  for (const word of ['the reply text', 'model text', 'user notice']) assert.ok(!text.includes(word), word);
});

test('record logs a capped send-back as sendback-capped', () => {
  const dir = tmp();
  record({ metaUrl: 'file:///x/summary-block.mjs', argv: [], event: 'Stop', decision: { kind: 'stand', capped: true, rule: 'no-block', notice: 'n' }, input: {} }, { OUTERKIT_STATE_DIR: dir });
  assert.equal(lines(dir)[0].decision, 'sendback-capped');
});

test('record logs a fault as error', () => {
  const dir = tmp();
  record({ metaUrl: 'file:///x/ask-evidence.mjs', argv: [], event: 'PreToolUse', decision: { kind: 'fault', how: 'warn', text: 'x' }, input: undefined }, { OUTERKIT_STATE_DIR: dir });
  assert.equal(lines(dir)[0].decision, 'error');
});

test('hookName is the script name, with the mode for the two-mode guards', () => {
  assert.equal(hookName('file:///x/route.mjs', []), 'route');
  assert.equal(hookName('file:///x/react-practices.mjs', ['--hook']), 'react-practices:hook');
  assert.equal(hookName('file:///x/react-practices.mjs', ['--commit-hook']), 'react-practices:commit-hook');
});

// --- the hooks themselves ---

const SCRIPTS = {
  route: 'skills/skill-router/scripts/route.mjs',
  'summary-block': 'skills/adhd-replies/scripts/summary-block.mjs',
  'ask-via-tool': 'skills/adhd-replies/scripts/ask-via-tool.mjs',
  'ask-evidence': 'skills/adhd-replies/scripts/ask-evidence.mjs',
  'react-practices': 'skills/react-practices/scripts/react-practices.mjs',
  'backend-quality-bar': 'skills/backend-quality-bar/scripts/backend-quality-bar.mjs',
};

function hook(name, args, input, env) {
  const r = spawnSync(process.execPath, [join(PLUGIN, SCRIPTS[name]), '--tool', 'claude', ...args], {
    input,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'cli', OUTERKIT_UNATTENDED: '', ...env },
  });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
}

// One word: no tag matches and it is not a task, so the router answers without asking Claude Code for its plugins.
const PROMPT = 'ZEBRA-PROMPT-7731';
const COMMAND = 'git commit -m ZEBRA-COMMAND-7731';
const project = tmp('log-project-');
const cases = [
  ['route', [], JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', cwd: project, prompt: PROMPT })],
  ['summary-block', [], JSON.stringify({ hook_event_name: 'Stop', session_id: 's', stop_hook_active: false, last_assistant_message: Array.from({ length: 12 }, (_, i) => `ZEBRA line ${i}.`).join('\n') })],
  ['ask-via-tool', [], JSON.stringify({ hook_event_name: 'Stop', session_id: 's', stop_hook_active: false, last_assistant_message: 'Should I merge it?' })],
  ['ask-evidence', [], JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's', cwd: project, tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Merge it?', options: [{ label: 'Yes' }] }] } })],
  ['react-practices', ['--commit-hook'], JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's', cwd: project, tool_name: 'Bash', tool_input: { command: COMMAND } })],
  ['backend-quality-bar', ['--hook'], JSON.stringify({ hook_event_name: 'PostToolUse', session_id: 's', cwd: project, tool_name: 'Read', tool_input: {} })],
  ['react-practices', ['--commit-hook'], 'not json'],
  ['summary-block', [], 'not json'],
];

test('each hook writes one line per run, and a fault path writes error (M1-e: no prompt or command text)', () => {
  const dir = tmp();
  for (const [name, args, input] of cases) hook(name, args, input, { OUTERKIT_STATE_DIR: dir, CLAUDE_PLUGIN_DATA: tmp('pd-') });
  const got = lines(dir).map((l) => `${l.hook} ${l.decision}`);
  assert.deepEqual(got, [
    'route allow',
    'summary-block sendback',
    'ask-via-tool sendback',
    'ask-evidence deny',
    'react-practices:commit-hook allow',
    'backend-quality-bar:hook allow',
    'react-practices:commit-hook error',
    'summary-block error',
  ]);
  const text = readFileSync(join(dir, 'events.jsonl'), 'utf8');
  for (const word of ['ZEBRA', 'Should I merge', 'Merge it?']) assert.ok(!text.includes(word), word);
});

test('with the log folder read-only, every hook writes byte for byte what it writes without it (M1-f)', () => {
  const ro = tmp();
  chmodSync(ro, 0o500);
  try {
    for (const [name, args, input] of cases) {
      const pd = tmp('pd-');
      const writable = hook(name, args, input, { OUTERKIT_STATE_DIR: tmp(), CLAUDE_PLUGIN_DATA: pd });
      const readOnly = hook(name, args, input, { OUTERKIT_STATE_DIR: ro, CLAUDE_PLUGIN_DATA: pd });
      assert.deepEqual(readOnly, writable, `${name} ${args.join(' ')} ${input.slice(0, 30)}`);
    }
    const gate = hook('react-practices', ['--commit-hook'], 'not json', { OUTERKIT_STATE_DIR: ro });
    assert.equal(gate.status, 2, 'the exit-2 path is among them');
  } finally {
    chmodSync(ro, 0o700);
  }
});

test('a hook with a relative OUTERKIT_STATE_DIR still writes its own answer unchanged', () => {
  const input = cases[1][2];
  assert.deepEqual(hook('summary-block', [], input, { OUTERKIT_STATE_DIR: 'relative' }), hook('summary-block', [], input, { OUTERKIT_STATE_DIR: tmp() }));
});


test('a bad --tool still logs one error line under the hook\'s own name and the tool it named', () => {
  const dir = tmp();
  spawnSync(process.execPath, [join(PLUGIN, SCRIPTS['react-practices']), '--tool', 'bogus', '--commit-hook'], { input: '{}', encoding: 'utf8', env: { ...process.env, OUTERKIT_STATE_DIR: dir } });
  const [line] = lines(dir);
  assert.equal(line.hook, 'react-practices:commit-hook');
  assert.equal(line.tool, 'bogus');
  assert.equal(line.decision, 'error');
  assert.equal(line.launcher, undefined);
});

test('a command-line run of a guard (--files) logs nothing: it is not a hook', () => {
  const dir = tmp();
  spawnSync(process.execPath, [join(PLUGIN, SCRIPTS['react-practices']), '--files', join(dir, 'missing.tsx')], { encoding: 'utf8', env: { ...process.env, OUTERKIT_STATE_DIR: dir } });
  assert.ok(!existsSync(join(dir, 'events.jsonl')));
});

test('an id longer than 200 characters is dropped, so a line stays short', () => {
  const dir = tmp();
  append({ ...full, sessionId: 'x'.repeat(201), model: 'y'.repeat(200) }, { OUTERKIT_STATE_DIR: dir });
  const [line] = lines(dir);
  assert.equal(line.sessionId, undefined);
  assert.equal(line.model.length, 200);
});

test('lastSeen refuses a line without a string hook and ts, naming the file and line', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'events.jsonl'), `${JSON.stringify(full)}\n${JSON.stringify({ ...full, ts: 5 })}\n`);
  assert.throws(() => lastSeen({ OUTERKIT_STATE_DIR: dir }), /events\.jsonl line 2 is not a decision log line/);
});

test('the gate kinds are in the list and reach the log', () => {
  const dir = tmp();
  for (const decision of ['stage-refused', 'allowance']) assert.equal(append({ ...full, decision }, { OUTERKIT_STATE_DIR: dir }), true, decision);
  assert.deepEqual(lines(dir).map((line) => line.decision), ['stage-refused', 'allowance']);
});

test('the layer values are in the list and reach the log with each of the three layers', () => {
  const dir = tmp();
  const values = ['switch-off', 'switch-refused', 'layer-invalid', 'layer-conflict', 'control-changed'];
  for (const decision of values) assert.equal(append({ ...full, decision }, { OUTERKIT_STATE_DIR: dir }), true, decision);
  for (const layer of ['baseline', 'personal']) assert.equal(append({ ...full, layer }, { OUTERKIT_STATE_DIR: dir }), true, layer);
  assert.deepEqual(lines(dir).map((line) => `${line.decision} ${line.layer}`), [...values.map((value) => `${value} project`), 'sendback baseline', 'sendback personal']);
});

test('a line with a layer outside the three is dropped', () => {
  const dir = tmp();
  for (const layer of ['team', 'Project', '', 3]) assert.equal(append({ ...full, layer }, { OUTERKIT_STATE_DIR: dir }), false, String(layer));
  assert.ok(!existsSync(join(dir, 'events.jsonl')));
});

test('the log knows the same layers as the resolver', () => {
  assert.deepEqual(LOG_LAYERS, LAYERS);
});

test('an ask the tool cannot do is logged as the deny that was written, marked weakened', () => {
  const dir = tmp();
  for (const tool of ['codex', 'claude']) {
    record({ metaUrl: 'file:///x/summary-block.mjs', argv: ['--tool', tool], event: 'PreToolUse', decision: { kind: 'ask', text: 'R' } }, { OUTERKIT_STATE_DIR: dir });
  }
  const [codex, claude] = lines(dir);
  assert.deepEqual([codex.decision, codex.weakened], ['deny', 'ask']);
  assert.deepEqual([claude.decision, claude.weakened], ['ask', undefined]);
});
