import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GUARDRAILS, isHeld } from './guardrail-registry.mjs';
import { guardrailOn, resolvedSwitches } from './switches.mjs';
import './test-temp.mjs';

const EMAIL = ['t', 'example.invalid'].join('@');
const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const LATER = () => Date.now() + 10_000;
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const tmp = (name = 'switches-') => realpathSync(mkdtempSync(join(tmpdir(), name)));
const put = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const switches = (map) => JSON.stringify({ version: 1, switches: map });
const git = (root, ...args) => {
  const r = spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', `user.email=${EMAIL}`, ...args], { encoding: 'utf8', env: GIT_ENV });
  assert.equal(r.status, 0, r.stderr);
};

function world() {
  const root = tmp('switches-repo-');
  git(root, 'init', '-q');
  const state = tmp('switches-state-');
  const config = tmp('switches-config-');
  const bin = tmp('switches-bin-');
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\necho "[]"\n', { mode: 0o755 });
  const env = { ...GIT_ENV, OUTERKIT_STATE_DIR: state, XDG_CONFIG_HOME: config, CLAUDE_PLUGIN_DATA: tmp('switches-data-'), CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: root, PATH: `${bin}:${process.env.PATH}` };
  const project = join(root, '.outerkit', 'guardrails.json');
  const personal = join(config, 'outerkit', 'personal', 'guardrails.json');
  return { root, state, env, project, personal };
}

