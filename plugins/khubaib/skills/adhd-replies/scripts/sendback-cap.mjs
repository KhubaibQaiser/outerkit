import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { checkSessionId, prune, readJson, StateError, stateDir, writeJsonAtomic } from '../../../lib/state.mjs';
import { workflowThread } from '../../../lib/workflow-ask.mjs';

const PRUNE_DAYS = 30;

const fromField = (input, why) => ({ allowed: input.stopActive !== true, by: 'field', why });

function workSuffix(cwd) {
  const thread = workflowThread(cwd);
  return thread ? `.${createHash('sha256').update(thread.planFolder).digest('hex').slice(0, 16)}` : '';
}

export function sendbackGate(hook, input, env, now) {
  let sessionId;
  try {
    sessionId = checkSessionId(input.sessionId);
  } catch (error) {
    return fromField(input, error.message);
  }
  const { promptId } = input;
  if (typeof promptId !== 'string' || promptId === '') return fromField(input, 'no usable prompt id');
  const name = `${sessionId}.${hook}${workSuffix(input.cwd)}.json`;
  try {
    const dir = join(stateDir(env), 'sendback');
    const file = join(dir, name);
    const marker = readJson(file);
    if (marker !== null && typeof marker.promptId !== 'string') throw new StateError('parse', file, 'holds no promptId');
    if (marker?.promptId === promptId) return { allowed: false, by: 'marker' };
    prune(dir, PRUNE_DAYS, now);
    writeJsonAtomic(file, { promptId });
    return { allowed: true, by: 'marker' };
  } catch (error) {
    if (!(error instanceof StateError) && typeof error.syscall !== 'string') throw error;
    return fromField(input, error.message);
  }
}

export const unkept = ({ why }) => (why === undefined ? '' : ` The send-back marker was not used: ${why}.`);
