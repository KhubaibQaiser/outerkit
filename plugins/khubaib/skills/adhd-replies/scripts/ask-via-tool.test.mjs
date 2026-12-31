// Tests for the ask-via-tool Stop hook. Run: node --test plugins/khubaib/skills/adhd-replies/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findPlainAsk } from './ask-via-tool.mjs';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));
process.env.XDG_CONFIG_HOME = process.env.OUTERKIT_STATE_DIR;

const script = fileURLToPath(new URL('./ask-via-tool.mjs', import.meta.url));
const run = (input) => spawnSync(process.execPath, [script], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });
const stop = (message, active = false) => ({ hook_event_name: 'Stop', stop_hook_active: active, last_assistant_message: message });

// Real replies from sessions that asked for input in plain text.
const ASKS = [
  'Full detail in the file above. Your call — trial it, or skip?',
  'Run the live check now, or ship as is? I recommend the live check.',
  '**Decision for you:** should a multi-file unit keep its `index.ts`? I recommend dropping it.',
  '1. Close #18 with a comment pointing to #21? I recommend yes.',
  'Want me to open the PR?',
  'Let me know which one you prefer.',
  'If you want, I can post this as a PR comment.',
  'Nothing is posted yet. I can comment on the PR or fix the branch once you pick.',
  'Should I merge it now?',
  'Do you want the docs PR too?',
  'Which option?',
  '**Your call:** keep it, or drop it.',
  'Decisions:\n- Name the command `/khubaib:react-cleanup`? I recommend yes.',
  'Please confirm the version before I tag it.',
  'This needs your approval before I push.',
  'Shall we park here until the reset?',
  'Is that okay with you?',
  'Sound good?',
  'Should a broken gate block the commit? I recommend yes.',
  'I need your go-ahead to delete the branch.',
  // Review round 1 (PR 36): asks the first version missed.
  'Thoughts?', 'Okay?', 'Ready?', 'Any preference?', 'Any objections?', 'Anything else?',
  'Ready to merge when you are.',
  'Happy to change it if you prefer.',
  'OK to merge?', 'Good to go?', 'Want to merge?', 'A or B?', 'Preference: A or B?',
  'Is that right?', 'Does that work?', 'Does that sound good?', 'Does this look right to you?',
  'Thoughts on this approach?', 'Would A be better for you?',
  'Waiting for you.', "I'll wait for you.", 'I can also do X. Say so and I will.',
  '(Should I merge it?)', '*Should I merge it?*', 'Should I merge it?)',
  // Review round 2 (PR 36): asks still missed.
  '**Question:** merge or hold', 'Pick one: A, B, or C.', 'What should the name be?', 'Thoughts on A versus B? Both work.',
  "I'll hold until you decide.", 'Is this what you wanted?', 'Is the plan OK?', 'Your thoughts?',
  "What's your preference here?", "Anything you'd change?", 'Need your decision on the scope.',
];

