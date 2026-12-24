import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { LayerError } from './layers.mjs';
import { lockMatchesInstalled, parseLock, writeLock } from './project-lock.mjs';
import './test-temp.mjs';

const root = mkdtempSync(join(tmpdir(), 'project-lock-'));
after(() => rmSync(root, { recursive: true, force: true }));

const FILE = '.outerkit/outerkit.lock';
const MODULE = new URL('./project-lock.mjs', import.meta.url).href;
const yes = { verifyConfirmation: () => true };

const entry = (id, version = '1.0.0') => ({ id, source: 'somewhere', version });
const lockOf = (over = {}) => ({
  version: 1,
  outerkit: '0.1.0',
  baseline: '0.1.0',
  skills: [entry('superpowers:test-driven-development')],
  plugins: [entry('superpowers', '5.0.7')],
  mcpServers: [entry('context7', '2.1.0')],
  declined: [{ kind: 'guardrail', id: 'db-checks' }],
  ...over,
});

const repo = () => mkdtempSync(join(root, 'repo-'));
const lockPath = (dir) => join(dir, '.outerkit', 'outerkit.lock');
const read = (dir) => readFileSync(lockPath(dir), 'utf8');
const written = (dir) => parseLock(read(dir), FILE);
const names = (dir) => readdirSync(join(dir, '.outerkit'));

function refuses(text, pattern) {
  assert.throws(() => parseLock(text, FILE), (error) => {
    assert.ok(error instanceof LayerError, `${error.name}: ${error.message}`);
    assert.equal(error.file, FILE);
    assert.equal(error.layer, 'project');
    assert.ok(error.message.includes(FILE));
    assert.match(error.message, pattern);
    return true;
  });
}
const refusesLock = (lock, pattern) => refuses(JSON.stringify(lock), pattern);

test('a valid lock round-trips, declined entries included', () => {
  const dir = repo();
  const lock = lockOf({ declined: [{ kind: 'guardrail', id: 'db-checks' }, { kind: 'mcp', id: 'postgres' }] });
  writeLock(dir, lock, {}, yes);
  assert.deepEqual(written(dir), lock);
  assert.ok(read(dir).endsWith('}\n'));
});

test('text that is not JSON, or not an object, throws', () => {
  refuses('{', /not JSON/);
  refuses('[]', /not a JSON object/);
  refuses('null', /not a JSON object/);
});

test('an unknown key throws, at the top and inside an entry', () => {
  refusesLock({ ...lockOf(), extra: 1 }, /unknown key "extra"/);
  refusesLock(lockOf({ skills: [{ ...entry('a'), extra: 1 }] }), /unknown key "extra"/);
  refusesLock(lockOf({ declined: [{ kind: 'mcp', id: 'a', version: '1' }] }), /unknown key "version"/);
  refuses('{"__proto__":{},' + JSON.stringify(lockOf()).slice(1), /unknown key "__proto__"/);
});

test('every key is required', () => {
  for (const key of Object.keys(lockOf())) {
    const lock = lockOf();
    delete lock[key];
    refusesLock(lock, new RegExp(`"${key}"`));
  }
  for (const key of ['id', 'source', 'version']) {
    const item = entry('a');
    delete item[key];
    refusesLock(lockOf({ plugins: [item] }), new RegExp(`"${key}"`));
  }
  for (const key of ['kind', 'id']) {
    const item = { kind: 'mcp', id: 'a' };
    delete item[key];
    refusesLock(lockOf({ declined: [item] }), new RegExp(`"${key}"`));
  }
});

test('the format version must be the number 1', () => {
  refusesLock(lockOf({ version: 2 }), /another outerkit version/);
  refusesLock(lockOf({ version: '1' }), /another outerkit version/);
});

test('a deeply nested value is refused with the file named', () => {
  const deep = { array: '['.repeat(1e4) + ']'.repeat(1e4), object: '{"a":'.repeat(1e4) + '1' + '}'.repeat(1e4) };
  for (const key of ['version', 'outerkit']) {
    for (const [kind, value] of Object.entries(deep)) {
      const text = JSON.stringify(lockOf({ [key]: 'DEEP' })).replace('"DEEP"', value);
      refuses(text, new RegExp(`"${key}" must be .*got an ${kind}`));
    }
  }
});

