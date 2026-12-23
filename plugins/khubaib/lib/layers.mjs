import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export const LAYERS = ['baseline', 'personal', 'project'];

const ID = /^[a-z0-9][a-z0-9:.-]*$/;
const KEYS_AND_BRACES = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|[{}]/g;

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
  return join(config, 'outerkit', 'personal');
}

export function projectDir(repoRoot) {
  return join(repoRoot, '.outerkit');
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function refuseDuplicateKeys(json, where) {
  const open = [];
  for (const [token, string, colon] of json.matchAll(KEYS_AND_BRACES)) {
    if (token === '{') open.push(new Set());
    else if (token === '}') open.pop();
    else if (colon) {
      const key = JSON.parse(string);
      const seen = open.at(-1);
      if (seen.has(key)) throw new LayerError(`duplicate key ${JSON.stringify(key)}`, { ...where, id: open.length > 1 ? key : undefined });
      seen.add(key);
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
  refuseDuplicateKeys(text, where);
  if (value.version !== 1) throw new LayerError(`"version" must be 1, got ${JSON.stringify(value.version)}: written for another outerkit version?`, where);
  const unknown = Object.keys(value).find((key) => key !== 'version' && key !== 'switches');
  if (unknown !== undefined) throw new LayerError(`unknown key ${JSON.stringify(unknown)}`, where);
  if (!isObject(value.switches)) throw new LayerError('"switches" must be an object', where);
  for (const [id, state] of Object.entries(value.switches)) {
    if (!ID.test(id)) throw new LayerError(`${JSON.stringify(id)} is not a valid ${kind} id`, { ...where, id });
    if (state !== 'on' && state !== 'off') throw new LayerError(`${JSON.stringify(id)} must be "on" or "off", got ${JSON.stringify(state)}`, { ...where, id });
  }
  return value;
}
