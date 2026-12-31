import { spawnSync } from 'node:child_process';
import { join, posix } from 'node:path';

import { isLogFile } from './scan-check.mjs';
import { headings } from './scan-facts.mjs';
import { byPath, isBinary, lineCount, MAX_FILE_BYTES, readText, redact, shownTitle, unreadableEntry, walk } from './scan-walk.mjs';

export const MAX_LOG_BYTES = 5 * 1024 * 1024;

const CHANGELOG = /^(changelog|changes|history)(\.md|\.txt)?$/i;
const MOST_FOLDERS = 10;
const MOST_TAGS = 20;
const MOST_HEADINGS = 50;
const SAFE_CONFIG = ['log.showSignature=false', 'core.fsmonitor=false', 'core.hooksPath=/dev/null', 'core.quotePath=false', 'protocol.allow=never'];

function runGit(root, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const result = spawnSync('git', ['-C', root, ...SAFE_CONFIG.flatMap((setting) => ['-c', setting]), ...args], {
    encoding: 'utf8',
    env: { ...env, LC_ALL: 'C', GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' },
    maxBuffer: 256 * 1024 * 1024,
    timeout: 60_000,
  });
  if (result.error) throw new Error(`git ${args[0]} could not run in ${root}: ${result.error.message}`, { cause: result.error });
  return result;
}

function output(git, root, args) {
  const result = git(root, args);
  if (result.status !== 0) throw new Error(`git ${args[0]} failed in ${root}: ${result.stderr.trim()}`);
  return result.stdout;
}

const counted = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function commitsOf(git, root) {
  if (git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']).status === 1) throw new Error(`no commits in ${root}, so there is no history to read`);
  const log = output(git, root, ['log', '--no-show-signature', '--no-ext-diff', '--no-textconv', '--relative', '--name-only', '--format=%x01%H %cs', '--', '.']);
  const commits = log.split('\x01').slice(1).map((block) => {
    const [head, ...names] = block.split('\n');
    const [commit, date] = head.split(' ');
    return { commit, date, folders: new Set(names.filter((name) => name.includes('/')).map((name) => name.split('/')[0])) };
  });
  if (commits.length === 0) throw new Error(`no commits touch ${root}, so there is no history to read`);
  return commits;
}

function historyFacts(git, root) {
  const commits = commitsOf(git, root);
  const item = (topic, statement, commit) => ({ topic, statement: redact(statement), source: { commit } });
  const byDate = [...commits].sort((a, b) => a.date.localeCompare(b.date));
  const [first, last] = [byDate[0], byDate.at(-1)];
  const shallow = output(git, root, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
  const folders = new Map();
  for (const { commit, folders: touched } of commits) {
    for (const folder of touched) {
      const seen = folders.get(folder) ?? { count: 0, commit };
      folders.set(folder, { ...seen, count: seen.count + 1 });
    }
  }
  const tags = output(git, root, ['for-each-ref', '--merged', 'HEAD', '--sort=-creatordate', '--format=%(refname:short)%09%(objectname)%09%(*objectname)', 'refs/tags'])
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t'));
  const inside = output(git, root, ['rev-parse', '--show-prefix']).trim() !== '';
  const listed = inside ? [] : tags;
  const left = inside && tags.length > 0 ? [{ path: '.', reason: 'tags belong to the whole repository, not this folder' }] : [];
  const items = [
    item('direction', `${counted(commits.length, 'commit')}${shallow ? ' in a shallow clone, so older history is missing' : ''}`, last.commit),
    ...(shallow ? [] : [item('direction', `the first commit is from ${first.date}`, first.commit)]),
    item('direction', `the last commit is from ${last.date}`, last.commit),
    ...[...folders]
      .sort(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b))
      .slice(0, MOST_FOLDERS)
      .map(([folder, { count, commit }]) => item('repo-shape', `${Math.round((count / commits.length) * 100)}% of commits touch ${folder}/`, commit)),
    ...listed.slice(0, MOST_TAGS).map(([name, object, peeled]) => item('ci-cd', `tag ${shownTitle(name)}`, peeled || object)),
    ...(listed.length > MOST_TAGS ? [item('ci-cd', `${listed.length} tags in all, the newest ${MOST_TAGS} listed`, last.commit)] : []),
  ];
  return { items, left };
}

export function readHistory(repoRoot, { git = runGit } = {}) {
  const { root, files, skipped, unreadable } = walk(repoRoot);
  const { items: history, left } = historyFacts(git, root);
  left.push(...skipped.filter(({ path }) => CHANGELOG.test(posix.basename(path))));
  for (const { path, size } of files.filter(({ path }) => CHANGELOG.test(posix.basename(path)))) {
    if (size > MAX_FILE_BYTES) {
      left.push({ path, reason: 'over 1 MB (not opened)' });
      continue;
    }
    try {
      const file = join(root, path);
      if (isBinary(file)) {
        left.push({ path, reason: 'binary' });
        continue;
      }
      const found = headings(readText(file), 3);
      if (found.length > MOST_HEADINGS) left.push({ path, reason: `only the first ${MOST_HEADINGS} of ${found.length} headings are listed` });
      for (const { title, line } of found.slice(0, MOST_HEADINGS)) history.push({ topic: 'direction', statement: `${redact(path)} has the heading "${title}"`, source: { file: path, line } });
    } catch (error) {
      unreadable.push(unreadableEntry(path, error));
    }
  }
  return { history, skipped: left.sort(byPath), unreadable };
}

function datesOf(lines) {
  const dates = lines
    .map((line) => line.match(/^\[?(\d{4}-\d{2}-\d{2})(?!\d)/)?.[1])
    .filter((date) => date && !Number.isNaN(Date.parse(date)))
    .sort();
  return dates.length === 0 ? [] : [`${dates[0]} to ${dates.at(-1)}`];
}

export function readLogs(repoRoot, { maxBytes = MAX_LOG_BYTES } = {}) {
  const { root, files, skipped, unreadable } = walk(repoRoot);
  const logs = [];
  for (const { path, size } of files.filter(({ path }) => isLogFile(path))) {
    if (size > maxBytes) {
      skipped.push({ path, reason: `over the size limit (${size} bytes)` });
      continue;
    }
    try {
      const file = join(root, path);
      if (isBinary(file)) {
        skipped.push({ path, reason: 'binary' });
        continue;
      }
      const text = readText(file);
      const count = lineCount(text);
      if (count === 0) {
        skipped.push({ path, reason: 'empty' });
        continue;
      }
      const lines = text.split('\n').slice(0, count);
      const levels = ['error', 'warn', 'info'].map((level) => `${lines.filter((line) => new RegExp(`\\b${level}(ing)?\\b`, 'i').test(line)).length} ${level}`);
      logs.push({ statement: [`${redact(path)}: ${counted(count, 'line')}`, ...datesOf(lines), ...levels].join(', '), source: { file: path, from: 1, to: count } });
    } catch (error) {
      unreadable.push(unreadableEntry(path, error));
    }
  }
  return { logs, skipped: skipped.sort(byPath), unreadable };
}
