import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

import { LayerError, projectDir } from './layers.mjs';

const FORMAT = 1;
const HIDDEN = /[\p{Cc}\p{Cf}]/u;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const KEYS_AND_BRACES = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|[{}\[\]]/g;
const TOOL_LISTS = [
  { list: 'skills', kind: 'skill', label: 'skill' },
  { list: 'plugins', kind: 'plugin', label: 'plugin' },
  { list: 'mcpServers', kind: 'mcp', label: 'MCP server' },
];
const DECLINED_KINDS = ['skill', 'plugin', 'mcp', 'guardrail', 'lint'];
const TOP_KEYS = ['version', 'outerkit', 'baseline', ...TOOL_LISTS.map(({ list }) => list), 'declined'];

const refuse = (file, detail, options) => new LayerError(detail, { file, layer: 'project' }, options);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const describe = (value) => {
  if (Array.isArray(value)) return 'an array';
  return isObject(value) ? 'an object' : JSON.stringify(value);
};

function refuseDuplicateKeys(json, file) {
  const open = [];
  for (const [token, string, colon] of json.matchAll(KEYS_AND_BRACES)) {
    if (token === '{' || token === '[') open.push(new Set());
    else if (token === '}' || token === ']') open.pop();
    else if (colon) {
      const key = JSON.parse(string);
      if (open.at(-1).has(key)) throw refuse(file, `duplicate key ${JSON.stringify(key)}`);
      open.at(-1).add(key);
    }
  }
}

function checkKeys(value, keys, at, file) {
  if (!isObject(value)) throw refuse(file, `${at} must be an object`);
  const unknown = Object.keys(value).find((key) => !keys.includes(key));
  if (unknown !== undefined) throw refuse(file, `${at}: unknown key ${JSON.stringify(unknown)}`);
}

function checkList(lock, list, keys, identity, file) {
  if (!Array.isArray(lock[list])) throw refuse(file, `"${list}" must be an array`);
  const seen = new Set();
  lock[list].forEach((item, index) => {
    const at = `${list} entry ${index + 1}`;
    checkKeys(item, keys, at, file);
    for (const key of keys) {
      const text = item[key];
      if (typeof text !== 'string' || text === '' || text !== text.trim() || HIDDEN.test(text)) throw refuse(file, `${at}: "${key}" must be a non-empty string with no surrounding spaces or hidden characters`);
    }
    const id = identity(item);
    if (seen.has(id)) throw refuse(file, `${at}: ${JSON.stringify(item.id)} is listed twice`);
    seen.add(id);
  });
}

export function parseLock(text, file) {
  let lock;
  try {
    lock = JSON.parse(text);
  } catch (error) {
    throw refuse(file, `not JSON: ${error.message}`, { cause: error });
  }
  if (!isObject(lock)) throw refuse(file, 'not a JSON object');
  try {
    refuseDuplicateKeys(text, file);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw refuse(file, 'too large to check for duplicate keys', { cause: error });
  }
  checkKeys(lock, TOP_KEYS, 'the lock', file);
  if (lock.version !== FORMAT) throw refuse(file, `"version" must be ${FORMAT}, got ${describe(lock.version)}: written for another outerkit version?`);
  for (const key of ['outerkit', 'baseline']) {
    if (typeof lock[key] !== 'string' || !SEMVER.test(lock[key])) throw refuse(file, `"${key}" must be a major.minor.patch string, got ${describe(lock[key])}`);
  }
  if (lock.baseline !== lock.outerkit) throw refuse(file, `"baseline" ${lock.baseline} differs from "outerkit" ${lock.outerkit}; they are one version`);
  for (const { list } of TOOL_LISTS) checkList(lock, list, ['id', 'source', 'version'], (item) => item.id, file);
  checkList(lock, 'declined', ['kind', 'id'], (item) => JSON.stringify([item.kind, item.id]), file);
  for (const { kind, id } of lock.declined) {
    if (!DECLINED_KINDS.includes(kind)) throw refuse(file, `declined ${JSON.stringify(id)}: "kind" must be one of ${DECLINED_KINDS.join(', ')}, got ${JSON.stringify(kind)}`);
    const locked = TOOL_LISTS.find((tool) => tool.kind === kind);
    if (locked && lock[locked.list].some((item) => item.id === id)) throw refuse(file, `${JSON.stringify(id)} is both in "${locked.list}" and declined`);
  }
  return lock;
}

function ensureFolder(folder) {
  try {
    mkdirSync(folder);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!lstatSync(folder).isDirectory()) throw refuse(folder, 'must be a folder, not a file or a link');
}

export function writeLock(repoRoot, lock, confirmation, deps) {
  if (confirmation === undefined || confirmation === null || deps?.verifyConfirmation?.(confirmation) !== true) {
    throw new Error('writeLock needs a confirmation that deps.verifyConfirmation accepts; nothing was written');
  }
  if (!isAbsolute(repoRoot)) throw new Error(`writeLock needs an absolute repository root, got ${JSON.stringify(repoRoot)}`);
  const folder = projectDir(repoRoot);
  const file = join(folder, 'outerkit.lock');
  const text = `${JSON.stringify(lock, null, 2)}\n`;
  parseLock(text, file);
  ensureFolder(folder);
  if (lstatSync(file, { throwIfNoEntry: false })?.isFile() === false) throw refuse(file, 'must be a plain file, not a link or a folder');
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: 'wx' });
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function lockMatchesInstalled(lock, installed) {
  const problems = [];
  for (const { list, label } of TOOL_LISTS) {
    const present = installed[list];
    for (const { id, version } of lock[list]) {
      const copies = present.filter((item) => item.id === id);
      if (copies.length === 0) problems.push(`${label} ${JSON.stringify(id)} is locked but not installed`);
      for (const copy of copies) {
        if (copy.version !== version) problems.push(`${label} ${JSON.stringify(id)} is locked at ${JSON.stringify(version)} but installed at ${JSON.stringify(copy.version)}`);
      }
    }
    const locked = new Set(lock[list].map(({ id }) => id));
    for (const { id } of present) {
      if (!locked.has(id)) problems.push(`${label} ${JSON.stringify(id)} is installed but not in the lock`);
    }
  }
  return { ok: problems.length === 0, problems };
}
