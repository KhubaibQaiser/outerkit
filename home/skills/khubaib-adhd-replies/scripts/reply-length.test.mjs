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
