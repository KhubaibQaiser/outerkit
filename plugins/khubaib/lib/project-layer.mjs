import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { LayerError, projectDir } from './layers.mjs';
import { findMarker, workflowThread } from './workflow-ask.mjs';

const OUTSIDE_A_REPOSITORY = /^fatal: not a git repository \(or any /m;
const real = realpathSync.native;

function runGit(args) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR, ...env } = process.env;
  return spawnSync('git', args, { encoding: 'utf8', env: { ...env, LC_ALL: 'C' } });
}

const refuse = (file, detail, options) => new LayerError(detail, { file, layer: 'project' }, options);

function isOutside(root, path) {
  const inside = relative(root, path);
  return inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside);
}

function topFolder(cwd, git) {
  const result = git(['-C', cwd, 'rev-parse', '--show-toplevel']);
  if (result.error) throw new Error(`could not run git in ${cwd}: ${result.error.message}`, { cause: result.error });
  if (result.status === 0) return result.stdout.replace(/\n$/, '');
  if (OUTSIDE_A_REPOSITORY.test(result.stderr)) return null;
  throw new Error(`git rev-parse --show-toplevel failed in ${cwd} with ${result.signal ?? `exit code ${result.status}`}: ${result.stderr.trim()}`);
}

export function findProjectRoot(cwd, { git = runGit } = {}) {
  const thread = workflowThread(cwd);
  if (thread === null) return topFolder(cwd, git);
  const main = real(thread.mainCheckout);
  const top = topFolder(main, git);
  if (top === null || real(top) !== main) throw new Error(`the marker file for ${cwd} names a mainCheckout that is not a repository: ${main}`);
  return top;
}

function hasProjectDir(dir) {
  const entry = lstatSync(dir, { throwIfNoEntry: false });
  if (entry === undefined) return false;
  if (!entry.isDirectory()) throw refuse(dir, 'must be a folder, not a file or a link');
  return true;
}

function matchingFolder(cwd, root) {
  const here = real(cwd);
  const thread = workflowThread(cwd);
  if (thread === null || real(thread.mainCheckout) !== root) return here;
  return join(root, relative(real(dirname(findMarker(cwd))), here));
}

export function projectDirs(cwd, repoRoot) {
  const root = real(repoRoot);
  const start = matchingFolder(cwd, root);
  if (isOutside(root, start)) throw new Error(`${start} is not inside the project at ${root}`);
  const found = [];
  for (let dir = start; ; dir = dirname(dir)) {
    if (hasProjectDir(projectDir(dir))) found.push(projectDir(dir));
    if (dir === root) return found;
  }
}

function readInside(dir, name) {
  if (isAbsolute(name) || name.split('/').includes('..')) throw refuse(name, 'not a file name inside .outerkit/');
  const file = join(dir, name);
  let text;
  try {
    if (lstatSync(file, { throwIfNoEntry: false }) === undefined) return undefined;
    const target = real(file);
    if (isOutside(real(dir), target)) throw refuse(file, `a link that points outside .outerkit/, to ${target}`);
    text = readFileSync(target, 'utf8');
  } catch (error) {
    if (error instanceof LayerError) throw error;
    throw refuse(file, `cannot be read: ${error.message}`, { cause: error });
  }
  return text;
}

export function loadProjectLayer(dir, files) {
  hasProjectDir(dir);
  const read = files.map((name) => [name, readInside(dir, name)]);
  return { files: Object.fromEntries(read.filter(([, text]) => text !== undefined)) };
}
