// Tests for the ask-evidence PreToolUse guard. Run: node --test plugins/khubaib/skills/adhd-replies/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { briefProblems } from './ask-evidence.mjs';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));
process.env.XDG_CONFIG_HOME = process.env.OUTERKIT_STATE_DIR;

const script = fileURLToPath(new URL('./ask-evidence.mjs', import.meta.url));
const run = (input) => spawnSync(process.execPath, [script], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });

const GOOD = `# Brief: run the live check

## Problem and evidence
The migration drops a column; the dry run printed "1 column dropped".

## Cause in code
packages/db/migrations/0042.sql:3 drops \`legacy_id\`.

## Standard fix and reference
Expand and contract: "add the new column, backfill, then drop" (https://example.com/docs).

## Exact change
\`\`\`sql
alter table t add column new_id uuid;
\`\`\`

## Question and recommendation
Run the live check before shipping? I recommend yes: the drop can't be undone.
`;

const dir = () => mkdtempSync(join(tmpdir(), 'ask-evidence-'));
const brief = (d, text = GOOD, name = 'ask-2026-12-13-live.md') => {
  const p = join(d, name);
  writeFileSync(p, text);
  return p;
};
const q = (question, first = 'Run it (Recommended)') => ({
  question,
  header: 'Live check',
  multiSelect: false,
  options: [{ label: first, description: 'why' }, { label: 'Ship as is', description: 'why not' }],
});
const ask = (questions, cwd = '/') => ({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', cwd, tool_input: { questions } });
const denied = (r) => {
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  return out.hookSpecificOutput.permissionDecisionReason;
};
const allowed = (r) => {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
};

test('a question that names a complete brief and recommends its first option passes', () => {
  const d = dir();
  allowed(run(ask([q(`Run the live check? Brief: ${brief(d)}`)])));
});

test('a relative brief path is read from the session folder, and quotes or backticks around it are fine', () => {
  const d = dir();
  brief(d);
  allowed(run(ask([q('Run the live check? Brief: `ask-2026-12-13-live.md`')], d)));
  allowed(run(ask([q('Run the live check? Brief: "./ask-2026-12-13-live.md".')], d)));
});

test('headings may carry a number and any case, and the exact change may be only code', () => {
  const d = dir();
  const text = GOOD.replace('## Problem and evidence', '## 1. problem AND evidence').replace('### ', '## ');
  allowed(run(ask([q(`Go? ${brief(d, text)}`)])));
});

test('a heading-like line inside a code block is not a section', () => {
  const d = dir();
  const text = GOOD.replace(/## Cause in code\n[^\n]*\n/, '').replace('alter table t add column new_id uuid;', '# install first\n## Cause in code\nhidden in the code block');
  assert.match(denied(run(ask([q(`Go? ${brief(d, text)}`)]))), /missing the section "Cause in code"/);
  const ok = GOOD.replace('alter table t add column new_id uuid;', '# a shell comment\npnpm add zod');
  allowed(run(ask([q(`Go? ${brief(d, ok, 'ask-ok.md')}`)])));
});

test('review round 1: another .md named before the brief does not hide it', () => {
  const d = dir();
  allowed(run(ask([q(`Put the rule in SKILL.md and README.md? Brief: ${brief(d)}`)])));
  assert.match(denied(run(ask([q('Put the rule in SKILL.md?')], d))), /"Live check": no brief file found among: SKILL\.md/);
});

test('review round 1: sub-headings stay inside their section, and a trailing colon or bold heading counts', () => {
  const d = dir();
  const text = GOOD.replace('```sql', '### Before\nold line\n### After\n```sql').replace('## Problem and evidence', '## **Problem and evidence:**');
  allowed(run(ask([q(`Go? ${brief(d, text)}`)])));
});

test('review round 1: ~ paths, quoted paths with spaces, and a folder named .md', () => {
  const home = mkdtempSync(join(tmpdir(), 'ask-home-'));
  brief(home, GOOD, 'b.md');
  const r = spawnSync(process.execPath, [script], { input: JSON.stringify(ask([q('Go? Brief: ~/b.md')])), encoding: 'utf8', env: { ...process.env, HOME: home } });
  allowed(r);
  const d = mkdtempSync(join(tmpdir(), 'ask space '));
  allowed(run(ask([q(`Go? Brief: "${brief(d)}"`)])));
  const folder = join(dir(), 'x.md');
  mkdirSync(folder);
  assert.match(denied(run(ask([q(`Go? Brief: ${folder}`)]))), /no brief file found/);
});

test('review round 1: a section that starts with n/a or TBD and adds words is still n/a', () => {
  for (const filler of ['n/a - because nothing changes', 'TBD: later', 'N/A, see above']) {
    const d = dir();
    const text = GOOD.replace(/## Cause in code\n[^\n]*\n/, `## Cause in code\n${filler}\n`);
    assert.match(denied(run(ask([q(`Go? ${brief(d, text)}`)]))), /"Cause in code" is empty or says n\/a/, filler);
  }
});

test('review round 2: content that starts like a filler word is content', () => {
  for (const content of ['- bullet one\n- bullet two', '- one bullet', 'None of the callers check it. See a.ts:3', 'Todo items vanish on reload', "Na'vi text breaks"]) {
    const d = dir();
    const text = GOOD.replace(/## Problem and evidence\n[^\n]*\n/, `## Problem and evidence\n${content}\n`);
    allowed(run(ask([q(`Go? ${brief(d, text)}`)])));
  }
});

test('review round 2: a path in bold or italics, or after an apostrophe, is found', () => {
  const d = dir();
  brief(d, GOOD, 'ok.md');
  for (const question of ['Go? Brief: **ok.md**', 'Go? Brief: _ok.md_', "Don't use ok.md's old version?"]) allowed(run(ask([q(question)], d)));
});

test('review round 3: filler words glued to text, and multi-line sections, are content', () => {
  for (const content of ['None-of-the-callers use it', 'todo-list items remain', 'TBD.md covers it', '- -1 retries', 'n/a\n- real bullet']) {
    const d = dir();
    const text = GOOD.replace(/## Problem and evidence\n[^\n]*\n/, `## Problem and evidence\n${content}\n`);
    allowed(run(ask([q(`Go? ${brief(d, text)}`)])));
  }
});

test('review round 3: a filler written as a bullet is still filler', () => {
  for (const filler of ['- n/a', '- none', '* TBD', '- n/a - nothing to say']) {
    const d = dir();
    const text = GOOD.replace(/## Cause in code\n[^\n]*\n/, `## Cause in code\n${filler}\n`);
    assert.match(denied(run(ask([q(`Go? ${brief(d, text)}`)]))), /"Cause in code" is empty or says n\/a/, filler);
  }
});

test('review round 3: a brief whose name starts with an underscore is found', () => {
  const d = dir();
  brief(d, GOOD, '_draft.md');
  allowed(run(ask([q('Go? Brief: _draft.md')], d)));
});

const withFix = (body) => GOOD.replace(/## Standard fix and reference\n[^\n]*\n/, `## Standard fix and reference\n${body}\n`);
const fixProblem = /the section "Standard fix and reference" needs an http\(s\) link to the library official docs/;

test('"none found" with a reason is a valid standard fix', () => {
  const d = dir();
  allowed(run(ask([q(`Go? ${brief(d, withFix('None found after searching the framework docs.'))}`)])));
  allowed(run(ask([q(`Go? ${brief(d, withFix('- none found: the docs list no stable API for this'))}`)])));
});

test('the standard fix needs a docs link, or "none found" and a reason', () => {
  const d = dir();
  for (const body of ['None found', 'None found.', 'none found: no docs', 'Use the usual pattern.', 'See the Next.js docs.', 'ftp://example.com/docs', 'https://']) {
    assert.match(denied(run(ask([q(`Go? ${brief(d, withFix(body))}`)]))), fixProblem, body);
  }
});

test('the deny text says a repo file path alone is not enough', () => {
  const d = dir();
  assert.match(denied(run(ask([q(`Go? ${brief(d, withFix('See packages/db/migrations/0042.sql:3'))}`)]))), /official docs, or "none found, <reason>".*repo file path alone is not enough/);
});

test('any http(s) link satisfies the standard fix, anywhere in the section', () => {
  const d = dir();
  allowed(run(ask([q(`Go? ${brief(d, withFix('Use the documented option, see http://example.com/docs/x.'))}`)])));
  allowed(run(ask([q(`Go? ${brief(d, withFix('Quote: "use X".\n\nSource: <https://example.com/docs>'))}`)])));
});

test('a question that names no brief is sent back', () => {
  const reason = denied(run(ask([q('Run the live check?')])));
  assert.match(reason, /"Live check": names no brief file/);
  assert.match(reason, /khubaib:adhd-replies rule 5/);
});

test('a brief that does not exist is sent back', () => {
  const reason = denied(run(ask([q('Go? Brief: /nowhere/ask-x.md')])));
  assert.match(reason, /no brief file found among: \/nowhere\/ask-x\.md/);
});

test('a missing section is named', () => {
  const d = dir();
  const text = GOOD.replace(/## Cause in code\n[^\n]*\n/, '');
  const reason = denied(run(ask([q(`Go? ${brief(d, text)}`)])));
  assert.match(reason, /missing the section "Cause in code"/);
});

test('an empty section, or one that only says n/a, none or TBD, is named', () => {
  for (const filler of ['', 'n/a', 'N/A.', 'none', 'TBD', '-', 'na']) {
    const d = dir();
    const text = GOOD.replace(/## Exact change\n```sql\n[^`]*```\n/, `## Exact change\n${filler}\n`);
    const reason = denied(run(ask([q(`Go? ${brief(d, text)}`)])));
    assert.match(reason, /the section "Exact change" is empty or says n\/a/, filler);
  }
});

test('"none found" counts only for the standard fix', () => {
  const d = dir();
  const text = GOOD.replace(/## Cause in code\n[^\n]*\n/, '## Cause in code\nNone found.\n');
  assert.match(denied(run(ask([q(`Go? ${brief(d, text)}`)]))), /"Cause in code" is empty or says n\/a/);
});

test('a first option without "(Recommended)" is sent back', () => {
  const d = dir();
  const reason = denied(run(ask([q(`Go? ${brief(d)}`, 'Run it')])));
  assert.match(reason, /first option does not end in "\(Recommended\)"/);
});

test('every question is checked, and each problem names its question', () => {
  const d = dir();
  const good = q(`Go? ${brief(d)}`);
  const bad = { ...q('Name it?'), header: 'Name' };
  const reason = denied(run(ask([good, bad])));
  assert.match(reason, /"Name": names no brief file/);
  assert.doesNotMatch(reason, /"Live check"/);
});

test('briefProblems lists every problem of one question', () => {
  const problems = briefProblems(q('Go?', 'Run it'), '/');
  assert.deepEqual(problems, ['names no brief file (.md)', 'first option does not end in "(Recommended)"']);
});

test('other tools and other events pass silently', () => {
  allowed(run({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } }));
  allowed(run({ hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: [q('Go?')] } }));
});

test('unreadable input is a guard fault: one line, exit 1, and the question is not blocked', () => {
  for (const input of ['not json', JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: {} })]) {
    const r = run(input);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /^ask-evidence: .+\n$/);
  }
});
