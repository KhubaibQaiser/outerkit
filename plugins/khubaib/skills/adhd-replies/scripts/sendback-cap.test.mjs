import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import '../../../lib/test-temp.mjs';

import { sendbackGate } from './sendback-cap.mjs';

const temp = (prefix) => mkdtempSync(join(tmpdir(), prefix));
const freshEnv = () => ({ OUTERKIT_STATE_DIR: temp('outerkit-state-') });
const turn = (promptId, extra = {}) => ({ sessionId: 'session-1', promptId, stopActive: false, ...extra });
const now = new Date();
const markers = (env) => readdirSync(join(env.OUTERKIT_STATE_DIR, 'sendback')).sort();

test('one send-back per turn: the first is allowed, the second refused, a new turn allowed', () => {
  const env = freshEnv();
  assert.deepEqual(sendbackGate('summary-block', turn('p1'), env, now), { allowed: true, by: 'marker' });
  assert.deepEqual(sendbackGate('summary-block', turn('p1', { stopActive: true }), env, now), { allowed: false, by: 'marker' });
  assert.deepEqual(sendbackGate('summary-block', turn('p2'), env, now), { allowed: true, by: 'marker' });
});

test('each check keeps its own marker, so one check does not use up the other', () => {
  const env = freshEnv();
  sendbackGate('summary-block', turn('p1'), env, now);
  assert.equal(sendbackGate('ask-via-tool', turn('p1', { stopActive: true }), env, now).allowed, true);
  assert.deepEqual(markers(env), ['session-1.ask-via-tool.json', 'session-1.summary-block.json']);
});

test('two threads keep separate markers', () => {
  const env = freshEnv();
  sendbackGate('summary-block', turn('p1'), env, now);
  assert.equal(sendbackGate('summary-block', turn('p1', { sessionId: 'session-2' }), env, now).allowed, true);
});

test('with no usable session id or prompt id it follows stop_hook_active, says why, and writes nothing', () => {
  for (const ids of [{ promptId: undefined }, { promptId: '' }, { sessionId: undefined }, { sessionId: '../up' }]) {
    const env = freshEnv();
    for (const stopActive of [false, true]) {
      const gate = sendbackGate('summary-block', turn('p1', { ...ids, stopActive }), env, now);
      assert.equal(gate.allowed, !stopActive);
      assert.equal(gate.by, 'field');
      assert.match(gate.why, /invalid session id|no usable prompt id/);
    }
    assert.equal(existsSync(join(env.OUTERKIT_STATE_DIR, 'sendback')), false);
  }
});

test('a broken marker is named and set aside, the field decides, and the next turn has a marker again', () => {
  for (const broken of ['not json', '{"v":2,"promptId":"p1"}', '{"v":1}']) {
    const env = freshEnv();
    const dir = join(env.OUTERKIT_STATE_DIR, 'sendback');
    mkdirSync(dir);
    writeFileSync(join(dir, 'session-1.summary-block.json'), broken);
    const gate = sendbackGate('summary-block', turn('p1', { stopActive: true }), env, now);
    assert.equal(gate.allowed, false, broken);
    assert.equal(gate.by, 'field');
    assert.match(gate.why, /session-1\.summary-block\.json.*set aside/);
    const [marker, aside] = markers(env);
    assert.equal(marker, 'session-1.summary-block.json');
    assert.match(aside, /^session-1\.summary-block\.json\.bad-/);
    assert.equal(readFileSync(join(dir, aside), 'utf8'), broken);
    assert.deepEqual(sendbackGate('summary-block', turn('p1'), env, now), { allowed: false, by: 'marker' });
    assert.deepEqual(sendbackGate('summary-block', turn('p2', { stopActive: true }), env, now), { allowed: true, by: 'marker' });
  }
});

test('a state folder that cannot be written falls back to the field and says why', { skip: process.getuid?.() === 0 }, () => {
  const env = freshEnv();
  const dir = join(env.OUTERKIT_STATE_DIR, 'sendback');
  mkdirSync(dir);
  chmodSync(dir, 0o500);
  try {
    const gate = sendbackGate('summary-block', turn('p1'), env, now);
    assert.equal(gate.allowed, true);
    assert.equal(gate.by, 'field');
    assert.match(gate.why, /EACCES/);
  } finally {
    chmodSync(dir, 0o700);
  }
});

test('a state folder setting outerkit must not use is an error, not a fallback', () => {
  assert.throws(() => sendbackGate('summary-block', turn('p1'), { OUTERKIT_STATE_DIR: 'relative' }, now), /absolute path/);
});

test('markers older than 30 days are pruned when one is written', () => {
  const env = freshEnv();
  sendbackGate('summary-block', turn('p1', { sessionId: 'old' }), env, now);
  const old = new Date(now.getTime() - 31 * 86_400_000);
  utimesSync(join(env.OUTERKIT_STATE_DIR, 'sendback', 'old.summary-block.json'), old, old);
  sendbackGate('summary-block', turn('p1'), env, now);
  assert.deepEqual(markers(env), ['session-1.summary-block.json']);
});
