import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GUARDRAILS } from './guardrail-registry.mjs';
import './test-temp.mjs';

const SCRIPT = fileURLToPath(new URL('./layers-cli.mjs', import.meta.url));
const LINE = fileURLToPath(new URL('./layer-line.mjs', import.meta.url));
const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'd-')));
const switches = (map) => JSON.stringify({ version: 1, switches: map });
const lock = (skills = []) => JSON.stringify({ version: 1, outerkit: '9.9.9', baseline: '9.9.9', skills, plugins: [], mcpServers: [], declined: [] });

function put(file, text = 'x') {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function world() {
  const home = tmp();
  const root = join(home, 'work');
  mkdirSync(root);
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: '', OUTERKIT_STATE_DIR: join(home, 'state'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', CLAUDE_CODE_ENTRYPOINT: 'cli', OUTERKIT_UNATTENDED: undefined };
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: root, env }).status, 0);
  const project = (name) => join(root, '.outerkit', name);
  const personal = (name) => join(home, '.config', 'outerkit', 'personal', name);
  return { home, root, env, project, personal };
}

const run = (w, args = [], cwd = w.root) => spawnSync(process.execPath, [SCRIPT, 'show', ...args], { encoding: 'utf8', env: w.env, cwd });

function facts(w) {
  const r = run(w, ['--json']);
  assert.equal(r.stderr, '');
  return { status: r.status, ...JSON.parse(r.stdout) };
}

const byId = (list, id) => list.find((entry) => (entry.id ?? entry.name) === id);

function threeLayers() {
  const w = world();
  put(w.personal('guardrails.json'), switches({ 'skill-router': 'off', 'summary-block': 'off' }));
  put(w.project('guardrails.json'), switches({ 'summary-block': 'on', 'safety-guard': 'off' }));
  put(w.project('skills.json'), switches({ 'khubaib:web-security': 'off', 'own:tool': 'off' }));
  put(w.project('outerkit.lock'), lock([{ id: 'own:tool', source: 'here', version: '1' }]));
  put(w.personal('rules/style.md'));
  put(w.project('rules/style.md'));
  put(w.personal('rules/mine.md'));
  return w;
}

test('each switch, skill and rule names the layer it comes from', () => {
  const w = threeLayers();
  const got = facts(w);
  assert.equal(got.status, 0);
  assert.equal(got.guardrails.length, GUARDRAILS.length);
  assert.deepEqual(byId(got.guardrails, 'skill-router'), { id: 'skill-router', state: 'off', layer: 'personal', held: false, file: '~/.config/outerkit/personal/guardrails.json' });
  assert.deepEqual(byId(got.guardrails, 'summary-block'), { id: 'summary-block', state: 'on', layer: 'project', held: false, file: '~/work/.outerkit/guardrails.json' });
  assert.deepEqual(byId(got.guardrails, 'safety-guard'), { id: 'safety-guard', state: 'on', layer: 'baseline', held: true });
  assert.deepEqual(byId(got.skills, 'khubaib:web-security'), { id: 'khubaib:web-security', state: 'off', layer: 'project', always: false, file: '~/work/.outerkit/skills.json' });
  assert.equal(byId(got.skills, 'own:tool').state, 'off');
  assert.equal(byId(got.skills, 'superpowers:test-driven-development').always, true);
  assert.deepEqual(got.rules, [{ name: 'mine.md', layer: 'personal' }, { name: 'style.md', layer: 'project' }]);
  assert.deepEqual(got.refused, ['project layer: switch refused: safety-guard is held (.outerkit/guardrails.json)']);
  assert.deepEqual(got.invalid, []);
  assert.deepEqual(got.versions.lock, { outerkit: '9.9.9', baseline: '9.9.9' });
  assert.match(got.versions.outerkit, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(got.layers.map(({ layer, exists }) => [layer, exists]), [['baseline', true], ['personal', true], ['project', true]]);
});

test('the text says the same as --json, and shows the home folder as ~', () => {
  const w = threeLayers();
  const r = run(w);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^ {2}skill-router +off +personal +~\/\.config\/outerkit\/personal\/guardrails\.json$/m);
  assert.match(r.stdout, /^ {2}safety-guard +on +baseline +held$/m);
  assert.match(r.stdout, /^ {2}style\.md +project$/m);
  assert.match(r.stdout, /^ {2}project layer: switch refused: safety-guard is held/m);
  assert.ok(!r.stdout.includes(w.home), r.stdout);
});

