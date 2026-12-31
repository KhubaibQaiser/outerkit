import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

import { answerProblem, TOPICS } from './interview.mjs';
import { isObject, LayerError, projectDir, refuseDuplicateKeys } from './layers.mjs';
import { loadProjectLayer } from './project-layer.mjs';

export const PROFILE_VERSION = 1;

const FILE = 'profile.json';
const CHANNELS = ['app', 'question-tool'];
const STATUSES = ['confirmed', 'not-decided'];
const SOURCE_KINDS = ['file,line', 'commit', 'file,from,to'];
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const COMMIT = /^[0-9a-f]{7,64}$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isTime = (value) => typeof value === 'string' && TIME.test(value) && !Number.isNaN(Date.parse(value)) && new Date(`${value.slice(0, 19)}Z`).toISOString().startsWith(value.slice(0, 19));
const isLine = (value) => Number.isInteger(value) && value > 0;
const isInside = (path) => isText(path) && !isAbsolute(path) && !path.split(/[\\/]/).includes('..');

const refuse = (file, detail, id, options) => new LayerError(detail, { file, layer: 'project', id }, options);

function checkKeys(value, keys, path, fail) {
  if (!isObject(value)) fail(`${path || 'the profile'} must be an object`);
  const under = path ? `${path}.` : '';
  const unknown = Object.keys(value).find((key) => !keys.includes(key));
  if (unknown !== undefined) fail(path ? `${under}${unknown} is not a known field` : `unknown key ${JSON.stringify(unknown)}`);
  const missing = keys.find((key) => !Object.hasOwn(value, key));
  if (missing !== undefined) fail(`${under}${missing} is missing`);
}

function sourceProblem(source) {
  if (!isObject(source) || !SOURCE_KINDS.includes(Object.keys(source).sort().join())) return ' must be { file, line }, { commit } or { file, from, to }';
  if ('commit' in source) return typeof source.commit === 'string' && COMMIT.test(source.commit) ? null : '.commit must be a commit id';
  if (!isInside(source.file)) return '.file must be a path inside the repository';
  const lines = 'line' in source ? [source.line] : [source.from, source.to];
  return lines.every(isLine) && lines[0] <= lines.at(-1) ? null : ' must cite line numbers from 1, "from" not after "to"';
}

function checkTopic(key, topic, fail) {
  const path = `topics.${key}`;
  checkKeys(topic, ['answer', 'status', 'sources', 'confirmedAt'], path, fail);
  if (!STATUSES.includes(topic.status)) fail(`${path}.status must be ${STATUSES.join(' or ')}`);
  const problem = answerProblem(key, topic.answer, { complete: topic.status === 'confirmed' });
  if (problem) fail(`${path}.${problem}`);
  if (!Array.isArray(topic.sources)) fail(`${path}.sources must be a list`);
  topic.sources.forEach((source, index) => {
    const wrong = sourceProblem(source);
    if (wrong) fail(`${path}.sources[${index}]${wrong}`);
  });
  if (!isTime(topic.confirmedAt)) fail(`${path}.confirmedAt must be a date and time that exist, such as 2026-01-02T03:04:05Z`);
}

const BRACES = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}]/g;

function endOfObject(text, from) {
  let depth = 0;
  for (const { 0: token, index } of text.slice(from).matchAll(BRACES)) {
    if (token === '{') depth += 1;
    else if (token === '}' && (depth -= 1) === 0) return from + index + 1;
  }
  return text.length;
}

function hasDuplicates(text) {
  try {
    refuseDuplicateKeys(text, {}, 'topics');
    return false;
  } catch (error) {
    if (!(error instanceof LayerError)) throw error;
    return true;
  }
}

function topicAround(text) {
  return TOPICS.map(({ key }) => key).find((key) =>
    [...text.matchAll(new RegExp(`"${key}"\\s*:\\s*(?=\\{)`, 'g'))].some(
      (match) => !hasDuplicates(text.slice(0, match.index)) && hasDuplicates(text.slice(0, endOfObject(text, match.index + match[0].length))),
    ),
  );
}

