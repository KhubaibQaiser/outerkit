import { basename, join } from 'node:path';

import { checkState, ModeError } from './mode.mjs';
import { checkSessionId, prune, readJson, repoKey, setAside, StateError, writeJsonAtomic } from './state.mjs';

const KEPT_DAYS = 30;

const sessionFolder = (dir) => join(dir, 'mode', 'sessions');
const sessionFile = (dir, sessionId) => join(sessionFolder(dir), `${checkSessionId(sessionId)}.json`);
const repoFile = (dir, key) => join(dir, 'mode', 'repos', `${key}.json`);

function readStored(file, now) {
  try {
    const state = readJson(file);
    if (state !== null) checkState(state);
    return { state };
  } catch (error) {
    if (!(error instanceof StateError) && !(error instanceof ModeError)) throw error;
    const kept = setAside(file, now);
    return { state: null, reason: `${error.message}; ${kept === null ? 'another session has set it aside' : `kept as ${basename(kept)}`}` };
  }
}

function saving(outcome, write) {
  try {
    write();
  } catch (error) {
    if (!error.code) throw error;
    throw new ModeError(`${outcome}: ${error.message}`, { cause: error });
  }
}

export function getSession(dir, sessionId, now) {
  return readStored(sessionFile(dir, sessionId), now);
}

export function setSession(dir, sessionId, state, cwd, now) {
  const file = sessionFile(dir, sessionId);
  checkState(state);
  const key = repoKey(cwd);
  saving('nothing was saved', () => prune(sessionFolder(dir), KEPT_DAYS, now));
  if (key !== null) saving('nothing was saved', () => writeJsonAtomic(repoFile(dir, key), state));
  const outcome = key === null ? 'nothing was saved' : 'saved as the last mode used in this repository, but not for this session';
  saving(outcome, () => writeJsonAtomic(file, state));
  return file;
}

export function lastForRepo(dir, cwd, now) {
  const key = repoKey(cwd);
  return key === null ? null : readStored(repoFile(dir, key), now).state;
}
