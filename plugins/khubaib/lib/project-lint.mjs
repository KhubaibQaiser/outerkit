import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const COMMAND = ['npm', 'run', 'lint', '--'];
const NAMED = COMMAND.join(' ');
const PASSED = 0;
const VIOLATIONS_FOUND = 1;
const MAX_OUTPUT = 64 * 1024 * 1024;

function foldersToGitRoot(cwd) {
  const start = realpathSync(cwd);
  const folders = [];
  for (let dir = start; ; dir = dirname(dir)) {
    folders.push(dir);
    if (existsSync(join(dir, '.git'))) return folders;
    if (dir === dirname(dir)) return [start];
  }
}

function readPackage(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`cannot read ${file}: ${error.message}`, { cause: error });
  }
}

function locate(cwd) {
  const folders = foldersToGitRoot(cwd);
  const root = folders.find((dir) => existsSync(join(dir, 'package.json')));
  if (root === undefined) return null;
  const manifest = readPackage(join(root, 'package.json'));
  return manifest.scripts?.lint ? { root, manifest, folders } : null;
}

export function findLint(cwd) {
  const found = locate(cwd);
  return found && { command: [...COMMAND], root: found.root };
}

export function runLint(cwd, files = []) {
  const found = locate(cwd);
  if (found === null) throw new Error(`no lint command for ${cwd}`);
  const { root, manifest, folders } = found;
  const declared = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  if (declared.length > 0 && !folders.some((dir) => existsSync(join(dir, 'node_modules')))) {
    throw new Error(`${NAMED} in ${root} cannot run: node_modules is missing, install the project's dependencies`);
  }
  const [program, ...args] = COMMAND;
  const result = spawnSync(program, [...args, ...files.map((file) => resolve(cwd, file))], { cwd: root, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (result.error) throw new Error(`${NAMED} in ${root} could not start or finish: ${result.error.message}`, { cause: result.error });
  const output = `${result.stdout}${result.stderr}`;
  if (result.status !== PASSED && result.status !== VIOLATIONS_FOUND) {
    const ended = result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
    throw new Error(`${NAMED} in ${root} failed with ${ended}, which is not a lint result:\n${output}`);
  }
  return { ok: result.status === PASSED, output };
}
