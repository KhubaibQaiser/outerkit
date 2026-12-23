import { accessSync, closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { LAYERS, LayerError } from './layers.mjs';

export const MAX_RULE_BYTES = 16 * 1024;

const UTF8 = new TextDecoder('utf-8', { fatal: true });
const OPEN = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const CHUNK = 64 * 1024;

const fold = (part) => part.toLowerCase().toUpperCase().toLowerCase();

export const ruleKey = (file) => basename(file).normalize('NFD').replace(/[^ı]+/g, fold).normalize('NFC');

function attempt(where, action) {
  try {
    return action();
  } catch (err) {
    const detail = err.code === 'ELOOP' ? 'a symbolic link, not a regular file' : `cannot read: ${err.message}`;
    throw new LayerError(detail, where, { cause: err });
  }
}

function listFolder(where) {
  return attempt(where, () => {
    const names = readdirSync(where.file);
    accessSync(where.file, constants.X_OK);
    return names;
  });
}

function filesIn(dir, layer) {
  const folder = join(dir, 'rules');
  const where = { file: folder, layer };
  if (!attempt(where, () => lstatSync(folder, { throwIfNoEntry: false }))) return [];
  return listFolder(where).map((name) => join(folder, name));
}

function checkProjectFolder(folder) {
  const where = { file: folder, layer: 'project' };
  const stat = attempt(where, () => lstatSync(folder, { throwIfNoEntry: false }));
  if (stat?.isSymbolicLink()) throw new LayerError('a link, not a folder', where);
  if (stat) listFolder(where);
}

function projectFiles(listed, errors) {
  const files = listed.map((file) => resolve(file));
  for (const folder of new Set(files.map((file) => dirname(file)))) {
    if (basename(folder) !== 'rules') continue;
    try {
      checkProjectFolder(folder);
    } catch (err) {
      if (!(err instanceof LayerError)) throw err;
      errors.push({ file: folder, layer: 'project', message: err.message });
      return [];
    }
  }
  return files;
}

function readUpTo(fd, limit) {
  const chunk = Buffer.alloc(CHUNK);
  const chunks = [];
  let total = 0;
  for (let read; total <= limit && (read = readSync(fd, chunk)) > 0; total += read) chunks.push(Buffer.from(chunk.subarray(0, read)));
  return Buffer.concat(chunks);
}

function readBytes(where, maxBytes) {
  const fd = attempt(where, () => openSync(where.file, OPEN));
  try {
    if (!attempt(where, () => fstatSync(fd)).isFile()) throw new LayerError('not a regular file', where);
    return attempt(where, () => readUpTo(fd, maxBytes));
  } finally {
    closeSync(fd);
  }
}

function readRule(where, maxBytes) {
  const name = basename(where.file);
  if (name.startsWith('.')) throw new LayerError('a hidden .md file', where);
  if (basename(dirname(where.file)) !== 'rules') throw new LayerError('not directly inside rules/', where);
  if (!name.endsWith('.md')) throw new LayerError('not a .md rule file', where);
  const bytes = readBytes(where, maxBytes);
  if (bytes.length > maxBytes) throw new LayerError(`over the limit of ${maxBytes} bytes`, where);
  try {
    return UTF8.decode(bytes);
  } catch (err) {
    throw new LayerError('not valid UTF-8', where, { cause: err });
  }
}

const byNameThenPath = (a, b) => {
  const [left, right] = basename(a) === basename(b) ? [a, b] : [basename(a), basename(b)];
  return left < right ? -1 : Number(left > right);
};

function loadLayer(layer, files, maxBytes, errors) {
  const loaded = new Map();
  for (const file of files.toSorted(byNameThenPath)) {
    const name = basename(file);
    if (name.startsWith('.') && !name.endsWith('.md')) continue;
    const where = { file, layer };
    try {
      const text = readRule(where, maxBytes);
      const first = loaded.get(ruleKey(file));
      if (first) throw new LayerError(`the same rule as ${first.name} in this layer`, where);
      loaded.set(ruleKey(file), { name, layer, text });
    } catch (err) {
      if (!(err instanceof LayerError)) throw err;
      errors.push({ file, layer, message: err.message });
    }
  }
  return [...loaded.values()];
}

function mustBe(ok, name, wanted) {
  if (!ok) throw new TypeError(`${name} must be ${wanted}`);
}

const isAbsolutePath = (value) => typeof value === 'string' && isAbsolute(value);

export function loadRules(args) {
  mustBe(typeof args === 'object' && args !== null, 'the argument', 'an object');
  const { baselineDir, personalDir, project, maxBytes = MAX_RULE_BYTES } = args;
  mustBe(isAbsolutePath(baselineDir), 'baselineDir', 'an absolute path');
  mustBe(isAbsolutePath(personalDir), 'personalDir', 'an absolute path');
  mustBe(typeof project === 'object' && project !== null, 'project', 'an object');
  mustBe(Array.isArray(project.files) && project.files.every(isAbsolutePath), 'project.files', 'a list of absolute paths');
  mustBe(Number.isSafeInteger(maxBytes) && maxBytes > 0, 'maxBytes', 'a positive whole number');
  const errors = [];
  const listed = { baseline: filesIn(baselineDir, 'baseline'), personal: filesIn(personalDir, 'personal'), project: projectFiles(project.files, errors) };
  const loaded = LAYERS.flatMap((layer) => loadLayer(layer, listed[layer], maxBytes, errors));
  const winners = new Map(loaded.map((rule) => [ruleKey(rule.name), rule]));
  const winner = (rule) => winners.get(ruleKey(rule.name));
  return {
    rules: loaded.filter((rule) => winner(rule) === rule),
    conflicts: loaded
      .filter((rule) => winner(rule) !== rule)
      .map((rule) => ({ name: winner(rule).name, winner: winner(rule).layer, loser: rule.layer })),
    errors,
  };
}
