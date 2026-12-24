import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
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

test('a secret in a compressed file is reported', () => {
  const token = made();
  reported('notes.txt.gz', token, scan({ 'notes.txt.gz': gzipSync(line(token)) }));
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
