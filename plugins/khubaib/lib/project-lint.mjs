import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const COMMAND = ['npm', 'run', 'lint', '--'];
const NAMED = COMMAND.join(' ');
const PASSED = 0;
const VIOLATIONS_FOUND = 1;
const MAX_OUTPUT = 64 * 1024 * 1024;
const ESLINT_CALL = /^[ \t]*eslint(?![^ \t])/;
const ARGUMENTS_GO_ELSEWHERE = /[;&|<>#`\n\r]|\$\(|[ \t]--(?![^ \t])/;
const NO_IGNORED_WARNING = '--no-warn-ignored';

function foldersToGitRoot(cwd) {
  const start = realpathSync(cwd);
  const folders = [];
  for (let dir = start; ; dir = dirname(dir)) {
    folders.push(dir);
    if (existsSync(join(dir, '.git'))) return folders;
    if (dir === dirname(dir)) return [start];
  }
}

function readPackage(dir) {
  const file = join(dir, 'package.json');
  if (lstatSync(file, { throwIfNoEntry: false }) === undefined) return null;
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`cannot read ${file}: ${error.message}`, { cause: error });
  }
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error(`${file} does not hold a JSON object`);
  return manifest;
}

function locate(cwd) {
  const folders = foldersToGitRoot(cwd);
  for (const root of folders) {
    const manifest = readPackage(root);
    if (manifest === null) continue;
    const lint = manifest.scripts?.lint;
    if (lint !== undefined && typeof lint !== 'string') throw new Error(`the lint script in ${join(root, 'package.json')} is not a string`);
    return lint ? { root, lint, folders } : null;
  }
  return null;
}

function requireInstalled(folders) {
  folders.forEach((dir, i) => {
    const manifest = readPackage(dir);
    const declared = Object.keys({ ...manifest?.dependencies, ...manifest?.devDependencies });
    if (declared.length > 0 && !folders.slice(i).some((at) => existsSync(join(at, 'node_modules')))) {
      throw new Error(`${NAMED} cannot run: node_modules is missing for ${join(dir, 'package.json')}, install the project's dependencies`);
    }
  });
}

function outside(root, real) {
  const path = relative(root, real);
  return path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);
}

function resolveFile(base, file) {
  try {
    const full = resolve(base, file);
    const named = join(realpathSync(dirname(full)), basename(full));
    const isLink = lstatSync(named, { throwIfNoEntry: false })?.isSymbolicLink();
    return { named, target: isLink ? realpathSync(named) : named };
  } catch (error) {
    throw new Error(`${NAMED} cannot take ${file}: ${error.message}`, { cause: error });
  }
}

function insideProject(base, root, file) {
  if (file === '') throw new Error(`an empty file name was given to ${NAMED}`);
  const { named, target } = resolveFile(base, file);
  if (outside(root, named) || outside(root, target)) throw new Error(`${NAMED} cannot take ${file}: it is outside the project at ${root}`);
  return named;
}

function ignoredWarningOption({ root, lint, folders }) {
  if (!ESLINT_CALL.test(lint) || ARGUMENTS_GO_ELSEWHERE.test(lint)) return [];
  const eslint = folders
    .slice(folders.indexOf(root))
    .map((dir) => join(dir, 'node_modules', '.bin', 'eslint'))
    .find((bin) => existsSync(bin));
  if (eslint === undefined) return [];
  const probe = spawnSync(eslint, [NO_IGNORED_WARNING, '--version'], { cwd: root, encoding: 'utf8' });
  if (probe.error) throw new Error(`${eslint} in ${root} could not start or finish: ${probe.error.message}`, { cause: probe.error });
  return probe.status === PASSED ? [NO_IGNORED_WARNING] : [];
}

export function findLint(cwd) {
  const found = locate(cwd);
  return found && { command: [...COMMAND], root: found.root };
}

export function runLint(cwd, files = []) {
  const found = locate(cwd);
  if (found === null) throw new Error(`no lint command for ${cwd}`);
  const { root, folders } = found;
  requireInstalled(folders);
  const paths = files.map((file) => insideProject(folders[0], root, file));
  const [program, ...args] = COMMAND;
  const result = spawnSync(program, [...args, ...ignoredWarningOption(found), ...paths], { cwd: root, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.error) throw new Error(`${NAMED} in ${root} could not start or finish: ${result.error.message}\n${output}`, { cause: result.error });
  if (result.status !== PASSED && result.status !== VIOLATIONS_FOUND) {
    const ended = result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
    throw new Error(`${NAMED} in ${root} failed with ${ended}, which is not a lint result:\n${output}`);
  }
  return { ok: result.status === PASSED, output };
}
