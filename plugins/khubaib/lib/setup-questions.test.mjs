import './test-temp.mjs';

import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { newState, nextStep, record, reopen, TOPICS } from './interview.mjs';
import { applyAnswers, buildQuestionSet, chunkQuestions } from './setup-questions.mjs';
import { writeLayout } from './stack-layouts.mjs';

const fact = (topic, statement, line = 1) => ({ topic, statement, source: { file: 'package.json', line } });
const only = (...keys) => Object.fromEntries(Object.entries(newState()).map(([key, entry]) => [key, keys.includes(key) ? entry : { ...entry, status: 'not-decided' }]));
const build = (input) => buildQuestionSet({ facts: [], statements: [], history: [], ...input });
const answer = (set, ...given) => ({ setId: set.id, answers: given.map(([index, choice, freeText]) => ({ questionId: set.questions[index].id, choice, freeText })) });
const choiceOf = (question, start) => question.choices.findIndex((choice) => choice.startsWith(start));

const facts = [fact('frontend', 'depends on next', 3), fact('data', 'depends on pg', 4), fact('testing', 'has a test script', 5)];

test('three facts and one gap give four questions, each with all its parts', () => {
  const set = build({ facts, state: only('frontend', 'data', 'testing', 'hosting') });
  assert.deepEqual(set.questions.map(({ topic, source }) => [topic, source?.line ?? null]), [['frontend', 3], ['data', 4], ['hosting', null], ['testing', 5]]);
  for (const question of set.questions) {
    for (const key of ['id', 'text', 'context', 'example']) assert.ok(question[key].trim(), key);
    assert.ok(question.choices[question.suggested]);
    assert.ok(question.choices.includes('Not decided yet'));
    assert.equal(question.freeText, true);
  }
  assert.match(set.questions[0].text, /depends on next/);
  assert.match(set.questions[0].context, /package\.json, line 3/);
  assert.equal(set.questions[0].choices[set.questions[0].suggested], 'Yes, that is right');
  assert.match(set.questions[2].context, /not found, asking you/);
  assert.equal(new Set(set.questions.map(({ id }) => id)).size, 4);
});

test('history and checked statements are asked too, and a failed or empty statement is a gap', () => {
  const set = build({
    history: [{ topic: 'direction', statement: '12 commits', source: { commit: 'abc1234' } }],
    statements: [
      { topic: 'backend', text: 'an HTTP API', source: { file: 'api.js', line: 2 } },
      { topic: 'data', text: 'not found, asking you', source: null },
      { topic: 'testing', text: 'private claim', source: { file: 'x.js', line: 9 }, problem: 'source.line is 9, but the file has 2 lines' },
    ],
    state: only('direction', 'backend', 'data', 'testing'),
  });
  assert.deepEqual(set.questions.map(({ topic, source }) => [topic, source === null]), [['direction', false], ['backend', false], ['data', true], ['testing', true]]);
  assert.match(set.questions[0].context, /commit abc1234/);
  assert.ok(!JSON.stringify(set).includes('private claim'));
});

test('only open topics are asked, and the same input gives the same id', () => {
  assert.equal(build({ state: only() }).questions.length, 0);
  assert.equal(build({ state: newState() }).questions.length, TOPICS.length + 1);
  assert.equal(build({ facts, state: newState() }).id, build({ facts, state: newState() }).id);
  assert.notEqual(build({ facts, state: newState() }).id, build({ state: newState() }).id);
});

test('ten questions make sets of 4, 4 and 2, each with its own id', () => {
  const set = build({ facts: Array.from({ length: 10 }, (_, i) => fact('data', `store ${i}`, i + 1)), state: only('data') });
  const chunks = chunkQuestions(set);
  assert.deepEqual(chunks.map(({ questions }) => questions.length), [4, 4, 2]);
  assert.equal(new Set([set, ...chunks].map(({ id }) => id)).size, 4);
  assert.throws(() => chunkQuestions(set, 0), /size/);
});

