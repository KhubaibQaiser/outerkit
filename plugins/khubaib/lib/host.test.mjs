// Tests for the host edge. Run: node --test plugins/khubaib/lib/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { attended, caps, fields, launcher, read, reply, sessionFolder, toolFromArgs, toolVersion } from './host.mjs';
import './test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const LIB = fileURLToPath(new URL('.', import.meta.url));
const PLUGIN = join(LIB, '..');
const FIXTURES = join(LIB, 'fixtures', 'claude');
const fixture = (event) => readFileSync(join(FIXTURES, `${event}.json`), 'utf8');

// Every case in which a hook script writes something, as the scripts wrote it before the host edge
// (taken from the code at the base commit; file:line there). reply() must give each row byte for byte.
const CTX = (event, text) => JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });
const DENY = (reason) => JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
const SENDBACK = (text, notice) => JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: text }, systemMessage: notice });
const WARN = 'skill-router: the khubaib plugin is not among the enabled plugins Claude Code lists, so its own skills are not suggested. Run /khubaib:skills-refresh.';
const OUTPUT_TABLE = [
  // route.mjs:84 (note), :79 (warning), :87 (fault)
  { script: 'route', case: 'prompt note', event: 'UserPromptSubmit', decision: { kind: 'context', text: 'Skill router (ui): ...' }, stdout: CTX('UserPromptSubmit', 'Skill router (ui): ...'), stderr: '', exitCode: 0 },
  { script: 'route', case: 'subagent note', event: 'SubagentStart', decision: { kind: 'context', text: 'Skill router: first ...' }, stdout: CTX('SubagentStart', 'Skill router: first ...'), stderr: '', exitCode: 0 },
  { script: 'route', case: 'no note', event: 'UserPromptSubmit', decision: { kind: 'allow' }, stdout: '', stderr: '', exitCode: 0 },
  { script: 'layer-line', case: 'note the user sees too', event: 'UserPromptSubmit', decision: { kind: 'context', text: 'n', shown: 'n' }, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'n' }, systemMessage: 'n' }), stderr: '', exitCode: 0 },
  { script: 'route', case: 'note with the plugin warning', event: 'UserPromptSubmit', decision: { kind: 'context', text: 'n', notice: WARN }, stdout: CTX('UserPromptSubmit', 'n'), stderr: `${WARN}\n`, exitCode: 0 },
  { script: 'route', case: 'plugin warning, no note', event: 'UserPromptSubmit', decision: { kind: 'allow', notice: WARN }, stdout: '', stderr: `${WARN}\n`, exitCode: 0 },
  { script: 'route', case: 'fault', event: 'UserPromptSubmit', decision: { kind: 'fault', how: 'warn', text: 'skill-router hook failed: x' }, stdout: '', stderr: 'skill-router hook failed: x\n', exitCode: 1 },
  { script: 'route', case: 'fault after the warning', event: 'UserPromptSubmit', decision: { kind: 'fault', how: 'warn', text: 'skill-router hook failed: x', notice: WARN }, stdout: '', stderr: `${WARN}\nskill-router hook failed: x\n`, exitCode: 1 },
  // summary-block.mjs:114-127 (send back), :134-137 (fault)
  { script: 'summary-block', case: 'send back', event: 'Stop', decision: { kind: 'sendback', text: 'T', notice: 'N' }, stdout: SENDBACK('T', 'N'), stderr: '', exitCode: 0 },
  { script: 'summary-block', case: 'reply stands silently', event: 'Stop', decision: { kind: 'allow' }, stdout: '', stderr: '', exitCode: 0 },
  { script: 'summary-block', case: 'fault', event: 'Stop', decision: { kind: 'fault', how: 'notice', text: 'summary-block guard failed, so this reply was not checked: x' }, stdout: JSON.stringify({ systemMessage: 'summary-block guard failed, so this reply was not checked: x' }), stderr: '', exitCode: 0 },
  // ask-via-tool.mjs:163, :169 (notice alone), :177-183 (send back), :190-193 (fault)
  { script: 'ask-via-tool', case: 'headless or already asked: notice alone', event: 'Stop', decision: { kind: 'stand', notice: 'ask-via-tool guard: N' }, stdout: JSON.stringify({ systemMessage: 'ask-via-tool guard: N' }), stderr: '', exitCode: 0 },
  { script: 'ask-via-tool', case: 'send back', event: 'Stop', decision: { kind: 'sendback', text: 'T', notice: 'N' }, stdout: SENDBACK('T', 'N'), stderr: '', exitCode: 0 },
  { script: 'ask-via-tool', case: 'fault', event: 'Stop', decision: { kind: 'fault', how: 'notice', text: 'ask-via-tool guard failed, so this reply was not checked: x' }, stdout: JSON.stringify({ systemMessage: 'ask-via-tool guard failed, so this reply was not checked: x' }), stderr: '', exitCode: 0 },
  // ask-evidence.mjs:108-118 (deny, process.stdout.write, no line break), :123-126 (fault)
  { script: 'ask-evidence', case: 'deny', event: 'PreToolUse', decision: { kind: 'deny', text: 'R' }, stdout: DENY('R'), stderr: '', exitCode: 0 },
  { script: 'ask-evidence', case: 'fault', event: 'PreToolUse', decision: { kind: 'fault', how: 'warn', text: 'ask-evidence: guard could not check this question, so it goes through unchecked: x' }, stdout: '', stderr: 'ask-evidence: guard could not check this question, so it goes through unchecked: x\n', exitCode: 1 },
  // quality-guard.mjs:189-190 and react-practices.mjs:883-884 (edit feedback), :226-235 and :928-931 (edit fault)
  { script: 'edit checks', case: 'feedback', event: 'PostToolUse', decision: { kind: 'feedback', text: 'Fix these before you go on' }, stdout: '', stderr: 'Fix these before you go on\n', exitCode: 2 },
  { script: 'edit checks', case: 'clean edit', event: 'PostToolUse', decision: { kind: 'allow' }, stdout: '', stderr: '', exitCode: 0 },
  { script: 'edit checks', case: 'fault', event: 'PostToolUse', decision: { kind: 'fault', how: 'warn', text: 'khubaib:react-practices: x' }, stdout: '', stderr: 'khubaib:react-practices: x\n', exitCode: 1 },
  // quality-guard.mjs:194-198 and react-practices.mjs:886-895 (deny, console.log, line break), :221-225 and :924-927 (fault, closed)
  { script: 'commit gates', case: 'deny', event: 'PreToolUse', decision: { kind: 'deny', text: 'R', newline: true }, stdout: `${DENY('R')}\n`, stderr: '', exitCode: 0 },
  { script: 'commit gates', case: 'commit with nothing to report', event: 'PreToolUse', decision: { kind: 'allow' }, stdout: '', stderr: '', exitCode: 0 },
  { script: 'commit gates', case: 'fault', event: 'PreToolUse', decision: { kind: 'fault', how: 'block', text: 'x commit gate failed, so the commit is blocked: y' }, stdout: '', stderr: 'x commit gate failed, so the commit is blocked: y\n', exitCode: 2 },
];

