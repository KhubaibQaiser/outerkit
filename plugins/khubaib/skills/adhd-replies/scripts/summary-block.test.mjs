// Tests for the summary-block Stop hook. Run: node --test plugins/khubaib/skills/adhd-replies/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));
process.env.XDG_CONFIG_HOME = process.env.OUTERKIT_STATE_DIR;

const script = fileURLToPath(new URL('./summary-block.mjs', import.meta.url));
const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of prose.`).join('\n');

function run(payload, env = {}) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [script], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'cli', ...env } });
}
const stop = (msg, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: msg, ...extra });
const sentBack = (r) => r.stdout !== '' && JSON.parse(r.stdout).hookSpecificOutput?.hookEventName === 'Stop';
const silent = (r) => r.status === 0 && r.stdout === '';
const BLOCK = '**At a glance**\nTests pass. One risk: the migration is not reversible.';

test('a reply of 6 prose lines or fewer needs no block', () => {
  for (const n of [1, 5, 6]) assert.ok(silent(run(stop(lines(n)))), `${n} lines`);
});

test('a 7-line reply with no block is sent back as Stop feedback, with a warning for the user', () => {
  const r = run(stop(lines(7)));
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, undefined, 'feedback, not a hook error');
  assert.match(out.hookSpecificOutput.additionalContext, /^Khubaib's rule:/);
  assert.match(out.hookSpecificOutput.additionalContext, /7 prose lines/);
  assert.match(out.hookSpecificOutput.additionalContext, /Send only the block/);
  assert.match(out.systemMessage, /summary-block guard sent back a reply: 7 prose lines and no block/);
  assert.match(out.systemMessage, /summary-block\.mjs/, 'says where to tune it');
});

test('the feedback lists the visuals the block may use', () => {
  const ctx = JSON.parse(run(stop(lines(9))).stdout).hookSpecificOutput.additionalContext;
  for (const word of [/table/, /ASCII/, /progress/, /Mermaid/, /chart/]) assert.match(ctx, word);
});

test('a block counts in every label form', () => {
  const forms = [
    '**At a glance**\nTests pass.',
    '**At a glance:**\nTests pass.',
    '__At a glance__\nTests pass.',
    '### At a glance\nTests pass.',
    'At a glance:\nTests pass.',
    '**At a glance:** Tests pass.',
    '**at a glance**\nTests pass.',
  ];
  for (const form of forms) assert.ok(silent(run(stop(`${lines(8)}\n\n${form}`))), form);
});

test('a block with only a diagram in a code fence under the label counts', () => {
  assert.ok(silent(run(stop(`${lines(8)}\n\n**At a glance**\n\`\`\`\nA -> B -> C\n\`\`\``))));
  assert.ok(silent(run(stop(`${lines(8)}\n\n**At a glance**\n| step | state |\n|---|---|\n| build | done |`))));
});

test('a label with nothing after it is an empty block', () => {
  const out = JSON.parse(run(stop(`${lines(8)}\n\n**At a glance**`)).stdout);
  assert.match(out.systemMessage, /8 prose lines and an empty block/);
  assert.match(out.hookSpecificOutput.additionalContext, /empty block/);
  assert.ok(sentBack(run(stop(`${lines(8)}\n\n**At a glance:**   `))));
});

test('"at a glance" inside a sentence is not a label', () => {
  assert.ok(sentBack(run(stop(`${lines(8)}\nAt a glance, the tests pass.`))));
  assert.ok(sentBack(run(stop(`${lines(8)}\nSee the table at a glance: it is green.`))));
});

test('a label inside a code fence does not count', () => {
  assert.ok(sentBack(run(stop(`${lines(8)}\n\`\`\`\n**At a glance**\nDone.\n\`\`\``))));
});

test('the last label decides', () => {
  assert.ok(sentBack(run(stop(`${lines(8)}\n**At a glance**\nok\n\n**At a glance**`))));
  assert.ok(silent(run(stop(`${lines(8)}\n**At a glance**\n\n${BLOCK}`))));
});

