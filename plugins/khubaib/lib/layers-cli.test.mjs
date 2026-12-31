import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { GUARDRAILS } from './guardrail-registry.mjs';
import './test-temp.mjs';

const SCRIPT = fileURLToPath(new URL('./layers-cli.mjs', import.meta.url));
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
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: '', OUTERKIT_STATE_DIR: join(home, 'state'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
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