test('with no layers it shows the baseline and what is missing', () => {
  const w = world();
  const got = facts(w);
  assert.equal(got.status, 0);
  assert.equal(got.versions.lock, null);
  assert.deepEqual(got.layers.map(({ exists }) => exists), [true, false, false]);
  assert.ok(got.guardrails.every(({ state, layer }) => state === 'on' && layer === 'baseline'));
});

test('outside a repository there is no project layer', () => {
  const w = world();
  const r = run(w, [], w.home);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^ {2}project +no project layer/m);
});

const BROKEN = [
  ['project guardrails.json that is not JSON', (w) => put(w.project('guardrails.json'), '{"token": s3cretvalue'), /project layer: layer file invalid: \.outerkit\/guardrails\.json: not JSON/],
  ['an unknown guardrail id', (w) => put(w.project('guardrails.json'), switches({ nope: 'off' })), /"nope" is not a guardrail/],
  ['a personal skills.json that is a folder', (w) => mkdirSync(w.personal('skills.json'), { recursive: true }), /personal layer: layer file invalid: skills\.json: cannot be read EISDIR/],
  ['a project rule that is not a rule', (w) => put(w.project('rules/a.txt')), /project layer: layer file invalid: .*not a \.md rule file/],
  ['a damaged lock', (w) => put(w.project('outerkit.lock'), '{}'), /project layer: layer file invalid: \.outerkit\/outerkit\.lock/],
  ['an .outerkit that is a file', (w) => put(join(w.root, '.outerkit')), /project layer: layer file invalid: .*must be a folder/],
  ...(process.getuid() === 0 ? [] : [['an unreadable personal guardrails.json', (w) => { put(w.personal('guardrails.json')); chmodSync(w.personal('guardrails.json'), 0o000); }, /personal layer: layer file invalid: guardrails\.json: cannot be read/]]),
];

for (const [name, make, expected] of BROKEN) {
  test(`show names ${name} and exits 1, printing no value from it`, () => {
    const w = world();
    make(w);
    const r = run(w);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, expected);
    assert.match(r.stdout, /leaves an invalid file out, as the hooks do/);
    assert.doesNotMatch(r.stdout + r.stderr, /s3cretvalue/);
  });
}

function session(w, id) {
  const input = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd: w.root });
  const r = spawnSync(process.execPath, [LINE, '--tool', 'claude'], { input, encoding: 'utf8', env: w.env, cwd: w.root });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout === '' ? '' : JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
}

