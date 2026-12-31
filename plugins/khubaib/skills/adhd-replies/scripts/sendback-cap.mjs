import { join } from 'node:path';

import { checkSessionId, prune, readJson, setAside, StateError, stateDir, writeJsonAtomic } from '../../../lib/state.mjs';

const PRUNE_DAYS = 30;

const fromField = (input, why) => ({ allowed: input.stopActive !== true, by: 'field', why });

function readMarker(file) {
  const marker = readJson(file);
  if (marker !== null && typeof marker.promptId !== 'string') throw new StateError('parse', file, 'holds no promptId');
  return marker;
}

function markerOrSetAside(file, now) {
  try {
    return { marker: readMarker(file) };
  } catch (error) {
    if (!(error instanceof StateError)) throw error;
    setAside(file, now);
    return { marker: null, broken: `${error.message}, so it was set aside` };
  }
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
  try {
    const dir = join(stateDir(env), 'sendback');
    const file = join(dir, `${sessionId}.${hook}.json`);
    const { marker, broken } = markerOrSetAside(file, now);
    if (marker?.promptId === promptId) return { allowed: false, by: 'marker' };
    prune(dir, PRUNE_DAYS, now);
    writeJsonAtomic(file, { promptId });
    return broken === undefined ? { allowed: true, by: 'marker' } : fromField(input, broken);
  } catch (error) {
    if (!(error instanceof StateError) && typeof error.syscall !== 'string') throw error;
    return fromField(input, error.message);
  }
}

export const unkept = ({ why }) => (why === undefined ? '' : ` The send-back marker was not used: ${why}.`);
