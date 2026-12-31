import { closeSync, constants, openSync, readdirSync, readFileSync, readSync, lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

export const MAX_FILE_BYTES = 1024 * 1024;

const SKIPPED_FOLDERS = new Set(['.git', 'node_modules', 'dist', 'build', 'out', 'target', 'coverage', 'vendor', '.next', '.turbo', '.cache', '.output', '.vercel', '.expo', '.venv', 'venv', '__pycache__', 'Pods']);
const SECRET_FOLDERS = new Set(['.ssh', '.aws', '.gnupg']);
const SECRET_NAMES = [
  /^\.env/,
  /\.(env|pem|key|p12|pfx|jks|keystore|p8|ppk|der|tfstate|tfvars)(\.backup)?$/,
  /^id_(rsa|dsa|ecdsa|ed25519)/,
  /^\.(npmrc|netrc|pypirc|htpasswd|git-credentials|pgpass)$/,
  /(^|[-_.])(secrets?|credentials|service-?account)([-_][^.]*)?(\.(local|dev|prod|production|staging))?(\.(json|ya?ml|toml|ini|txt|xml|properties))?$/,
];
const LONG_RUN = /[A-Za-z0-9_+=-]{20,}/g;
const KNOWN_TOKEN = /^(sk-|ghp_|gho_|ghs_|github_pat_|xox[a-z]-|AKIA)/;
const HEX = /^[a-f0-9]{32,}$/i;
const URL_LOGIN = /\/\/[^/\s]*@/g;
const PHONE = /[+(]?\d[\d\s().\-\u2010-\u2015]*/g;
const DATE = /(?<!\d)(?:(\d{4})([-.]?)(\d{2})\2(\d{2})|(\d{2})\.(\d{2})\.(\d{4}))(?!\d)/g;
const DOTTED = /(?<![\d.])\d+(\.\d+){3,}/g;
const NUMBERED = /(?<![A-Za-z])(v|build|release|rc)[-_ ]?$/i;
const YEAR = /^(19|20)\d\d$/;

export const isSecretName = (name) => SECRET_NAMES.some((pattern) => pattern.test(name.toLowerCase()));

export function skipReason(name, isFolder) {
  if (isFolder) {
    if (SECRET_FOLDERS.has(name.toLowerCase())) return 'a secrets folder';
    return SKIPPED_FOLDERS.has(name) ? `a ${name} folder` : null;
  }
  return isSecretName(name) ? 'a secrets file (not opened)' : null;
}

const looksSecret = (run) => KNOWN_TOKEN.test(run) || HEX.test(run) || (run.length >= 24 && /[a-z]/.test(run) && /[A-Z]/.test(run) && /\d/.test(run));

export const redact = (text) => text.replace(URL_LOGIN, '//[removed]@').replace(LONG_RUN, (run) => (looksSecret(run) ? '[removed]' : run));

function withoutDate(found, year, separator, month, day, dayFirst, monthSecond, yearLast) {
  const [y, m, d] = [year ?? yearLast, month ?? monthSecond, day ?? dayFirst];
  const date = new Date(Date.UTC(y, m - 1, d));
  return YEAR.test(y) && date.getUTCMonth() === m - 1 && date.getUTCDate() === Number(d) ? ' ' : found;
}

function withoutPhone(run, at, text) {
  const all = run.replace(DATE, withoutDate).match(/\d+/g) ?? [];
  if (all.every((group) => YEAR.test(group)) || all.join('').length < 7) return run;
  if (!/^[+(]/.test(run)) {
    const own = NUMBERED.test(text.slice(Math.max(0, at - 10), at)) ? run.replace(/^\d+(\.\d+)*/, '') : run;
    const groups = own.replace(DOTTED, ' ').replace(DATE, withoutDate).match(/\d+/g) ?? [];
    if (groups.every((group) => YEAR.test(group)) || groups.join('').length < 7) return run;
  }
  let end = run.length;
  while (!/\d/.test(run[end - 1])) end -= 1;
  return `[removed]${run.slice(end)}`;
}

export const shownTitle = (text) =>
  redact(text)
    .split(/(\s+)/)
    .map((word) => (/[\p{L}\p{N}._%+-]@\p{L}/u.test(word) ? '[removed]' : word))
    .join('')
    .replace(PHONE, withoutPhone);

export const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

export function unreadableEntry(path, error) {
  if (typeof error.code !== 'string') throw error;
  return { path, reason: `could not be read (${error.code})` };
}

export function walk(repoRoot) {
  const root = realpathSync(repoRoot);
  const found = { root, files: [], skipped: [], unreadable: [] };
  const folders = [''];
  while (folders.length > 0) {
    const folder = folders.pop();
    let entries;
    try {
      entries = readdirSync(join(root, folder), { withFileTypes: true });
    } catch (error) {
      if (folder === '') throw error;
      found.unreadable.push(unreadableEntry(folder, error));
      continue;
    }
    if (folder !== '' && entries.some(({ name }) => name === '.git')) {
      found.skipped.push({ path: folder, reason: 'another repository' });
      continue;
    }
    for (const entry of entries) {
      const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
      if (entry.name === '.git') continue;
      const reason = entry.isSymbolicLink() ? 'a link' : skipReason(entry.name, entry.isDirectory());
      if (reason) found.skipped.push({ path, reason });
      else if (entry.isDirectory()) folders.push(path);
      else if (!entry.isFile()) found.skipped.push({ path, reason: 'not a regular file' });
      else {
        try {
          found.files.push({ path, size: lstatSync(join(root, path)).size });
        } catch (error) {
          found.unreadable.push(unreadableEntry(path, error));
        }
      }
    }
  }
  for (const list of [found.files, found.skipped, found.unreadable]) list.sort(byPath);
  return found;
}

const FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

export function isBinary(file) {
  const handle = openSync(file, FLAGS);
  try {
    const start = Buffer.alloc(8192);
    return start.subarray(0, readSync(handle, start)).includes(0);
  } finally {
    closeSync(handle);
  }
}

export function readText(file) {
  const handle = openSync(file, FLAGS);
  try {
    return readFileSync(handle, 'utf8');
  } finally {
    closeSync(handle);
  }
}

export function lineCount(text) {
  return text.split('\n').length - (text === '' || text.endsWith('\n') ? 1 : 0);
}
