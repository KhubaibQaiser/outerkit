// Tests for the reply-length Stop hook. Run: node --test plugins/khubaib/skills/adhd-replies/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./reply-length.mjs', import.meta.url));
const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of prose.`).join('\n');

function run(payload, env = {}, spawnCwd) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [script], { input, encoding: 'utf8', cwd: spawnCwd, env: { ...process.env, KHUBAIB_REPLY_CAP: '', ...env } });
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
  // The 20 lines after the inner fence only stay hidden if the length check keeps the outer block open.
  const inner = `${lines(3)}\n\`\`\`js\ncode\n\`\`\`\n${lines(20)}`;
  assert.equal(run(stop(`${lines(2)}\n${fenced(4, inner)}\n${lines(2)}`)).stdout, '');
});

test('a ~~~ line inside a backtick fence does not close it', () => {
  // Hidden only if the fence-character check keeps the backtick block open.
  const body = `${lines(2)}\n~~~\n${lines(20)}`;
  assert.equal(run(stop(`${lines(2)}\n${fenced(3, body)}\n${lines(2)}`)).stdout, '');
});

test('a line that starts with an inline code span is not a fence opener', () => {
  const r = run(stop(`${lines(2)}\n\`\`\`x\`\`\` then prose\n${lines(12)}\n\`\`\``));
  assert.equal(JSON.parse(r.stdout).decision, 'block');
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

test('very long table rows, headings and link-only lines count', () => {
  assert.equal(JSON.parse(run(stop(`| ${'a'.repeat(900)} |`)).stdout).decision, 'block');
  assert.equal(JSON.parse(run(stop(`# ${'a'.repeat(900)}`)).stdout).decision, 'block');
  assert.equal(JSON.parse(run(stop(`[${'a'.repeat(900)}](x.png)`)).stdout).decision, 'block');
  assert.equal(run(stop('| short row |')).stdout, '');
});

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'rl-'));
  try {
    writeFileSync(join(dir, 'report.md'), 'detail');
    writeFileSync(join(dir, 'my report.md'), 'detail');
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const blocks = (r) => r.stdout !== '' && JSON.parse(r.stdout).decision === 'block';
const longWith = (link) => stop(`${lines(20)}\n${link}`);

test('a link to an existing file inside cwd exempts', () => {
  withDir((dir) => {
    const ok = (link) => assert.equal(run({ ...longWith(link), cwd: dir }).stdout, '', link);
    ok(`Detail: [report](${join(dir, 'report.md')})`);
    ok('Detail: [report](report.md)');
    ok('[report](report.md:12#top)');
    ok(`[report](file://${join(dir, 'report.md')})`);
    ok('[report](report.md "the report")');
    ok('[report](<my report.md>)');
    ok('[report](my%20report.md)');
    ok('[report](sub/../report.md)');
  });
});

test('a file outside cwd, or reached with .. out of it, does not exempt', () => {
  withDir((dir) => {
    const sub = join(dir, 'sub');
    mkdirSync(sub);
    assert.ok(blocks(run({ ...longWith(`[x](${join(dir, 'report.md')})`), cwd: sub })));
    assert.ok(blocks(run({ ...longWith('[x](../report.md)'), cwd: sub })));
    assert.ok(blocks(run({ ...longWith('[x](../sub/inside.md)'), cwd: sub }))); // inside.md missing
    writeFileSync(join(sub, 'inside.md'), 'x');
    assert.equal(run({ ...longWith('[x](../sub/inside.md)'), cwd: sub }).stdout, '');
  });
});

test('a symlink inside cwd that points outside does not exempt', () => {
  withDir((dir) => {
    const sub = join(dir, 'sub');
    mkdirSync(sub);
    symlinkSync(join(dir, 'report.md'), join(sub, 'link.md'));
    assert.ok(blocks(run({ ...longWith('[x](link.md)'), cwd: sub })));
  });
});

test('no cwd means no exemption, even for an absolute path', () => {
  withDir((dir) => assert.ok(blocks(run(longWith(`[x](${join(dir, 'report.md')})`)))));
});

test('a leading // does not exempt even when the path is a real file in cwd', () => {
  withDir((dir) => assert.ok(blocks(run({ ...longWith(`[x](/${join(dir, 'report.md')})`), cwd: dir }))));
});

test('a non-file scheme does not exempt even when a file of that name exists', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'ftp:report.md'), 'x');
    assert.ok(blocks(run({ ...longWith('[x](ftp:report.md)'), cwd: dir })));
  });
});

test('a relative cwd does not exempt even when it resolves from the process directory', () => {
  withDir((dir) => {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'report.md'), 'x');
    assert.ok(blocks(run({ ...longWith('[x](report.md)'), cwd: 'sub' }, {}, dir)));
  });
});

test('a closing fence with an info string does not close the block', () => {
  const body = `${lines(2)}\n\`\`\`js\n${lines(20)}`;
  assert.equal(run(stop(`${lines(2)}\n${fenced(3, body)}\n${lines(2)}`)).stdout, '');
});

test('one bad link target does not stop a later valid one', () => {
  withDir((dir) => {
    for (const bad of ['a'.repeat(300) + '.md', 'x\u0000y.md', '%E0%A4%A.md']) {
      assert.equal(run({ ...longWith(`[bad](${bad}) [ok](report.md)`), cwd: dir }).stdout, '', bad.slice(0, 12));
    }
  });
});

