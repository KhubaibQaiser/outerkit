import './test-temp.mjs';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { readHistory, readLogs } from './scan-history.mjs';

function write(root, name, content) {
  mkdirSync(dirname(join(root, name)), { recursive: true });
  writeFileSync(join(root, name), content);
}

function repo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'history-'));
  for (const [name, content] of Object.entries(files)) write(root, name, content);
  return root;
}

const git = (root, ...args) => execFileSync('git', ['-C', root, '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { encoding: 'utf8' });

function commit(root, name, author = 'Ada Person') {
  write(root, name, `${Math.random()}\n`);
  git(root, 'add', '-A');
  git(root, '-c', `user.name=${author}`, '-c', 'user.email=planted-contact', 'commit', '-qm', `secret words of ${author}`);
}

test('commits, dates, folders and tags are cited by commit, with no message and no name', () => {
  const root = repo({ 'CHANGELOG.md': '# Changes\n\n## 1.0.0\n' });
  git(root, 'init', '-q');
  for (let i = 0; i < 9; i += 1) commit(root, `web/${i}`);
  for (let i = 0; i < 3; i += 1) commit(root, `api/${i}`, 'Bo Other');
  git(root, 'tag', 'v1.0.0');
  const { history, unreadable } = readHistory(root);
  const text = JSON.stringify(history);
  assert.deepEqual(unreadable, []);
  assert.match(text, /12 commits/);
  assert.match(text, /75% of commits touch web\//);
  assert.match(text, /25% of commits touch api\//);
  assert.match(text, /v1\.0\.0/);
  assert.doesNotMatch(text, /Ada|Bo Other|planted-contact|secret words/);
  const head = git(root, 'rev-parse', 'HEAD').trim();
  assert.ok(history.some(({ source }) => source.commit === head));
  assert.deepEqual(history.filter(({ source }) => source.file).map(({ source }) => source.line), [1, 3]);
});

test('a package folder sees only its own history', () => {
  const root = repo();
  git(root, 'init', '-q');
  commit(root, 'a/x');
  commit(root, 'b/src/y');
  const text = JSON.stringify(readHistory(join(root, 'b')).history);
  assert.match(text, /1 commit\b/);
  assert.match(text, /src\//);
  assert.doesNotMatch(text, /a\//);
});

test('no commits and no repository are errors, not an empty answer', () => {
  const root = repo();
  git(root, 'init', '-q');
  assert.throws(() => readHistory(root), /no commits/);
  assert.throws(() => readHistory(repo()), /not a git repository/);
});

test('reading history runs nothing that the repository configures', () => {
  const root = repo();
  git(root, 'init', '-q');
  commit(root, 'a');
  const marker = join(repo(), 'ran');
  const program = join(root, 'run.sh');
  writeFileSync(program, `#!/bin/sh\ntouch ${marker}\n`);
  const [headers, ...message] = git(root, 'cat-file', 'commit', 'HEAD').split('\n\n');
  const signature = 'gpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----';
  const signed = execFileSync('git', ['-C', root, 'hash-object', '-t', 'commit', '-w', '--stdin'], { encoding: 'utf8', input: [`${headers}\n${signature}`, ...message].join('\n\n') }).trim();
  git(root, 'update-ref', 'HEAD', signed);
  chmodSync(program, 0o755);
  for (const [key, value] of [['log.showSignature', 'true'], ['gpg.program', program], ['core.fsmonitor', program], ['diff.external', program]]) git(root, 'config', key, value);
  readHistory(root);
  assert.equal(existsSync(marker), false);
  git(root, 'log', '-1');
  assert.equal(existsSync(marker), true);
});

test('phone numbers and words with an @ are taken out of tag names and changelog headings', () => {
  const root = repo({ 'CHANGELOG.md': '## 1.2.0 by planted@contact\n' });
  git(root, 'init', '-q');
  commit(root, 'a');
  git(root, 'tag', 'for-planted@contact');
  git(root, 'tag', 'call-555-010-0100');
  const statements = readHistory(root).history.map(({ statement }) => statement);
  assert.ok(statements.includes('CHANGELOG.md has the heading "1.2.0 by [removed]"'));
  assert.equal(statements.filter((statement) => statement === 'tag [removed]' || statement === 'tag call-[removed]').length, 2);
  assert.doesNotMatch(statements.join(), /planted@contact|010-0100/);
});

test('a shallow clone says so, and gives no date for a first commit', () => {
  const origin = repo();
  git(origin, 'init', '-q');
  commit(origin, 'a');
  commit(origin, 'b');
  const root = join(repo(), 'copy');
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${origin}`, root]);
  const text = JSON.stringify(readHistory(root).history);
  assert.match(text, /1 commit in a shallow clone, so older history is missing/);
  assert.match(text, /the last commit is from/);
  assert.doesNotMatch(text, /first commit/);
});

test('a folder inside a repository is not given the tags of the whole repository', () => {
  const root = repo();
  git(root, 'init', '-q');
  commit(root, 'b/x');
  git(root, 'tag', 'v9.0.0');
  const { history, skipped } = readHistory(join(root, 'b'));
  assert.doesNotMatch(JSON.stringify(history), /v9\.0\.0/);
  assert.deepEqual(skipped, [{ path: '.', reason: 'tags belong to the whole repository, not this folder' }]);
});

test('git runs with the file system monitor off and without the GIT_ variables of the caller', () => {
  const root = repo();
  git(root, 'init', '-q');
  commit(root, 'a');
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const bin = repo();
  const calls = join(bin, 'calls');
  write(bin, 'git', `#!/bin/sh\necho "args $*" >> '${calls}'\nenv | grep '^GIT_' >> '${calls}'\nexec '${real}' "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  const before = { PATH: process.env.PATH, GIT_DIR: process.env.GIT_DIR };
  Object.assign(process.env, { PATH: `${bin}:${before.PATH}`, GIT_DIR: join(bin, 'no-repository') });
  try {
    readHistory(root);
  } finally {
    process.env.PATH = before.PATH;
    if (before.GIT_DIR === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = before.GIT_DIR;
  }
  const lines = readFileSync(calls, 'utf8').split('\n').filter(Boolean);
  const args = lines.filter((line) => line.startsWith('args '));
  assert.ok(args.length > 0);
  assert.ok(args.every((line) => line.includes('-c core.fsmonitor=false')));
  const variables = new Set(lines.filter((line) => line.startsWith('GIT_')).map((line) => line.split('=')[0]));
  assert.deepEqual([...variables].sort(), ['GIT_NO_LAZY_FETCH', 'GIT_OPTIONAL_LOCKS']);
});

test('a log gives counts and dates, and no text of any line', () => {
  const planted = ['pass', 'word=', 'Qx7'.repeat(10)].join('');
  const root = repo({
    'logs/app.txt': `2026-01-01T10:00:00 ERROR ${planted} planted-contact\n2026-01-03 warn the customer called\n[2026-01-02] info ok\n`,
    'server.log': 'plain\n',
    'empty.log': '',
    'node_modules/x/y.log': 'error\n',
  });
  const result = readLogs(root);
  assert.deepEqual(result.logs, [
    { statement: 'logs/app.txt: 3 lines, 2026-01-01 to 2026-01-03, 1 error, 1 warn, 1 info', source: { file: 'logs/app.txt', from: 1, to: 3 } },
    { statement: 'server.log: 1 line, 0 error, 0 warn, 0 info', source: { file: 'server.log', from: 1, to: 1 } },
  ]);
  assert.ok(result.skipped.some(({ path, reason }) => path === 'empty.log' && reason === 'empty'));
  for (const text of [planted, 'planted-contact', 'customer']) assert.ok(!JSON.stringify(result).includes(text));
});

test('a log over the limit is named with its size, and unreadable or linked logs are named', (context) => {
  const root = repo({ 'big.log': 'x'.repeat(100), 'locked.log': 'x\n' });
  symlinkSync(join(repo({ 'far.log': 'error\n' }), 'far.log'), join(root, 'far.log'));
  if (process.getuid() !== 0) chmodSync(join(root, 'locked.log'), 0o000);
  const result = readLogs(root, { maxBytes: 10 });
  assert.ok(result.skipped.some(({ path, reason }) => path === 'big.log' && reason === 'over the size limit (100 bytes)'));
  assert.ok(result.skipped.some(({ path, reason }) => path === 'far.log' && reason === 'a link'));
  if (process.getuid() === 0) return context.diagnostic('root reads everything');
  assert.deepEqual(result.unreadable.map(({ path }) => path), ['locked.log']);
  assert.deepEqual(result.logs, []);
});
