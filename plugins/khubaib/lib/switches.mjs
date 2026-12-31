import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { GUARDRAILS, isHeld, knownGuardrail } from './guardrail-registry.mjs';
import { isObject, LayerError, personalDir, projectDir, resolveSwitches } from './layers.mjs';
import { append } from './log.mjs';
import { findProjectRoot, loadProjectLayer, projectDirs } from './project-layer.mjs';
import { checkSessionId, prune, readJson, StateError, stateDir, writeJsonAtomic } from './state.mjs';
import { GIT_TIMEOUT_MS, MARKER, workflowThread } from './workflow-ask.mjs';

const FILE = 'guardrails.json';
const SETTLE_MS = 2000;
const KEEP_DAYS = 30;
const IDS = GUARDRAILS.map(({ id }) => id);

export const switchedOff = (id) => ({ kind: 'switched-off', rule: id });

export const answerFor = (decision) => (decision.kind === 'switched-off' ? { kind: 'allow' } : decision);

function signature(path) {
  try {
    const link = lstatSync(path);
    const target = link.isSymbolicLink() ? statSync(path) : link;
    if (target.isDirectory()) return { folder: [link.ino, target.ino] };
    return { file: [link.ino, target.ino], size: target.size, mtime: target.mtimeMs, ctime: target.ctimeMs };
  } catch (error) {
    if (typeof error.code !== 'string') throw error;
    return { missing: error.code };
  }
}

const settled = ({ mtime, ctime }, builtAt) => mtime === undefined || builtAt - Math.max(mtime, ctime) > SETTLE_MS;

function ancestors(folder) {
  const up = dirname(folder);
  return up === folder ? [folder] : [folder, ...ancestors(up)];
}

function git(args) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_CEILING_DIRECTORIES, ...env } = process.env;
  return spawnSync('git', args, { encoding: 'utf8', env: { ...env, LC_ALL: 'C' }, timeout: GIT_TIMEOUT_MS });
}

function gitFolder(cwd) {
  const result = git(['-C', cwd, 'rev-parse', '--absolute-git-dir']);
  if (result.status !== 0) throw new Error(`git rev-parse --absolute-git-dir failed in ${cwd}: ${result.error?.message ?? result.stderr.trim()}`);
  return result.stdout.replace(/\n$/, '');
}

function readPersonal(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw new LayerError(`cannot be read: ${error.message}`, { file, layer: 'personal' }, { cause: error });
  }
}

export function refuseOwnRepository(folder, file) {
  if (lstatSync(join(folder, '.git'), { throwIfNoEntry: false })) throw new LayerError('.outerkit/ is a repository of its own, such as a submodule', { file, layer: 'project' });
}

export function readLayers(env, cwd) {
  const files = {};
  const failed = [];
  const watched = [];
  const watch = (path) => watched.push([path, signature(path)]);
  const watchFolders = (from) => {
    for (const folder of ancestors(from)) {
      watch(join(folder, '.git'));
      watch(projectDir(folder));
      watch(join(projectDir(folder), FILE));
    }
  };
  const attempt = (layer, load) => {
    try {
      load();
    } catch (error) {
      if (error instanceof TypeError || error instanceof ReferenceError) throw error;
      failed.push({ layer, file: error.file ?? cwd, message: error.message });
    }
  };

  attempt('personal', () => {
    const file = join(personalDir(env), FILE);
    watch(file);
    const text = readPersonal(file);
    if (text !== undefined) files.personal = { text, file };
  });
  attempt('project', () => {
    const here = realpathSync(cwd);
    watchFolders(here);
    const root = findProjectRoot(cwd, { git });
    if (root === null) return;
    watch(join(gitFolder(cwd), MARKER));
    const thread = workflowThread(cwd);
    if (thread !== null) watchFolders(join(realpathSync(thread.checkout), relative(thread.root, here)));
    const [folder] = projectDirs(cwd, root);
    if (folder === undefined) return;
    const file = join(folder, FILE);
    refuseOwnRepository(folder, file);
    const text = loadProjectLayer(folder, [FILE]).files[FILE];
    if (text !== undefined) files.project = { text, file };
  });
  return { files, failed, watched };
}

const logFault = (rule, { env, sessionId, now }) => append({ ts: new Date(now).toISOString(), hook: 'switches', decision: 'error', rule, sessionId }, env);

function cacheFile(run) {
  try {
    checkSessionId(run.sessionId);
  } catch (error) {
    if (!error.message.startsWith('invalid session id')) throw error;
    return null;
  }
  try {
    return join(stateDir(run.env), 'layers', `${run.sessionId}.json`);
  } catch (error) {
    logFault('cache-folder', run);
    return null;
  }
}

const isWatched = (entry) => Array.isArray(entry) && typeof entry[0] === 'string' && isObject(entry[1]);

function isWellFormed({ watched, resolved }) {
  const states = resolved?.state;
  return (
    Array.isArray(watched) &&
    watched.every(isWatched) &&
    isObject(states) &&
    Object.keys(states).join() === IDS.join() &&
    Object.values(states).every((entry) => entry?.state === 'on' || entry?.state === 'off') &&
    [resolved.refused, resolved.errors, resolved.switchedOff].every(Array.isArray)
  );
}

function readCache(file) {
  try {
    const cache = readJson(file);
    return cache !== null && isWellFormed(cache) ? cache : null;
  } catch (error) {
    if (!(error instanceof StateError) && typeof error.code !== 'string') throw error;
    return null;
  }
}

function isCurrent(cached, env, cwd) {
  if (cached.cwd !== cwd) return false;
  if (!cached.watched.some(([path]) => path === join(personalDir(env), FILE))) return false;
  return cached.watched.every(([path, seen]) => settled(seen, cached.builtAt) && JSON.stringify(signature(path)) === JSON.stringify(seen));
}

function save(file, value, run) {
  try {
    writeJsonAtomic(file, value);
    prune(dirname(file), KEEP_DAYS, new Date(run.now));
  } catch (error) {
    if (typeof error.code !== 'string') throw error;
    if (error.code !== 'ENOENT') logFault('cache-write', run);
  }
}

function realFolder(folder) {
  try {
    return realpathSync(folder);
  } catch (error) {
    if (typeof error.code !== 'string') throw error;
    return folder;
  }
}

export function resolvedSwitches({ env = process.env, cwd, sessionId, now = Date.now() } = {}) {
  const run = { env, sessionId, now };
  const folder = realFolder(resolve(typeof cwd === 'string' && cwd !== '' ? cwd : process.cwd()));
  const cache = cacheFile(run);
  const cached = cache === null ? null : readCache(cache);
  if (cached !== null && isCurrent(cached, env, folder)) return cached.resolved;
  const { files, failed, watched } = readLayers(env, folder);
  const resolved = resolveSwitches({ kind: 'guardrails', registryIds: IDS, files });
  resolved.errors.push(...failed);
  for (const { layer } of resolved.errors) logFault(`layer-${layer}`, run);
  if (cache !== null && failed.length === 0) save(cache, { cwd: folder, builtAt: now, watched, resolved }, run);
  return resolved;
}

export function guardrailOn(id, options = {}) {
  if (!knownGuardrail(id)) throw new TypeError(`${JSON.stringify(id)} is not a guardrail id`);
  if (isHeld(id)) return true;
  return resolvedSwitches(options).state[id].state === 'on';
}