test('a broken reply is sent back once a turn, then stands with a notice naming the rule, and both are logged', () => {
  for (const CLAUDE_CODE_ENTRYPOINT of ['claude-desktop', 't3-code']) {
    const turn = { session_id: `once-${CLAUDE_CODE_ENTRYPOINT}`, prompt_id: 'p1' };
    assert.ok(sentBack(run(stop(lines(12), turn), { CLAUDE_CODE_ENTRYPOINT })));
    const second = run(stop(lines(12), { ...turn, stop_hook_active: true }), { CLAUDE_CODE_ENTRYPOINT });
    assert.equal(sentBack(second), false, second.stdout);
    assert.match(JSON.parse(second.stdout).systemMessage, /already sent a reply back in this turn.*12 prose lines and no block/);
    assert.ok(sentBack(run(stop(lines(12), { ...turn, prompt_id: 'p2' }), { CLAUDE_CODE_ENTRYPOINT })), 'a new turn');
    const logged = readFileSync(join(process.env.OUTERKIT_STATE_DIR, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((line) => line.sessionId === turn.session_id);
    assert.deepEqual(logged.map((line) => `${line.decision} ${line.rule}`), ['sendback no-block', 'sendback-capped no-block', 'sendback no-block']);
  }
});

test("another stop hook's send-back does not use up this check's one", () => {
  const out = JSON.parse(run(stop(lines(12), { session_id: 'other-hook', prompt_id: 'p1', stop_hook_active: true })).stdout);
  assert.ok(out.hookSpecificOutput);
  assert.doesNotMatch(out.systemMessage, /repeat|again/);
});

function repo(marker) {
  const cwd = mkdtempSync(join(tmpdir(), 'sb-repo-'));
  assert.equal(spawnSync('git', ['init', '-q', cwd]).status, 0);
  if (marker !== undefined) writeFileSync(join(cwd, '.git', 'outerkit-work.json'), marker);
  return cwd;
}

test('a marked workflow thread is left alone, because the workflow reads the reply', () => {
  const marked = repo(JSON.stringify({ planFolder: 'docs/plans/work', role: 'builder', checkout: '.' }));
  assert.ok(silent(run(stop(lines(12), { cwd: marked }))));
});

test('a repository with no marker is checked', () => {
  assert.ok(sentBack(run(stop(lines(12), { cwd: repo() }))));
});

test('a broken marker does not switch the check off, and every reply carries the warning', () => {
  const cwd = repo('{');
  const warning = /the marker file .*outerkit-work\.json can't be read/;
  const long = JSON.parse(run(stop(lines(12), { cwd, session_id: 'broken-marker', prompt_id: 'p1' })).stdout);
  assert.ok(long.hookSpecificOutput);
  assert.match(long.systemMessage, /12 prose lines and no block/);
  assert.match(long.systemMessage, warning);
  const short = JSON.parse(run(stop(lines(2), { cwd })).stdout);
  assert.equal(short.hookSpecificOutput, undefined);
  assert.match(short.systemMessage, warning);
});

test('a capped reply says when the send-back marker was not used', () => {
  const out = JSON.parse(run(stop(lines(12), { stop_hook_active: true })).stdout);
  assert.equal(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /already sent a reply back.*The send-back marker was not used: invalid session id/);
});

test('both checks send the same turn back once each', () => {
  const reply = stop(`${lines(12)}\nShould I merge it now?`, { session_id: 'both-checks', prompt_id: 'p1' });
  assert.ok(sentBack(run(reply)));
  assert.ok(sentBack(runAsk(reply)));
});

test('a headless run is left alone, because nobody reads a recap there', () => {
  assert.ok(silent(run(stop(lines(12)), { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' })));
});

test('a broken input warns clearly and does not send the reply back', () => {
  for (const bad of ['not json', '{}', JSON.stringify({ stop_hook_active: false }), 'null', '[]', '"x"', '3']) {
    const r = run(bad);
    assert.equal(r.status, 0, bad);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput, undefined, 'never sends back on its own failure');
    assert.match(out.systemMessage, /summary-block guard failed, so this reply was not checked/);
  }
});

// ---- what counts as a prose line ----

test('a long table with 3 prose lines passes', () => {
  const table = ['| a | b |', '|---|---|', ...Array.from({ length: 20 }, () => '| 1 | 2 |')].join('\n');
  assert.ok(silent(run(stop(`${lines(3)}\n\n${table}`))));
});

test('code blocks, headings and link-only lines are not counted', () => {
  const code = ['```js', ...Array.from({ length: 30 }, () => 'const x = 1;'), '```'].join('\n');
  const extras = '# Title\n[the report](notes/report.md)\n![chart](chart.png)\nhttps://example.com/x';
  assert.ok(silent(run(stop(`${lines(4)}\n${code}\n${extras}`))));
});

test('bullets, blockquotes and numbered lists count', () => {
  for (const make of [(i) => `- item ${i}`, (i) => `> quote ${i}`, (i) => `${i + 1}. step`]) {
    assert.ok(sentBack(run(stop(Array.from({ length: 10 }, (_, i) => make(i)).join('\n')))));
  }
});

const fenced = (n, body) => `${'`'.repeat(n)}\n${body}\n${'`'.repeat(n)}`;

test('a 3-backtick block inside a 4-backtick block does not close it early', () => {
  // The 20 lines after the inner fence only stay hidden if the check keeps the outer block open.
  const inner = `${lines(3)}\n\`\`\`js\ncode\n\`\`\`\n${lines(20)}`;
  assert.ok(silent(run(stop(`${lines(2)}\n${fenced(4, inner)}\n${lines(2)}`))));
});

test('a ~~~ line inside a backtick fence does not close it', () => {
  const body = `${lines(2)}\n~~~\n${lines(20)}`;
  assert.ok(silent(run(stop(`${lines(2)}\n${fenced(3, body)}\n${lines(2)}`))));
});

test('a line that starts with an inline code span is not a fence opener', () => {
  assert.ok(sentBack(run(stop(`${lines(2)}\n\`\`\`x\`\`\` then prose\n${lines(12)}\n\`\`\``))));
});

test('an unclosed fence counts the rest as prose', () => {
  assert.ok(sentBack(run(stop(`${lines(2)}\n\`\`\`\n${lines(12)}`))));
});

test('a closing fence with an info string does not close the block', () => {
  const body = `${lines(2)}\n\`\`\`js\n${lines(20)}`;
  assert.ok(silent(run(stop(`${lines(2)}\n${fenced(3, body)}\n${lines(2)}`))));
});

test('an empty message passes', () => {
  assert.ok(silent(run(stop(''))));
});

test('CRLF line endings are counted per line', () => {
  assert.ok(sentBack(run(stop(lines(12).replace(/\n/g, '\r\n')))));
  assert.ok(silent(run(stop(lines(5).replace(/\n/g, '\r\n')))));
});

test('exactly 6 prose lines passes, 7 is sent back', () => {
  assert.ok(silent(run(stop(lines(6)))));
  assert.ok(sentBack(run(stop(lines(7)))));
});

test('a long single line counts as ceil(length / 100) lines', () => {
  assert.ok(silent(run(stop('a'.repeat(600))))); // 6 lines
  assert.ok(sentBack(run(stop('a'.repeat(601))))); // 7 lines
});

test('"#1 failure" and "|x| is large" are prose, not heading or table', () => {
  assert.ok(sentBack(run(stop(Array.from({ length: 5 }, () => '#1 failure is X\n|x| is large').join('\n')))));
});

test('very long table rows, headings and link-only lines count, short ones are free', () => {
  assert.ok(sentBack(run(stop(`| ${'a'.repeat(900)} |`))));
  assert.ok(sentBack(run(stop(`# ${'a'.repeat(900)}`))));
  assert.ok(sentBack(run(stop(`[${'a'.repeat(900)}](x.png)`))));
  assert.ok(silent(run(stop('| short row |'))));
});

test('headings and table rows over 100 characters count, at 100 they are free; link-only lines at 200', () => {
  const rows = (len) => Array.from({ length: 5 }, () => `|${'a'.repeat(len - 2)}|`).join('\n');
  const heads = (len) => Array.from({ length: 5 }, () => `# ${'a'.repeat(len - 2)}`).join('\n');
  const links = (len) => Array.from({ length: 5 }, () => `[${'a'.repeat(len - 9)}](x.png)`).join('\n');
  for (const f of [rows, heads]) {
    assert.ok(silent(run(stop(f(100)))));
    assert.ok(sentBack(run(stop(f(101)))));
  }
  assert.ok(silent(run(stop(links(200)))));
  assert.ok(sentBack(run(stop(links(201)))));
});

test('runs when invoked through a symlink to the script', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-link-'));
  try {
    const link = join(dir, 'summary-block.mjs');
    symlinkSync(script, link);
    const r = spawnSync(process.execPath, [link], { input: JSON.stringify(stop(lines(12))), encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'cli' } });
    assert.equal(r.status, 0);
    assert.ok(sentBack(r));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runs from a plain copy of the script, as in the plugin cache', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-copy-'));
  try {
    // The plugin cache copies the whole plugin, so the copy keeps the host edge at its relative path.
    const copy = join(dir, 'skills', 'adhd-replies', 'scripts', 'summary-block.mjs');
    mkdirSync(join(dir, 'skills', 'adhd-replies', 'scripts'), { recursive: true });
    copyFileSync(script, copy);
    copyFileSync(fileURLToPath(new URL('./sendback-cap.mjs', import.meta.url)), join(dir, 'skills', 'adhd-replies', 'scripts', 'sendback-cap.mjs'));
    copyFileSync(fileURLToPath(new URL('./workflow-marker.mjs', import.meta.url)), join(dir, 'skills', 'adhd-replies', 'scripts', 'workflow-marker.mjs'));
    cpSync(fileURLToPath(new URL('../../../lib/', import.meta.url)), join(dir, 'lib'), { recursive: true });
    const r = spawnSync(process.execPath, [copy], { input: JSON.stringify(stop(lines(12))), encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'cli' } });
    assert.equal(r.status, 0);
    assert.ok(sentBack(r));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- Review round 1 (PR 39): the block must be short and come last ----

const askScript = fileURLToPath(new URL('./ask-via-tool.mjs', import.meta.url));
const runAsk = (payload) => spawnSync(process.execPath, [askScript], { input: JSON.stringify(payload), encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'cli' } });

test('a summary placed first, with the body after it, is sent back', () => {
  const r = run(stop(`**At a glance**\nDone.\n\n${lines(16)}`));
  assert.ok(sentBack(r));
  assert.match(JSON.parse(r.stdout).systemMessage, /17 prose lines and a block that is too long \(17 prose lines after the label, the most is 5\)/);
});

test('a heading after the label is sent back, because more body follows the block', () => {
  const r = run(stop(`${lines(8)}\n**At a glance**\nDone.\n## Details\n${lines(10)}`));
  assert.match(JSON.parse(r.stdout).systemMessage, /a heading after the label/);
  assert.ok(sentBack(run(stop(`${lines(8)}\n**At a glance**\n## Next`))));
});

test('a block takes at most 5 prose lines: 5 passes, 6 is sent back', () => {
  assert.ok(silent(run(stop(`${lines(8)}\n**At a glance**\n${lines(5)}`))));
  assert.ok(sentBack(run(stop(`${lines(8)}\n**At a glance**\n${lines(6)}`))));
});

test('fences, table rows and link-only lines under the label are free, so a visual never trips the check', () => {
  const diagram = `\`\`\`text\n${lines(30)}\n\`\`\``;
  const table = ['| a | b |', '|---|---|', ...Array.from({ length: 12 }, () => '| 1 | 2 |')].join('\n');
  assert.ok(silent(run(stop(`${lines(8)}\n**At a glance**\nDone.\n${diagram}\n${table}\n[the report](notes/report.md)`))));
});

test('text on the label line counts toward the block, so a long same-line summary is sent back', () => {
  assert.ok(sentBack(run(stop(`${lines(7)}\n**At a glance:** ${'a'.repeat(900)}`))));
  assert.ok(silent(run(stop(`${lines(7)}\n**At a glance:** Tests pass.`))));
});

test('junk under the label is not content: a rule, a bare quote marker', () => {
  for (const junk of ['---', '***', '> ', '>>']) {
    const r = run(stop(`${lines(8)}\n**At a glance**\n${junk}`));
    assert.match(JSON.parse(r.stdout).systemMessage, /8 prose lines and an empty block|prose lines and an empty block/, JSON.stringify(junk));
  }
});

test('the label line itself is not counted: 6 prose lines and a bare label pass', () => {
  assert.ok(silent(run(stop(`${lines(6)}\n**At a glance**`))));
});

test('every common label form is accepted', () => {
  const forms = [
    '**At a glance.**', '### **At a glance**', '*At a glance*', '_At a glance_', 'At a glance', 'At a glance:',
    '**At  a  glance**', '> **At a glance**', '- **At a glance**', '1. **At a glance**', '- At a glance: Tests pass.', 'AT A GLANCE',
  ];
  for (const form of forms) assert.ok(silent(run(stop(`${lines(8)}\n\n${form}\nTests pass.`))), form);
});

test('lines that only begin with the words are not labels', () => {
  for (const s of ['At a glance, the tests pass.', 'At a glance this looks fine.', 'At a glanceable table.', 'At a glance. Tests pass.']) {
    assert.ok(sentBack(run(stop(`${lines(8)}\n${s}`))), s);
  }
});

test('CRLF line endings work for the label and the block', () => {
  assert.ok(silent(run(stop(`${lines(8)}\n\n**At a glance**\nDone.`.replace(/\n/g, '\r\n')))));
});

test('the follow-up that holds only the block passes, even on a repeat', () => {
  assert.ok(silent(run(stop('**At a glance**\nFixed and tested. Risk: none open.', { stop_hook_active: true }))));
});

test('the feedback names the label forms, says the block comes last, and asks for statements', () => {
  const ctx = JSON.parse(run(stop(lines(9))).stdout).hookSpecificOutput.additionalContext;
  assert.match(ctx, /the block comes last/);
  assert.match(ctx, /\*\*At a glance\*\*, ### At a glance or "At a glance:" on its own line/);
  assert.match(ctx, /each a statement/);
});

test('with the ask guard on the same reply: a statement next step passes both, a question is caught by the ask guard only', () => {
  const ok = stop(`${lines(8)}\n**At a glance**\nFixed. Next: run the live check.`);
  assert.ok(silent(run(ok)));
  assert.equal(runAsk(ok).stdout, '');
  const asks = stop(`${lines(8)}\n**At a glance**\nFixed. Next: want me to run the live check?`);
  assert.ok(silent(run(asks)));
  assert.ok(JSON.parse(runAsk(asks).stdout).hookSpecificOutput.additionalContext.includes('AskUserQuestion'));
});

// ---- Narrow check (PR 39) ----

test('wide table rows under the label are free, at any width', () => {
  const wide = (cols) => `| ${Array.from({ length: cols }, (_, i) => `column ${i} with some text`).join(' | ')} |`;
  const rows = [wide(6), wide(6), wide(6), wide(6)].join('\n');
  assert.ok(wide(6).length > 150);
  assert.ok(silent(run(stop(`${lines(10)}\n**At a glance**\nDone.\n${rows}`))));
});

test('an empty code fence under the label is not content', () => {
  const r = run(stop(`${lines(10)}\n**At a glance**\n\`\`\`\n\`\`\``));
  assert.match(JSON.parse(r.stdout).systemMessage, /an empty block/);
  assert.ok(sentBack(run(stop(`${lines(10)}\n**At a glance**\n\`\`\`\n\n\`\`\``))));
});

test('a long run of emphasis marks with a bare CR in the line does not hang the label check', () => {
  const started = Date.now();
  for (const tail of ['x\ry', 'x\u2028y', '']) {
    run(stop(`${lines(8)}\nAt a glance${'*'.repeat(60)}${tail}`));
  }
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
});

test('a Mermaid fence and a legend line under the label pass', () => {
  assert.ok(silent(run(stop(`${lines(8)}\n**At a glance**\nDone.\n\`\`\`mermaid\nflowchart LR\n  A --> B\n\`\`\`\n*Legend: done, running, next.*`))));
});

test('the SKILL.md example passes its own rules once its body is long enough to need the block', () => {
  const skill = readFileSync(fileURLToPath(new URL('../SKILL.md', import.meta.url)), 'utf8');
  const example = skill.match(/````markdown\n([\s\S]*?)\n````/)?.[1];
  assert.ok(example, 'the example is still in SKILL.md');
  const long = example.replace(/^What changed.*$/m, lines(8));
  assert.ok(long.includes('Line 8 of prose.'));
  assert.ok(silent(run(stop(long))));
  assert.ok(sentBack(run(stop(long.replace('**At a glance**', 'Summary')))), 'without the label it needs the block');
});
