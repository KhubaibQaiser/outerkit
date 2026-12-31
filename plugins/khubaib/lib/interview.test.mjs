import assert from 'node:assert/strict';
import test from 'node:test';

import { newState, nextStep, record, reopen, TOPICS } from './interview.mjs';

const KEYS = ['intent-problem', 'direction', 'scope', 'repo-shape', 'frontend', 'backend', 'data', 'ci-cd', 'hosting', 'auth-security', 'testing', 'conventions'];
const answerTo = (key) => (key === 'scope' ? { shortTerm: 'a page', longTerm: 'an app' } : 'yes, this');

test('twelve topics in order, each with a title and one question', () => {
  assert.deepEqual(TOPICS.map(({ key }) => key), KEYS);
  for (const { title, ask } of TOPICS) {
    assert.ok(title.trim());
    assert.match(ask, /^[^\n]+\?$/);
  }
});

test('a new interview asks the first topic', () => {
  assert.deepEqual(nextStep(newState()), { topic: 'intent-problem', kind: 'ask' });
});

test('an unconfirmed answer with a follow-up does not advance', () => {
  const state = record(newState(), 'intent-problem', { answer: 'a shop', followUp: 'For whom?' });
  assert.deepEqual(nextStep(state), { topic: 'intent-problem', kind: 'follow-up' });
  assert.deepEqual(state['intent-problem'], { status: 'open', answer: 'a shop', followUps: ['For whom?'] });
  const answered = record(state, 'intent-problem', { answer: 'a shop for bakers' });
  assert.deepEqual(nextStep(answered), { topic: 'intent-problem', kind: 'ask' });
});

test('record returns a new state and leaves the old one', () => {
  const before = newState();
  record(before, 'direction', { answer: 'grow' });
  assert.deepEqual(before, newState());
});

test('confirm advances, notDecided ends the topic, reopen brings it back', () => {
  let state = record(newState(), 'intent-problem', { answer: 'a shop', confirm: true });
  assert.equal(nextStep(state).topic, 'direction');
  state = record(state, 'direction', { answer: 'maybe' });
  state = record(state, 'direction', { notDecided: true });
  assert.deepEqual(state.direction, { status: 'not-decided', answer: '', followUps: [] });
  assert.equal(nextStep(state).topic, 'scope');
  state = reopen(state, 'direction');
  assert.equal(state.direction.status, 'open');
  assert.equal(nextStep(state).topic, 'direction');
});

test('a new answer or follow-up opens a confirmed topic again', () => {
  const state = record(newState(), 'intent-problem', { answer: 'a shop', confirm: true });
  assert.equal(record(state, 'intent-problem', { answer: 'a blog' })['intent-problem'].status, 'open');
  assert.equal(record(state, 'intent-problem', { followUp: 'Which shop?' })['intent-problem'].status, 'open');
});

test('all twelve confirmed or not decided ends the interview', () => {
  let state = newState();
  for (const key of KEYS) state = record(state, key, key === 'data' ? { notDecided: true } : { answer: answerTo(key), confirm: true });
  assert.equal(nextStep(state), null);
});

test('scope keeps the short term and the long term apart and needs both', () => {
  const half = record(newState(), 'scope', { answer: { shortTerm: 'a page' } });
  assert.throws(() => record(half, 'scope', { confirm: true }), /scope.*longTerm/);
  const whole = record(half, 'scope', { answer: { longTerm: 'an app' }, confirm: true });
  assert.deepEqual(whole.scope.answer, { shortTerm: 'a page', longTerm: 'an app' });
  assert.throws(() => record(newState(), 'scope', { answer: 'both at once' }), /scope/);
  assert.throws(() => record(newState(), 'scope', { answer: { soon: 'x' } }), /scope.*soon/);
});

test('bad input throws and names the topic and the field', () => {
  const state = newState();
  assert.throws(() => record(state, 'direction', { confirm: true }), /direction.*answer/);
  assert.throws(() => record(state, 'direction', { answer: '  ', confirm: true }), /direction.*answer/);
  assert.throws(() => record(state, 'nothing', { answer: 'x' }), /nothing/);
  assert.throws(() => record(state, 'direction', { notDecided: 'yes' }), /direction.*notDecided/);
  assert.throws(() => record(state, 'direction', { answer: 'x', confirm: 'true' }), /direction.*confirm/);
  assert.throws(() => record(state, 'direction', { answer: 'x', notDecided: true }), /direction.*notDecided/);
  assert.throws(() => record(state, 'direction', { answer: 'x', confirm: true, followUp: 'y?' }), /direction.*followUp/);
  assert.throws(() => record(state, 'direction', { followUp: '' }), /direction.*followUp/);
  assert.throws(() => record(state, 'direction', { confirmed: true }), /direction.*confirmed/);
});

test('not decided drops the follow-ups, so the interview moves on', () => {
  let state = record(newState(), 'intent-problem', { followUp: 'For whom?' });
  state = record(state, 'intent-problem', { notDecided: true });
  assert.deepEqual(state['intent-problem'].followUps, []);
  assert.equal(nextStep(state).topic, 'direction');
});

test('a message never repeats what was answered', () => {
  const private_ = 'my private answer';
  for (const change of [{ answer: { text: private_ } }, { confirm: private_ }, { notDecided: private_ }, { followUp: [private_] }]) {
    assert.throws(() => record(newState(), 'direction', change), (error) => !error.message.includes(private_));
  }
  assert.throws(() => record(newState(), 'scope', { answer: private_ }), (error) => !error.message.includes(private_));
});

test('the front end question first asks whether there is one', () => {
  assert.match(TOPICS.find(({ key }) => key === 'frontend').ask, /^Is there a front end\?/);
});
