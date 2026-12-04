// Tests for the ask-via-tool Stop hook. Run: node --test plugins/khubaib/skills/adhd-replies/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findPlainAsk } from './ask-via-tool.mjs';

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

test('hook: blocks with a reason for Claude and a warning for the user, every time', () => {
  for (const active of [false, true]) {
    const r = run(stop('Tests pass. Should I merge it now?', active));
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.decision, 'block');
    assert.match(out.reason, /AskUserQuestion/);
    assert.match(out.reason, /Should I merge it now\?/);
    assert.match(out.systemMessage, active ? /blocked again/ : /blocked/);
    assert.match(out.systemMessage, /ask-via-tool\.mjs/, 'says where to tune it');
  }
});

test('hook: silent when the reply asks nothing', () => {
  const r = run(stop('Merged and cleaned up.'));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('hook: a broken input warns clearly and does not block', () => {
  for (const input of ['not json', 'null', JSON.stringify({ stop_hook_active: false })]) {
    const r = run(input);
    assert.equal(r.status, 0, input);
    const out = JSON.parse(r.stdout);
    assert.equal(out.decision, undefined, 'never blocks on its own failure');
    assert.match(out.systemMessage, /ask-via-tool guard failed, so this reply was not checked/);
  }
});