test('reply gives every row of the output table byte for byte', () => {
  for (const row of OUTPUT_TABLE) {
    const r = reply('claude', row.event, row.decision);
    assert.deepEqual({ stdout: r.stdout, stderr: r.stderr, exitCode: r.exitCode }, { stdout: row.stdout, stderr: row.stderr, exitCode: row.exitCode }, `${row.script}: ${row.case}`);
    assert.equal(r.weakened, undefined, `${row.script}: ${row.case} is not weakened for claude`);
  }
});

test('reply writes the ask shape, unused today, as the hooks reference gives it', () => {
  assert.equal(reply('claude', 'PreToolUse', { kind: 'ask', text: 'R' }).stdout, JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'R' } }));
});

test('reply refuses a decision it cannot write', () => {
  assert.throws(() => reply('claude', 'Stop', { kind: 'deny', text: 'R' }), /does not fit the Stop event/);
  assert.throws(() => reply('claude', 'PreToolUse', { kind: 'nope' }), /does not fit|unknown decision kind/);
  assert.throws(() => reply('claude', 'PreToolUse', { kind: 'deny' }), /needs its text/);
  assert.throws(() => reply('claude', 'Stop', { kind: 'fault', text: 'x' }), /needs how/);
  assert.throws(() => reply('claude', 'Stop', { kind: 'stand' }), /needs its notice/);
  assert.throws(() => reply('claude', 'Stop', { kind: 'sendback', text: 'T' }), /needs its notice/);
  assert.throws(() => reply('grok', 'Stop', { kind: 'allow' }), /unknown tool "grok": known tools are claude, codex/);
});

