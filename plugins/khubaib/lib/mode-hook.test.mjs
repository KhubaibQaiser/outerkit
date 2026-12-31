import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { setSession } from './mode-store.mjs';
import { KNOBS } from './mode.mjs';

const HOOK = fileURLToPath(new URL('./mode-hook.mjs', import.meta.url));
const root = realpathSync(mkdtempSync(join(tmpdir(), 'mode-hook-')));
after(() => rmSync(root, { recursive: true, force: true }));

const folder = () => mkdtempSync(join(root, 'f-'));

function hook(dir, input = {}) {
  const stdin = JSON.stringify({ session_id: 's1', cwd: root, hook_event_name: 'UserPromptSubmit', prompt: 'SECRET-WORDS please', ...input });
  return spawnSync('node', [HOOK, '--tool', 'claude'], { input: stdin, encoding: 'utf8', env: { ...process.env, OUTERKIT_STATE_DIR: dir } });
}

function line(dir, input) {
  const run = hook(dir, input);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, '');
  return run.stdout === '' ? null : JSON.parse(run.stdout).hookSpecificOutput.additionalContext;
}

const logged = (dir) => readFileSync(join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);

function saved(mode, extra = {}) {
  const dir = folder();
  setSession(dir, 's1', { mode, overrides: {}, setAt: new Date().toISOString(), ...extra }, root, new Date());
  return dir;
}

function workflow(modeText) {
  const work = folder();
  const git = spawnSync('git', ['init', '-q', work]);
  assert.equal(git.status, 0);
  mkdirSync(join(work, 'plan'));
  if (modeText !== null) writeFileSync(join(work, 'plan', 'mode'), modeText);
  writeFileSync(join(work, '.git', 'outerkit-work.json'), JSON.stringify({ planFolder: 'plan', role: 'builder', checkout: '.' }));
  return work;
}

for (const event of ['UserPromptSubmit', 'SubagentStart']) {
  test(`a set mode gives one line with every knob on ${event}`, () => {
    const text = line(saved('poc'), { hook_event_name: event });
    assert.ok(text.startsWith('Delivery mode: poc. The owner set these knobs'), text);
    for (const knob of Object.keys(KNOBS)) assert.ok(text.includes(`${knob}=`), knob);
    assert.ok(!text.includes('\n'));
  });
}

test('overrides, deadline and plan file are named', () => {
  const dir = saved('yolo', { overrides: { reviews: 2 }, deadlineEnd: '2000-01-01T00:00:00.000Z', planFile: '/p.md' });
  assert.ok(line(dir).startsWith('Delivery mode: yolo (reviews 2), deadline passed, plan /p.md. The owner'));
});

test('no mode says nothing', () => {
  const dir = folder();
  assert.equal(line(dir), null);
  assert.equal(line(dir, { hook_event_name: 'SubagentStart' }), null);
  assert.deepEqual(logged(dir).map((entry) => [entry.hook, entry.decision]), [['mode-hook', 'allow'], ['mode-hook', 'allow']]);
});

test('a slash command is left alone', () => {
  assert.equal(line(saved('poc'), { prompt: '/khubaib:mode critical' }), null);
});

test('one log line per run, with no prompt text', () => {
  const dir = saved('poc');
  line(dir);
  assert.equal(logged(dir).length, 1);
  assert.equal(logged(dir)[0].decision, 'context');
  assert.ok(!JSON.stringify(logged(dir)).includes('SECRET'));
});

test('a broken saved mode is set aside, said once and logged', () => {
  const dir = saved('poc');
  writeFileSync(join(dir, 'mode', 'sessions', 's1.json'), '{');
  assert.ok(line(dir).startsWith('Delivery mode: not set (the saved mode could not be used: '));
  assert.equal(line(dir), null);
  assert.ok(readdirSync(join(dir, 'mode', 'sessions')).some((name) => name !== 's1.json'));
  const decisions = logged(dir).map((entry) => entry.decision);
  assert.deepEqual(decisions, ['store-set-aside', 'context', 'allow']);
});

for (const [name, text] of [['JSON', '{"mode": "critical"}\n'], ['a bare word', 'critical\n']]) {
  test(`a workflow thread takes the mode from the work's mode file, ${name}`, () => {
    const out = line(saved('poc'), { cwd: workflow(text) });
    assert.ok(out.startsWith('Delivery mode: critical. The owner'), out);
    assert.ok(!out.includes('/khubaib:mode'));
  });
}

test('a workflow thread with no mode file says nothing, whatever the session saved', () => {
  assert.equal(line(saved('poc'), { cwd: workflow(null) }), null);
});

test('a mode file that cannot be read is a fault, not a silent answer', () => {
  const work = workflow('fast');
  const run = hook(folder(), { cwd: work });
  assert.equal(run.status, 1);
  assert.equal(run.stderr.trim().split('\n').length, 1);
  assert.ok(run.stderr.includes(join(work, 'plan', 'mode')), run.stderr);
  assert.ok(existsSync(join(work, 'plan', 'mode')));
});

test('an input with no session id is a fault', () => {
  const run = hook(folder(), { session_id: undefined });
  assert.equal(run.status, 1);
  assert.equal(run.stderr.trim().split('\n').length, 1);
});