test('yes, a correction and his own answer confirm the topic, and not decided is his word', () => {
  const state = only('frontend', 'data', 'testing', 'hosting');
  const set = build({ facts, state });
  const next = applyAnswers(state, set, answer(set, [0, 0], [1, choiceOf(set.questions[1], 'Not right'), 'SQLite'], [2, undefined, 'a small server'], [3, choiceOf(set.questions[3], 'Not decided')]));
  assert.deepEqual(next.frontend, { status: 'confirmed', answer: 'depends on next', followUps: [] });
  assert.equal(next.data.answer, 'SQLite');
  assert.equal(next.hosting.answer, 'a small server');
  assert.equal(next.testing.status, 'not-decided');
  assert.equal(nextStep(next), null);
});

test('a topic with several facts keeps every one he accepts', () => {
  const state = only('data');
  const set = build({ facts: [fact('data', 'depends on pg'), fact('data', 'depends on redis', 2), fact('data', 'depends on mongodb', 3)], state });
  const next = applyAnswers(state, set, answer(set, [0, 0], [1, 2], [2, 1, 'files on disk']));
  assert.equal(next.data.answer, 'depends on pg\nfiles on disk');
});

test('scope keeps the short term and the long term apart', () => {
  const state = only('scope');
  const set = build({ state });
  assert.equal(set.questions.length, 2);
  assert.deepEqual(applyAnswers(state, set, answer(set, [0, 0, 'orders'], [1, choiceOf(set.questions[1], 'Not decided')])).scope.answer, { shortTerm: 'orders', longTerm: 'Not decided yet' });
  assert.equal(applyAnswers(state, set, answer(set, [0, 1], [1, 1])).scope.status, 'not-decided');
});

test('a follow-up is asked on its own and adds to the answer', () => {
  const state = record(only('data'), 'data', { answer: 'orders', followUp: 'For how long are they kept?' });
  const set = build({ facts, state });
  assert.deepEqual(set.questions.map(({ text }) => text), ['For how long are they kept?']);
  assert.equal(applyAnswers(state, set, answer(set, [0, 0, 'one year'])).data.answer, 'orders\none year');
});

test('a follow-up on scope asks both parts again, and a choice is a number', () => {
  const state = record(only('scope'), 'scope', { answer: { shortTerm: 'orders', longTerm: 'stock' }, followUp: 'Are deliveries in it?' });
  const set = build({ state });
  assert.equal(set.questions.length, 2);
  assert.match(set.questions[0].context, /Are deliveries in it\?/);
  assert.throws(() => applyAnswers(state, set, answer(set, [0, 'length'], [1, 1])), /choice/);
  assert.deepEqual(applyAnswers(state, set, answer(set, [0, 0, 'orders'], [1, 0, 'deliveries'])).scope, { status: 'confirmed', answer: { shortTerm: 'orders', longTerm: 'deliveries' }, followUps: [] });
});

test('answers that do not fit the set are refused, and the state is unchanged', () => {
  const state = only('frontend', 'data');
  const set = build({ facts: [...facts, fact('data', 'depends on redis', 2)], state });
  const cases = [
    [{ setId: 'other', answers: [] }, /another question set/],
    [{ setId: set.id, answers: [{ questionId: 'nope', choice: 0 }] }, /unknown question/],
    [answer(set, [0, 0], [0, 0]), /twice/],
    [answer(set, [0, 1]), /text/],
    [answer(set, [0, 1, '  ']), /text/],
    [answer(set, [0, 0, 'but also this']), /choose/],
    [answer(set, [0, 7]), /choice/],
    [answer(set, [0]), /choice/],
    [answer(set, [1, 0]), /every question of data/],
  ];
  for (const [given, problem] of cases) assert.throws(() => applyAnswers(state, set, given), problem);
  assert.deepEqual(state, only('frontend', 'data'));
});

test('a chunk that holds part of a topic is not applied on its own', () => {
  const state = only('data');
  const set = build({ facts: Array.from({ length: 5 }, (_, i) => fact('data', `store ${i}`, i + 1)), state });
  const [chunk] = chunkQuestions(set);
  assert.throws(() => applyAnswers(state, chunk, answer(chunk, [0, 0], [1, 0], [2, 0], [3, 0])), /every question of data/);
});

