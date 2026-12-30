import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const SCRIPT = fileURLToPath(new URL('./scan-secrets.mjs', import.meta.url));
const GITLEAKS = process.env.GITLEAKS;
if (!GITLEAKS) throw new Error('set GITLEAKS to the gitleaks program');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };

const made = () => ['ghp', randomBytes(18).toString('hex')].join('_');
const line = (token) => `token = "${token}"\n`;
const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-C', cwd, ...args], { env }).status, 0);

function scan(files, links = {}, program = GITLEAKS) {
  const dir = mkdtempSync(join(tmpdir(), 'secrets-proof-'));
  git(dir, 'init', '-q');
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  for (const [name, target] of Object.entries(links)) symlinkSync(target, join(dir, name));
  git(dir, 'add', '-A', '-f');
  const r = spawnSync(process.execPath, [SCRIPT, program, dir], { encoding: 'utf8', env });
  return { status: r.status, output: r.stdout + r.stderr };
}

function reported(name, token, result) {
  assert.equal(result.status, 1, result.output);
  const found = result.output.replace(/\u001b\[[0-9;]*m/g, '').split('\n');
  assert.ok(
    found.some((line) => line === `secret found in ${name}` || line.split(/\s+/).join(' ').startsWith(`File: tree/${name}`)),
    result.output,
  );
  assert.ok(!result.output.includes(token), 'the value is not printed');
}

test('clean files pass', () => {
  const r = scan({ 'a.md': 'clean\n', 'package-lock.json': '{}\n', 'empty': '' });
  assert.equal(r.status, 0, r.output);
});

const KINDS = [
  'plain.txt', 'config/gitleaks.toml', 'art.svg', 'photo.png', 'font.woff', 'paper.pdf', 'go.sum', 'vendor/modules.txt',
  'vendor/github.com/a/b.go', 'gradlew', 'gradle.lockfile', 'mvnw.cmd', '.mvn/wrapper/MavenWrapperDownloader.java',
  'node_modules/a/index.js', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json', 'deno.lock',
  'bower_components/a.js', 'jquery.min.js', 'javascript.json', 'poetry.lock', 'env/lib/a.py', 'lib/python3.12/a.py',
  'a-1.0.dist-info/METADATA', 'vendor/bundle/a.rb', 'a.gem', 'verification-metadata.xml', 'Database.refactorlog',
];

for (const name of KINDS) {
  test(`a secret in ${name} is reported`, () => {
    const token = made();
    reported(name, token, scan({ [name]: line(token) }));
  });
}

const bytes = (...parts) => Buffer.concat(parts.map((part) => Buffer.from(part)));
const NOT_TEXT = {
  'paper.pdf': (text) => bytes('%PDF-1.7\n%', [0xe2, 0xe3, 0xcf, 0xd3], `\n${text}`),
  'data.sqlite': (text) => bytes('SQLite format 3', [0], text),
  'photo.png': (text) => bytes([0x89], 'PNG\r\n', [0x1a, 0x0a, 0, 0, 0, 0x0d], text),
  'notes.txt.gz': (text) => gzipSync(text),
  'wide.txt': (text) => bytes([0xff, 0xfe], Buffer.from(text, 'utf16le')),
  'wide-unmarked.txt': (text) => Buffer.from(text, 'utf16le'),
  'latin1.txt': (text) => bytes([0x63, 0x61, 0x66, 0xe9, 0x0a], text),
};

for (const [name, write] of Object.entries(NOT_TEXT)) {
  test(`${name} fails the scan as not plain text`, () => {
    const token = made();
    const r = scan({ [name]: write(line(token)) });
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.split('\n').includes(`${name}: not plain text, so it cannot be checked`), r.output);
    assert.ok(!r.output.includes(token), 'the value is not printed');
  });
}

test('text in any alphabet passes, with or without a byte order mark', () => {
  const r = scan({ 'a.md': 'caf\u00e9 \u65e5\u672c \u{1f600}\n', 'b.md': '\ufeffclean\n' });
  assert.equal(r.status, 0, r.output);
});