const REFUSAL = { stdout: '', stderr: 'R\n', exitCode: 2 };

test('codex writes an allow and a fault byte for byte as claude does', () => {
  const rows = OUTPUT_TABLE.filter((row) => ['allow', 'fault'].includes(row.decision.kind));
  for (const row of rows) assert.deepEqual(reply('codex', row.event, row.decision), reply('claude', row.event, row.decision), `${row.script}: ${row.case}`);
});

test('codex is refused with exit code 2 and the reason on stderr', () => {
  assert.deepEqual(reply('codex', 'PreToolUse', { kind: 'deny', text: 'R' }), REFUSAL);
  assert.deepEqual(reply('codex', 'PreToolUse', { kind: 'deny', text: 'R', newline: true }), REFUSAL);
  assert.throws(() => reply('codex', 'PreToolUse', { kind: 'deny' }), /needs its text/);
});

test('codex cannot ask, so an ask is written as a refusal and marked weakened', () => {
  assert.deepEqual(reply('codex', 'PreToolUse', { kind: 'ask', text: 'R' }), { ...REFUSAL, weakened: 'ask' });
  assert.equal(caps.codex.ask, false);
});

test('codex refuses the decision kinds outerkit does not write for it yet', () => {
  for (const [event, kind] of [['UserPromptSubmit', 'context'], ['PostToolUse', 'feedback'], ['Stop', 'sendback']]) {
    assert.throws(() => reply('codex', event, { kind, text: 'T', notice: 'N' }), /does not fit/, kind);
  }
});

test('read gives the neutral fields of each recorded codex input, with turn_id as the prompt id', () => {
  for (const event of ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop']) {
    const text = readFileSync(join(LIB, 'fixtures', 'codex', `${event}.json`), 'utf8');
    const raw = JSON.parse(text);
    const h = read('codex', text);
    assert.equal(h.event, event);
    assert.equal(h.promptId, raw.turn_id);
    assert.ok(h.promptId, event);
    assert.equal(h.sessionId, raw.session_id);
    assert.equal(h.cwd, '/project');
  }
  const bash = read('codex', readFileSync(join(LIB, 'fixtures', 'codex', 'PreToolUse.json'), 'utf8'));
  assert.equal(bash.toolName, 'Bash');
  assert.equal(bash.toolInput.command, 'ls');
  const patch = read('codex', readFileSync(join(LIB, 'fixtures', 'codex', 'PreToolUse-apply_patch.json'), 'utf8'));
  assert.equal(patch.toolName, 'apply_patch');
  assert.match(patch.toolInput.command, /^\*\*\* Begin Patch\n\*\*\* Add File: notes\.txt\n/);
});