function refuseDuplicates(text, file) {
  try {
    refuseDuplicateKeys(text, { file, layer: 'project' }, 'topics');
  } catch (error) {
    if (error instanceof RangeError) throw refuse(file, 'too large to check for duplicate keys', undefined, { cause: error });
    if (!(error instanceof LayerError)) throw error;
    const key = topicAround(text);
    if (key === undefined) throw error;
    const [detail] = error.message.match(/duplicate key .*$/);
    throw refuse(file, `${detail} in topics.${key}`, key);
  }
}

export function parseProfile(text, file) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw refuse(file, 'not JSON');
  }
  if (!isObject(value)) throw refuse(file, 'not a JSON object');
  refuseDuplicates(text, file);
  const fail = (detail, id) => {
    throw refuse(file, detail, id);
  };
  if (value.version !== PROFILE_VERSION) fail(`"version" must be ${PROFILE_VERSION}`);
  checkKeys(value, ['version', 'channel', 'topics'], '', fail);
  if (!CHANNELS.includes(value.channel)) fail(`channel must be ${CHANNELS.join(' or ')}`);
  const keys = TOPICS.map(({ key }) => key);
  checkKeys(value.topics, keys, 'topics', fail);
  for (const key of keys) checkTopic(key, value.topics[key], (detail) => fail(detail, key));
  return value;
}

export function checkConfirmation(confirmation, file, layer = 'project') {
  const fail = (detail) => {
    throw new LayerError(`not written: ${detail}`, { file, layer });
  };
  if (!isObject(confirmation)) fail('there is no confirmation');
  const { questionSetId, at, channel, replace = false } = confirmation;
  if (!isText(questionSetId)) fail('confirmation.questionSetId must be a text');
  if (!isTime(at)) fail('confirmation.at must be a date and time that exist');
  if (!CHANNELS.includes(channel)) fail(`confirmation.channel must be ${CHANNELS.join(' or ')}`);
  if (typeof replace !== 'boolean') fail('confirmation.replace must be true or false');
}

function checkCited(root, profile, file) {
  for (const [key, { sources }] of Object.entries(profile.topics)) {
    sources.forEach((source, index) => {
      if (!('file' in source)) return;
      const where = `topics.${key}.sources[${index}]`;
      let text;
      try {
        const path = realpathSync(join(root, source.file));
        if (relative(root, path).split(sep)[0] === '..') throw refuse(file, `${where} cites a file outside the repository`, key);
        if (!statSync(path).isFile()) throw refuse(file, `${where} cites something that is not a file`, key);
        text = readFileSync(path, 'utf8');
      } catch (error) {
        if (error instanceof LayerError) throw error;
        throw refuse(file, `${where} cites a file that cannot be read (${error.code})`, key);
      }
      const count = text.split('\n').length - (text === '' || text.endsWith('\n') ? 1 : 0);
      const last = source.line ?? source.to;
      if (last > count) throw refuse(file, `${where} cites a line past the end of its file, which has ${count} lines`, key);
    });
  }
}

export function writeProfile(repoRoot, profile, confirmation, { verifyConfirmation } = {}) {
  const dir = projectDir(repoRoot);
  const file = join(dir, FILE);
  if (typeof verifyConfirmation !== 'function') throw new TypeError('writeProfile needs deps.verifyConfirmation');
  checkConfirmation(confirmation, file);
  const text = `${JSON.stringify({ ...profile, channel: confirmation.channel }, null, 2)}\n`;
  checkCited(realpathSync(repoRoot), parseProfile(text, file), file);
  const replaces = loadProjectLayer(dir, [FILE]).files[FILE] ?? null;
  if (replaces !== null && confirmation.replace !== true) throw refuse(file, 'not written: the file exists, and the confirmation does not say to replace it');
  if (verifyConfirmation(confirmation, { file, text, replaces }) !== true) throw refuse(file, 'not written: the confirmation is not accepted');
  mkdirSync(dir, { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: 'wx' });
    if (replaces === null) linkSync(temporary, file);
    else renameSync(temporary, file);
  } catch (error) {
    if (error.code === 'EEXIST') throw refuse(file, 'not written: the file appeared while it was being checked', undefined, { cause: error });
    if (error.syscall === 'link') throw refuse(file, `not written: the new file could not be put in place with a hard link (${error.code})`, undefined, { cause: error });
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
}
