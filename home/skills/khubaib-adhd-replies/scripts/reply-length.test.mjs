// Tests for the reply-length Stop hook. Run: node --test home/skills/khubaib-adhd-replies/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./reply-length.mjs', import.meta.url));
const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of prose.`).join('\n');

function run(payload, env = {}) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [script], { input, encoding: 'utf8', env: { ...process.env, KHUBAIB_REPLY_CAP: '', ...env } });
}
const stop = (msg, extra = {}) => ({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: msg, ...extra });

test('a 5-line reply passes', () => {
  const r = run(stop(lines(5)));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('a 12-line prose reply blocks', () => {
  const r = run(stop(lines(12)));
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /12 prose lines, the cap is 8/);
});

test('a long table with 3 prose lines passes', () => {
  const table = ['| a | b |', '|---|---|', ...Array.from({ length: 20 }, () => '| 1 | 2 |')].join('\n');
  assert.equal(run(stop(`${lines(3)}\n\n${table}`)).stdout, '');
});

test('code blocks, headings and link-only lines are not counted', () => {
  const code = ['```js', ...Array.from({ length: 30 }, () => 'const x = 1;'), '```'].join('\n');
  const extras = '# Title\n[the report](notes/report.md)\n![chart](chart.png)\nhttps://example.com/x';
  assert.equal(run(stop(`${lines(4)}\n${code}\n${extras}`)).stdout, '');
});

test('bullets count', () => {
  const bullets = Array.from({ length: 10 }, (_, i) => `- item ${i}`).join('\n');
  assert.equal(JSON.parse(run(stop(bullets)).stdout).decision, 'block');
});

test('the cap comes from KHUBAIB_REPLY_CAP', () => {
  assert.equal(run(stop(lines(12)), { KHUBAIB_REPLY_CAP: '12' }).stdout, '');
  assert.equal(JSON.parse(run(stop(lines(5)), { KHUBAIB_REPLY_CAP: '4' }).stdout).decision, 'block');
});

test('an active stop hook passes even over the cap', () => {
  const r = run(stop(lines(30), { stop_hook_active: true }));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('unreadable input exits non-zero and does not block', () => {
  for (const bad of ['not json', '{}', JSON.stringify({ stop_hook_active: false })]) {
    const r = run(bad);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /reply-length hook failed/);
  }
});

test('a bad cap exits non-zero and does not block', () => {
  const r = run(stop(lines(30)), { KHUBAIB_REPLY_CAP: 'abc' });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
});

const fenced = (n, body) => `${'`'.repeat(n)}\n${body}\n${'`'.repeat(n)}`;

test('a 3-backtick block inside a 4-backtick block does not close it early', () => {
  const inner = `${lines(20)}\n${fenced(3, 'x')}\n${lines(20)}`;
  assert.equal(run(stop(`${lines(2)}\n${fenced(4, inner)}`)).stdout, '');
});

test('an unclosed fence counts the rest as prose', () => {
  const r = run(stop(`${lines(2)}\n\`\`\`\n${lines(12)}`));
  assert.equal(JSON.parse(r.stdout).decision, 'block');
});

test('blockquotes and numbered lists count', () => {
  const q = Array.from({ length: 10 }, (_, i) => `> quote ${i}`).join('\n');
  const n = Array.from({ length: 10 }, (_, i) => `${i + 1}. step`).join('\n');
  assert.equal(JSON.parse(run(stop(q)).stdout).decision, 'block');
  assert.equal(JSON.parse(run(stop(n)).stdout).decision, 'block');
});

test('an empty message passes', () => {
  assert.equal(run(stop('')).stdout, '');
});

test('CRLF line endings are counted per line', () => {
  assert.equal(JSON.parse(run(stop(lines(12).replace(/\n/g, '\r\n'))).stdout).decision, 'block');
  assert.equal(run(stop(lines(5).replace(/\n/g, '\r\n'))).stdout, '');
});

test('exactly the cap passes, one over blocks', () => {
  assert.equal(run(stop(lines(8))).stdout, '');
  assert.equal(JSON.parse(run(stop(lines(9))).stdout).decision, 'block');
});

test('a long single line counts as ceil(length / 100) lines', () => {
  assert.equal(run(stop('a'.repeat(800))).stdout, ''); // 8 lines
  assert.equal(JSON.parse(run(stop('a'.repeat(801))).stdout).decision, 'block'); // 9 lines
});

test('"#1 failure" and "|x| is large" are prose, not heading or table', () => {
  const text = Array.from({ length: 5 }, () => '#1 failure is X\n|x| is large').join('\n');
  assert.equal(JSON.parse(run(stop(text)).stdout).decision, 'block');
});

test('stop_hook_active as a string is a malformed input: exit 1, no block', () => {
  const r = run(stop(lines(30), { stop_hook_active: 'true' }));
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /stop_hook_active must be a boolean/);
});

test('JSON that is not an object exits 1 without blocking', () => {
  for (const bad of ['null', '[]', '"x"', '3']) {
    const r = run(bad);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /Stop input is not an object/);
  }
});

test('a long reply that links a detail file is exempt', () => {
  assert.equal(run(stop(`${lines(20)}\nFull detail: [report](/work/.agent-notes/report.md)`)).stdout, '');
  assert.equal(run(stop(`${lines(20)}\n[report](notes/report.md)`)).stdout, '');
});

test('a long reply with only an http link or image still blocks', () => {
  assert.equal(JSON.parse(run(stop(`${lines(20)}\nSee [docs](https://example.com/x)`)).stdout).decision, 'block');
  assert.equal(JSON.parse(run(stop(`${lines(20)}\n![chart](chart.png)`)).stdout).decision, 'block');
});
