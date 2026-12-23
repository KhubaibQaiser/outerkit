#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';

const MARKER = '.outerkit-work.json';
export const GIT_TIMEOUT_MS = 3000;
const MARKER_FIELDS = ['planFolder', 'role', 'mainCheckout'];
const ROLE = /^[A-Za-z][A-Za-z0-9-]*$/;

export function findMarker(cwd) {
  if (typeof cwd !== 'string' || !existsSync(cwd)) return null;
  let dir = realpathSync(cwd);
  while (!existsSync(join(dir, '.git'))) {
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  const path = join(dir, MARKER);
  return lstatSync(path, { throwIfNoEntry: false }) ? path : null;
}

function git(dir, ...args) {
  const env = { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined, GIT_COMMON_DIR: undefined };
  return spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env, timeout: GIT_TIMEOUT_MS });
}

function refusal(path) {
  const dir = dirname(path);
  const unsure = (r) => `git can't say whether outerkit wrote the marker file ${path}: ${r.error?.message ?? r.stderr.trim()}`;
  const found = git(dir, 'rev-parse', '--git-path', 'info/exclude');
  if (found.status !== 0) return unsure(found);
  const exclude = resolve(dir, found.stdout.replace(/\n$/, ''));
  const listed = git(dir, 'ls-files', '--others', '--ignored', `--exclude-from=${exclude}`, '--error-unmatch', '--', MARKER);
  if (listed.status === 0) return null;
  if (listed.status === 1) return `outerkit did not write the marker file ${path}: git tracks it, or ${exclude} does not list it`;
  return unsure(listed);
}

function readMarker(path) {
  let marker;
  try {
    marker = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`the marker file ${path} can't be read: ${error.message}`, { cause: error });
  }
  for (const field of MARKER_FIELDS) {
    if (typeof marker?.[field] !== 'string' || marker[field] === '') throw new Error(`the marker file ${path} has no ${field}`);
  }
  if (!ROLE.test(marker.role)) throw new Error(`the marker file ${path} has a role that is not one plain name`);
  const folders = {};
  for (const field of ['planFolder', 'mainCheckout']) {
    const folder = resolve(dirname(path), marker[field]);
    folders[field] = folder;
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`the marker file ${path} names a ${field} that is not a folder: ${folder}`);
  }
  return { role: marker.role, ...folders };
}

export function workflowThread(cwd) {
  const path = findMarker(cwd);
  return path === null || refusal(path) !== null ? null : readMarker(path);
}

export function check(input) {
  if (typeof input.cwd !== 'string' || input.cwd === '') throw new Error('the hook input has no cwd');
  const path = findMarker(input.cwd);
  if (path === null) return { kind: 'allow' };
  const refused = refusal(path);
  if (refused !== null) throw new Error(refused);
  const { planFolder, role } = readMarker(path);
  return {
    kind: 'context',
    text: [
      `This thread belongs to an outerkit workflow. Its role is ${role} and its plan folder is ${planFolder}.`,
      'Never ask the person: do not call AskUserQuestion and do not ask in plain text.',
      'Return each open question as data, in the `questions` field of your result. The workflow asks the person and brings back the answer.',
      'In this thread this replaces every rule that says to ask through the question tool.',
    ].join('\n'),
  };
}

function main() {
  let tool = 'claude';
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    decision = check(input);
  } catch (error) {
    decision = { kind: 'fault', how: 'warn', text: `workflow-ask hook failed: ${error.message}` };
  }
  const out = reply(tool, input?.event, decision);
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: input?.event, decision, input });
  emit(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
