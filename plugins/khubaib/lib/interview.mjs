import topics from './interview-topics.json' with { type: 'json' };
import { describe, isObject } from './layers.mjs';

export const TOPICS = topics;

const PARTS = { scope: ['shortTerm', 'longTerm'] };
const CHANGES = ['answer', 'confirm', 'notDecided', 'followUp'];

const isText = (value) => typeof value === 'string' && value.trim() !== '';

export const emptyAnswer = (key) => (PARTS[key] ? Object.fromEntries(PARTS[key].map((part) => [part, ''])) : '');

export function answerProblem(key, answer, { complete }) {
  const parts = PARTS[key];
  const filled = (value) => (complete ? isText(value) : value === '');
  const wanted = complete ? 'a text that is not empty' : 'empty';
  if (!parts) return filled(answer) ? null : `answer must be ${wanted}, got ${describe(answer)}`;
  if (!isObject(answer) || Object.keys(answer).sort().join() !== [...parts].sort().join()) return `answer must be an object with ${parts.join(' and ')}`;
  const bad = parts.find((part) => !filled(answer[part]));
  return bad === undefined ? null : `answer.${bad} must be ${wanted}, got ${describe(answer[bad])}`;
}

export const newState = () => Object.fromEntries(TOPICS.map(({ key }) => [key, { status: 'open', answer: emptyAnswer(key), followUps: [] }]));

function entryOf(state, topic) {
  if (!TOPICS.some(({ key }) => key === topic) || !Object.hasOwn(state, topic)) throw new Error(`interview topic ${JSON.stringify(topic)}: not one of the topics`);
  return state[topic];
}

export function nextStep(state) {
  for (const { key } of TOPICS) {
    const { status, followUps } = entryOf(state, key);
    if (followUps.length > 0) return { topic: key, kind: 'follow-up' };
    if (status === 'open') return { topic: key, kind: 'ask' };
  }
  return null;
}

function merged(key, before, answer, fail) {
  const parts = PARTS[key];
  if (!parts) {
    if (typeof answer !== 'string') fail(`answer must be a text, got ${describe(answer)}`);
    return answer;
  }
  if (!isObject(answer)) fail(`answer must be an object with ${parts.join(' or ')}, got ${describe(answer)}`);
  for (const [part, value] of Object.entries(answer)) {
    if (!parts.includes(part) || typeof value !== 'string') fail(`answer.${part} must be a text under ${parts.join(' or ')}`);
  }
  return { ...before, ...answer };
}

export function record(state, topic, change) {
  const before = entryOf(state, topic);
  const fail = (problem) => {
    throw new Error(`interview topic ${JSON.stringify(topic)}: ${problem}`);
  };
  const unknown = Object.keys(change).find((key) => !CHANGES.includes(key));
  if (unknown !== undefined) fail(`unknown field ${unknown}`);
  const { answer, confirm = false, notDecided = false, followUp } = change;
  if (typeof confirm !== 'boolean') fail(`confirm must be true or false, got ${describe(confirm)}`);
  if (typeof notDecided !== 'boolean') fail(`notDecided must be true or false, got ${describe(notDecided)}`);
  if (followUp !== undefined && !isText(followUp)) fail(`followUp must be a text that is not empty, got ${describe(followUp)}`);
  if (notDecided) {
    if (confirm || answer !== undefined || followUp !== undefined) fail('notDecided stands alone, without answer, confirm or followUp');
    return { ...state, [topic]: { status: 'not-decided', answer: emptyAnswer(topic), followUps: [] } };
  }
  const next = { ...before };
  if (answer !== undefined) Object.assign(next, { status: 'open', answer: merged(topic, before.answer, answer, fail), followUps: [] });
  if (followUp !== undefined) Object.assign(next, { status: 'open', followUps: [...next.followUps, followUp] });
  if (confirm) {
    if (followUp !== undefined) fail('confirm cannot come with a new followUp');
    const problem = answerProblem(topic, next.answer, { complete: true });
    if (problem) fail(problem);
    Object.assign(next, { status: 'confirmed', followUps: [] });
  }
  return { ...state, [topic]: next };
}

export function reopen(state, topic) {
  return { ...state, [topic]: { ...entryOf(state, topic), status: 'open' } };
}
