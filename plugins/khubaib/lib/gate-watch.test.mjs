import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import './test-temp.mjs';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const WATCH = join(PLUGIN, 'lib', 'gate-watch.mjs');
const GATES = [
  ...['react-practices', 'backend-quality-bar', 'postgres-quality-bar', 'no-workarounds', 'web-security'].map((name) => `skills/${name}/scripts/${name}.mjs`),
  'lib/lint-commit-hook.mjs',
];
const NO_WORKAROUNDS = 'skills/no-workarounds/scripts/no-workarounds.mjs';
const FLAGS = ['--tool', 'codex', '--commit-hook'];

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'gate-watch-')));
after(() => rmSync(scratch, { recursive: true, force: true }));

const ENV = {
  ...process.env,
  HOME: scratch,
  OUTERKIT_STATE_DIR: join(scratch, 'state'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: ['t', 'example.invalid'].join('@'),
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: ['t', 'example.invalid'].join('@'),
};

function repo(staged) {
  const root = mkdtempSync(join(scratch, 'repo-'));
  const git = (...args) => assert.equal(spawnSync('git', ['-C', root, ...args], { env: ENV }).status, 0, args.join(' '));
  git('init', '-q', '-b', 'main');
  git('commit', '-qm', 'first', '--allow-empty');
  for (const [name, text] of Object.entries(staged)) writeFileSync(join(root, name), text);
  git('add', '-A');
  return root;
}

const input = (cwd, command = 'git commit -m x') => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd, tool_input: { command } });

function run(argv, stdin) {
  const r = spawnSync(process.execPath, argv, { input: stdin, encoding: 'utf8', env: ENV, timeout: 150_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

const watched = (gate, stdin, limit = '120') => run([WATCH, limit, gate, ...FLAGS], stdin);

function refused(result, why) {
  assert.equal(result.status, 2, `${result.stderr}${result.stdout}`);
  assert.match(result.stderr, why);
}

test('a gate that finishes answers through the watch exactly as it does alone', () => {
  const gate = join(PLUGIN, NO_WORKAROUNDS);
  for (const [text, status] of [['export const x = 1;\n', 0], [`export const x = JSON.parse('1') as any;\n`, 2]]) {
    const stdin = input(repo({ 'a.ts': text }));
    const alone = run([gate, ...FLAGS], stdin);
    assert.equal(alone.status, status, alone.stderr);
    assert.deepEqual(watched(gate, stdin), alone);
  }
});

test('a refusal still reaches codex when the shell prints a line of its own first', () => {
  const stdin = input(repo({ 'a.ts': `export const x = JSON.parse('1') as any;\n` }));
  const argv = [process.execPath, WATCH, '120', join(PLUGIN, NO_WORKAROUNDS), ...FLAGS];
  const r = spawnSync('/bin/sh', ['-c', 'echo "shell startup noise"; exec "$@"', 'sh', ...argv], { input: stdin, encoding: 'utf8', env: ENV });
  refused(r, /as any/);
});

test('a watch that is told to stop refuses the commit', { timeout: 120_000 }, async (t) => {
  const gate = join(scratch, 'waits.mjs');
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const pidFile = join(scratch, `${signal}.pid`);
    writeFileSync(gate, `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nsetTimeout(() => {}, 150_000);\n`);
    const child = spawn(process.execPath, [WATCH, '100', gate, ...FLAGS], { env: ENV });
    t.after(() => child.kill('SIGKILL'));
    const err = [];
    child.stderr.on('data', (chunk) => err.push(chunk));
    const closed = new Promise((resolve) => child.on('close', resolve));
    while (!existsSync(pidFile) || readFileSync(pidFile, 'utf8') === '') await delay(50);
    child.kill(signal);
    assert.equal(await closed, 2, signal);
    assert.match(Buffer.concat(err).toString(), new RegExp(`was stopped by ${signal}, so the commit is blocked`));
    assert.throws(() => process.kill(Number(readFileSync(pidFile, 'utf8')), 0), { code: 'ESRCH' }, signal);
  }
});

test('input that is not JSON is refused by every commit gate', () => {
  for (const gate of GATES) refused(watched(join(PLUGIN, gate), 'not json'), /so the commit is blocked/);
});

test('a gate that crashes before it can answer is refused', () => {
  const copy = join(scratch, 'plugin');
  cpSync(PLUGIN, copy, { recursive: true });
  rmSync(join(copy, 'lib', 'log.mjs'));
  const gate = join(copy, NO_WORKAROUNDS);
  const stdin = input(repo({ 'a.ts': 'export const x = 1;\n' }));
  assert.equal(run([gate, ...FLAGS], stdin).status, 1);
  refused(watched(gate, stdin), /no-workarounds\.mjs ended with exit code 1, so the commit is blocked/);
});

test('a gate that takes too long is refused in time, and what it started is stopped', () => {
  const pidFile = join(scratch, 'lint.pid');
  const root = repo({
    'package.json': JSON.stringify({ name: 'fixture', scripts: { lint: 'node hang.cjs' } }),
    'hang.cjs': `require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nsetTimeout(() => {}, 120_000);\n`,
    'a.js': 'export const x = 1;\n',
  });
  const started = Date.now();
  refused(watched(join(PLUGIN, 'lib', 'lint-commit-hook.mjs'), input(root), '30'), /did not finish in 30 s, so the commit is blocked/);
  assert.ok(Date.now() - started < 100_000, 'the watch did not wait for the lint');
  assert.ok(existsSync(pidFile), 'the lint was running');
  assert.throws(() => process.kill(Number(readFileSync(pidFile, 'utf8')), 0), { code: 'ESRCH' });
});

test('a gate that is not there, and a limit that is not a number, are refused', () => {
  refused(watched(join(PLUGIN, 'nope.mjs'), input(scratch)), /nope\.mjs ended with exit code 1/);
  refused(watched(join(PLUGIN, NO_WORKAROUNDS), input(scratch), 'soon'), /needs a limit in seconds/);
});