test('outerkit and baseline are the same major.minor.patch', () => {
  for (const bad of ['', 1, {}, 'v0.1.0', '0.1', 'latest', '0.1.0-rc.1', '0.1.0\n', '00.1.0', '0.01.0', '0.1.00']) {
    refusesLock(lockOf({ outerkit: bad, baseline: bad }), /"outerkit".*major\.minor\.patch/);
  }
  refusesLock(lockOf({ baseline: '' }), /"baseline".*major\.minor\.patch/);
  refusesLock(lockOf({ baseline: '0.2.0' }), /"baseline".*differs/);
});

test('an entry version, id or source that is empty, padded or not a string throws', () => {
  for (const key of ['id', 'source', 'version']) {
    for (const bad of ['', '  ', ' a', 'a\u200b', 'a\0b', 'a\nb', '\u202ea', 'a\u0085b', 1, null, ['1']]) {
      refusesLock(lockOf({ mcpServers: [{ ...entry('a'), [key]: bad }] }), new RegExp(`mcpServers.*"${key}"`));
    }
  }
});

test('a list that is not a list, or an entry that is not an object, throws', () => {
  for (const key of ['skills', 'plugins', 'mcpServers', 'declined']) {
    refusesLock(lockOf({ [key]: {} }), new RegExp(`"${key}" must be an array`));
    refusesLock(lockOf({ [key]: ['a'] }), new RegExp(`${key}.*must be an object`));
  }
});

test('a duplicate id in one list throws', () => {
  for (const key of ['skills', 'plugins', 'mcpServers']) {
    refusesLock(lockOf({ [key]: [entry('a'), entry('a', '2')] }), /"a" is listed twice/);
  }
  refusesLock(lockOf({ declined: [{ kind: 'lint', id: 'a' }, { kind: 'lint', id: 'a' }] }), /"a" is listed twice/);
});

test('one id may name a skill, a plugin and an MCP server, and be declined as another kind', () => {
  const lock = lockOf({ skills: [entry('figma')], plugins: [entry('figma')], mcpServers: [entry('figma')], declined: [{ kind: 'lint', id: 'figma' }, { kind: 'guardrail', id: 'figma' }] });
  assert.deepEqual(parseLock(JSON.stringify(lock), FILE), lock);
});

test('a tool cannot be both locked and declined', () => {
  for (const [kind, list] of [['skill', 'skills'], ['plugin', 'plugins'], ['mcp', 'mcpServers']]) {
    refusesLock(lockOf({ [list]: [entry('a')], declined: [{ kind, id: 'a' }] }), /"a".*declined/);
  }
});

test('a declined kind that is not a proposal kind throws, inherited names included', () => {
  for (const kind of ['tool', 'constructor', 'toString', '__proto__']) {
    refusesLock(lockOf({ declined: [{ kind, id: 'a' }] }), /"kind" must be one of/);
  }
  refusesLock(lockOf({ declined: [{ kind: 1, id: 'a' }] }), /declined.*"kind" must be a non-empty string/);
});

test('a key written twice throws, escaped spellings included', () => {
  const text = JSON.stringify(lockOf());
  refuses(text.replace('"skills":', '"skills":[],"skills":'), /duplicate key "skills"/);
  refuses(text.replace('"skills":', '"skill\\u0073":[],"skills":'), /duplicate key "skills"/);
  refuses(text.replace('"source":', '"source":"b","source":'), /duplicate key "source"/);
});

test('a file too large to check for duplicate keys throws', () => {
  refusesLock(lockOf({ skills: [{ ...entry('a'), source: '\n'.repeat(5_000_000) }] }), /too large/);
});

test('a repository root that cannot be written to is an error', { skip: process.getuid() === 0 }, () => {
  const dir = repo();
  chmodSync(dir, 0o500);
  try {
    assert.throws(() => writeLock(dir, lockOf(), {}, yes), { code: 'EACCES', syscall: 'mkdir' });
  } finally {
    chmodSync(dir, 0o700);
  }
});

