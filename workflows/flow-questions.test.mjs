import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APPROVE, CHANGE, MERGED, OTHER, STOP, approval, askOf, handover, mockupAsk, planMergeAsk, retryAsk } from './outerkit-flow/questions.ts';

const question = {
  question: 'Where should the export button be?',
  why: 'It decides which screen changes.',
  choices: [{ value: 'Toolbar', description: 'Above the list' }, { value: 'Menu', description: 'In the row menu' }],
  recommended: 'Menu',
};

test('a question shows why, the recommended choice first and marked, and a typed answer', () => {
  const asked = askOf(question);
  assert.match(asked.title, /Where should the export button be\?/);
  assert.match(asked.title, /It decides which screen changes\./);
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
