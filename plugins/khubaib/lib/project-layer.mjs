import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import { LayerError, projectDir } from './layers.mjs';
import { workflowThread } from './workflow-ask.mjs';

const OUTSIDE_A_REPOSITORY = /^fatal: not a git repository \(or any /m;
const real = realpathSync.native;

function runGit(args) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_CEILING_DIRECTORIES, ...env } = process.env;
  return spawnSync('git', args, { encoding: 'utf8', env: { ...env, LC_ALL: 'C' } });
}

const refuse = (file, detail, options) => new LayerError(detail, { file, layer: 'project' }, options);

function isOutside(root, path) {
  const inside = relative(root, path);
  return inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside);
}

function revParse(cwd, flag, git) {
  const result = git(['-C', cwd, 'rev-parse', flag]);
  if (result.error) throw new Error(`could not run git in ${cwd}: ${result.error.message}`, { cause: result.error });
  if (result.status === 0) return result.stdout.replace(/\n$/, '');
  if (OUTSIDE_A_REPOSITORY.test(result.stderr)) return null;
  throw new Error(`git rev-parse ${flag} failed in ${cwd} with ${result.signal ?? `exit code ${result.status}`}: ${result.stderr.trim()}`);
}

function nearestGitHolder(cwd) {
  for (let dir = real(cwd); ; dir = dirname(dir)) {
    if (lstatSync(join(dir, '.git'), { throwIfNoEntry: false }) !== undefined) return dir;
    if (dir === dirname(dir)) return null;
  }
}

function topFolder(cwd, git) {
  const top = revParse(cwd, '--show-toplevel', git);
  const holder = nearestGitHolder(cwd);
  if ((top === null ? null : real(top)) !== holder) {
    throw new Error(`a .git above ${cwd} is damaged or cannot be read, or core.worktree points elsewhere: the nearest one is in ${holder ?? 'no folder'}, git answered ${top ?? 'not a repository'}`);
  }
  return top;
}

const commonDir = (cwd, git) => real(resolve(real(cwd), revParse(cwd, '--git-common-dir', git)));

function markedMain(cwd, git) {
  topFolder(cwd, git);
  const thread = workflowThread(cwd);
  if (thread === null) return null;
  const main = real(thread.checkout);
  const top = topFolder(main, git);
  if (top === null || real(top) !== main) throw new Error(`the marker file ${thread.path} names a checkout that is not a repository: ${main}`);
  if (commonDir(cwd, git) !== commonDir(main, git)) throw new Error(`the marker file ${thread.path} names a checkout that is not a worktree of this repository: ${main}`);
  return top;
}

export function worktreeTop(cwd) {
  return topFolder(cwd, runGit);
}

export function findProjectRoot(cwd, { git = runGit } = {}) {
  return markedMain(cwd, git) ?? topFolder(cwd, git);
}

function hasProjectDir(dir) {
  let entry;
  try {
    entry = lstatSync(dir, { throwIfNoEntry: false });
  } catch (error) {
    if (error.code !== 'ENOTDIR') throw error;
    return false;
  }
  if (entry === undefined) return false;
  if (!entry.isDirectory()) throw refuse(dir, 'must be a folder, not a file or a link');
  return true;
}

function matchingFolder(cwd, root) {
  const here = real(cwd);
  const main = markedMain(cwd, runGit);
  if (main === null || real(main) !== root) return here;
  return join(root, relative(real(workflowThread(cwd).root), here));
}

function foldersUpTo(root, start) {
  const parts = relative(root, start).split(sep).filter(Boolean);
  return Array.from({ length: parts.length + 1 }, (_, up) => join(root, ...parts.slice(0, parts.length - up)));
}

export function projectDirs(cwd, repoRoot) {
  const root = real(repoRoot);
  const start = matchingFolder(cwd, root);
  if (isOutside(root, start)) throw new Error(`${start} is not inside the project at ${root}`);
  const found = [];
  for (const folder of foldersUpTo(root, start)) {
    if (existsSync(folder) && isOutside(root, real(folder))) throw new Error(`${folder} leads outside the project at ${root}`);
    if (hasProjectDir(projectDir(folder))) found.push(projectDir(folder));
  }
  return found;
}

function isName(name) {
  return !isAbsolute(name) && !name.split('/').includes('..');
}

function readInside(dir, name) {
  const file = join(dir, name);
  try {
    let path = dir;
    for (const part of name.split('/')) {
      path = join(path, part);
      const entry = lstatSync(path, { throwIfNoEntry: false });
      if (entry === undefined) return undefined;
      if (entry.isSymbolicLink() && isOutside(real(dir), real(path))) throw refuse(file, `a link that points outside .outerkit/, to ${real(path)}`);
    }
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof LayerError) throw error;
    throw refuse(file, `cannot be read: ${error.message}`, { cause: error });
  }
}

export function loadProjectLayer(dir, files) {
  const bad = files.find((name) => !isName(name));
  if (bad !== undefined) throw refuse(bad, 'not a file name inside .outerkit/');
  if (!hasProjectDir(dir)) return { files: {} };
  const read = files.map((name) => [name, readInside(dir, name)]);
  return { files: Object.fromEntries(read.filter(([, text]) => text !== undefined)) };
}