// Replies that report, quote or explain, and ask for nothing.
const NOT_ASKS = [
  'Merged #34 as `eee3d81`. Main CI passed.',
  'Recording your four answers: drop the index, fix the branch.',
  'You picked "Fix them on the branch", so I am doing that now.',
  'The hook asks "should I continue?" when it is unsure.',
  'Source: [Why does Playwright MCP use so many tokens?](https://example.com/x)',
  '> Should I merge it now?\n\nThat was the question in the old PR body.',
  '```\nShould I merge it now?\n```',
  'Run `git commit -m "fix?"` to test it.',
  '| Finding | Status |\n|---|---|\n| Should the index stay? | open in #35 |',
  'Is it ready? Not yet: two bugs remain, both fixed in the next commit.',
  'I asked through the question tool; your answers are recorded in the plan.',
  'Per your call, the gate fails closed.',
  'What changed: the parser keeps a stack. Why: quotes inside $(...).',
  'Moving memory rules into skills, which needs your approval per item.',
  // Review round 1 (PR 36): reports and documentation the first version flagged.
  'Can we trust the cache? It is stale after 5 minutes.',
  'Do you see the problem? The loop never exits.',
  'Will you see a warning? Yes, the hook prints one.',
  'Is this fine for prod? The migration is reversible, so yes.',
  'Is it ok? Yes, tests pass.',
  'Which of these files changed? Only two.',
  'Start with the parser? It is the riskiest piece, which I covered.',
  'Finding 3: Can we drop this check? It is dead code.',
  'The reviewer wrote: Should we rename this? I disagree.',
  'Error: Do you want to continue? is printed by npm.',
  'Q: Should I merge?',
  'Open the file? It is 3 lines.',
  'Can I see the diff? Sure, here it is.',
  'Merged. Want me to clean up? I did it already.',
  'If you want details, see the log file.',
  'If you prefer the old behavior, set FLAG=1.',
  'Fixed. Run `npm test` to confirm, or see the log if you want more.',
  'Your choice of Postgres is reflected in the schema.',
  'Your call to drop the table was applied.',
  'Your decision on 2026-12-01 stands.',
  'On your word, I did it.',
  'Wait for your tests to pass.',
  'Each item needs your approval before merge, per the spec.',
  'Decision for you is recorded in ADR-3.',
  'One decision for you is open in the dialog above.',
  'Asked via AskUserQuestion; I will continue once you answer.',
  'I asked above; waiting on your pick there.',
  "The tool shows 'Which option do you want?' to the user.",
  'Should we keep it? That was the question in #35, and you said yes.\n\nMerged it.',
  // Review round 2 (PR 36): reports the first fix round still flagged.
  'Merged #5. Let me know if anything looks off.',
  'Pick the failing test and rerun it.',
  'Choose the smallest fix. I did.',
  'Confirm the output matches. It does.',
  "When you're on Node 18 the flag fails; I fixed it.",
  'Tell me which one broke: the second.',
  // Narrow check (PR 36): labels and instructions that report.
  'Decision: used tailwind-merge for class joins.',
  'Choice: kept the hook in src/hooks.',
  '**Decision:** shipped as proposed in #12.',
  'Questions: none open.',
  'Question: why did CI fail? The cache was stale.',
  'Confirm the file exists before running the script.',
  '',
];

test('finds a request for input in plain text', () => {
  for (const reply of ASKS) assert.ok(findPlainAsk(reply), `should flag: ${reply}`);
});

test('leaves reports, quotes, code, tables and link text alone', () => {
  for (const reply of NOT_ASKS) assert.equal(findPlainAsk(reply), null, `should not flag: ${reply}`);
});

test('names the matched sentence and the rule, so the pattern can be tuned', () => {
  const hit = findPlainAsk('All done. Want me to open the PR?');
  assert.equal(hit.sentence, 'Want me to open the PR?');
  assert.match(hit.rule, /\w/);
});

const ASK_REPLY = 'Tests pass. Should I merge it now?';
const runEnv = (input, env = {}) =>
  spawnSync(process.execPath, [script], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'cli', ...env } });

test('hook: sends Stop hook feedback to Claude and a warning to the user', () => {
  const r = runEnv(stop(ASK_REPLY));
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, undefined, 'feedback, not a hook error');
  assert.equal(out.hookSpecificOutput.hookEventName, 'Stop');
  assert.match(out.hookSpecificOutput.additionalContext, /AskUserQuestion/);
  assert.match(out.hookSpecificOutput.additionalContext, /Should I merge it now\?/);
  assert.match(out.systemMessage, /sent back/);
  assert.match(out.systemMessage, /ask-via-tool\.mjs/, 'says where to tune it');
});

test('hook: a plain-text ask is sent back once a turn, then stands with a notice naming the rule', () => {
  for (const CLAUDE_CODE_ENTRYPOINT of ['claude-desktop', 't3-code']) {
    const turn = { session_id: `once-${CLAUDE_CODE_ENTRYPOINT}`, prompt_id: 'p1' };
    const first = JSON.parse(runEnv({ ...stop(ASK_REPLY, true), ...turn }, { CLAUDE_CODE_ENTRYPOINT }).stdout);
    assert.ok(first.hookSpecificOutput, "another stop hook's send-back does not use up this check's one");
    const second = JSON.parse(runEnv({ ...stop(ASK_REPLY, true), ...turn }, { CLAUDE_CODE_ENTRYPOINT }).stdout);
    assert.equal(second.hookSpecificOutput, undefined);
    assert.match(second.systemMessage, /already sent a reply back in this turn.*Should I merge it now\?/);
    const logged = readFileSync(join(process.env.OUTERKIT_STATE_DIR, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((line) => line.sessionId === turn.session_id);
    assert.deepEqual(logged.map((line) => `${line.decision} ${line.rule}`), ['sendback modal-i-we', 'sendback-capped modal-i-we']);
  }
});

test('hook: silent when the reply asks nothing', () => {
  const r = runEnv(stop('Merged and cleaned up.'));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('hook: a headless run is warned, not sent back, because it has no question tool', () => {
  const out = JSON.parse(runEnv(stop(ASK_REPLY), { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }).stdout);
  assert.equal(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /headless/);
});

function transcript(entries) {
  const dir = mkdtempSync(join(tmpdir(), 'avt-'));
  const path = join(dir, 't.jsonl');
  writeFileSync(path, entries.map((e) => JSON.stringify(e)).join('\n'));
  return path;
}
const userPrompt = (text) => ({ type: 'user', message: { role: 'user', content: text } });
const toolResult = () => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } });
const askCall = () => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x', name: 'AskUserQuestion', input: {} }] } });
const textReply = (text) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } });

test('hook: a turn that already asked through AskUserQuestion is warned, not sent back', () => {
  const asked = transcript([userPrompt('review it'), askCall(), toolResult(), textReply(ASK_REPLY)]);
  const out = JSON.parse(runEnv({ ...stop(ASK_REPLY), transcript_path: asked }).stdout);
  assert.equal(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /already asked through AskUserQuestion/);
  const earlier = transcript([userPrompt('first'), askCall(), toolResult(), userPrompt('second'), textReply(ASK_REPLY)]);
  assert.ok(JSON.parse(runEnv({ ...stop(ASK_REPLY), transcript_path: earlier }).stdout).hookSpecificOutput, 'an ask in an earlier turn does not count');
});

test('hook: an interrupt or a sidechain entry does not reset the turn', () => {
  const interrupted = transcript([userPrompt('go'), askCall(), toolResult(), { type: 'user', message: { role: 'user', content: '[Request interrupted by user]' } }, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } }, { type: 'user', isSidechain: true, message: { role: 'user', content: 'sub task' } }, textReply(ASK_REPLY)]);
  const out = JSON.parse(runEnv({ ...stop(ASK_REPLY), transcript_path: interrupted }).stdout);
  assert.equal(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /already asked/);
});

test('hook: the feedback states the rule as fact, not as commands', () => {
  const ctx = JSON.parse(runEnv(stop(ASK_REPLY)).stdout).hookSpecificOutput.additionalContext;
  assert.match(ctx, /^Khubaib's rule:/);
  assert.doesNotMatch(ctx, /^Ask |Then end the reply/);
});

test('hook: an unreadable transcript still sends the reply back and says so', () => {
  const out = JSON.parse(runEnv({ ...stop(ASK_REPLY), transcript_path: '/nonexistent/t.jsonl' }).stdout);
  assert.ok(out.hookSpecificOutput);
  assert.match(out.systemMessage, /could not read the transcript/);
});

test('hook: a broken input warns clearly and does not send the reply back', () => {
  for (const input of ['not json', 'null', JSON.stringify({ stop_hook_active: false })]) {
    const r = run(input);
    assert.equal(r.status, 0, input);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput, undefined, 'never sends back on its own failure');
    assert.match(out.systemMessage, /ask-via-tool guard failed, so this reply was not checked/);
  }
});

test('a long reply is checked quickly, even with pathological brackets', () => {
  for (const text of ['['.repeat(50000), '[a]('.repeat(12000), `${'word '.repeat(10000)}?`, `'${'w '.repeat(25000)}?`, `'a b c' ${"'x ".repeat(10000)}`]) {
    const start = process.cpuUsage();
    findPlainAsk(text);
    const { user, system } = process.cpuUsage(start);
    const ms = (user + system) / 1000;
    assert.ok(ms < 300, `${text.slice(0, 8)}… took ${ms} ms of processor time`);
  }
});

test('hook: a broken marker does not switch the check off, and every reply carries the warning', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ask-repo-'));
  assert.equal(spawnSync('git', ['init', '-q', cwd]).status, 0);
  writeFileSync(join(cwd, '.git', 'outerkit-work.json'), '{');
  const warning = /the marker file .*outerkit-work\.json can't be read/;
  const asked = JSON.parse(runEnv({ ...stop(ASK_REPLY), cwd, session_id: 'broken-marker', prompt_id: 'p1' }).stdout);
  assert.ok(asked.hookSpecificOutput);
  assert.match(asked.systemMessage, warning);
  const quiet = JSON.parse(runEnv({ ...stop('Merged and cleaned up.'), cwd }).stdout);
  assert.equal(quiet.hookSpecificOutput, undefined);
  assert.match(quiet.systemMessage, warning);
});
