import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GUARDRAILS } from './guardrail-registry.mjs';
import { read } from './host.mjs';
import { hookName } from './log.mjs';
import { commitsOf } from './quality-guard.mjs';
import './test-temp.mjs';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(PLUGIN, 'hooks', 'codex-gate.sh');
const NO_WORKAROUNDS = 'skills/no-workarounds/scripts/no-workarounds.mjs';
const PARSER_TESTS = ['skills/react-practices/scripts/react-practices.test.mjs', 'lib/quality-guard.test.mjs', 'lib/lint-commit-hook.test.mjs'];

const json = (path) => JSON.parse(readFileSync(join(PLUGIN, path), 'utf8'));
const scratch = mkdtempSync(join(tmpdir(), 'codex-hooks-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const stubNode = (name, body) => {
  const bin = join(scratch, name);
  mkdirSync(bin);
  writeFileSync(join(bin, 'node'), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, 'node'), 0o755);
  return `${bin}:/usr/bin:/bin`;
};
const RAN = stubNode('ran', 'cat >/dev/null; echo ran');

function gate(stdin, { path = RAN, script = SCRIPT, name = NO_WORKAROUNDS } = {}) {
  const r = spawnSync('/bin/sh', [script, '50', name], { input: stdin, encoding: 'utf8', env: { PATH: path, HOME: scratch, OUTERKIT_STATE_DIR: join(scratch, 'state') } });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

const input = (command, cwd = scratch) => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd, tool_input: { command } });

const entries = () => json('hooks/codex-hooks.json').hooks.PreToolUse.flatMap((group) => group.hooks.map((hook) => ({ matcher: group.matcher, ...hook })));
const parts = (command) => /^sh __PLUGIN__\/hooks\/codex-gate\.sh (\d+) (\S+) # outerkit$/.exec(command);

test('codex gets the six commit gates and nothing else', () => {
  assert.deepEqual(Object.keys(json('hooks/codex-hooks.json').hooks), ['PreToolUse']);
  const named = entries().map((entry) => {
    assert.equal(entry.matcher, 'Bash');
    const [, limit, path] = parts(entry.command);
    assert.ok(Number(limit) + 10 <= entry.timeout, `${path}: the watch must end well before Codex's own limit`);
    assert.ok(existsSync(join(PLUGIN, path)), path);
    return hookName(new URL(`../${path}`, import.meta.url), ['--commit-hook']);
  });
  assert.deepEqual(named.sort(), GUARDRAILS.filter(({ hook }) => hook?.endsWith(':commit-hook')).map(({ hook }) => hook).sort());
});

test('the plugin itself gives codex no hooks, so nothing runs twice', () => {
  assert.equal(json('.codex-plugin/plugin.json').name, json('.claude-plugin/plugin.json').name);
  assert.deepEqual(json(json('.codex-plugin/plugin.json').hooks), { hooks: {} });
});

const literals = (text) => [...text.matchAll(/'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g)].map((m) => (m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t' })[c] ?? c));

function gatesWouldCheck(command) {
  try {
    return commitsOf(read('claude', input(command))).length > 0;
  } catch {
    return true;
  }
}

test("the quick exit lets through no command of the commit parser's tests that a gate would check", () => {
  const checked = [...new Set(PARSER_TESTS.flatMap((path) => literals(readFileSync(join(PLUGIN, path), 'utf8'))))].filter(gatesWouldCheck);
  assert.ok(checked.length > 60, `only ${checked.length} commands were found, so this test reads the wrong thing`);
  for (const command of checked) assert.equal(gate(input(command)).stdout, 'ran\n', JSON.stringify(command));
});

test('a command that cannot be a commit ends before node starts', () => {
  for (const command of ['ls', 'git status', 'npm test']) assert.deepEqual(gate(input(command)), { status: 0, stdout: '', stderr: '' }, command);
});

test('input that is not a whole JSON object goes to the gate, which refuses it', () => {
  for (const stdin of ['', 'not json', '{"tool_input":{"command":"git comm']) {
    assert.equal(gate(stdin).stdout, 'ran\n', stdin);
    const real = gate(stdin, { path: process.env.PATH });
    assert.equal(real.status, 2, stdin);
    assert.match(real.stderr, /so the commit is blocked/);
  }
});

test('a watch that cannot start or crashes refuses the commit, and leaves other commands alone', () => {
  const copy = join(scratch, 'plugin');
  cpSync(PLUGIN, copy, { recursive: true });
  rmSync(join(copy, 'lib', 'gate-watch.mjs'));
  const broken = [
    { path: '/usr/bin:/bin', script: SCRIPT },
    { path: stubNode('killed', 'kill -9 $$'), script: SCRIPT },
    { path: process.env.PATH, script: join(copy, 'hooks', 'codex-gate.sh') },
  ];
  for (const how of broken) {
    const r = gate(input('git commit -m x'), how);
    assert.equal(r.status, 2, how.path);
    assert.match(r.stderr, /could not run \(exit \d+\), so the commit is blocked/);
    assert.equal(gate(input('ls'), how).status, 0);
  }
});

test('a real commit that adds a violation is denied through the script, and a clean one passes', () => {
  for (const [text, denied] of [['export const x = 1;\n', false], [`export const x = JSON.parse('1') as any;\n`, true]]) {
    const root = mkdtempSync(join(scratch, 'repo-'));
    const git = (...args) => assert.equal(spawnSync('git', ['-C', root, ...args]).status, 0, args.join(' '));
    git('init', '-q', '-b', 'main');
    writeFileSync(join(root, 'a.ts'), text);
    git('add', '-A');
    const r = gate(input('git commit -m x', root), { path: process.env.PATH });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout === '' ? false : JSON.parse(r.stdout).hookSpecificOutput.permissionDecision === 'deny', denied);
  }
});