const unread = (name, r) => {
  assert.equal(r.status, 1, r.output);
  assert.ok(r.output.split('\n').includes(`${name}: the scanner did not read it, so it cannot be checked`), r.output);
};

test('a file the scanner did not read fails the scan', () => {
  const token = made();
  const r = scan({ 'notes.txt': `%PDF-1.7\n${line(token)}` });
  unread('notes.txt', r);
  assert.ok(!r.output.includes(token), 'the value is not printed');
});

test('the scan fails when the scan program does not say it read the whole file', () => {
  const says = (text) => program(`cat >/dev/null 2>&1; echo '${text}' >&2`);
  const programs = {
    silent: program('exit 0'),
    'worded differently': says('1:00PM INF read 6 bytes (6 bytes)'),
    'read in part': says('1:00PM INF scanned ~5 bytes (5 bytes) in 1ms'),
    'stopped early': says('1:00PM WRN scanned ~6 bytes (6 bytes)'),
  };
  for (const path of Object.values(programs)) unread('a.md', scan({ 'a.md': 'clean\n' }, {}, path));
});

test('a long file is read whole and passes', () => {
  const r = scan({ 'a.txt': 'caf\u00e9 and text\n'.repeat(40000), 'b.txt': 'word '.repeat(100000), 'c.txt': 'x'.repeat(300000) });
  assert.equal(r.status, 0, r.output);
});

test('a secret in the target of a link is reported', () => {
  const token = made();
  reported('link', token, scan({ 'a.md': 'clean\n' }, { link: `token=${token}` }));
});

test('the scan configuration comes from the workflow, not from the scanned files', () => {
  const token = made();
  const config = '[extend]\nuseDefault = true\n[allowlist]\npaths = [".*"]\n';
  reported('a.txt', token, scan({ '.gitleaks.toml': config, 'a.txt': line(token) }));
});

test('an ignore file among the scanned files does not apply', () => {
  const token = made();
  const entries = ['a.txt:github-pat:1', 'tree/a.txt:github-pat:1'].join('\n');
  reported('a.txt', token, scan({ '.gitleaksignore': `${entries}\n`, 'a.txt': line(token) }));
});

test('an inline allow comment does not apply', () => {
  const token = made();
  reported('a.txt', token, scan({ 'a.txt': `token = "${token}" # ${['gitleaks', 'allow'].join(':')}\n` }));
});

const program = (body) => {
  const path = join(mkdtempSync(join(tmpdir(), 'program-')), 'scanner');
  writeFileSync(path, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return path;
};

test('the scan fails when the scan program is missing or stops early', () => {
  const programs = { missing: join(tmpdir(), 'no-such-program'), errors: program('exit 1'), killed: program('kill -9 $$') };
  for (const [what, path] of Object.entries(programs)) {
    const r = scan({ 'a.md': 'clean\n' }, {}, path);
    assert.notEqual(r.status, 0, what);
    assert.match(r.output, /gitleaks did not finish/, what);
  }
});

test('the scan reads the committed content', () => {
  const seen = join(mkdtempSync(join(tmpdir(), 'seen-')), 'input');
  scan({ '.gitattributes': 'a.txt text eol=crlf\n', 'a.txt': 'one\ntwo\n' }, {}, program(`if [ "$1" = stdin ]; then cat >> '${seen}'; fi`));
  const input = readFileSync(seen, 'utf8');
  assert.ok(input.includes('one\ntwo\n'), JSON.stringify(input));
});

test('a failing scan program keeps its error text and the file is named', () => {
  const failing = program(`if [ "$1" = stdin ]; then cat >/dev/null; echo 'no room left' >&2; exit 1; fi`);
  const r = scan({ 'a.md': 'clean\n' }, {}, failing);
  assert.notEqual(r.status, 0, r.output);
  assert.equal(r.output.split('\n').filter((line) => line === 'no room left').length, 1, r.output);
  assert.match(r.output, /gitleaks did not finish on a\.md/);
});
