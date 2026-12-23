import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { LAYERS, LayerError } from './layers.mjs';

const UTF8 = new TextDecoder('utf-8', { fatal: true });

export const ruleKey = (file) => basename(file);

function attempt(where, action) {
  try {
    return action();
  } catch (err) {
    throw new LayerError(`cannot read: ${err.message}`, where, { cause: err });
  }
}

function filesIn(dir, layer) {
  const folder = join(dir, 'rules');
  const where = { file: folder, layer };
  if (!attempt(where, () => lstatSync(folder, { throwIfNoEntry: false }))) return [];
  return attempt(where, () => readdirSync(folder)).map((name) => join(folder, name));
}

function readRule(file, layer, maxBytes) {
  const where = { file, layer };
  const stat = attempt(where, () => lstatSync(file));
  if (stat.isSymbolicLink()) throw new LayerError('a symbolic link, not a regular file', where);
  if (!stat.isFile()) throw new LayerError('not a regular file', where);
  if (!file.endsWith('.md')) throw new LayerError('not a .md rule file', where);
  if (stat.size > maxBytes) throw new LayerError(`${stat.size} bytes, over the limit of ${maxBytes}`, where);
  const bytes = attempt(where, () => readFileSync(file));
  try {
    return UTF8.decode(bytes);
  } catch (err) {
    throw new LayerError('not valid UTF-8', where, { cause: err });
  }
}

export function loadRules({ baselineDir, personalDir, project: { files }, maxBytes }) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError(`maxBytes must be a positive whole number, got ${maxBytes}`);
  const listed = { baseline: filesIn(baselineDir, 'baseline'), personal: filesIn(personalDir, 'personal'), project: files };
  const loaded = LAYERS.flatMap((layer) => {
    const byName = new Map();
    for (const file of listed[layer]) {
      const name = ruleKey(file);
      if (name.startsWith('.')) continue;
      if (byName.has(name)) throw new LayerError(`two rule files named ${name}`, { file, layer });
      byName.set(name, file);
    }
    return [...byName.keys()].sort().map((name) => ({ name, layer, text: readRule(byName.get(name), layer, maxBytes) }));
  });
  const winners = new Map(loaded.map((rule) => [rule.name, rule]));
  return {
    rules: loaded.filter((rule) => winners.get(rule.name) === rule),
    conflicts: loaded
      .filter((rule) => winners.get(rule.name) !== rule)
      .map(({ name, layer }) => ({ name, winner: winners.get(name).layer, loser: layer })),
  };
}
