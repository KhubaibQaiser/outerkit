import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APPROVE, CHANGE, MERGED, OTHER, STOP, approval, askOf, incomplete, handover, mockupAsk, planMergeAsk, retryAsk } from './outerkit-flow/questions.ts';

const question = {
  question: 'Where should the export button be?',
  why: 'It decides which screen changes.',
  choices: [{ value: 'Toolbar', description: 'Above the list' }, { value: 'Menu', description: 'In the row menu' }],
  recommended: 'Menu',
};

test('a question shows why, the recommended choice first and marked, and a typed answer', () => {
  const asked = askOf(question);
  assert.match(asked.title, /Where should the export button be\?/);
  assert.match(asked.body, /It decides which screen changes\./);
  assert.deepEqual(asked.choices.map((c) => c.value), ['Menu (recommended)', 'Toolbar', OTHER]);
  assert.equal(asked.choices[0].description, 'In the row menu');
  assert.deepEqual(asked.choices.map((c) => c.requireReason === true), [false, false, true]);
});

test('an answer is the chosen value without the mark, or what was typed', () => {
  const asked = askOf(question);
  assert.equal(asked.answer({ choice: 'Menu (recommended)' }), 'Menu');
  assert.equal(asked.answer({ choice: 'Toolbar' }), 'Toolbar');
  assert.equal(asked.answer({ choice: OTHER, reason: 'A floating button' }), 'A floating button');
});

test('a choice that is doubled or takes the name of the typed answer is dropped', () => {
  const asked = askOf({ ...question, choices: [...question.choices, question.choices[0], { value: OTHER, description: 'x' }] });
  assert.deepEqual(asked.choices.map((c) => c.value), ['Menu (recommended)', 'Toolbar', OTHER]);
  assert.equal(asked.choices.at(-1).requireReason, true);
});

test('a recommendation that names no choice marks none', () => {
  const asked = askOf({ ...question, recommended: 'Elsewhere' });
  assert.deepEqual(asked.choices.map((c) => c.value), ['Toolbar', 'Menu', OTHER]);
});

test('an approval can be given, changed with typed words, or stopped', () => {
  const asked = approval('Approve?');
  assert.deepEqual(asked.choices.map((c) => c.value), [APPROVE, CHANGE, STOP]);
  assert.equal(asked.choices[1].requireReason, true);
});

test('the plan question offers that it is merged, a typed change, or stop', () => {
  const asked = planMergeAsk('Plan ready');
  assert.deepEqual(asked.choices.map((c) => c.value), [MERGED, CHANGE, STOP]);
  assert.equal(MERGED, 'I merged it, start building');
  assert.equal(asked.choices[1].requireReason, true);
});

test('the mockups are offered with the recommended one first and marked', () => {
  const mockups = [{ name: 'Tabs', idea: 'Two tabs' }, { name: 'Drawer', idea: 'A side drawer' }];
  const asked = mockupAsk(mockups, { name: 'Drawer', reason: 'fewer clicks' });
  assert.deepEqual(asked.choices.map((c) => c.value), ['Drawer (recommended)', 'Tabs', CHANGE, STOP]);
  assert.match(asked.choices[0].description, /A side drawer.*fewer clicks/);
  assert.equal(asked.pick('Drawer (recommended)').name, 'Drawer');
  assert.equal(asked.pick('Tabs').name, 'Tabs');
  assert.equal(asked.choices[2].requireReason, true);
});

test('the handover question takes the pull request or a typed change', () => {
  const asked = handover('Export: ready');
  assert.deepEqual(asked.choices.map((c) => c.value), ["I'll take it from here", CHANGE]);
  assert.equal(asked.choices[1].requireReason, true);
});

test('a retry question can go again or stop', () => {
  assert.deepEqual(retryAsk('Failed').choices.map((c) => c.value), ['Try again', STOP]);
});

const decision = {
  question: 'Where is it cached?', why: 'freshness', decision: true, recommended: 'Server',
  choices: [
    { value: 'Server', description: 'one copy', pros: ['fast'], cons: ['stale'] },
    { value: 'Browser', description: 'each visitor', pros: ['simple'], cons: ['slow first visit'] },
  ],
};

test('pros and cons stand in the text of the question, where they are not cut', () => {
  const asked = askOf(decision);
  assert.equal(asked.title, 'Where is it cached?');
  for (const part of ['freshness', 'Server (recommended)', 'one copy', 'For: fast', 'Against: stale', 'Browser', 'For: simple', 'Against: slow first visit']) {
    assert.ok(asked.body.includes(part), part);
  }
});

test('a decision needs two options that each have pros and cons, and is marked when it lacks them', () => {
  assert.equal(incomplete(decision), false);
  assert.equal(incomplete({ ...decision, decision: false, choices: [] }), false);
  const [first, second] = decision.choices;
  for (const choices of [[first], [first, { ...second, pros: [] }], [first, { ...second, cons: undefined }], [first, { ...second, cons: [' '] }]]) {
    assert.equal(incomplete({ ...decision, choices }), true);
    assert.match(askOf({ ...decision, choices }).title, /incomplete/);
  }
  assert.doesNotMatch(askOf(decision).title, /incomplete/);
});

test('words typed with a choice go back with it', () => {
  const asked = askOf(decision);
  assert.equal(asked.answer({ choice: 'Browser', reason: 'no server to run' }), 'Browser: no server to run');
  assert.equal(asked.answer({ choice: 'Server (recommended)' }), 'Server');
});