test('headings and table rows over 100 characters count, at 100 they are free; link-only lines at 200', () => {
  const rows = (len) => Array.from({ length: 5 }, () => `|${'a'.repeat(len - 2)}|`).join('\n');
  const heads = (len) => Array.from({ length: 5 }, () => `# ${'a'.repeat(len - 2)}`).join('\n');
  const links = (len) => Array.from({ length: 5 }, () => `[${'a'.repeat(len - 9)}](x.png)`).join('\n');
  for (const f of [rows, heads]) {
    assert.equal(run(stop(f(100))).stdout, '');
    assert.ok(blocks(run(stop(f(101)))));
  }
  assert.equal(run(stop(links(200))).stdout, '');
  assert.ok(blocks(run(stop(links(201)))));
});

test('a missing file, a directory, a bare name or a relative path with no cwd does not exempt', () => {
  withDir((dir) => {
    assert.ok(blocks(run({ ...longWith('[x](nope.md)'), cwd: dir })));
    assert.ok(blocks(run({ ...longWith(`[x](${join(dir, 'nope.md')})`), cwd: dir })));
    assert.ok(blocks(run({ ...longWith(`[x](${dir})`), cwd: dir })));
    assert.ok(blocks(run(longWith('[x](report.md)')))); // relative, no cwd
    assert.ok(blocks(run({ ...longWith('[x](report.md)'), cwd: 'relative/dir' })));
  });
});

test('other schemes, //host and http links do not exempt', () => {
  withDir((dir) => {
    for (const t of ['a', 'ftp://a/b', 'javascript:alert(1)', '//host/a', 'https://example.com/x', `mailto:${join(dir, 'report.md')}`]) {
      assert.ok(blocks(run({ ...longWith(`[x](${t})`), cwd: dir })), t);
    }
    assert.ok(blocks(run(longWith('![chart](chart.png)'))));
  });
});

test('a link inside an inline code span does not exempt', () => {
  withDir((dir) => {
    assert.ok(blocks(run({ ...longWith(`See \`[r](${join(dir, 'report.md')})\``), cwd: dir })));
  });
});

test('an unexpected filesystem error exits 1 naming the target, but only after the other targets were tried', { skip: process.getuid?.() === 0 }, () => {
  withDir((dir) => {
    const locked = join(dir, 'locked');
    mkdirSync(locked);
    writeFileSync(join(locked, 'x.md'), 'x');
    chmodSync(locked, 0o000);
    try {
      const alone = run({ ...longWith('[x](locked/x.md)'), cwd: dir });
      assert.equal(alone.status, 1);
      assert.equal(alone.stdout, '');
      assert.match(alone.stderr, /cannot check link target "locked\/x\.md"/);
      const both = run({ ...longWith('[x](locked/x.md) [ok](report.md)'), cwd: dir });
      assert.equal(both.status, 0);
      assert.equal(both.stdout, '');
    } finally {
      chmodSync(locked, 0o755);
    }
  });
});

test('a bad link target alone does not exempt and does not abort the check', () => {
  withDir((dir) => {
    const cases = {
      'name too long': `${'a'.repeat(300)}.md`,
      'NUL byte': 'x\u0000y.md',
      'file used as a directory': 'report.md/zz',
      'malformed percent escape': '%E0%A4%A.md',
    };
    for (const [name, target] of Object.entries(cases)) {
      const r = run({ ...longWith(`[bad](${target})`), cwd: dir });
      assert.equal(r.status, 0, name);
      assert.ok(blocks(r), name);
    }
  });
});

test('a link to a directory inside cwd does not exempt', () => {
  withDir((dir) => {
    mkdirSync(join(dir, 'sub'));
    assert.ok(blocks(run({ ...longWith('[x](sub)'), cwd: dir })));
  });
});

test('an image of a real file in cwd does not exempt', () => {
  withDir((dir) => assert.ok(blocks(run({ ...longWith('![x](report.md)'), cwd: dir }))));
});

test('a file in cwd whose name starts with two dots exempts', () => {
  withDir((dir) => {
    writeFileSync(join(dir, '..notes.md'), 'x');
    assert.equal(run({ ...longWith('[x](..notes.md)'), cwd: dir }).stdout, '');
  });
});

test('runs when invoked through a symlink to the script', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rl-link-'));
  try {
    const link = join(dir, 'reply-length.mjs');
    symlinkSync(script, link);
    const r = spawnSync(process.execPath, [link], { input: JSON.stringify(stop(lines(12))), encoding: 'utf8', env: { ...process.env, KHUBAIB_REPLY_CAP: '' } });
    assert.equal(r.status, 0);
    assert.equal(JSON.parse(r.stdout).decision, 'block');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runs from a plain copy of the script, as in the plugin cache', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rl-copy-'));
  try {
    const copy = join(dir, 'reply-length.mjs');
    copyFileSync(script, copy);
    const r = spawnSync(process.execPath, [copy], { input: JSON.stringify(stop(lines(12))), encoding: 'utf8', env: { ...process.env, KHUBAIB_REPLY_CAP: '' } });
    assert.equal(r.status, 0);
    assert.equal(JSON.parse(r.stdout).decision, 'block');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
