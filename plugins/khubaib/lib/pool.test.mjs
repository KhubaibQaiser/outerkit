import './test-temp.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { trustedPool } from './pool.mjs';

const NONE = 'No MCP servers configured. Use `claude mcp add` to add a server.\n';
const LISTED = [
  'Checking MCP server health…',
  '',
  'zeta: /bin/server --token sekrit-value - ✔ Connected',
  'plugin:kit:docs: https://docs.invalid/mcp (HTTP) - ! Needs authentication',
  'ws one: ${NOPE} - ⏸ Pending approval (run `claude` here and approve when asked)',
  'a:b: http://127.0.0.1:1/x - y (HTTP) - ✘ Failed to connect — ECONNREFUSED: refused',
  '',
  'MCP config diagnostics ⚠',
  '',
  'For help configuring MCP servers, see: https://code.claude.com/docs/en/mcp',
  '',
].join('\n');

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
  return { root, env, calls, rows, personal: join(env.XDG_CONFIG_HOME, 'outerkit', 'personal'), run: () => trustedPool({ env, repoRoot: root, deps }) };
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
  assert.deepEqual(pool.mcp, ['a:b', 'plugin:kit:docs', 'ws one', 'zeta'].map((id) => ({ id, source: 'configured' })));
  assert.doesNotMatch(JSON.stringify(pool), /sekrit|invalid|127\.0|NOPE/);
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

for (const [name, given] of [
  ['is missing', { result: { status: null, error: new Error('spawnSync claude ENOENT') } }],
  ['fails', { result: { status: 1, stderr: 'boom https://secret.invalid' } }],
  ['is killed', { result: { status: null, signal: 'SIGKILL' } }],
  ['prints nothing', { stdout: '' }],
  ['prints a header and no server', { stdout: 'Checking MCP server health…\n\n' }],
  ['prints a line it does not know', { stdout: 'Checking MCP server health…\n\nok: x - ✔ Connected\nhttps://secret.invalid\n' }],
]) {
  test(`a listing that ${name} throws, names the command and prints no address`, () => {
    assert.throws(world(given).run, (error) => /claude mcp list/.test(error.message) && !/secret/.test(error.message));
  });
}
