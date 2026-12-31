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
const parts = (command) => /^sh -c '.*' __PLUGIN__\/hooks\/codex-gate\.sh (\d+) (\S+) # outerkit$/.exec(command);

const GUARD = '../../agent-guard/guard.mjs';

test('codex gets the six commit gates and the safety guard, and nothing else', () => {
  assert.deepEqual(Object.keys(json('hooks/codex-hooks.json').hooks), ['PreToolUse']);
  const [shell, edits] = ['Bash', 'apply_patch'].map((matcher) => entries().filter((entry) => entry.matcher === matcher));
  assert.equal(shell.length + edits.length, entries().length);
  assert.equal(parts(shell.at(-1).command)[2], GUARD, 'it comes last, so the approved hooks keep their places');
  assert.deepEqual(edits.map((entry) => entry.command), [shell.at(-1).command], 'file edits get the safety guard only');
  const named = shell.map((entry) => {
    const [, limit, path] = parts(entry.command);
    assert.ok(Number(limit) + 20 <= entry.timeout, `${path}: the watch must end well before Codex's own limit`);
    assert.ok(existsSync(join(PLUGIN, path)), path);
    return path === GUARD ? undefined : hookName(new URL(`../${path}`, import.meta.url), ['--commit-hook']);
  });
  assert.deepEqual(named.filter(Boolean).sort(),GUARDRAILS.filter(({ hook }) => hook?.endsWith(':commit-hook')).map(({ hook }) => hook).sort());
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
    assert.equal(r.stdout, '');
    assert.equal(r.status, denied ? 2 : 0, r.stderr);
    if (denied) assert.match(r.stderr, /as any/);
  }
});

function moved(command, cwd = scratch) {
  const installed = entries()[0].command.replace('__PLUGIN__', `'${join(scratch, 'gone')}'`);
  const r = spawnSync('/bin/sh', ['-c', installed], { input: input(command, cwd), encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
  return { status: r.status, stderr: r.stderr };
}

test('with outerkit moved away, a git commit is refused', () => {
  for (const command of ['git commit -m x', 'git -C /a/b commit -qm "x y"', "sh -c 'git commit'", 'git add .\ngit commit', 'git \\\ncommit', '/usr/bin/git -c a=b commit', 'git commit;ls', `git 'commit'`]) {
    const r = moved(command);
    assert.equal(r.status, 2, JSON.stringify(command));
    assert.match(r.stderr, /outerkit is missing.*setup install/);
  }
});

test('with outerkit moved away, a command without a commit runs, whatever the folder is called', () => {
  for (const command of ['echo commit', 'ls', 'git status', 'git -C /w/commit-tools status', 'git log -- commit-tools/a', 'git add commit.txt', 'git commit-tree x', 'cd /w/commit && git status']) {
    assert.deepEqual(moved(command), { status: 0, stderr: '' }, command);
  }
  for (const cwd of ['/w/commit-tools', '/w/git commit']) assert.deepEqual(moved('git status', cwd), { status: 0, stderr: '' }, cwd);
});

const guard = (stdin, how = {}) => gate(stdin, { path: process.env.PATH, name: GUARD, ...how });

test('the safety guard sees every command, and answers through the script', () => {
  assert.equal(gate(input('ls'), { name: GUARD }).stdout, 'ran\n');
  assert.deepEqual(guard(input('cat README.md')), { status: 0, stdout: '', stderr: '' });
  const denied = guard(input('git push origin main'));
  assert.deepEqual([denied.status, denied.stdout], [2, ''], denied.stderr);
  assert.match(denied.stderr, /^Blocked by guard: pushing to main/);
});

test('a refusal holds when the login shell prints at startup', () => {
  const installed = entries().at(-1).command.replace('__PLUGIN__', `'${PLUGIN.replace(/\/$/, '')}'`);
  const env = { PATH: process.env.PATH, HOME: scratch, OUTERKIT_STATE_DIR: join(scratch, 'state') };
  const r = spawnSync('/bin/sh', ['-c', `echo welcome; ${installed}`], { input: input('git push origin main'), encoding: 'utf8', env });
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /Blocked by guard/);
});

test('a safety guard that cannot run refuses the call', () => {
  for (const path of ['/usr/bin:/bin', stubNode('dead', 'kill -9 $$'), stubNode('broken', 'exit 1')]) {
    const r = guard(input('ls'), { path });
    assert.equal(r.status, 2, path);
    assert.match(r.stderr, /safety guard could not run \(exit \d+\), so the call is blocked/);
  }
  const copy = join(scratch, 'no-guard', 'plugins', 'khubaib');
  cpSync(PLUGIN, copy, { recursive: true });
  const r = guard(input('ls'), { script: join(copy, 'hooks', 'codex-gate.sh') });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /guard\.mjs ended with exit code 1, so the call is blocked/);
});

test('with outerkit moved away, the safety guard refuses every command', () => {
  const installed = entries().at(-1).command.replace('__PLUGIN__', `'${join(scratch, 'gone')}'`);
  const r = spawnSync('/bin/sh', ['-c', installed], { input: input('ls'), encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /outerkit is missing.*call is blocked.*setup install/);
});
