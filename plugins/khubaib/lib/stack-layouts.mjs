import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isObject, LayerError } from './layers.mjs';

const KEY = /^[a-z0-9][a-z0-9-]*$/;
const BY_REACT_PRACTICES = new Set(['react', 'next', 'nextjs', 'react-native']);
const CHANNELS = ['app', 'question-tool'];

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isLayout = (value) => isObject(value) && Object.keys(value).join() === 'layout' && isText(value.layout);
const refuse = (file, detail, options) => new LayerError(detail, { file, layer: 'personal' }, options);

function fileOf(personalDir, stackKey) {
  if (typeof stackKey !== 'string' || !KEY.test(stackKey)) throw new Error('the stack key must be lower case letters, digits and hyphens, and start with a letter or digit');
  return join(personalDir, 'stack-layouts', `${stackKey}.json`);
}

export function readLayout(personalDir, stackKey) {
  const file = fileOf(personalDir, stackKey);
  if (BY_REACT_PRACTICES.has(stackKey)) return { source: 'react-practices' };
  let value;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    if (error instanceof SyntaxError) throw refuse(file, 'not JSON');
    throw refuse(file, `cannot be read (${error.code})`, { cause: error });
  }
  if (!isObject(value) || value.version !== 1) throw refuse(file, '"version" must be 1');
  const { version, ...layout } = value;
  if (!isLayout(layout)) throw refuse(file, 'must hold "version" and a "layout" text, and nothing else');
  return layout;
}

export function writeLayout(personalDir, stackKey, layout, confirmation) {
  const file = fileOf(personalDir, stackKey);
  if (BY_REACT_PRACTICES.has(stackKey)) throw refuse(file, 'not written: the react-practices rules hold the layout of this stack');
  const { questionSetId, at, channel, replace = false } = isObject(confirmation) ? confirmation : {};
  if (!isText(questionSetId) || !isText(at) || Number.isNaN(Date.parse(at)) || !CHANNELS.includes(channel) || typeof replace !== 'boolean') {
    throw refuse(file, 'not written: the confirmation is missing or wrong');
  }
  if (!isLayout(layout)) throw refuse(file, 'not written: the layout must be { layout: text }');
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify({ version: 1, ...layout }, null, 2)}\n`, { flag: 'wx' });
    if (replace) renameSync(temporary, file);
    else linkSync(temporary, file);
  } catch (error) {
    if (error.code === 'EEXIST') throw refuse(file, 'not written: the file exists, and the confirmation does not say to replace it', { cause: error });
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
}