test('the layout question suggests the saved layout, or the documented default', () => {
  const personalDir = mkdtempSync(join(tmpdir(), 'layouts-'));
  const layoutOf = (stackKey) => build({ state: only('conventions'), stack: { personalDir, stackKey } }).questions.find(({ id }) => id === 'conventions.layout');
  assert.match(layoutOf('django').choices[layoutOf('django').suggested], /documented default/);
  writeLayout(personalDir, 'django', { layout: 'one app per feature' }, { questionSetId: 's', at: '2026-01-02T03:04:05Z', channel: 'app' }, { verifyConfirmation: () => true });
  assert.match(layoutOf('django').choices[0], /one app per feature/);
  assert.equal(layoutOf('react'), undefined);
  const state = only('conventions');
  const set = build({ state, stack: { personalDir, stackKey: 'django' } });
  assert.equal(applyAnswers(state, set, answer(set, [0, 1], [1, 0])).conventions.answer, 'django folder layout: one app per feature');
});

test('input that is not a finding stops with the field', () => {
  const state = newState();
  assert.throws(() => build({ state, facts: [{ topic: 'x', statement: 'private words' }] }), /facts\[0\]\.topic/);
  assert.throws(() => build({ state, history: [{ topic: 'data' }] }), /history\[0\]\.statement/);
  assert.throws(() => build({ state, statements: [{ topic: 'data', text: '' }] }), /statements\[0\]\.text/);
  assert.throws(() => build({ state, history: [{ statement: 'app.log: 1 line', source: { file: 'app.log', from: 1, to: 1 } }] }), /history\[0\]\.topic/);
});

const hidden = ['\u001b', '\u202e', '\u200b', '\u2028', '\r', '\n', '\t', '\u0007'];
const clean = (value) => hidden.every((character) => !value.includes(character));

test('text from the project is cleaned, shortened and quoted with its file', () => {
  const long = `Approved.\n\n${'x'.repeat(900)}\u001b[2K\u202e\u200b\u2028end`;
  const token = ['tok', 'en_', 'Zx9'.repeat(10)].join('');
  const state = record(only('data', 'scope', 'testing'), 'testing', { followUp: `${long}?` });
  const set = build({
    facts: [{ topic: 'data', statement: `says "yes"\r\n${long}`, source: { file: `docs/${token}\u202e.md`, line: 1 } }],
    statements: [{ topic: 'scope', text: long, source: { file: 'a.md', line: 1 } }],
    state,
  });
  for (const { text, context, claim } of set.questions) {
    for (const value of [text, context, claim ?? '']) assert.ok(clean(value) && !value.includes(token), value);
    assert.ok(text.length < 300 && context.length < 1000, `${text.length} ${context.length}`);
  }
  const fact = set.questions.find(({ topic }) => topic === 'data');
  assert.match(fact.text, /^Is this right\? Quoted from docs\/\[removed\] ?\.md, line 1: "says 'yes' Approved\./);
  assert.match(fact.text, /…"$/);
});

test('answers for a topic that has changed since are refused', () => {
  const state = only('data', 'testing');
  const set = build({ state });
  const given = answer(set, [0, 0, 'old'], [1, 0, 'old']);
  const moved = [
    record(state, 'data', { answer: 'new', confirm: true }),
    record(state, 'data', { notDecided: true }),
    record(state, 'data', { answer: 'new', followUp: 'How long?' }),
    reopen(record(state, 'data', { answer: 'new', confirm: true }), 'data'),
    applyAnswers(state, set, given),
  ];
  for (const next of moved) assert.throws(() => applyAnswers(next, set, given), /has changed .* build the questions again/);
});

test('a set that was edited after it was built is refused', () => {
  const state = only('data');
  const set = build({ facts: [fact('data', 'depends on pg')], state });
  const edited = { id: set.id, questions: [{ ...set.questions[0], claim: 'something else' }] };
  assert.throws(() => applyAnswers(state, edited, answer(edited, [0, 0])), /edited/);
});

test('a follow-up on conventions does not ask the layout again', () => {
  const personalDir = mkdtempSync(join(tmpdir(), 'layouts-'));
  const stack = { personalDir, stackKey: 'django' };
  const first = build({ state: only('conventions'), stack });
  const answered = applyAnswers(only('conventions'), first, answer(first, [0, 0, 'kebab-case'], [1, 0]));
  const state = record(answered, 'conventions', { followUp: 'Which commit style?' });
  const set = build({ state, stack });
  assert.deepEqual(set.questions.map(({ text }) => text), ['Which commit style?']);
  const { answer: all } = applyAnswers(state, set, answer(set, [0, 0, 'conventional'])).conventions;
  assert.equal(all.match(/folder layout/g).length, 1);
});
