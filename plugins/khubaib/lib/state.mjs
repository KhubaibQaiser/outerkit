// One state folder for everything outerkit keeps between runs. No dependencies.
//
// Where:  $OUTERKIT_STATE_DIR, else $XDG_STATE_HOME/outerkit, else ~/.local/state/outerkit.
// Files:  JSON with a version field `v`, written atomically. A file that can't be read is an
//         error; only a caller that recovers on purpose sets it aside.
// Marker: `.outerkit-state` marks a folder outerkit made, so `setup uninstall` removes only that.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

export const STATE_VERSION = 1;
export const MARKER = '.outerkit-state';
const DAY = 86_400_000;

/** The state folder's path, without creating it. Throws for a value it must not use. */
export function statePath(env = process.env) {
  let dir;
  if (env.OUTERKIT_STATE_DIR !== undefined) {
    // A relative value would make one state folder per project folder.
    if (!isAbsolute(env.OUTERKIT_STATE_DIR)) throw new Error(`OUTERKIT_STATE_DIR must be an absolute path, got ${JSON.stringify(env.OUTERKIT_STATE_DIR)}`);
    dir = env.OUTERKIT_STATE_DIR;
  } else if (env.XDG_STATE_HOME && isAbsolute(env.XDG_STATE_HOME)) {
    // The XDG Base Directory spec says an empty or relative value is to be ignored.
    dir = join(env.XDG_STATE_HOME, 'outerkit');
  } else {
    dir = join(homedir(), '.local', 'state', 'outerkit');
  }
  if (!isAbsolute(dir)) throw new Error(`HOME must be an absolute path, got ${JSON.stringify(homedir())}`);
  dir = resolve(dir);
  if (dir === '/' || dir === resolve(homedir())) throw new Error(`refusing ${dir} as the state folder: uninstall would delete it`);
  return dir;
}

/** The state folder, created with mode 0700 when missing. Throws for a value it must not use. */
export function stateDir(env = process.env) {
  const dir = statePath(env);
  // mkdirSync returns the first folder it made, so a folder made here gets the marker even if a
  // file lands in it before the marker does. Flag 'a' creates the marker without truncating one.
  const created = mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (created !== undefined || readdirSync(dir).length === 0) writeFileSync(join(dir, MARKER), '', { flag: 'a' });
  return dir;
}

/** A session id safe to use in a file name. Throws on anything else, such as an unexpanded `${CLAUDE_SESSION_ID}`. */
export function checkSessionId(id) {
  if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)) return id;
  throw new Error('invalid session id: expected 1 to 128 letters, digits, "-" or "_"');
}

export class StateError extends Error {
  /** @param {'parse' | 'version'} reason */
  constructor(reason, file, detail, options) {
    super(`state file ${basename(file)} ${detail}`, options);
    this.name = 'StateError';
    this.reason = reason;
    this.file = file;
  }
}

/** The file's object without `v`, or null when the file does not exist. */
export function readJson(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null; // nothing saved yet; any other read error (EACCES, EISDIR) is real
    throw err;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch (err) {
    throw new StateError('parse', file, `does not parse: ${err.message}`, { cause: err });
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new StateError('version', file, `is not a versioned JSON object, expected { "v": ${STATE_VERSION}, ... }`);
  if (value.v !== STATE_VERSION) throw new StateError('version', file, `has version ${JSON.stringify(value.v)}, expected ${STATE_VERSION}`);
  const { v: _v, ...rest } = value;
  return rest;
}

/** Writes `{ v, ...value }` through a temp file in the same folder, then renames it into place. */
export function writeJsonAtomic(file, value) {
  if (Object.hasOwn(value, 'v')) throw new Error(`refusing to write ${basename(file)}: the value has its own v, which is the state version field`);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify({ v: STATE_VERSION, ...value }));
    renameSync(tmp, file);
  } catch (err) {
    rmSync(tmp, { force: true }); // the temp file is ours and useless now; the rename error is what gets reported
    throw err;
  }
}

/** Renames a file that could not be read to `<name>.bad-<timestamp>` and returns that path, or null when it is already gone. */
export function setAside(file, now) {
  const moved = `${file}.bad-${now.toISOString().replace(/[:.]/g, '-')}`;
  if (existsSync(moved) && existsSync(file)) throw new Error(`cannot set ${basename(file)} aside: ${basename(moved)} already exists`);
  try {
    renameSync(file, moved);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
  return moved;
}

/** Deletes files in `dir` modified more than `days` ago and returns how many. Keeps the marker. */
export function prune(dir, days, now) {
  if (typeof days !== 'number' || !(days >= 0)) throw new Error(`prune needs days as a number of 0 or more, got ${JSON.stringify(days)}`);
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const name of readdirSync(dir)) {
    if (name === MARKER) continue; // uninstall needs it to know the folder is outerkit's
    const path = join(dir, name);
    try {
      const st = statSync(path);
      if (st.isFile() && now.getTime() - st.mtimeMs > days * DAY) {
        unlinkSync(path);
        removed++;
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  return removed;
}

/** One key per repository, the same in all its worktrees: 16 hex characters. Null outside a repo. */
export function repoKey(cwd) {
  const r = spawnSync('git', ['-C', cwd, 'rev-parse', '--git-common-dir'], { encoding: 'utf8' });
  if (r.error) throw new Error(`could not run git (${r.error.message})`, { cause: r.error });
  if (r.status !== 0) {
    if (/not a git repository/i.test(r.stderr)) return null;
    throw new Error(`git rev-parse --git-common-dir failed in ${cwd}: ${r.stderr.trim()}`);
  }
  // A main checkout answers with the relative `.git`, so resolve it against cwd.
  const common = realpathSync(resolve(cwd, r.stdout.trim()));
  return createHash('sha256').update(common).digest('hex').slice(0, 16);
}
