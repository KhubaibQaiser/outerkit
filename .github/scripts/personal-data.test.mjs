import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./personal-data.mjs', import.meta.url));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const home = (root, name) => ['', root, name, 'notes'].join('/');
const address = (user, host) => `${user}@${host}`;

const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-C', cwd, ...args], { env }).status, 0);

function scan(files, { links = {}, untracked = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'personal-'));
  git(dir, 'init', '-q');
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  for (const [name, target] of Object.entries(links)) symlinkSync(target, join(dir, name));
  git(dir, 'add', '-A');
  for (const [name, text] of Object.entries(untracked)) writeFileSync(join(dir, name), text);
  return spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8', env });
}

test('a clean file passes', () => {
  const r = scan({ 'a.md': 'install react@19.1.0, run actions/checkout@v4, see ~/notes\n' });
  assert.equal(r.status, 0, r.stderr);
});

test('a planted home path is flagged with file and line, without repeating it', () => {
  for (const planted of [home('Users', 'someone'), home('home', 'someone'), `file://${home('Users', 'someone')}`, `C:\\${['Users', 'someone'].join('\\')}`]) {
    const r = scan({ 'a.md': `first\nsee "${planted}"\n` });
    assert.equal(r.status, 1, planted);
    assert.match(r.stderr, /^a\.md:2: home folder path$/m);
    assert.doesNotMatch(r.stderr, /someone/);
  }
});

test('a folder that is only named home inside another path passes', () => {
  const inside = ['$REPO', '"$REPO"', '..', '${ROOT}', '//**'].map((prefix) => `${prefix}${home('home', 'settings.json')}`);
  const r = scan({ 'a.sh': `${inside.join('\n')}\n` });
  assert.equal(r.status, 0, r.stderr);
});

test('a planted email address is flagged', () => {
  const r = scan({ 'a.md': `write to ${address('some.one+x', 'mail.example.org')}\n` });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^a\.md:1: email address$/m);
  assert.doesNotMatch(r.stderr, /some\.one/);
});

test('the target of a tracked link is checked', () => {
  const r = scan({}, { links: { 'link': home('Users', 'someone') } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^link:1: home folder path$/m);
});

test('an untracked file is not checked', () => {
  const r = scan({ 'a.md': 'clean\n' }, { untracked: { 'b.md': home('Users', 'someone') } });
  assert.equal(r.status, 0, r.stderr);
});

test('a folder that is not a repository fails', () => {
  const r = spawnSync(process.execPath, [SCRIPT, mkdtempSync(join(tmpdir(), 'bare-'))], { encoding: 'utf8', env });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not a git repository/);
});
