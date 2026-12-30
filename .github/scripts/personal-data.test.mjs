import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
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

const dashed = (...parts) => ['', ...parts].join('-');
const windowsPath = (...parts) => parts.join('\\');

test('home paths are flagged after a command flag, in any letter case on Windows, for any alphabet and with dashes', () => {
  const planted = [
    `cc -I${home('Users', 'someone')}`,
    `docker run -v${home('home', 'someone')}:/w`,
    windowsPath('c:', 'users', 'someone'),
    ['C:', 'Users', 'someone'].join('/'),
    home('Users', '\u00dcnal'),
    home('home', '\u00e9lodie'),
    `projects/${dashed('Users', 'someone', 'work')}`,
    `projects/${dashed('home', 'someone', 'work')}`,
    `see ${dashed('Users', 'someone', 'work')}`,
    home('home', 'nodes'),
    home('home', 'node.smith'),
    home('home', 'linuxbrewer'),
    `log >${['', 'home', 'someone', 'x'].join('/')}`,
    home('home', 'runner-two'),
  ];
  for (const text of planted) {
    const r = scan({ 'a.md': `${text}\n` });
    assert.equal(r.status, 1, text);
    assert.match(r.stderr, /^a\.md:1: home folder path$/m);
  }
});

test('ordinary text that only looks like a path or an address passes', () => {
  const ordinary = [
    'git clone git@github.com:org/repo.git',
    `ssh -T ${address('git', 'github.com')}`,
    ['', 'home', 'runner', '.npm'].join('/'),
    ['', 'home', 'node', '.npm'].join('/'),
    ['', 'home', 'linuxbrew', '.linuxbrew', 'bin'].join('/'),
    `cd ${['', 'home', 'runner'].join('/')}.`,
    'git remote add origin ssh://git@github.com/org/repo.git',
    'curl https://user:pass@host.example.com/x',
    'src/assets/icon@2x.png logo@3x.webp mark@1.5x.png',
    `cd ${['', 'home', 'runner', 'work', 'repo'].join('/')}`,
    `cd ${['', 'Users', 'runner', 'work', 'repo'].join('/')}`,
    'src/components/Users/table.tsx and docs/home/index.md',
    `<repo>${['', 'home', 'settings.json'].join('/')}`,
    `~${['', 'home', 'settings.json'].join('/')}`,
    `WORKDIR ${['', 'home', 'node', 'app'].join('/')}`,
    `${['', 'home', 'node', 'app', 'src'].join('/')}`,
    'class="go-home-button" style="--home-bg: red" data-x="my-Users-list"',
  ];
  const r = scan({ 'a.md': `${ordinary.join('\n')}\n`, 'home/settings.json': '{}\n' });
  assert.equal(r.status, 0, r.stderr);
});

test('an address is still flagged before a full stop, after a colon and with letters of any alphabet', () => {
  for (const text of [`mail ${address('some.one', 'example.org')}.`, `to:${address('some.one', 'mail.example.org')}: hi`, address('\u00e9lodie', 'example.org'), address('some.git', 'example.org'), address('gitx', 'example.org')]) {
    const r = scan({ 'a.md': `${text}\n` });
    assert.equal(r.status, 1, text);
    assert.match(r.stderr, /^a\.md:1: email address$/m);
  }
});

test('a home path right after a tag or placeholder is flagged unless it names a tracked file', () => {
  const planted = [
    `<code>${['', 'home', 'someone'].join('/')}`,
    `<br>${home('home', 'someone')}`,
    `<td>${['', 'home', 'some.one'].join('/')}</td>`,
    `<br>${['', 'Users', 'someone'].join('/')}`,
    `<repo>${['', 'home', 'other.json'].join('/')}`,
    `<repo>${['', 'home', 'settings.json'].join('/')} and <br>${['', 'home', 'someone'].join('/')}`,
  ];
  for (const text of planted) {
    const r = scan({ 'a.md': `${text}\n`, 'home/settings.json': '{}\n' });
    assert.equal(r.status, 1, text);
    assert.match(r.stderr, /^a\.md:1: home folder path$/m);
  }
});

test('a sentence may end after a placeholder path to a tracked file', () => {
  const r = scan({ 'a.md': `see <repo>${['', 'home', 'settings.json'].join('/')}.\n`, 'home/settings.json': '{}\n' });
  assert.equal(r.status, 0, r.stderr);
});

test('Windows home folders in WSL and Git Bash form are flagged', () => {
  const planted = [
    ['', 'mnt', 'c', 'Users', 'someone'].join('/'),
    ['', 'mnt', 'd', 'users', 'someone', 'x'].join('/'),
    `cd "${['', 'c', 'Users', 'someone'].join('/')}"`,
    `file://${['', 'C', 'Users', 'someone'].join('/')}`,
  ];
  for (const text of planted) {
    const r = scan({ 'a.md': `${text}\n` });
    assert.equal(r.status, 1, text);
    assert.match(r.stderr, /^a\.md:1: home folder path$/m);
  }
});

test('a web route with a one-letter part passes', () => {
  const r = scan({ 'a.md': "router.get('/v/users/list')\nsee src/c/Users/table.tsx\n" });
  assert.equal(r.status, 0, r.stderr);
});
