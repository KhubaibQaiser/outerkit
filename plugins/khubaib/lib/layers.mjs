import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

import { isHeld } from './guardrail-registry.mjs';

export const LAYERS = ['baseline', 'personal', 'project'];

const ID = /^[a-z0-9][a-z0-9:.-]*$/;
const KEYS_AND_BRACES = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|[{}\[\]]/g;

export class LayerError extends Error {
  constructor(detail, { file, layer, id }, options) {
    super(`${layer} layer file ${file}: ${detail}`, options);
    this.name = 'LayerError';
    this.file = file;
    this.layer = layer;
    this.id = id;
  }
}

export function personalDir(env = process.env) {
  const config = env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(homedir(), '.config');
  const dir = join(config, 'outerkit', 'personal');
  if (!isAbsolute(dir)) throw new LayerError('not an absolute path: HOME is empty or relative', { file: dir, layer: 'personal' });
  return dir;
}

export function projectDir(repoRoot) {
  return join(repoRoot, '.outerkit');
}

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const describe = (value) => {
  if (Array.isArray(value)) return 'an array';
  return isObject(value) ? 'an object' : JSON.stringify(value);
};

export function refuseDuplicateKeys(json, where, idsUnder) {
  const open = [];
  let lastKey;
  for (const [token, string, colon] of json.matchAll(KEYS_AND_BRACES)) {
    if (token === '{') open.push({ keys: new Set(), under: lastKey });
    else if (token === '[') open.push({});
    else if (token === '}' || token === ']') open.pop();
    else if (colon) {
      lastKey = JSON.parse(string);
      const { keys, under } = open.at(-1);
      const id = open.length === 2 && under === idsUnder ? lastKey : undefined;
      if (keys.has(lastKey)) throw new LayerError(`duplicate key ${JSON.stringify(lastKey)}`, { ...where, id });
      keys.add(lastKey);
    }
  }
}

export function parseSwitchFile(text, { file, layer, kind }) {
  const where = { file, layer };
  let value;
  try {
    value = JSON.parse(text);
  } catch (err) {
    throw new LayerError(`not JSON: ${err.message}`, where, { cause: err });
  }
  if (!isObject(value)) throw new LayerError('not a JSON object', where);
  try {
    refuseDuplicateKeys(text, where, 'switches');
  } catch (err) {
    if (!(err instanceof RangeError)) throw err;
    throw new LayerError('too large to check for duplicate keys', where, { cause: err });
  }
  if (value.version !== 1) throw new LayerError(`"version" must be 1, got ${describe(value.version)}: written for another outerkit version?`, where);
  const unknown = Object.keys(value).find((key) => key !== 'version' && key !== 'switches');
  if (unknown !== undefined) throw new LayerError(`unknown key ${JSON.stringify(unknown)}`, where);
  if (!isObject(value.switches)) throw new LayerError('"switches" must be an object', where);
  for (const [id, state] of Object.entries(value.switches)) {
    if (!ID.test(id)) throw new LayerError(`${JSON.stringify(id)} is not a valid ${kind} id`, { ...where, id });
    if (state !== 'on' && state !== 'off') throw new LayerError(`${JSON.stringify(id)} must be "on" or "off", got ${describe(state)}`, { ...where, id });
  }
  return value;
}

export function resolveSwitches({ kind, registryIds, files, alwaysIds }) {
  if (kind !== 'guardrails' && kind !== 'skills') throw new TypeError(`kind must be "guardrails" or "skills", got ${describe(kind)}`);
  if (kind === 'skills' && alwaysIds === undefined) throw new TypeError('alwaysIds is needed for skills');
  const stray = Object.keys(files).find((key) => !LAYERS.includes(key));
  if (stray !== undefined) throw new TypeError(`files: unknown layer ${JSON.stringify(stray)}`);
  const state = new Map(Array.from(registryIds, (id) => [id, { state: 'on', layer: 'baseline' }]));
  const heldSkill = kind === 'skills' ? [...state.keys()].find(isHeld) : undefined;
  if (heldSkill !== undefined) throw new TypeError(`registryIds for skills: ${JSON.stringify(heldSkill)} is a held guardrail id`);
  const refused = [];
  const errors = [];
  for (const layer of LAYERS) {
    if (files[layer] === undefined) continue;
    const { text, file } = files[layer];
    if (typeof text !== 'string' || typeof file !== 'string') throw new TypeError(`files.${layer} must be { text, file }`);
    let switches;
    try {
      ({ switches } = parseSwitchFile(text, { file, layer, kind }));
    } catch (err) {
      if (!(err instanceof LayerError)) throw err;
      errors.push({ layer, file, message: err.message });
      continue;
    }
    const known = [];
    const errorsBefore = errors.length;
    for (const [id, value] of Object.entries(switches)) {
      if (kind === 'guardrails' && isHeld(id)) refused.push({ id, layer, file, reason: 'held' });
      else if (state.has(id)) known.push([id, value]);
      else errors.push({ layer, file, message: new LayerError(`${JSON.stringify(id)} is not a ${kind.slice(0, -1)} of this outerkit version`, { file, layer, id }).message });
    }
    if (errors.length > errorsBefore) continue;
    for (const [id, value] of known) state.set(id, { state: value, layer });
  }
  const always = new Set(alwaysIds);
  return {
    state: Object.fromEntries(Array.from(state, ([id, entry]) => [id, kind === 'skills' ? { ...entry, always: always.has(id) } : entry])),
    refused,
    errors,
    switchedOff: [...state].filter(([, entry]) => entry.state === 'off').map(([id, { layer }]) => ({ id, layer })),
  };
}