function withClaude(w, script) {
  const bin = tmp();
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho called >>"${join(bin, 'calls')}"\n${script}\n`, { mode: 0o755 });
  w.env.PATH = `${bin}:${w.env.PATH}`;
  return () => (existsSync(join(bin, 'calls')) ? readFileSync(join(bin, 'calls'), 'utf8').split('\n').length - 1 : 0);
}

function withPlugin(w) {
  const dir = tmp();
  put(join(dir, 'skills', 'extra', 'SKILL.md'));
  return withClaude(w, `echo '${JSON.stringify([{ id: 'some@market', enabled: true, installPath: dir, version: '1' }])}'`);
}

const AGREE = [
  ['a locked skill', 'own:tool', (w) => put(w.project('outerkit.lock'), lock([{ id: 'own:tool', source: 'here', version: '1' }]))],
  ['a skill of the personal folder', 'mine', (w) => put(w.personal('skills/mine/SKILL.md'))],
  ['a plugin skill outside the inventory', 'some:extra', withPlugin],
];

for (const [name, id, make] of AGREE) {
  test(`show and the session note both accept a switch naming ${name}`, () => {
    const w = world();
    make(w);
    put(w.project('skills.json'), switches({ [id]: 'off' }));
    const got = facts(w);
    assert.deepEqual(got.invalid, []);
    assert.equal(byId(got.skills, id).state, 'off');
    assert.doesNotMatch(session(w, 's1'), /invalid|not a skill/);
  });
}

test('both call a skill nobody has invalid', () => {
  const w = world();
  withPlugin(w);
  put(w.project('skills.json'), switches({ 'some:nothing': 'off' }));
  assert.match(facts(w).invalid.join(), /"some:nothing" is not a skill/);
  assert.match(session(w, 's1'), /"some:nothing" is not a skill/);
});

test('claude is asked for plugins only when a switch names a skill not otherwise known', () => {
  const w = world();
  const calls = withPlugin(w);
  put(w.project('skills.json'), switches({ 'khubaib:web-security': 'off' }));
  run(w);
  session(w, 's1');
  assert.equal(calls(), 0);
});

test('when plugins cannot be listed, show and the note both say so', () => {
  const w = world();
  withClaude(w, 'exit 3');
  put(w.project('skills.json'), switches({ 'some:extra': 'off' }));
  const r = run(w);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /installed plugins could not be listed/);
  assert.match(session(w, 's1'), /installed plugins could not be listed/);
});

test('show lists the control files changed since the last session and leaves the note to the next one', () => {
  const w = world();
  put(w.project('config.json'), '{}');
  session(w, 's1');
  put(w.project('guardrails.json'), switches({}));
  const snapshot = () => readdirSync(w.home, { recursive: true }).sort().map((name) => [name, statSync(join(w.home, name)).mtimeMs]);
  const before = snapshot();
  assert.deepEqual(facts(w).changed, { record: 'read', changes: [{ name: '.outerkit/guardrails.json', layer: 'project', change: 'added' }] });
  assert.match(run(w).stdout, /^ {2}added +\.outerkit\/guardrails\.json +project$/m);
  assert.deepEqual(snapshot(), before);
  assert.match(session(w, 's2'), /control file added: \.outerkit\/guardrails\.json/);
});

test('show leaves a damaged record for the session to set aside', () => {
  const w = world();
  session(w, 's1');
  const folder = join(w.env.OUTERKIT_STATE_DIR, 'layers', 'digests');
  const [name] = readdirSync(folder);
  writeFileSync(join(folder, name), 'broken');
  assert.equal(facts(w).changed.record, 'damaged');
  assert.equal(readFileSync(join(folder, name), 'utf8'), 'broken');
  assert.match(session(w, 's2'), /damaged and set aside/);
});

test('show writes nothing', () => {
  const w = threeLayers();
  const list = () => readdirSync(w.home, { recursive: true }).sort();
  const before = list();
  run(w);
  run(w, ['--check']);
  assert.deepEqual(list(), before);
  assert.ok(!existsSync(w.env.OUTERKIT_STATE_DIR));
});

test('--check passes a clean project and ignores the personal layer', () => {
  const w = world();
  put(w.personal('guardrails.json'), 'broken');
  put(w.project('guardrails.json'), switches({ 'summary-block': 'off' }));
  const r = run(w, ['--check']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /ok/);
});

const FAILING = [
  ['a held switch', (w) => put(w.project('guardrails.json'), switches({ 'safety-guard': 'off' })), /safety-guard is held/],
  ['an unknown guardrail id', (w) => put(w.project('guardrails.json'), switches({ nope: 'on' })), /"nope" is not a guardrail/],
  ['a skill that is neither known nor locked', (w) => put(w.project('skills.json'), switches({ 'own:tool': 'off' })), /"own:tool" is not a skill/],
  ['a bad rule file', (w) => put(w.project('rules/a.txt')), /not a \.md rule file/],
  ['a damaged lock', (w) => put(w.project('outerkit.lock'), 'x'), /\.outerkit\/outerkit\.lock: not JSON/],
  ["a package's held switch", (w) => put(join(w.root, 'web', '.outerkit', 'guardrails.json'), switches({ 'safety-guard': 'off' })), /^web: project layer: switch refused: safety-guard/m],
  ['a linked .outerkit', (w) => { mkdirSync(join(w.root, 'web')); symlinkSync(w.home, join(w.root, 'web', '.outerkit')); }, /^web: .*must be a folder/m],
];

for (const [name, make, expected] of FAILING) {
  test(`--check fails on ${name}`, () => {
    const w = world();
    make(w);
    const r = run(w, ['--check']);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, expected);
    assert.ok(!r.stdout.includes(w.home), r.stdout);
  });
}

const git = (w, cwd, ...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd, env: w.env }).status, 0, args.join(' '));

test('--check fails on an .outerkit that is a repository of its own, as show does', () => {
  const w = world();
  put(w.project('guardrails.json'), switches({}));
  git(w, join(w.root, '.outerkit'), 'init', '-q');
  put(join(w.root, 'web', '.outerkit', 'guardrails.json'), switches({}));
  git(w, join(w.root, 'web', '.outerkit'), 'init', '-q');
  assert.match(run(w, ['--check']).stdout, /^web: .*is a repository of its own/m);
  for (const args of [['--check'], []]) {
    const r = run(w, args);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /is a repository of its own/);
  }
});

test("--check reads the root lock for a package's switches, as show and the note do", () => {
  const w = world();
  const skills = join(w.root, 'web', '.outerkit', 'skills.json');
  put(skills, switches({ 'own:tool': 'off' }));
  put(w.project('outerkit.lock'), lock([{ id: 'own:tool', source: 'here', version: '1' }]));
  assert.equal(run(w, ['--check']).status, 0, run(w, ['--check']).stdout);
  put(w.project('outerkit.lock'), lock());
  put(join(w.root, 'web', '.outerkit', 'outerkit.lock'), lock([{ id: 'own:tool', source: 'here', version: '1' }]));
  const r = run(w, ['--check']);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /^web: .*"own:tool" is not a skill/m);
});

test('--check in a marked worktree judges the worktree and stops at its top', () => {
  const w = world();
  git(w, w.root, 'commit', '-q', '--allow-empty', '-m', 'start');
  const tree = join(w.home, 'outer', 'tree');
  git(w, w.root, 'worktree', 'add', '-q', tree);
  put(join(w.root, '.git', 'worktrees', 'tree', 'outerkit-work.json'), JSON.stringify({ planFolder: '.', role: 'builder', checkout: w.root }));
  const held = switches({ 'safety-guard': 'off' });
  put(w.project('guardrails.json'), held);
  put(join(w.home, 'outer', '.outerkit', 'guardrails.json'), held);
  const clean = run(w, ['--check'], tree);
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  put(join(tree, '.outerkit', 'guardrails.json'), held);
  const r = run(w, ['--check'], tree);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /1 problem/);
});

test('show cleans control characters out of the paths and rule names it prints', () => {
  const w = world();
  const odd = join(w.home, 'od\u0007d');
  mkdirSync(odd);
  git(w, odd, 'init', '-q');
  put(join(odd, '.outerkit', 'guardrails.json'), switches({ 'summary-block': 'off' }));
  put(join(odd, '.outerkit', 'skills.json'), switches({ 'khubaib:web-security': 'off' }));
  put(join(odd, '.outerkit', 'rules', 'a\u001b.md'));
  const r = run(w, ['--json'], odd);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /\\u00(07|1b)/);
  const got = JSON.parse(r.stdout);
  assert.equal(byId(got.guardrails, 'summary-block').file, '~/od?d/.outerkit/guardrails.json');
  assert.deepEqual(got.rules, [{ name: 'a?.md', layer: 'project' }]);
});

test('rules names a bad personal rule file and passes a good one', () => {
  const w = world();
  const rules = () => spawnSync(process.execPath, [SCRIPT, 'rules'], { encoding: 'utf8', env: w.env, cwd: w.home });
  put(w.personal('rules/good.md'));
  assert.deepEqual([rules().status, rules().stdout], [0, '']);
  put(w.personal('rules/bad.txt'));
  const r = rules();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /personal layer: layer file invalid: .*not a \.md rule file/);
});

test('a claude that ignores SIGTERM does not hold the note past its time limit', () => {
  const w = world();
  withClaude(w, "trap '' TERM\nexec sleep 25");
  put(w.project('skills.json'), switches({ 'some:extra': 'off' }));
  const from = Date.now();
  assert.match(session(w, 's1'), /installed plugins could not be listed/);
  assert.ok(Date.now() - from < 10_000, `${Date.now() - from} ms`);
});

test('--check outside a repository fails, since nothing was checked', () => {
  const w = world();
  const r = run(w, ['--check'], w.home);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not a git repository/);
});

test('an unknown option is refused', () => {
  const w = world();
  for (const args of [['--jsn'], ['--check', '--json']]) {
    const r = run(w, args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /usage: setup show \[--json\|--check\]/);
  }
});