test('writeLock without a confirmation throws and writes nothing', () => {
  const dir = repo();
  for (const [confirmation, deps] of [
    [undefined, yes],
    [null, yes],
    [{}, undefined],
    [{}, {}],
    [{}, { verifyConfirmation: () => false }],
    [{}, { verifyConfirmation: () => 'yes' }],
  ]) {
    assert.throws(() => writeLock(dir, lockOf(), confirmation, deps), /confirmation/);
  }
  assert.deepEqual(readdirSync(dir), []);
});

test('the confirmation is what the verifier is given', () => {
  const seen = [];
  const confirmation = { channel: 'app' };
  writeLock(repo(), lockOf(), confirmation, { verifyConfirmation: (given) => seen.push(given) === 1 });
  assert.deepEqual(seen, [confirmation]);
});

test('writeLock refuses a lock that parseLock refuses, and writes nothing', () => {
  const dir = repo();
  assert.throws(() => writeLock(dir, lockOf({ outerkit: 'latest' }), {}, yes), LayerError);
  assert.deepEqual(readdirSync(dir), []);
});

test('writeLock refuses a relative or missing repository root', () => {
  assert.throws(() => writeLock('.', lockOf(), {}, yes), /absolute/);
  const missing = join(root, 'missing');
  assert.throws(() => writeLock(missing, lockOf(), {}, yes), { code: 'ENOENT' });
  assert.equal(lstatSync(missing, { throwIfNoEntry: false }), undefined);
});

test('.outerkit that is a link or a file is refused', () => {
  const linked = repo();
  const elsewhere = repo();
  symlinkSync(elsewhere, join(linked, '.outerkit'));
  assert.throws(() => writeLock(linked, lockOf(), {}, yes), { name: 'LayerError', message: /must be a folder/ });
  assert.deepEqual(readdirSync(elsewhere), []);
  const filed = repo();
  writeFileSync(join(filed, '.outerkit'), 'x');
  assert.throws(() => writeLock(filed, lockOf(), {}, yes), { name: 'LayerError', message: /must be a folder/ });
  assert.equal(readFileSync(join(filed, '.outerkit'), 'utf8'), 'x');
});

test('a lock that is a link or a folder is refused', () => {
  for (const make of [
    (path, target) => symlinkSync(target, path),
    (path, target) => symlinkSync(`${target}-missing`, path),
    (path) => mkdirSync(path),
  ]) {
    const dir = repo();
    const target = join(repo(), 'target');
    writeFileSync(target, 'old');
    mkdirSync(join(dir, '.outerkit'));
    make(lockPath(dir), target);
    const before = lstatSync(lockPath(dir)).mode;
    assert.throws(() => writeLock(dir, lockOf(), {}, yes), { name: 'LayerError', message: /must be a plain file/ });
    assert.equal(lstatSync(lockPath(dir)).mode, before);
    assert.equal(readFileSync(target, 'utf8'), 'old');
    assert.deepEqual(names(dir), ['outerkit.lock']);
  }
});

test('the write replaces the file in one step and never changes the old one in place', () => {
  const dir = repo();
  writeLock(dir, lockOf(), {}, yes);
  const old = read(dir);
  linkSync(lockPath(dir), join(dir, 'kept'));
  writeLock(dir, lockOf({ plugins: [] }), {}, yes);
  assert.equal(readFileSync(join(dir, 'kept'), 'utf8'), old);
  assert.deepEqual(written(dir).plugins, []);
  assert.deepEqual(names(dir), ['outerkit.lock']);
});

test('a write that cannot start leaves the old lock whole', { skip: process.getuid() === 0 }, () => {
  const dir = repo();
  writeLock(dir, lockOf(), {}, yes);
  const old = read(dir);
  chmodSync(join(dir, '.outerkit'), 0o500);
  try {
    assert.throws(() => writeLock(dir, lockOf({ plugins: [] }), {}, yes), { code: 'EACCES' });
  } finally {
    chmodSync(join(dir, '.outerkit'), 0o700);
  }
  assert.equal(read(dir), old);
});

