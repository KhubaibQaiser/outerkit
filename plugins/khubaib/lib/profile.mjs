import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

import { answerProblem, TOPICS } from './interview.mjs';
import { describe, isObject, LayerError, projectDir, refuseDuplicateKeys } from './layers.mjs';
import { loadProjectLayer } from './project-layer.mjs';

export const PROFILE_VERSION = 1;

const FILE = 'profile.json';
const CHANNELS = ['app', 'question-tool'];
const STATUSES = ['confirmed', 'not-decided'];
const SOURCE_KINDS = ['file,line', 'commit', 'file,from,to'];
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const COMMIT = /^[0-9a-f]{7,64}$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isTime = (value) => typeof value === 'string' && TIME.test(value) && !Number.isNaN(Date.parse(value));
const isLine = (value) => Number.isInteger(value) && value > 0;
const isInside = (path) => isText(path) && !isAbsolute(path) && !path.split(/[\\/]/).includes('..');

const refuse = (file, detail, id, options) => new LayerError(detail, { file, layer: 'project', id }, options);

function checkKeys(value, keys, path, fail) {
  if (!isObject(value)) fail(`${path || 'the profile'} must be an object, got ${describe(value)}`);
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
  if (!STATUSES.includes(topic.status)) fail(`${path}.status must be ${STATUSES.join(' or ')}, got ${describe(topic.status)}`);
  const problem = answerProblem(key, topic.answer, { complete: topic.status === 'confirmed' });
  if (problem) fail(`${path}.${problem}`);
  if (!Array.isArray(topic.sources)) fail(`${path}.sources must be a list, got ${describe(topic.sources)}`);
  topic.sources.forEach((source, index) => {
    const wrong = sourceProblem(source);
    if (wrong) fail(`${path}.sources[${index}]${wrong}`);
  });
  if (!isTime(topic.confirmedAt)) fail(`${path}.confirmedAt must be a time such as 2026-01-02T03:04:05Z, got ${describe(topic.confirmedAt)}`);
}

export function parseProfile(text, file) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw refuse(file, `not JSON: ${error.message}`, undefined, { cause: error });
  }
  if (!isObject(value)) throw refuse(file, 'not a JSON object');
  refuseDuplicateKeys(text, { file, layer: 'project' }, 'topics');
  const fail = (detail, id) => {
    throw refuse(file, detail, id);
  };
  if (value.version !== PROFILE_VERSION) fail(`"version" must be ${PROFILE_VERSION}, got ${describe(value.version)}`);
  checkKeys(value, ['version', 'channel', 'topics'], '', fail);
  if (!CHANNELS.includes(value.channel)) fail(`channel must be ${CHANNELS.join(' or ')}, got ${describe(value.channel)}`);
  const keys = TOPICS.map(({ key }) => key);
  checkKeys(value.topics, keys, 'topics', fail);
  for (const key of keys) checkTopic(key, value.topics[key], (detail) => fail(detail, key));
  return value;
}

function checkConfirmation(confirmation, file) {
  const fail = (detail) => {
    throw refuse(file, `not written: ${detail}`);
  };
  if (!isObject(confirmation)) fail('there is no confirmation');
  const { questionSetId, at, channel, replace = false } = confirmation;
  if (!isText(questionSetId)) fail(`confirmation.questionSetId must be a text, got ${describe(questionSetId)}`);
  if (!isTime(at)) fail(`confirmation.at must be a time, got ${describe(at)}`);
  if (!CHANNELS.includes(channel)) fail(`confirmation.channel must be ${CHANNELS.join(' or ')}, got ${describe(channel)}`);
  if (typeof replace !== 'boolean') fail(`confirmation.replace must be true or false, got ${describe(replace)}`);
}

function checkCited(root, profile, file) {
  for (const [key, { sources }] of Object.entries(profile.topics)) {
    sources.forEach((source, index) => {
      if (!('file' in source)) return;
      const where = `topics.${key}.sources[${index}] cites ${source.file}`;
      let text;
      try {
        const path = realpathSync(join(root, source.file));
        if (relative(root, path).split(sep)[0] === '..') throw refuse(file, `${where}, which leads outside the repository`, key);
        if (!statSync(path).isFile()) throw refuse(file, `${where}, which is not a file`, key);
        text = readFileSync(path, 'utf8');
      } catch (error) {
        if (error instanceof LayerError) throw error;
        throw refuse(file, `${where}, which cannot be read: ${error.message}`, key, { cause: error });
      }
      const count = text.split('\n').length - (text === '' || text.endsWith('\n') ? 1 : 0);
      const last = source.line ?? source.to;
      if (last > count) throw refuse(file, `${where} line ${last}, but it has ${count} lines`, key);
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
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: 'wx' });
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