test('codex takes the unattended signal, but no claude variable', () => {
  assert.deepEqual(attended('codex', { OUTERKIT_UNATTENDED: '1' }), { state: 'unattended', source: 'outerkit_signal' });
  assert.deepEqual(attended('codex', { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), { state: 'unknown', source: 'unknown' });
  assert.equal(launcher('codex', { CLAUDE_CODE_ENTRYPOINT: 'cli' }), undefined);
  assert.equal(launcher('codex', { T3CODE_CLI_PATH: 'x' }), 't3-code');
  assert.equal(sessionFolder('codex', { CLAUDE_PROJECT_DIR: '/p' }), undefined);
  assert.equal(sessionFolder('claude', { CLAUDE_PROJECT_DIR: '/p' }), '/p');
  assert.equal(toolVersion('codex', { AI_AGENT: 'claude-code_2-1-345_agent' }), undefined);
});

test('every value in caps.codex has a non-empty source', () => {
  for (const key of Object.keys(caps.codex).filter((k) => k !== 'source')) assert.ok(caps.codex.source[key]?.length > 0, key);
});

const EVENTS = ['UserPromptSubmit', 'SubagentStart', 'Stop', 'PreToolUse', 'PostToolUse'];

test('read returns every named field each recorded fixture holds, and raw is the parsed input', () => {
  for (const event of EVENTS) {
    const text = fixture(event);
    const raw = JSON.parse(text);
    const h = read('claude', text);
    assert.equal(h.tool, 'claude');
    assert.deepEqual(h.raw, raw);
    assert.equal(h.event, event);
    for (const [name, field] of Object.entries(fields.claude)) assert.deepEqual(h[name], raw[field], `${event}: ${name}`);
    const held = Object.entries(fields.claude).filter(([, field]) => field in raw).map(([name]) => name);
    assert.ok(held.length >= 4, `${event} carries its fields`);
  }
});

test('read leaves a missing field undefined and gives non-object JSON back as raw alone', () => {
  const h = read('claude', '{"hook_event_name":"Stop"}');
  assert.equal(h.lastMessage, undefined);
  assert.ok(!('lastMessage' in h) || h.lastMessage === undefined);
  for (const text of ['null', '[1]', '3', '"x"']) assert.deepEqual(read('claude', text), { tool: 'claude', raw: JSON.parse(text) });
});

test('read throws for input that is not JSON, an unknown tool, and another tool\'s field names', () => {
  assert.throws(() => read('claude', 'not json'), SyntaxError);
  assert.throws(() => read('grok', '{}'), /unknown tool "grok": known tools are claude, codex/);
  assert.throws(() => read('claude', '{"hookEventName":"Stop"}'), /hookEventName, which is not a claude field \(claude sends hook_event_name\)/);
});

test('attended: the signal wins, the sdk prefix is the claude fallback, and nothing reads as attended', () => {
  for (const entry of ['claude-desktop', 'sdk-cli', 't3-code', undefined]) {
    assert.deepEqual(attended('claude', { OUTERKIT_UNATTENDED: '1', CLAUDE_CODE_ENTRYPOINT: entry }), { state: 'unattended', source: 'outerkit_signal' });
  }
  assert.deepEqual(attended('claude', { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), { state: 'unattended', source: 'sdk_prefix_fallback' });
  assert.deepEqual(attended('claude', { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), { state: 'unknown', source: 'unknown' });
  assert.deepEqual(attended('claude', { CLAUDE_CODE_ENTRYPOINT: 't3-code' }), { state: 'unknown', source: 'unknown' });
  assert.deepEqual(attended('claude', { OUTERKIT_UNATTENDED: '0' }), { state: 'unknown', source: 'unknown' });
});

test('launcher: T3 Code for any tool when its variables are present, else the claude entrypoint', () => {
  assert.equal(launcher('claude', { T3CODE_CLI_PATH: 'x', CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), 't3-code');
  assert.equal(launcher('claude', { T3CODE_DESKTOP_HOST_SCOPE: '' }), 't3-code');
  assert.equal(launcher('claude', { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), 'claude-desktop');
  assert.equal(launcher('claude', { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), 'sdk-cli');
  assert.equal(launcher('claude', { CLAUDE_CODE_ENTRYPOINT: 'a/b' }), undefined);
  assert.equal(launcher('claude', { CLAUDE_CODE_ENTRYPOINT: 'Has Space' }), undefined);
  assert.equal(launcher('claude', {}), undefined);
});

test('toolFromArgs reads --tool right after the script and leaves the mode flag first', () => {
  assert.deepEqual(toolFromArgs(['--tool', 'claude', '--commit-hook']), { tool: 'claude', rest: ['--commit-hook'] });
  assert.deepEqual(toolFromArgs(['--commit-hook']), { tool: 'claude', rest: ['--commit-hook'] });
  assert.deepEqual(toolFromArgs([]), { tool: 'claude', rest: [] });
  assert.throws(() => toolFromArgs(['--tool']), /--tool needs a tool name/);
  assert.throws(() => toolFromArgs(['--tool', 'grok']), /unknown tool "grok"/);
});

test('every value in caps.claude has a non-empty source', () => {
  for (const key of Object.keys(caps.claude).filter((k) => k !== 'source')) {
    assert.equal(typeof caps.claude.source[key], 'string', key);
    assert.ok(caps.claude.source[key].length > 0, key);
  }
});

test('no fixture holds a local path or an id other than the fixed dummy values', () => {
  const ids = new Set(['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'a0000000000000001', 'toolu_00000000000000000000001', 'call_00000000000000000000001']);
  const files = Object.keys(fields).flatMap((tool) => readdirSync(join(LIB, 'fixtures', tool)).map((name) => join(LIB, 'fixtures', tool, name)));
  for (const name of files) {
    const text = readFileSync(name, 'utf8');
    assert.doesNotMatch(text, /\/Users\/|\/home\/|\/private\/|\/var\/folders\//, name);
    const raw = JSON.parse(text);
    for (const key of ['session_id', 'prompt_id', 'agent_id', 'tool_use_id', 'turn_id']) if (key in raw) assert.ok(ids.has(raw[key]), `${name}: ${key}`);
    for (const key of ['prompt', 'last_assistant_message']) if (key in raw) assert.match(raw[key], /^Fixture /, `${name}: ${key}`);
    if ('model' in raw) assert.equal(raw.model, 'fixture-model', `${name}: no vendor model name outside the tiers file`);
  }
});

// Only the host edge names a tool's own fields or variables (H1; T3CODE_ added in stage 1, F5).
const BANNED = ['CLAUDE_CODE_ENTRYPOINT', 'T3CODE_', 'tool_input', 'hook_event_name', 'last_assistant_message', 'stop_hook_active', 'transcript_path', 'tool_name', 'prompt_id', 'session_id', 'agent_id'];

function mjsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : mjsFiles(path);
    return e.name.endsWith('.mjs') && !e.name.endsWith('.test.mjs') ? [path] : [];
  });
}

test('no script but lib/host.mjs names a tool\'s field names or its variables', () => {
  const offenders = [];
  for (const file of mjsFiles(PLUGIN)) {
    const rel = relative(PLUGIN, file);
    if (rel === join('lib', 'host.mjs')) continue;
    const text = readFileSync(file, 'utf8');
    for (const word of BANNED) if (text.includes(word)) offenders.push(`${rel}: ${word}`);
  }
  assert.deepEqual(offenders, []);
});

test('each guard mode behaves the same with and without --tool claude', () => {
  const guards = ['react-practices', 'backend-quality-bar', 'postgres-quality-bar', 'no-workarounds', 'web-security'].map((n) => `skills/${n}/scripts/${n}.mjs`);
  const clean = JSON.stringify({ hook_event_name: 'PostToolUse', cwd: '/', tool_name: 'Read', tool_input: {} });
  const run = (script, args, input) => {
    const r = spawnSync(process.execPath, [join(PLUGIN, script), ...args], { input, encoding: 'utf8' });
    return { stdout: r.stdout, stderr: r.stderr, status: r.status };
  };
  for (const script of guards) {
    for (const [mode, faultExit] of [['--hook', 1], ['--commit-hook', 2]]) {
      for (const input of ['not json', clean]) {
        const plain = run(script, [mode], input);
        assert.deepEqual(run(script, ['--tool', 'claude', mode], input), plain, `${script} ${mode} ${input}`);
        assert.equal(plain.status, input === clean ? 0 : faultExit, `${script} ${mode} ${input}`);
      }
    }
    assert.equal(run(script, ['--tool', 'nope', '--commit-hook'], clean).status, 2, `${script}: a bad --tool on a commit gate fails closed`);
    assert.equal(run(script, ['--tool', 'nope', '--hook'], clean).status, 1, `${script}: a bad --tool on an edit check warns`);
  }
});

test('a script writes its fault for non-JSON input in the words it used before the host edge', () => {
  const run = (script, args = []) => spawnSync(process.execPath, [join(PLUGIN, script), ...args], { input: 'not json', encoding: 'utf8' });
  const parse = (() => {
    try {
      JSON.parse('not json');
    } catch (error) {
      return error.message;
    }
    throw new Error('unreachable: "not json" parsed');
  })();
  assert.equal(run('skills/adhd-replies/scripts/ask-evidence.mjs').stderr, `ask-evidence: guard could not check this question, so it goes through unchecked: ${parse}\n`);
  assert.equal(JSON.parse(run('skills/adhd-replies/scripts/summary-block.mjs').stdout).systemMessage, `summary-block guard failed, so this reply was not checked: ${parse}`);
  assert.equal(run('skills/react-practices/scripts/react-practices.mjs', ['--hook']).stderr, `khubaib:react-practices: could not read the tool call on stdin (${parse})\n`);
  assert.equal(spawnSync(process.execPath, [join(PLUGIN, 'skills/adhd-replies/scripts/ask-evidence.mjs')], { input: 'null', encoding: 'utf8' }).stderr, "ask-evidence: guard could not check this question, so it goes through unchecked: Cannot read properties of null (reading 'hook_event_name')\n");
});
