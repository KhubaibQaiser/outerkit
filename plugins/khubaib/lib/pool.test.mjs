import './test-temp.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { SERVER_LIST_NOTICE, trustedPool } from './pool.mjs';

const WITHOUT = 'Answer no to go on without MCP servers.';
const NONE = 'No MCP servers configured. Use `claude mcp add` to add a server.\n';
const PENDING = '⏸ Pending approval (run `claude` here and approve when asked)';
const HEADING = 'Checking MCP server health…\n\n';
const DIAGNOSTICS = '\nMCP config diagnostics ⚠\n\nFor help configuring MCP servers, see: https://code.claude.com/docs/en/mcp\n\n[Conflicting scopes]\n';
const listing = (...lines) => `${HEADING}${lines.join('\n')}\n`;
const LISTED = listing(
  'zeta: /bin/server --token sekrit-value - ✔ Connected',
  'plugin:kit:docs: https://docs.invalid/mcp (HTTP) - ! Needs authentication',
  'claude.ai Some Drive: https://drive.invalid/mcp - ✘ Connection error',
  'a.b: http://127.0.0.1:1/x - y (HTTP) - ✘ Failed to connect — ECONNREFUSED: refused - retry',
  'quiet: npx quiet - Not checked (folder not trusted; run `claude` here)',
  'half: npx half - ! Connected · tools fetch failed',
  "claude.ai Sam's A/B: Team (+me@work): https://team.invalid/mcp - ✔ Connected",
  `waiting: \${NOPE} - ${PENDING}`,
  'off: /bin/off - ⊘ Disabled for this project (re-enable via /mcp)',
  'blocked: /bin/blocked - ✘ Blocked by enterprise managed policy',
  'no: /bin/no - Rejected (see disabledMcpjsonServers in settings)',
  'empty:  (HTTP) - not configured',
  `sly: x - ✘ Failed to connect — y - ${PENDING}`,
) + DIAGNOSTICS;

function file(path, text = '') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function world({ inventory = [], stdout = NONE, result = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pool-'));
  const env = { HOME: join(root, 'home'), XDG_CONFIG_HOME: join(root, 'config') };
  const calls = [];
  const rows = [];
  const deps = {
    loadInventory: () => ({ skills: inventory }),
    queryRows: () => rows,
    spawn: (command, args, options) => {
      calls.push({ command, args, cwd: options.cwd, env: options.env });
      return { status: 0, stdout, stderr: '', ...result };
    },
  };
  return { root, env, calls, rows, personal: join(env.XDG_CONFIG_HOME, 'outerkit', 'personal'), run: (listServers = true) => trustedPool({ env, repoRoot: root, listServers, deps }) };
}

test('each source appears once with its own source', () => {
  const made = world({ inventory: [{ name: 'built', builtin: true }, { name: 'mine-local' }, { name: 'absent' }], stdout: LISTED });
  const plugin = join(made.root, 'plugins', 'kit');
  made.rows.push({ id: 'kit@market', path: plugin }, { id: 'gone@market', path: join(made.root, 'gone') });
  file(join(made.env.HOME, '.claude', 'skills', 'mine-local', 'SKILL.md'));
  file(join(made.personal, 'skills', 'own', 'SKILL.md'));
  file(join(made.personal, 'skills', 'notes.txt'));
  file(join(plugin, 'skills', 'lint', 'SKILL.md'));
  file(join(plugin, 'skills', 'empty', 'README.md'));
  file(join(plugin, 'extra', 'deep', 'SKILL.md'));
  file(join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ skills: './extra' }));
  const pool = made.run();
  assert.deepEqual(pool.skills, [
    { id: 'built', source: 'inventory' },
    { id: 'kit:deep', source: 'plugin' },
    { id: 'kit:lint', source: 'plugin' },
    { id: 'mine-local', source: 'inventory' },
    { id: 'own', source: 'personal' },
  ]);
  assert.deepEqual(pool.plugins, [{ id: 'kit@market', source: 'plugin' }]);
  assert.deepEqual(pool.mcp, ['a.b', "claude.ai Sam's A/B: Team (+me@work)", 'claude.ai Some Drive', 'half', 'plugin:kit:docs', 'quiet', 'zeta'].map((id) => ({ id, source: 'configured' })));
  assert.doesNotMatch(JSON.stringify(pool), /sekrit|invalid|127\.0|NOPE|waiting|blocked|empty|sly/);
});

test('a skill in two sources keeps the nearest layer', () => {
  const made = world({ inventory: [{ name: 'both', builtin: true }, { name: 'kit:lint' }] });
  const plugin = join(made.root, 'kit');
  made.rows.push({ id: 'kit@market', path: plugin });
  file(join(plugin, 'skills', 'lint', 'SKILL.md'));
  file(join(made.personal, 'skills', 'both', 'SKILL.md'));
  assert.deepEqual(made.run().skills, [{ id: 'both', source: 'personal' }, { id: 'kit:lint', source: 'inventory' }]);
});

