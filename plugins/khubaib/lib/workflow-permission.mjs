#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, sessionFolder, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';
import { inWorkflowThread } from './workflow-ask.mjs';

const MESSAGE = [
  'Permission cannot be given inside a workflow: nobody sees the request.',
  'Do not try another way to do the same thing, and do not run it again, even after a yes.',
  'Return it in the `questions` field of your result, with the exact command or action and why you need it, so the person can do it or choose something else.',
  'For a package that was already chosen, use the `installs` field if your result has one.',
].join(' ');

export function check(input, folder) {
  if (typeof input.cwd !== 'string' || input.cwd === '') throw new Error('the hook input has no cwd');
  const faults = [];
  for (const each of [input.cwd, folder]) {
    try {
      if (inWorkflowThread(each)) return { kind: 'deny', text: MESSAGE };
    } catch (error) {
      faults.push(error);
    }
  }
  if (faults.length > 0) throw faults[0];
  return { kind: 'allow' };
}

function main() {
  let tool = 'claude';
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    decision = check(input, sessionFolder(tool));
  } catch (error) {
    decision = { kind: 'fault', how: 'warn', text: `workflow-permission hook failed: ${error.message}` };
  }
  const out = reply(tool, 'PermissionRequest', decision);
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: 'PermissionRequest', decision, input });
  emit(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