const linesOf = (state) => {
  const file = join(state, 'events.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
};
const cacheOf = (w, session = 's1') => join(w.state, 'layers', `${session}.json`);
const resolveIn = (w, extra = {}) => resolvedSwitches({ env: w.env, cwd: w.root, sessionId: 's1', now: LATER(), ...extra });
const stateOf = (w, id = 'summary-block', extra = {}) => resolveIn(w, extra).state[id].state;

function forge(w, id, session = 's1') {
  resolveIn(w, { sessionId: session });
  const cache = JSON.parse(readFileSync(cacheOf(w, session), 'utf8'));
  cache.resolved.state[id] = { state: 'off', layer: 'project' };
  writeFileSync(cacheOf(w, session), JSON.stringify(cache));
}

const run = (w, path, args, input) => {
  const r = spawnSync(process.execPath, [join(PLUGIN, path), '--tool', 'claude', ...args], { input: JSON.stringify(input), encoding: 'utf8', env: w.env, cwd: w.root });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};
const SILENT = { status: 0, stdout: '', stderr: '' };
const base = (w, extra) => ({ session_id: 's1', cwd: w.root, ...extra });
const stop = (w, message) => base(w, { hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: message });
const prompt = (w) => base(w, { hook_event_name: 'UserPromptSubmit', prompt: 'please fix the broken login page for the users today' });

const UNHELD = {
  'summary-block': ['skills/adhd-replies/scripts/summary-block.mjs', (w) => stop(w, Array.from({ length: 12 }, (_, i) => `Line ${i} of prose.`).join('\n'))],
  'ask-via-tool': ['skills/adhd-replies/scripts/ask-via-tool.mjs', (w) => stop(w, 'Should I merge it?')],
  'ask-evidence': ['skills/adhd-replies/scripts/ask-evidence.mjs', (w) => base(w, { hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Merge it?', options: [{ label: 'Yes' }] }] } })],
  'skill-router': ['skills/skill-router/scripts/route.mjs', prompt],
  'lint-edit': [
    'lib/lint-edit-hook.mjs',
    (w) => {
      put(join(w.root, 'package.json'), '{"scripts":{"lint":"eslint"}}');
      put(join(w.root, 'node_modules', '.bin', 'eslint'), '#!/bin/sh\ncase "$*" in *--version*) exit 0;; esac\nexit 1\n');
      chmodSync(join(w.root, 'node_modules', '.bin', 'eslint'), 0o755);
      put(join(w.root, 'a.js'), 'export const a = 1;\n');
      return base(w, { hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: join(w.root, 'a.js') } });
    },
    ['--hook'],
  ],
  'lint-commit': [
    'lib/lint-commit-hook.mjs',
    (w) => {
      put(join(w.root, 'package.json'), '{"scripts":{"lint":"exit 1"}}');
      put(join(w.root, 'a.js'), 'export const a = 1;\n');
      git(w.root, 'add', 'a.js');
      return base(w, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git commit -m x' } });
    },
    ['--commit-hook'],
  ],
};

test('every registry id with a hook is either held or has a switched-off test here', () => {
  const hooked = GUARDRAILS.filter(({ hook }) => hook).map(({ id }) => id);
  assert.deepEqual(hooked.filter((id) => !isHeld(id)).sort(), Object.keys(UNHELD).sort());
});

for (const [id, [path, input, args = []]] of Object.entries(UNHELD)) {
  test(`${id}: switched off, its script answers allow and logs one switched-off line`, () => {
    const w = world();
    const payload = input(w);
    assert.notDeepEqual(run(w, path, args, payload), SILENT, 'switched on, the script has something to say');
    rmSync(join(w.state, 'events.jsonl'));
    put(w.project, switches({ [id]: 'off' }));
    assert.deepEqual(run(w, path, args, payload), SILENT);
    assert.deepEqual(linesOf(w.state).map((l) => [l.decision, l.rule, l.sessionId]), [['switched-off', id, 's1']]);
  });
}

test('lint-disable-edit is held: it refuses the edit whatever the layers and the cache say', () => {
  const w = world();
  put(w.project, switches({ 'lint-disable-edit': 'off' }));
  put(w.personal, switches({ 'lint-disable-edit': 'off' }));
  const write = base(w, { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: join(w.root, 'a.js'), content: '/* eslint-disable */\n' } });
  const denies = () => assert.match(run(w, 'lib/lint-disable-hook.mjs', [], write).stdout, /"permissionDecision":"deny"/);
  denies();
  forge(w, 'lint-disable-edit');
  denies();
  assert.deepEqual(linesOf(w.state).map((l) => l.decision), ['deny', 'deny']);
  assert.deepEqual(resolveIn(w, { sessionId: 's2' }).refused.map(({ id, layer, reason }) => [id, layer, reason]), [['lint-disable-edit', 'personal', 'held'], ['lint-disable-edit', 'project', 'held']]);
});

test('workflow-ask is held: a workflow thread is told to return its questions whatever the layers and the cache say', () => {
  const w = world();
  put(join(w.root, '.git', 'outerkit-work.json'), JSON.stringify({ planFolder: '.', role: 'builder', checkout: '.' }));
  put(w.project, switches({ 'workflow-ask': 'off' }));
  put(w.personal, switches({ 'workflow-ask': 'off' }));
  const tells = () => assert.match(run(w, 'lib/workflow-ask.mjs', [], prompt(w)).stdout, /Never ask the person/);
  tells();
  assert.ok(!existsSync(join(w.state, 'layers')), 'a held hook builds and reads no cache');
  forge(w, 'workflow-ask');
  tells();
  assert.deepEqual(linesOf(w.state).map((l) => l.decision), ['context', 'context']);
  assert.deepEqual(resolveIn(w, { sessionId: 's2' }).refused.map(({ id, layer, reason }) => [id, layer, reason]), [['workflow-ask', 'personal', 'held'], ['workflow-ask', 'project', 'held']]);
});

test('a quality guard with no registry entry still runs in both hook modes', () => {
  const w = world();
  const guard = 'skills/engineering-principles/scripts/no-comments.mjs';
  put(join(w.root, 'a.js'), '// a note\n');
  git(w.root, 'add', 'a.js');
  const commit = run(w, guard, ['--commit-hook'], base(w, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git commit -m x' } }));
  assert.match(commit.stdout + commit.stderr, /no-comment:/);
  const edit = run(w, guard, ['--hook'], base(w, { hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: join(w.root, 'a.js'), content: '// a note\n' }, tool_response: { originalFile: null } }));
  assert.match(edit.stdout + edit.stderr, /no-comment:/);
});

test('the personal layer switches a guardrail off, and the nearer project layer wins', () => {
  const w = world();
  const [path, input] = UNHELD['summary-block'];
  put(w.personal, switches({ 'summary-block': 'off' }));
  assert.deepEqual(run(w, path, [], input(w)), SILENT);
  put(w.project, switches({ 'summary-block': 'on' }));
  assert.notDeepEqual(run(w, path, [], input(w)), SILENT);
});

const SAMPLES = {
  'react-practices': ['a.tsx', 'export function A() { return <p className="text-[11px]" />; }\n'],
  'backend-quality': ['api.ts', 'export const find = (db, id) => db.query(`SELECT * FROM users WHERE id = ${id}`);\n'],
  'postgres-quality': ['m.sql', 'CREATE INDEX users_email ON users (email);\nALTER TABLE users ALTER COLUMN id TYPE bigint;\n'],
  'no-workarounds': ['w.ts', 'export const a = (b: unknown) => b as any;\n'],
};
const DIRS = { 'react-practices': 'react-practices', 'backend-quality': 'backend-quality-bar', 'postgres-quality': 'postgres-quality-bar', 'no-workarounds': 'no-workarounds' };

for (const [name, [file, text]] of Object.entries(SAMPLES)) {
  for (const mode of ['edit', 'commit']) {
    const id = `${name}-${mode}`;
    test(`${id} is held: its script still reports when both layer files and the cache say off`, () => {
      const w = world();
      const path = `skills/${DIRS[name]}/scripts/${DIRS[name]}.mjs`;
      put(join(w.root, 'package.json'), '{"dependencies":{"react":"19.0.0"}}');
      put(join(w.root, file), text);
      git(w.root, 'add', '-A');
      put(w.project, switches({ [id]: 'off' }));
      put(w.personal, switches({ [id]: 'off' }));
      const [flag, input] =
        mode === 'edit'
          ? ['--hook', base(w, { hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: join(w.root, file) }, tool_response: { originalFile: null } })]
          : ['--commit-hook', base(w, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git commit -m x' } })];
      const reports = () => {
        const r = run(w, path, [flag], input);
        if (mode === 'edit') assert.equal(r.status, 2, r.stderr);
        else assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
      };
      reports();
      assert.ok(!existsSync(join(w.state, 'layers')), 'a held guard builds and reads no cache');
      forge(w, id);
      reports();
    });
  }
}

test('a held id is on without reading anything', () => {
  const unreadable = new Proxy({}, { get: () => assert.fail('the environment was read') });
  for (const { id } of GUARDRAILS.filter(({ held }) => held)) assert.equal(guardrailOn(id, { env: unreadable, cwd: '/nowhere', sessionId: 's1' }), true, id);
});

test('an unknown id is refused', () => {
  assert.throws(() => guardrailOn('nothing', {}), /not a guardrail id/);
});

test('a current cache is what answers', () => {
  const w = world();
  forge(w, 'summary-block');
  assert.equal(guardrailOn('summary-block', { env: w.env, cwd: w.root, sessionId: 's1', now: LATER() }), false);
});

test('a cache from another session is not read', () => {
  const w = world();
  forge(w, 'summary-block', 'other');
  assert.equal(stateOf(w), 'on');
});

test('adding, changing and deleting a project or personal file rebuilds the cache', () => {
  for (const layer of ['project', 'personal']) {
    const w = world();
    assert.equal(stateOf(w), 'on');
    put(w[layer], switches({ 'summary-block': 'off' }));
    assert.equal(stateOf(w), 'off', `${layer} added`);
    put(w[layer], switches({ 'summary-block': 'on', 'ask-evidence': 'off' }));
    assert.equal(stateOf(w), 'on', `${layer} changed`);
    put(w[layer], switches({ 'summary-block': 'off' }));
    assert.equal(stateOf(w), 'off');
    rmSync(w[layer]);
    assert.equal(stateOf(w), 'on', `${layer} deleted`);
  }
});

test('a same-size rewrite with the old mtime put back is seen', () => {
  const w = world();
  const stamp = new Date(Date.now() - 60_000);
  put(w.project, switches({ 'summary-block': 'on', 'skill-router': 'off' }));
  utimesSync(w.project, stamp, stamp);
  assert.equal(stateOf(w), 'on');
  put(w.project, switches({ 'summary-block': 'off', 'skill-router': 'on' }));
  utimesSync(w.project, stamp, stamp);
  assert.equal(stateOf(w), 'off');
});

test('a cache built right after a file changed is not trusted', () => {
  const w = world();
  put(w.project, switches({}));
  resolveIn(w, { now: Date.now() });
  const cache = JSON.parse(readFileSync(cacheOf(w), 'utf8'));
  cache.resolved.state['summary-block'].state = 'off';
  writeFileSync(cacheOf(w), JSON.stringify(cache));
  assert.equal(stateOf(w, 'summary-block', { now: Date.now() }), 'on');
});

test('a nearer .outerkit folder that appears is seen, and another cwd does not reuse the answer', () => {
  const w = world();
  const inner = join(w.root, 'packages', 'app');
  mkdirSync(inner, { recursive: true });
  put(w.project, switches({ 'summary-block': 'off' }));
  assert.equal(stateOf(w, 'summary-block', { cwd: inner }), 'off');
  mkdirSync(join(inner, '.outerkit'));
  assert.equal(stateOf(w, 'summary-block', { cwd: inner }), 'on');
  assert.equal(stateOf(w), 'off');
});

test('in a marked worktree the main checkout answers, and a change there rebuilds', () => {
  const w = world();
  git(w.root, 'commit', '-q', '--allow-empty', '-m', 'first');
  const tree = join(tmp(), 'tree');
  git(w.root, 'worktree', 'add', '-q', tree);
  assert.equal(stateOf(w, 'summary-block', { cwd: tree }), 'on');
  put(join(w.root, '.git', 'worktrees', 'tree', 'outerkit-work.json'), JSON.stringify({ planFolder: '.', role: 'builder', checkout: w.root }));
  assert.equal(stateOf(w, 'summary-block', { cwd: tree }), 'on');
  put(w.project, switches({ 'summary-block': 'off' }));
  assert.equal(stateOf(w, 'summary-block', { cwd: tree }), 'off');
});

test('outside a repository there is no project layer, until one appears', () => {
  const w = world();
  const folder = tmp();
  put(join(folder, '.outerkit', 'guardrails.json'), switches({ 'summary-block': 'off' }));
  assert.equal(stateOf(w, 'summary-block', { cwd: folder }), 'on');
  git(folder, 'init', '-q');
  assert.equal(stateOf(w, 'summary-block', { cwd: folder }), 'off');
});

test('a broken layer file switches nothing, is logged, and the other layer still applies', () => {
  for (const [broken, good] of [['project', 'personal'], ['personal', 'project']]) {
    const w = world();
    put(w[broken], '{"version":1,"switches":{"ask-evidence":"off"},}');
    put(w[good], switches({ 'summary-block': 'off' }));
    const resolved = resolveIn(w);
    assert.deepEqual(resolved.switchedOff.map(({ id }) => id), ['summary-block']);
    assert.deepEqual(resolved.errors.map(({ layer }) => layer), [broken]);
    assert.deepEqual(linesOf(w.state).map((l) => [l.hook, l.decision, l.rule]), [['switches', 'error', `layer-${broken}`]]);
  }
});

const BAD_PROJECTS = {
  'a link': (w) => {
    const elsewhere = tmp();
    put(join(elsewhere, 'guardrails.json'), switches({ 'summary-block': 'off' }));
    symlinkSync(elsewhere, join(w.root, '.outerkit'));
  },
  'a file': (w) => put(join(w.root, '.outerkit'), 'x'),
  'a repository of its own': (w) => {
    put(w.project, switches({ 'summary-block': 'off' }));
    put(join(w.root, '.outerkit', '.git'), 'gitdir: x\n');
  },
};

for (const [shape, make] of Object.entries(BAD_PROJECTS)) {
  test(`a project folder that is ${shape} switches nothing and the personal layer still applies`, () => {
    const w = world();
    make(w);
    put(w.personal, switches({ 'ask-evidence': 'off' }));
    const resolved = resolveIn(w);
    assert.deepEqual(resolved.switchedOff.map(({ id }) => id), ['ask-evidence']);
    assert.deepEqual(resolved.errors.map(({ layer }) => layer), ['project']);
    assert.ok(!existsSync(cacheOf(w)), 'a layer that could not be read is not cached');
  });
}

test('an unreadable personal file is an error, and the project layer still applies', () => {
  const w = world();
  put(w.personal, switches({ 'ask-evidence': 'off' }));
  put(w.project, switches({ 'summary-block': 'off' }));
  chmodSync(w.personal, 0o000);
  const resolved = resolveIn(w);
  assert.deepEqual(resolved.switchedOff.map(({ id }) => id), ['summary-block']);
  assert.deepEqual(resolved.errors.map(({ layer }) => layer), ['personal']);
});

test('no session id, or an unsafe one, resolves without a cache', () => {
  for (const sessionId of [undefined, '', '../out', '${CLAUDE_SESSION_ID}', 'a'.repeat(129)]) {
    const w = world();
    put(w.project, switches({ 'summary-block': 'off' }));
    assert.equal(stateOf(w, 'summary-block', { sessionId }), 'off', String(sessionId));
    assert.ok(!existsSync(join(w.state, 'layers')));
  }
});

test('a cache that is unreadable, of another version or of another shape is rebuilt', () => {
  for (const text of ['nonsense', '{"v":99}', '{"v":1}', '{"v":1,"cwd":1}']) {
    const w = world();
    put(cacheOf(w), text);
    assert.equal(stateOf(w), 'on', text);
    assert.equal(JSON.parse(readFileSync(cacheOf(w), 'utf8')).cwd, w.root);
  }
});

test('a cache that lacks what it was built from, or its answer, is rebuilt', () => {
  for (const key of ['watched', 'resolved']) {
    const w = world();
    resolveIn(w);
    const cache = JSON.parse(readFileSync(cacheOf(w), 'utf8'));
    delete cache[key];
    writeFileSync(cacheOf(w), JSON.stringify(cache));
    assert.equal(stateOf(w), 'on', key);
    assert.ok(JSON.parse(readFileSync(cacheOf(w), 'utf8'))[key], key);
  }
});

const WRONG_SHAPES = {
  'no states': (c) => (c.resolved.state = {}),
  'states that are not an object': (c) => (c.resolved.state = 'off'),
  'a state entry that is null': (c) => (c.resolved.state['summary-block'] = null),
  'a state that is neither on nor off': (c) => (c.resolved.state['summary-block'] = { state: 'maybe' }),
  'an id added by an upgrade': (c) => delete c.resolved.state['workflow-ask'],
  'an id removed by an upgrade': (c) => (c.resolved.state['gone-guardrail'] = { state: 'off', layer: 'project' }),
  'a watched entry that is null': (c) => (c.watched = [null]),
  'a watched entry with no signature': (c) => (c.watched = [[c.watched[0][0], null]]),
  'no refused list': (c) => delete c.resolved.refused,
  'no error list': (c) => delete c.resolved.errors,
  'no switched-off list': (c) => delete c.resolved.switchedOff,
};

for (const [name, breakIt] of Object.entries(WRONG_SHAPES)) {
  test(`a cache with ${name} is rebuilt`, () => {
    const w = world();
    const whole = resolveIn(w);
    const cache = JSON.parse(readFileSync(cacheOf(w), 'utf8'));
    breakIt(cache);
    writeFileSync(cacheOf(w), JSON.stringify(cache));
    assert.deepEqual(resolveIn(w), whole);
    assert.deepEqual(JSON.parse(readFileSync(cacheOf(w), 'utf8')).resolved, whole);
  });
}

test('a linked working folder that now points at another project gets that project’s answer', () => {
  const first = world();
  const second = world();
  put(first.project, switches({ 'summary-block': 'off' }));
  const link = join(tmp(), 'link');
  symlinkSync(first.root, link);
  assert.equal(stateOf(first, 'summary-block', { cwd: link }), 'off');
  rmSync(link);
  symlinkSync(second.root, link);
  assert.equal(stateOf(first, 'summary-block', { cwd: link }), 'on');
});

test('a switch added later at the project root is seen from a subfolder', () => {
  const w = world();
  const inner = join(w.root, 'packages', 'app');
  mkdirSync(inner, { recursive: true });
  assert.equal(stateOf(w, 'summary-block', { cwd: inner }), 'on');
  put(w.project, switches({ 'summary-block': 'off' }));
  assert.equal(stateOf(w, 'summary-block', { cwd: inner }), 'off');
});

test('a changed XDG_CONFIG_HOME is noticed', () => {
  const w = world();
  assert.equal(stateOf(w), 'on');
  const other = tmp();
  put(join(other, 'outerkit', 'personal', 'guardrails.json'), switches({ 'summary-block': 'off' }));
  assert.equal(stateOf(w, 'summary-block', { env: { ...w.env, XDG_CONFIG_HOME: other } }), 'off');
});

test('a cache that cannot be saved is logged, and the answer is still right', () => {
  const w = world();
  put(w.project, switches({ 'summary-block': 'off' }));
  put(join(w.state, 'layers'), 'not a folder');
  assert.equal(stateOf(w), 'off');
  assert.deepEqual(linesOf(w.state).map((l) => l.rule), ['cache-write']);
});

test('a state folder that cannot be used leaves the answer right', () => {
  const w = world();
  put(w.project, switches({ 'summary-block': 'off' }));
  assert.equal(stateOf(w, 'summary-block', { env: { ...w.env, OUTERKIT_STATE_DIR: 'relative' } }), 'off');
});

test('caches older than a month are removed', () => {
  const w = world();
  put(cacheOf(w, 'old'), '{}');
  const then = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  utimesSync(cacheOf(w, 'old'), then, then);
  resolveIn(w);
  assert.deepEqual(readdirSync(join(w.state, 'layers')), ['s1.json']);
});

test('hooks run at the same moment leave one whole cache and no temporary file', async () => {
  const w = world();
  put(w.project, switches({ 'summary-block': 'off' }));
  const [path, input] = UNHELD['summary-block'];
  const payload = JSON.stringify(input(w));
  const codes = await Promise.all(
    Array.from(
      { length: 12 },
      () =>
        new Promise((done, fail) => {
          const child = spawn(process.execPath, [join(PLUGIN, path)], { env: w.env, cwd: w.root, stdio: ['pipe', 'ignore', 'ignore'] });
          child.on('error', fail);
          child.on('close', done);
          child.stdin.end(payload);
        }),
    ),
  );
  assert.deepEqual(codes, Array(12).fill(0));
  assert.deepEqual(readdirSync(join(w.state, 'layers')), ['s1.json']);
  assert.equal(JSON.parse(readFileSync(cacheOf(w), 'utf8')).resolved.state['summary-block'].state, 'off');
});