test('the listing runs in the project with the given environment, and no servers is an empty list', () => {
  const made = world();
  assert.deepEqual(made.run(), { skills: [], plugins: [], mcp: [] });
  assert.deepEqual(made.calls, [{ command: 'claude', args: ['mcp', 'list'], cwd: made.root, env: made.env }]);
});

test('after a no the command is not run and the pool has no servers', () => {
  const made = world({ inventory: [{ name: 'built', builtin: true }], stdout: LISTED });
  assert.deepEqual(made.run(false), { skills: [{ id: 'built', source: 'inventory' }], plugins: [], mcp: [] });
  assert.deepEqual(made.calls, []);
});

test('an error names the server and the line it could not read', () => {
  assert.throws(world({ stdout: listing('ok: x - ✔ Connected', 'odd: x - ✔ Sleeping') }).run, /server "odd" \(line 2\)/);
  assert.throws(world({ stdout: listing('o<k>: x - ✔ Connected') }).run, /server line 1/);
});

test('the answer must be given, and the notice says what running the command does', () => {
  assert.throws(() => world().run(null), /listServers/);
  assert.match(SERVER_LIST_NOTICE, /claude mcp list/);
  assert.match(SERVER_LIST_NOTICE, /starts the approved/);
});

for (const [name, given] of [
  ['is missing', { result: { status: null, error: new Error('spawnSync claude ENOENT') } }],
  ['fails', { result: { status: 1, stderr: 'boom https://secret.invalid' } }],
  ['is killed', { result: { status: null, signal: 'SIGKILL' } }],
  ['prints nothing', { stdout: '' }],
  ['prints a heading and no server', { stdout: HEADING }],
  ['prints a line with no status', { stdout: listing('ok: x - ✔ Connected', 'https://secret.invalid') }],
  ['prints a status that is not known', { stdout: listing('ok: https://secret.invalid - ✔ Sleeping') }],
  ['prints a status with more after it', { stdout: listing('ok: https://secret.invalid - ✔ Connected later') }],
  ['prints a name with a control character', { stdout: listing('o\u001b[2Kk: https://secret.invalid - ✔ Connected') }],
  ['prints a name with a slash', { stdout: listing('https://secret.invalid/: x - ✔ Connected') }],
  ['prints something unknown after the list', { stdout: `${listing('ok: x - ✔ Connected')}\nlater: https://secret.invalid - ✔ Connected\n` }],
]) {
  test(`a listing that ${name} throws, names the command and prints no address`, () => {
    assert.throws(world(given).run, (error) => /claude mcp list/.test(error.message) && error.message.endsWith(WITHOUT) && !/secret/.test(error.message));
  });
}

for (const [name, servers, said] of [
  ['a command of two lines', { ok: { command: 'secret\nmore' } }, /"ok".*command/],
  ['an argument of two lines', { ok: { command: 'x', args: ['secret\nmore'] } }, /"ok".*argument/],
  ['an address of two lines', { ok: { url: 'https://secret.invalid\r\nmore' } }, /"ok".*address/],
  ['a name of two lines', { 'ok\nmore': { command: 'secret' } }, /"ok\\nmore".*name/],
  ['a name holding the separator', { 'ok: more': { command: 'secret' } }, /"ok: more".*name/],
]) {
  test(`a project server file with ${name} throws before the command runs`, () => {
    const made = world();
    file(join(made.root, '.mcp.json'), JSON.stringify({ mcpServers: servers }));
    assert.throws(made.run, (error) => /\.mcp\.json/.test(error.message) && said.test(error.message) && error.message.endsWith(WITHOUT) && !/secret/.test(error.message));
    assert.deepEqual(made.calls, []);
  });
}

test('a project server file may start with a byte order mark and hold names with slashes, plus and at signs', () => {
  const made = world();
  file(join(made.root, '.mcp.json'), `\uFEFF${JSON.stringify({ mcpServers: { "@org/tool+x's": { command: 'x' } } })}`);
  assert.deepEqual(made.run().mcp, []);
});

test('a project server file above the folder is checked too, and a plain one passes', () => {
  const made = world();
  const inner = join(made.root, 'inner');
  file(join(inner, '.mcp.json'), JSON.stringify({ mcpServers: { fine: { command: 'x', args: ['a b'], env: { KEY: 'line one\nline two' } } } }));
  const ask = () => trustedPool({ env: made.env, repoRoot: inner, listServers: true, deps: { queryRows: () => [], loadInventory: () => ({ skills: [] }), spawn: () => ({ status: 0, stdout: NONE }) } });
  assert.deepEqual(ask().mcp, []);
  file(join(made.root, '.mcp.json'), '{');
  assert.throws(ask, (error) => /\.mcp\.json is not JSON/.test(error.message) && error.message.endsWith(WITHOUT));
});
