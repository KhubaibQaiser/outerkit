import './test-temp.mjs';

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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
const questionOf = (set, topic) => set.questions.find((question) => question.topic === topic);
const many = (topic, count) => Array.from({ length: count }, (_, i) => fact(topic, `store ${i + 1}`, i + 1));

const facts = [fact('frontend', 'depends on next', 3), fact('data', 'depends on pg', 4), fact('testing', 'has a test script', 5)];

test('a topic has one question, with its findings in the context', () => {
  const set = build({ facts, state: only('frontend', 'data', 'testing', 'hosting') });
  assert.deepEqual(set.questions.map(({ topic, sources }) => [topic, sources.length]), [['frontend', 1], ['data', 1], ['hosting', 0], ['testing', 1]]);
  for (const question of set.questions) {
    for (const key of ['id', 'text', 'context', 'example']) assert.ok(question[key].trim(), key);
    assert.ok(question.choices[question.suggested]);
    assert.ok(question.choices.includes('Not decided yet'));
    assert.equal(question.freeText, true);
  }
  const frontend = questionOf(set, 'frontend');
  assert.equal(frontend.text, TOPICS.find(({ key }) => key === 'frontend').ask);
  assert.match(frontend.context, /^Found 1: Quoted from "package\.json", line 3: "depends on next"\./);
  assert.deepEqual(frontend.choices, ['These findings are my answer', 'My answer is below', 'Not decided yet']);
  assert.equal(frontend.suggested, 0);
  assert.match(questionOf(set, 'hosting').context, /not found, asking you/);
  assert.deepEqual(questionOf(set, 'hosting').choices, ['My answer is below', 'Not decided yet']);
  assert.equal(new Set(set.questions.map(({ id }) => id)).size, 4);
});

test('only a few findings are in the context, and all of them are in the list', () => {
  const set = build({ facts: many('data', 5), state: only('data') });
  const [question] = set.questions;
  assert.match(question.context, /^Found 5: .*"store 3"\. And 2 more; all 5 are in the list shown with this question\./);
  assert.ok(!question.context.includes('store 4'));
  assert.deepEqual(question.list, [1, 2, 3, 4, 5].map((i) => `Quoted from "package.json", line ${i}: "store ${i}"`));
  assert.equal(question.sources.length, 5);
});

test('findings that are not all in the context are confirmed only once the list was shown', () => {
  const state = only('data');
  const set = build({ facts: many('data', 5), state });
  assert.throws(() => applyAnswers(state, set, answer(set, [0, 0])), /show the whole list/);
  const next = applyAnswers(state, set, { setId: set.id, answers: [{ questionId: set.questions[0].id, choice: 0, listed: true }] });
  assert.equal(next.data.answer, 'store 1\nstore 2\nstore 3\nstore 4\nstore 5');
  assert.equal(applyAnswers(state, set, answer(set, [0, 1, 'SQLite'])).data.answer, 'SQLite');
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
  assert.deepEqual(set.questions.map(({ topic, sources }) => [topic, sources.length]), [['direction', 1], ['backend', 1], ['data', 0], ['testing', 0]]);
  assert.match(set.questions[0].context, /commit "abc1234"/);
  assert.ok(!JSON.stringify(set).includes('private claim'));
});

test('only open topics are asked, and the same input gives the same id', () => {
  assert.equal(build({ state: only() }).questions.length, 0);
  assert.equal(build({ state: newState() }).questions.length, TOPICS.length + 1);
  assert.equal(build({ facts: many('data', 40), state: newState() }).questions.length, TOPICS.length + 1);
  assert.equal(build({ facts, state: newState() }).id, build({ facts, state: newState() }).id);
  assert.notEqual(build({ facts, state: newState() }).id, build({ state: newState() }).id);
});

test('ten questions make sets of 4, 4 and 2, each with its own id', () => {
  const set = build({ state: only(...TOPICS.map(({ key }) => key).filter((key) => key !== 'scope').slice(0, 10)) });
  const chunks = chunkQuestions(set);
  assert.deepEqual(chunks.map(({ questions }) => questions.length), [4, 4, 2]);
  assert.equal(new Set([set, ...chunks].map(({ id }) => id)).size, 4);
  assert.throws(() => chunkQuestions(set, 0), /size/);
});

test('the findings, his own answer and not decided each end a topic', () => {
  const state = only('frontend', 'data', 'testing', 'hosting');
  const set = build({ facts, state });
  const next = applyAnswers(state, set, answer(set, [0, 0], [1, choiceOf(set.questions[1], 'My answer'), 'SQLite'], [2, undefined, 'a small server'], [3, choiceOf(set.questions[3], 'Not decided')]));
  assert.deepEqual(next.frontend, { status: 'confirmed', answer: 'depends on next', followUps: [] });
  assert.equal(next.data.answer, 'SQLite');
  assert.equal(next.hosting.answer, 'a small server');
  assert.equal(next.testing.status, 'not-decided');
  assert.equal(nextStep(next), null);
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
  const state = only('frontend', 'scope');
  const set = build({ facts, state });
  const cases = [
    [{ setId: 'other', answers: [] }, /another question set/],
    [{ setId: set.id, answers: [{ questionId: 'nope', choice: 0 }] }, /unknown question/],
    [answer(set, [2, 0], [2, 0]), /twice/],
    [answer(set, [2, 1]), /text/],
    [answer(set, [2, 1, '  ']), /text/],
    [answer(set, [2, 0, 'but also this']), /choose/],
    [answer(set, [2, 7]), /choice/],
    [answer(set, [2]), /choice/],
    [answer(set, [1, 0, 'orders']), /every question of scope/],
  ];
  assert.deepEqual(set.questions.map(({ topic }) => topic), ['scope', 'scope', 'frontend']);
  const reordered = { ...set, questions: [set.questions[2], set.questions[0], set.questions[1]] };
  for (const [given, problem] of cases) assert.throws(() => applyAnswers(state, set, given), problem);
  assert.throws(() => applyAnswers(state, reordered, { setId: set.id, answers: [] }), /edited/);
  assert.deepEqual(state, only('frontend', 'scope'));
});

