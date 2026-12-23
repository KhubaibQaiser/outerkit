#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';

export const MARKER = '.outerkit-work.json';
const MARKER_FIELDS = ['planFolder', 'role', 'mainCheckout'];

export function findMarker(cwd) {
  if (typeof cwd !== 'string' || cwd === '') return null;
  let dir = resolve(cwd);
  while (!existsSync(join(dir, '.git'))) {
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  const path = join(dir, MARKER);
  return existsSync(path) ? path : null;
}

export function readMarker(path) {
  let marker;
  try {
    marker = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`the marker file ${path} can't be read: ${error.message}`, { cause: error });
  }
  for (const field of MARKER_FIELDS) {
    if (typeof marker?.[field] !== 'string' || marker[field] === '') throw new Error(`the marker file ${path} has no ${field}`);
  }
  for (const field of ['planFolder', 'mainCheckout']) {
    const folder = resolve(dirname(path), marker[field]);
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`the marker file ${path} names a ${field} that is not a folder: ${folder}`);
  }
  return marker;
}

export function check(input) {
  if (typeof input.cwd !== 'string' || input.cwd === '') throw new Error('the hook input has no cwd');
  const path = findMarker(input.cwd);
  if (path === null) return { kind: 'allow' };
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
