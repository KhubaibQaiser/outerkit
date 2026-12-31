import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isObject, LayerError } from './layers.mjs';
import { checkConfirmation } from './profile.mjs';

const KEY = /^[a-z0-9][a-z0-9-]*$/;
const BY_REACT_PRACTICES = ['react', 'next', 'react-native'];
const OTHER_SPELLINGS = { reactjs: 'react', 'react-js': 'react', 'vite-react': 'react', 'react-vite': 'react', nextjs: 'next', 'next-js': 'next', reactnative: 'react-native', expo: 'react-native' };

export const oneLine = (text) => text.replace(/\p{Cf}/gu, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isLayout = (value) => isObject(value) && Object.keys(value).join() === 'layout' && isText(value.layout);
const refuse = (file, detail, options) => new LayerError(detail, { file, layer: 'personal' }, options);

function fileOf(personalDir, stackKey) {
  if (typeof stackKey !== 'string' || !KEY.test(stackKey)) throw new Error('the stack key must be lower case letters, digits and hyphens, and start with a letter or digit');
  if (Object.hasOwn(OTHER_SPELLINGS, stackKey)) throw new Error(`the stack key for this is "${OTHER_SPELLINGS[stackKey]}", not "${stackKey}"`);
  return join(personalDir, 'stack-layouts', `${stackKey}.json`);
}

export function readLayout(personalDir, stackKey) {
  const file = fileOf(personalDir, stackKey);
  if (BY_REACT_PRACTICES.includes(stackKey)) return { source: 'react-practices' };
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

function textOf(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw refuse(file, `cannot be read (${error.code})`, { cause: error });
  }
}

export function writeLayout(personalDir, stackKey, layout, confirmation, { verifyConfirmation } = {}) {
  const file = fileOf(personalDir, stackKey);
  if (BY_REACT_PRACTICES.includes(stackKey)) throw refuse(file, 'not written: the react-practices rules hold the layout of this stack');
  if (typeof verifyConfirmation !== 'function') throw new TypeError('writeLayout needs deps.verifyConfirmation');
  checkConfirmation(confirmation, file, 'personal');
  const cleaned = isLayout(layout) ? { layout: oneLine(layout.layout) } : null;
  if (!isLayout(cleaned)) throw refuse(file, 'not written: the layout must be { layout: text }');
  const text = `${JSON.stringify({ version: 1, ...cleaned }, null, 2)}\n`;
  const replaces = textOf(file);
  if (replaces !== null && confirmation.replace !== true) throw refuse(file, 'not written: the file exists, and the confirmation does not say to replace it');
  if (verifyConfirmation(confirmation, { file, text, replaces }) !== true) throw refuse(file, 'not written: the confirmation is not accepted');
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: 'wx' });
    if (replaces === null) linkSync(temporary, file);
    else renameSync(temporary, file);
  } catch (error) {
    if (error.code === 'EEXIST') throw refuse(file, 'not written: the file appeared while it was being checked', { cause: error });
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
}