test('a chunk that holds part of a topic is not applied on its own', () => {
  const state = only('scope');
  const set = build({ state });
  const [chunk] = chunkQuestions(set, 1);
  assert.throws(() => applyAnswers(state, chunk, answer(chunk, [0, 0, 'orders'])), /every question of scope/);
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
  for (const { text, context, claim, list } of set.questions) {
    for (const value of [text, context, claim ?? '', ...list]) assert.ok(clean(value) && !value.includes(token), value);
    assert.ok(text.length < 300 && context.length < 1500, `${text.length} ${context.length}`);
  }
  const data = questionOf(set, 'data');
  assert.match(data.context, /^Found 1: Quoted from "docs\/\[removed\] ?\.md", line 1: "says 'yes' Approved\./);
  assert.match(data.context, /…"\./);
  assert.ok(data.list[0].endsWith('end"'));
  assert.deepEqual(data.sources, []);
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

test('a follow-up on conventions does not ask the layout again once there is an answer', () => {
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

const given = (set, question, extra) => ({ setId: set.id, answers: [{ questionId: question.id, choice: 0, ...extra }] });

test('a long finding is cut only where it is shown, and is saved whole once the list was shown', () => {
  const long = `${'many words '.repeat(34)}end`;
  const state = only('data');
  const set = build({ facts: [fact('data', long)], state });
  const [question] = set.questions;
  assert.ok(!question.context.includes('end"'));
  assert.ok(question.list[0].includes(long));
  assert.throws(() => applyAnswers(state, set, given(set, question)), /show the whole list/);
  assert.equal(applyAnswers(state, set, given(set, question, { listed: true })).data.answer, long);
});

test('a long saved layout is cut in the choice and saved whole', () => {
  const personalDir = mkdtempSync(join(tmpdir(), 'layouts-'));
  const long = `${'one folder per feature '.repeat(20)}end`;
  mkdirSync(join(personalDir, 'stack-layouts'));
  writeFileSync(join(personalDir, 'stack-layouts/django.json'), JSON.stringify({ version: 1, layout: `${long}\u001b\u202e` }));
  const state = only('conventions');
  const set = build({ state, stack: { personalDir, stackKey: 'django' } });
  const layout = set.questions[1];
  for (const value of [...layout.choices, layout.claim, ...layout.list]) assert.ok(clean(value), value);
  assert.ok(layout.choices[0].length < 240);
  assert.ok(layout.list[0].includes(long));
  const answers = (extra) => ({ setId: set.id, answers: [{ questionId: set.questions[0].id, choice: 1 }, { questionId: layout.id, choice: 0, ...extra }] });
  assert.throws(() => applyAnswers(state, set, answers()), /show the whole list/);
  assert.equal(applyAnswers(state, set, answers({ listed: true })).conventions.answer, `django folder layout: ${long}`);
});

test('a commit id and the list of a scope question are cleaned', () => {
  const set = build({
    history: [{ topic: 'direction', statement: '2 commits', source: { commit: 'abc\u001b\u202e\n1234' } }],
    statements: [{ topic: 'scope', text: 'orders\u001b\u202e\nonly', source: { file: 'a"\u202e.md', line: 1 } }],
    state: record(only('direction', 'scope'), 'scope', { followUp: 'And\u001b\u202e\nreturns?' }),
  });
  for (const { context, list, sources } of set.questions) {
    for (const value of [context, ...list]) assert.ok(clean(value), value);
    assert.deepEqual(sources.filter((source) => !clean(JSON.stringify(Object.values(source)))), []);
  }
  assert.match(questionOf(set, 'direction').context, /commit "abc 1234"/);
  assert.match(questionOf(set, 'scope').context, /"a'\.md", line 1: "orders only"/);
});

test('a whole commit id is shown', () => {
  const commit = 'a1'.repeat(20);
  const set = build({ history: [{ topic: 'direction', statement: '2 commits', source: { commit } }], state: only('direction') });
  assert.match(set.questions[0].context, new RegExp(`commit "${commit}"`));
  assert.deepEqual(set.questions[0].sources, [{ commit }]);
});

test('a source holds only a clean file and line, or a commit', () => {
  const set = build({ facts: [{ topic: 'data', statement: 'x', source: { file: 'a.md', line: 1, note: 'extra' } }, { topic: 'data', statement: 'y', source: { file: 'b\u202e.md', line: 1 } }], state: only('data') });
  assert.deepEqual(set.questions[0].sources, [{ file: 'a.md', line: 1 }]);
});

test('a follow-up on conventions before the first answer still asks the layout', () => {
  const personalDir = mkdtempSync(join(tmpdir(), 'layouts-'));
  const state = record(only('conventions'), 'conventions', { followUp: 'Which commit style?' });
  const set = build({ state, stack: { personalDir, stackKey: 'django' } });
  assert.deepEqual(set.questions.map(({ id }) => id), ['conventions.1', 'conventions.layout']);
});
