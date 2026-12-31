import { createHash } from 'node:crypto';

import { record, TOPICS } from './interview.mjs';
import { isObject } from './layers.mjs';
import wording from './setup-questions.json' with { type: 'json' };
import { readLayout } from './stack-layouts.mjs';

const YES = 'Yes, that is right';
const CORRECT = 'Not right, my correction is below';
const OWN = 'My answer is below';
const NOT_DECIDED = 'Not decided yet';
const NOT_FOUND = 'not found, asking you.';
const PARTS = [
  ['shortTerm', 'What is in scope now?'],
  ['longTerm', 'What is in scope in the long term?'],
];

const isText = (value) => typeof value === 'string' && value.trim() !== '';

function setOf(questions) {
  return { id: createHash('sha256').update(JSON.stringify(questions)).digest('hex'), questions };
}

function findingsOf(list, name, field) {
  if (!Array.isArray(list)) throw new Error(`${name} must be a list`);
  return list.flatMap((item, index) => {
    const fail = (key) => {
      throw new Error(`${name}[${index}].${key} is missing or wrong`);
    };
    if (!isObject(item)) throw new Error(`${name}[${index}] must be an object`);
    if (!TOPICS.some(({ key }) => key === item.topic)) fail('topic');
    if (!isText(item[field])) fail(field);
    if (item.problem !== undefined || !item.source) return [];
    return [{ topic: item.topic, claim: item[field], source: item.source }];
  });
}

function placeOf({ commit, file, line, from, to }) {
  if (commit !== undefined) return `commit ${commit}`;
  return line === undefined ? `${file}, lines ${from} to ${to}` : `${file}, line ${line}`;
}

const asked = (words, fields) => ({ context: words.context, example: words.example, source: null, choices: [OWN, NOT_DECIDED], suggested: 0, freeText: true, ...fields });
const gap = (words, fields) => asked(words, { ...fields, context: `${NOT_FOUND} ${words.context}` });

function topicQuestions({ key, ask }, { followUps }, findings) {
  const words = wording[key];
  const found = findings.filter(({ topic }) => topic === key);
  if (key === 'scope') {
    const seen = [...followUps, ...found.map(({ claim, source }) => `Found: ${claim} (${placeOf(source)}).`)].join(' ');
    return PARTS.map(([part, text]) => (seen ? asked(words, { text, part, context: `${seen} ${words.context}` }) : gap(words, { text, part })));
  }
  if (followUps.length > 0) return followUps.map((text) => asked(words, { text, follow: true }));
  if (found.length === 0) return [gap(words, { text: ask })];
  return found.map(({ claim, source }) =>
    asked(words, { text: `Is this right? ${claim}`, claim, source, context: `Found in ${placeOf(source)}. ${words.context}`, choices: [YES, CORRECT, NOT_DECIDED] }),
  );
}

function layoutQuestions({ personalDir, stackKey }) {
  const saved = readLayout(personalDir, stackKey);
  if (saved?.source === 'react-practices') return [];
  const claim = `${stackKey} folder layout: ${saved ? saved.layout : "the framework's documented default"}`;
  const suggestion = saved ? `Use my saved layout: ${saved.layout}` : "Use the framework's documented default layout";
  return [asked(wording.layout, { id: 'conventions.layout', text: `Which folder layout does this ${stackKey} project use?`, claim, choices: [suggestion, CORRECT, NOT_DECIDED] })];
}

export function buildQuestionSet({ facts, statements, history, state, stack }) {
  const findings = [...findingsOf(facts, 'facts', 'statement'), ...findingsOf(history, 'history', 'statement'), ...findingsOf(statements, 'statements', 'text')];
  const questions = TOPICS.filter(({ key }) => state[key].status === 'open').flatMap((topic) => {
    const own = topicQuestions(topic, state[topic.key], findings).map((question, index) => ({ id: `${topic.key}.${index + 1}`, ...question }));
    if (topic.key === 'conventions' && stack !== undefined) own.push(...layoutQuestions(stack));
    return own.map((question) => ({ ...question, topic: topic.key, of: own.length }));
  });
  return setOf(questions);
}

export function chunkQuestions(set, size = 4) {
  if (!Number.isInteger(size) || size < 1) throw new Error('the size of a chunk must be a number from 1');
  const chunks = [];
  for (let start = 0; start < set.questions.length; start += size) chunks.push(setOf(set.questions.slice(start, start + size)));
  return chunks;
}

function replyOf(question, { choice, freeText }) {
  const fail = (problem) => {
    throw new Error(`answer to ${question.id}: ${problem}`);
  };
  if (freeText !== undefined && typeof freeText !== 'string') fail('the text must be a text');
  const text = isText(freeText) ? freeText.trim() : undefined;
  if (choice === undefined) return text === undefined ? fail('it has no choice and no text') : text;
  const picked = (Number.isInteger(choice) ? question.choices[choice] : undefined) ?? fail('not a choice of this question');
  if (picked === CORRECT || picked === OWN) return text ?? fail('the choice needs a text');
  if (text !== undefined) fail(`choose "${picked}" or write a text, not both`);
  return picked === NOT_DECIDED ? null : question.claim;
}

function changeOf(before, replies) {
  const [{ question: first }] = replies;
  const texts = replies.map(({ text }) => text).filter((text) => text !== null);
  const earlier = first.follow && isText(before) ? [before] : [];
  if (texts.length === 0 && earlier.length === 0) return { notDecided: true };
  const answer = first.part ? Object.fromEntries(replies.map(({ question, text }) => [question.part, text ?? NOT_DECIDED])) : [...earlier, ...texts].join('\n');
  return { answer, confirm: true };
}

export function applyAnswers(state, set, answers) {
  if (answers?.setId !== set.id) throw new Error('these answers are for another question set');
  if (!Array.isArray(answers.answers)) throw new Error('answers must be a list');
  const byId = new Map(set.questions.map((question) => [question.id, question]));
  const topics = new Map();
  const seen = new Set();
  for (const given of answers.answers) {
    const question = byId.get(given?.questionId);
    if (question === undefined) throw new Error('an answer is for an unknown question');
    if (seen.has(question.id)) throw new Error(`answer to ${question.id}: it is answered twice`);
    seen.add(question.id);
    topics.set(question.topic, [...(topics.get(question.topic) ?? []), { question, text: replyOf(question, given) }]);
  }
  let next = state;
  for (const [topic, replies] of topics) {
    if (replies.length !== replies[0].question.of) throw new Error(`every question of ${topic} must be answered in one call, with the whole set`);
    next = record(next, topic, changeOf(state[topic].answer, replies));
  }
  return next;
}