test('a write that fails part way leaves the old lock whole and no temporary file', () => {
  const dir = repo();
  writeLock(dir, lockOf(), {}, yes);
  const old = read(dir);
  const big = lockOf({ plugins: Array.from({ length: 5000 }, (_, i) => entry(`plugin-${i}`)) });
  const script = `import { writeLock } from ${JSON.stringify(MODULE)};
process.on('SIGXFSZ', () => {});
writeLock(${JSON.stringify(dir)}, ${JSON.stringify(big)}, {}, { verifyConfirmation: () => true });`;
  const scriptFile = join(dir, 'big.mjs');
  writeFileSync(scriptFile, script);
  const child = spawnSync('bash', ['-c', 'ulimit -f 8 && exec "$0" "$1"', process.execPath, scriptFile], { encoding: 'utf8' });
  assert.notEqual(child.status, 0);
  assert.match(child.stderr, /EFBIG/);
  assert.equal(read(dir), old);
  assert.deepEqual(names(dir), ['outerkit.lock']);
});

test('two processes writing at the same moment, the first write included, both succeed and leave whole locks', async () => {
  const dirs = Array.from({ length: 100 }, repo);
  const locks = ['a', 'b'].map((tag) => lockOf({ plugins: Array.from({ length: 200 }, (_, i) => entry(`${tag}-${i}`)) }));
  const start = Date.now() + 500;
  const results = await Promise.all(locks.map((lock) => new Promise((resolve, reject) => {
    const script = `import { writeLock } from ${JSON.stringify(MODULE)};
while (Date.now() < ${start});
for (const dir of ${JSON.stringify(dirs)}) for (let i = 0; i < 3; i++) writeLock(dir, ${JSON.stringify(lock)}, {}, { verifyConfirmation: () => true });`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stderr }));
  })));
  assert.deepEqual(results, [{ status: 0, stderr: '' }, { status: 0, stderr: '' }]);
  for (const dir of dirs) {
    assert.ok(locks.some((lock) => JSON.stringify(lock) === JSON.stringify(written(dir))));
    assert.deepEqual(names(dir), ['outerkit.lock']);
  }
});

const installedFrom = ({ skills, plugins, mcpServers }) => structuredClone({ skills, plugins, mcpServers });

test('an installed set equal to the lock matches', () => {
  assert.deepEqual(lockMatchesInstalled(lockOf(), installedFrom(lockOf())), { ok: true, problems: [] });
});

test('an installed tool that is not locked is flagged', () => {
  for (const [list, label] of [['skills', 'skill'], ['plugins', 'plugin'], ['mcpServers', 'MCP server']]) {
    const installed = installedFrom(lockOf());
    installed[list].push(entry('constructor'));
    assert.deepEqual(lockMatchesInstalled(lockOf(), installed), { ok: false, problems: [`${label} "constructor" is installed but not in the lock`] });
  }
});

test('a locked tool that is not installed is flagged', () => {
  for (const [list, label] of [['skills', 'skill'], ['plugins', 'plugin'], ['mcpServers', 'MCP server']]) {
    const lock = lockOf({ [list]: [entry('toString')] });
    const installed = installedFrom(lock);
    installed[list] = [];
    assert.deepEqual(lockMatchesInstalled(lock, installed), { ok: false, problems: [`${label} "toString" is locked but not installed`] });
  }
});

test('a version that differs is flagged, a leading v included', () => {
  for (const version of ['5.0.8', 'v5.0.7', '', undefined]) {
    const installed = installedFrom(lockOf());
    installed.plugins[0].version = version;
    const { ok, problems } = lockMatchesInstalled(lockOf(), installed);
    assert.equal(ok, false);
    assert.deepEqual(problems, [`plugin "superpowers" is locked at "5.0.7" but installed at ${JSON.stringify(version)}`]);
  }
});

test('a second installed copy at another version is flagged', () => {
  const installed = installedFrom(lockOf());
  installed.plugins.push(entry('superpowers', '6.0.0'));
  assert.equal(lockMatchesInstalled(lockOf(), installed).ok, false);
});

test('an installed set with a list left out throws', () => {
  const installed = installedFrom(lockOf());
  delete installed.mcpServers;
  assert.throws(() => lockMatchesInstalled(lockOf({ mcpServers: [] }), installed), TypeError);
});
