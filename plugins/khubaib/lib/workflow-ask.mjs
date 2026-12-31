#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';

export const MARKER = 'outerkit-work.json';
export const GIT_TIMEOUT_MS = 3000;
const MARKER_FIELDS = ['planFolder', 'role', 'checkout'];
const ROLE = /^[A-Za-z][A-Za-z0-9-]*$/;

function worktreeRoot(cwd) {
  if (typeof cwd !== 'string' || !existsSync(cwd)) return null;
  let dir = realpathSync(cwd);
  while (!existsSync(join(dir, '.git'))) {
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return dir;
}

export function gitFolderOf(root) {
  const env = { ...process.env, GIT_DIR: undefined, GIT_COMMON_DIR: undefined, GIT_OBJECT_DIRECTORY: undefined };
  const r = spawnSync('git', ['-C', root, 'rev-parse', '--resolve-git-dir', '.git', '--is-bare-repository'], { encoding: 'utf8', env, timeout: GIT_TIMEOUT_MS });
  if (r.status !== 0) return { why: r.error?.message ?? r.stderr.trim() };
  return { folder: resolve(root, r.stdout.replace(/\n(true|false)\n$/, '')) };
}

function findMarker(cwd) {
  const root = worktreeRoot(cwd);
  if (root === null) return null;
  const { folder, why } = gitFolderOf(root);
  if (why !== undefined) return { fault: `git can't say where outerkit keeps its marker for ${root}: ${why}` };
  const path = join(folder, MARKER);
  return lstatSync(path, { throwIfNoEntry: false }) ? { root, path } : null;
}

function readMarker({ root, path }) {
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
  const checkout = resolve(root, marker.checkout);
  if (!statSync(checkout, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`the marker file ${path} names a checkout that is not a folder: ${checkout}`);
  const planFolder = resolve(root, marker.planFolder);
  if (statSync(planFolder, { throwIfNoEntry: false })?.isDirectory() === false) throw new Error(`the marker file ${path} names a plan folder that is not a folder: ${planFolder}`);
  return { root, path, role: marker.role, planFolder, checkout };
}

export function workflowThread(cwd) {
  const marker = findMarker(cwd);
  if (marker?.fault) throw new Error(marker.fault);
  return marker && readMarker(marker);
}

export function inWorkflowThread(cwd) {
  const marker = findMarker(cwd);
  return marker !== null && !marker.fault && readMarker(marker) !== null;
}

export function check(input) {
  if (typeof input.cwd !== 'string' || input.cwd === '') throw new Error('the hook input has no cwd');
  const thread = workflowThread(input.cwd);
  if (thread === null) return { kind: 'allow' };
  const { planFolder, role } = thread;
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
