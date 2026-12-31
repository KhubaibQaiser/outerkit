import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { briefProblems } from '../skills/adhd-replies/scripts/ask-evidence.mjs';
import { setSession } from './mode-store.mjs';
import { KNOBS } from './mode.mjs';

const HOOK = fileURLToPath(new URL('./mode-hook.mjs', import.meta.url));
const root = realpathSync(mkdtempSync(join(tmpdir(), 'mode-hook-')));
after(() => rmSync(root, { recursive: true, force: true }));

const folder = () => mkdtempSync(join(root, 'f-'));

const ATTENDED = { OUTERKIT_UNATTENDED: '', CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' };

function hook(dir, input = {}, env = {}) {
  const stdin = JSON.stringify({ session_id: 's1', cwd: root, hook_event_name: 'UserPromptSubmit', prompt: 'SECRET-WORDS please', ...input });
  return spawnSync('node', [HOOK, '--tool', 'claude'], { input: stdin, encoding: 'utf8', env: { ...process.env, ...ATTENDED, OUTERKIT_STATE_DIR: dir, ...env } });
}

function line(dir, input, env) {
  const run = hook(dir, input, env);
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

const briefOf = (text) => /naming the brief "([^"]+)"/.exec(text)[1];
const firstOf = (text) => /First option: "([^"]+)"/.exec(text)[1];

test('no mode asks before the first change, with a question the guard lets through', () => {
  const dir = folder();
  const text = line(dir);
  assert.ok(text.startsWith('Delivery mode: not set. Reading and answering need no mode. Before the first change'), text);
  assert.equal(firstOf(text), 'standard (Recommended)');
  assert.ok(!text.includes('last used') && !text.includes('\n'));
  assert.deepEqual(briefProblems({ question: `Which mode? Brief: ${briefOf(text)}`, options: [{ label: firstOf(text) }] }, root), []);
  assert.deepEqual(logged(dir).map((entry) => [entry.hook, entry.decision, entry.rule, entry.attended]), [['mode-hook', 'context', 'row-5', 'unknown']]);
});

test('the mode last used in this repository comes first', () => {
  const work = workflow(null);
  rmSync(join(work, '.git', 'outerkit-work.json'));
  const dir = folder();
  setSession(dir, 'other', { mode: 'yolo', overrides: {}, deadlineEnd: '2000-01-01T00:00:00.000Z', setAt: new Date().toISOString() }, work, new Date());
  const text = line(dir, { cwd: work });
  assert.equal(firstOf(text), 'yolo (Recommended)');
  assert.ok(text.includes('with "last used in this repo" in its description'), text);
  assert.ok(text.endsWith('The last yolo deadline has passed; offer no deadline.'), text);
});

for (const event of ['UserPromptSubmit', 'SubagentStart']) {
  test(`an unattended run with no mode is standard on ${event}`, () => {
    const dir = folder();
    assert.equal(line(dir, { hook_event_name: event }, { OUTERKIT_UNATTENDED: '1' }), 'Delivery mode: standard (nobody to ask). Say so in the PR body.');
    assert.equal(logged(dir)[0].rule, 'row-3');
    assert.equal(logged(dir)[0].attendedSource, 'outerkit_signal');
  });
}

test('a set mode wins over an unattended run', () => {
  assert.ok(line(saved('poc'), {}, { OUTERKIT_UNATTENDED: '1' }).startsWith('Delivery mode: poc.'));
});

test('a subagent with no mode is told to tell its parent', () => {
  assert.equal(line(folder(), { hook_event_name: 'SubagentStart' }), 'Delivery mode: not set in this session. Tell your parent; do not ask and do not pick one.');
});

function project(config) {
  const work = folder();
  assert.equal(spawnSync('git', ['init', '-q', work]).status, 0);
  mkdirSync(join(work, '.outerkit'));
  writeFileSync(join(work, '.outerkit', 'config.json'), config);
  return work;
}

test('roles the project sets to none for the mode are listed', () => {
  const config = readFileSync(new URL('../../../workflows/outerkit-flow/config.default.json', import.meta.url), 'utf8');
  const cwd = project(config);
  assert.ok(line(saved('poc'), { cwd }).includes('effort=low. Roles set to none: uiReviewer. Run '));
  assert.ok(!line(saved('standard'), { cwd }).includes('Roles'));
});

test('a project config that cannot be read is said, and the mode still shows', () => {
  const text = line(saved('poc'), { cwd: project('{') });
  assert.ok(text.startsWith('Delivery mode: poc.'), text);
  assert.ok(text.includes('Roles set to none could not be checked: '), text);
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
  assert.ok(line(dir).startsWith('Delivery mode: not set. Reading'));
  assert.ok(readdirSync(join(dir, 'mode', 'sessions')).some((name) => name !== 's1.json'));
  const decisions = logged(dir).map((entry) => entry.decision);
  assert.deepEqual(decisions, ['store-set-aside', 'context', 'context']);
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
