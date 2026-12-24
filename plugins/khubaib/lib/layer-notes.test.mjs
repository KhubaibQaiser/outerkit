import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { controlChanges, controlDigests, diffDigests, layerNotes, logLayers } from './layer-notes.mjs';
import { GUARDRAILS } from './guardrail-registry.mjs';
import { resolveSwitches } from './layers.mjs';
import { parseLock } from './project-lock.mjs';
import { loadRules } from './rules-loader.mjs';
import { repoKey } from './state.mjs';
import { versions } from './versions.mjs';
import './test-temp.mjs';

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'notes-')));
const put = (file, text = 'x') => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
};
const repo = () => {
  const root = tmp();
  git(root, 'init', '-q');
  return root;
};
const switches = (entries) => JSON.stringify({ version: 1, switches: entries });
const GUARDS = GUARDRAILS.map(({ id }) => id);

const resolve = ({ project, personal, skillFiles = {} } = {}) => ({
  guardrails: resolveSwitches({
    kind: 'guardrails',
    registryIds: GUARDS,
    files: {
      ...(personal !== undefined && { personal: { text: personal, file: '/home/someone/.config/outerkit/personal/guardrails.json' } }),
      ...(project !== undefined && { project: { text: project, file: '/work/app/.outerkit/guardrails.json' } }),
    },
  }),
  skills: resolveSwitches({ kind: 'skills', registryIds: ['tdd', 'other'], alwaysIds: ['tdd'], files: skillFiles }),
});
const quiet = { rules: { rules: [], conflicts: [], errors: [] }, digests: { record: 'read', changes: [] }, versions: { installed: '1.0.0' } };
const notes = (over) => layerNotes({ resolved: resolve(), ...quiet, ...over });
const logged = (over) => {
  const dir = tmp();
  logLayers({ resolved: resolve(), ...quiet, ...over }, { env: { OUTERKIT_STATE_DIR: dir }, sessionId: 's1' });
  const file = join(dir, 'events.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
};
const brief = (lines) => lines.map(({ decision, rule, layer }) => [decision, rule, layer]);

test('nothing switched, nothing changed: no note and no log line', () => {
  assert.deepEqual(notes(), []);
  assert.deepEqual(logged(), []);
});

test('two guardrails off give two notes naming their layers, and one switch-off line each', () => {
  const resolved = resolve({ personal: switches({ 'summary-block': 'off' }), project: switches({ 'ask-via-tool': 'off' }) });
  assert.deepEqual(notes({ resolved }).sort(), ['guardrail ask-via-tool is off (project layer)', 'guardrail summary-block is off (personal layer)']);
  assert.deepEqual(brief(logged({ resolved })).sort(), [['switch-off', 'ask-via-tool', 'project'], ['switch-off', 'summary-block', 'personal']]);
  const [line] = logged({ resolved });
  assert.equal(line.sessionId, 's1');
  assert.equal(line.hook, 'layers');
  assert.match(line.ts, /^\d{4}-\d\d-\d\dT/);
});

test('a refused held switch gives a note and a switch-refused line', () => {
  const resolved = resolve({ project: switches({ 'safety-guard': 'off' }) });
  assert.deepEqual(notes({ resolved }), ['switch refused: safety-guard is held (.outerkit/guardrails.json)']);
  assert.deepEqual(brief(logged({ resolved })), [['switch-refused', 'safety-guard', 'project']]);
});

test('an invalid layer file gives a note and a layer-invalid line, without its contents or an outside path', () => {
  const resolved = resolve({ personal: 'PRIVATE-CONTENT {', project: JSON.stringify({ version: 1, switches: {}, 'PRIVATE KEY here': 1 }) });
  assert.deepEqual(notes({ resolved }), ['layer file invalid: guardrails.json: not JSON', 'layer file invalid: .outerkit/guardrails.json: unknown key "…"']);
  assert.deepEqual(brief(logged({ resolved })), [['layer-invalid', undefined, 'personal'], ['layer-invalid', undefined, 'project']]);
});

test('a value in an invalid file is not repeated, and an unknown id is named', () => {
  const value = resolve({ project: switches({ 'summary-block': 'private-value' }) });
  assert.deepEqual(notes({ resolved: value }), ['layer file invalid: .outerkit/guardrails.json: "summary-block" must be "on" or "off", got "…"']);
  const unknown = resolve({ project: switches({ 'no-such-rail': 'off' }) });
  assert.deepEqual(notes({ resolved: unknown }), ['layer file invalid: .outerkit/guardrails.json: "no-such-rail" is not a guardrail of this outerkit version']);
});

test('a fault message that holds a path or file text is cut at it', () => {
  const resolved = resolve();
  resolved.guardrails.errors.push(
    { layer: 'project', file: '/work/my app', message: 'git rev-parse --show-toplevel failed in /work/my app with exit code 128' },
    { layer: 'project', file: '/work/app/.outerkit/guardrails.json', message: 'project layer file /work/app/.outerkit/guardrails.json: a link that points outside .outerkit/, to /work/elsewhere/x' },
    { layer: 'personal', file: '/h/.config/outerkit/personal/guardrails.json', message: "personal layer file /h/.config/outerkit/personal/guardrails.json: cannot be read: EACCES: permission denied, open '/h/.config/outerkit/personal/guardrails.json'" },
  );
  assert.deepEqual(notes({ resolved }), [
    'layer file invalid: the project layer: git rev-parse --show-toplevel failed in …',
    'layer file invalid: .outerkit/guardrails.json: a link that points outside .outerkit/',
    'layer file invalid: guardrails.json: cannot be read EACCES',
  ]);
});

test('a skill marked always that is off gives a note; another skill off gives none', () => {
  const resolved = resolve({ skillFiles: { project: { text: switches({ tdd: 'off', other: 'off' }), file: '/w/.outerkit/skills.json' } } });
  assert.deepEqual(notes({ resolved }), ['skill tdd is off (project layer)']);
  assert.deepEqual(logged({ resolved }), []);
});

test('rule conflicts and bad rule files give notes and lines', () => {
  const base = tmp();
  const personal = tmp();
  const project = tmp();
  put(join(base, 'rules', 'style.md'));
  put(join(personal, 'rules', 'style.md'));
  put(join(project, '.outerkit', 'rules', 'notes.txt'));
  const rules = loadRules({ baselineDir: base, personalDir: personal, project: { files: [join(project, '.outerkit', 'rules', 'notes.txt')] } });
  assert.deepEqual(notes({ rules }), ['layer file invalid: .outerkit/rules/notes.txt: not a .md rule file', 'rule style.md from personal replaces baseline']);
  assert.deepEqual(brief(logged({ rules })), [['layer-invalid', undefined, 'project'], ['layer-conflict', 'style.md', 'personal']]);
});

test('a lock with another baseline version gives the baseline note, a matching one none', () => {
  const lock = (version) => parseLock(JSON.stringify({ version: 1, outerkit: version, baseline: version, skills: [], plugins: [], mcpServers: [], declined: [] }), 'outerkit.lock');
  const installed = versions().baseline;
  assert.deepEqual(notes({ versions: { installed, locked: lock('999.0.0').baseline } }), [`baseline ${installed} differs from the project lock (999.0.0)`]);
  assert.deepEqual(notes({ versions: { installed, locked: lock(installed).baseline } }), []);
});

test('each kind of control file change has its note and a control-changed line', () => {
  const digests = {
    record: 'read',
    changes: [
      { name: 'guardrails.json', layer: 'personal', change: 'changed' },
      { name: '.outerkit/rules/a.md', layer: 'project', change: 'added' },
      { name: 'lessons.md', layer: 'personal', change: 'removed' },
    ],
  };
  assert.deepEqual(notes({ digests }), ['control file changed: guardrails.json (personal)', 'control file added: .outerkit/rules/a.md (project)', 'control file removed: lessons.md (personal)']);
  assert.deepEqual(brief(logged({ digests })), [['control-changed', 'changed', 'personal'], ['control-changed', 'added', 'project'], ['control-changed', 'removed', 'personal']]);
});

test('no record and a damaged record each give a note, and the damaged one an error line', () => {
  assert.deepEqual(notes({ digests: { record: 'none', changes: [] } }), ['no earlier record of the control files: changes are not shown this time']);
  assert.deepEqual(notes({ digests: { record: 'damaged', changes: [] } }), ['the record of the control files was damaged and set aside: changes are not shown this time']);
  assert.deepEqual(logged({ digests: { record: 'none', changes: [] } }), []);
  assert.deepEqual(brief(logged({ digests: { record: 'damaged', changes: [] } })), [['error', 'digest-record', undefined]]);
});

test('a name with a line break or hidden characters cannot break the line', () => {
  const name = 'rules/a\nb\u2028c\u202e.md';
  const digests = { record: 'read', changes: [{ name, layer: 'project', change: 'added' }] };
  assert.deepEqual(notes({ digests }), ['control file added: rules/a\\u{a}b\\u{2028}c\\u{202e}.md (project)']);
  const long = notes({ digests: { record: 'read', changes: [{ name: 'x'.repeat(500), layer: 'project', change: 'added' }] } })[0];
  assert.ok(long.length < 250, long);
});

const PERSONAL = ['guardrails.json', 'skills.json', 'lessons.md', 'rules/a.md', 'rules/sub/b.md'];
const PROJECT = ['guardrails.json', 'skills.json', 'profile.json', 'outerkit.lock', 'config.json', 'lessons.md', 'rules/a.md'];

test('controlDigests covers every control file by sha256 and nothing else', () => {
  const root = tmp();
  const personal = tmp();
  for (const name of [...PERSONAL, 'profile.json', 'other.txt', 'rules/.DS_Store']) put(join(personal, name), 'SECRET');
  for (const name of [...PROJECT, 'design/mock.html']) put(join(root, '.outerkit', name), 'SECRET');
  const digests = controlDigests({ personalDir: personal, root, projectDirs: [join(root, '.outerkit')] });
  assert.deepEqual(Object.keys(digests).sort(), [...PERSONAL.map((name) => `personal:${name}`), ...PROJECT.map((name) => `project:.outerkit/${name}`)].sort());
  for (const value of Object.values(digests)) assert.match(value, /^[0-9a-f]{64}$/);
});

test('diffDigests names added, changed and removed files', () => {
  assert.deepEqual(diffDigests({ 'project:a': '1', 'project:b': '1', 'personal:c': '1' }, { 'project:a': '1', 'project:b': '2', 'personal:d': '1' }), [
    { name: 'c', layer: 'personal', change: 'removed' },
    { name: 'd', layer: 'personal', change: 'added' },
    { name: 'b', layer: 'project', change: 'changed' },
  ]);
});

const session = ({ root, personal, state, cwd = root, dirs = [join(root, '.outerkit')] }) => {
  const result = controlChanges({ env: { OUTERKIT_STATE_DIR: state }, cwd, personalDir: personal, root, projectDirs: dirs });
  result.save();
  return result;
};
const setup = () => ({ root: repo(), personal: tmp(), state: tmp() });
const change = (name, kind = 'changed', layer = 'project') => ({ name, layer, change: kind });
const GUARD = '.outerkit/guardrails.json';

test('a changed file is shown in the next session only, and not in the one after', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  assert.deepEqual(session(at).record, 'none');
  put(join(at.root, GUARD), '2');
  const second = session(at);
  assert.equal(second.record, 'read');
  assert.deepEqual(second.changes, [change(GUARD)]);
  assert.deepEqual(session(at).changes, []);
});

test('the record is not rewritten until save is called', () => {
  const at = setup();
  session(at);
  put(join(at.root, GUARD));
  const env = { OUTERKIT_STATE_DIR: at.state };
  const args = { env, cwd: at.root, personalDir: at.personal, root: at.root, projectDirs: [join(at.root, '.outerkit')] };
  assert.equal(controlChanges(args).changes.length, 1);
  assert.equal(controlChanges(args).changes.length, 1);
});

test('a new personal rule file is added, and a deleted folder is reported even when no longer listed', () => {
  const at = setup();
  put(join(at.root, 'app', GUARD));
  session({ ...at, dirs: [join(at.root, 'app', '.outerkit')] });
  put(join(at.personal, 'rules', 'new.md'));
  rmSync(join(at.root, 'app', '.outerkit'), { recursive: true });
  assert.deepEqual(session({ ...at, dirs: [] }).changes, [change('rules/new.md', 'added', 'personal'), change(`app/${GUARD}`, 'removed')]);
});

test('sessions in two packages of one repository do not report each other as removed', () => {
  const at = setup();
  put(join(at.root, 'a', GUARD));
  put(join(at.root, 'b', GUARD));
  const dirs = (name) => [join(at.root, name, '.outerkit')];
  session({ ...at, dirs: dirs('a') });
  assert.deepEqual(session({ ...at, dirs: dirs('b') }).changes, [change(`b/${GUARD}`, 'added')]);
  assert.deepEqual(session({ ...at, dirs: dirs('a') }).changes, []);
});

test('a file removed and put back unchanged between two sessions is not a change', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  session(at);
  rmSync(join(at.root, GUARD));
  put(join(at.root, GUARD), '1');
  assert.deepEqual(session(at).changes, []);
});

test('a control file that becomes a link, a folder or unreadable is shown, once', () => {
  const at = setup();
  const file = join(at.root, GUARD);
  const elsewhere = join(tmp(), 'target');
  put(elsewhere, 'same');
  put(file, 'same');
  session(at);
  for (const make of [() => symlinkSync(elsewhere, file), () => mkdirSync(file), () => put(file, 'same') || chmodSync(file, 0)]) {
    rmSync(file, { recursive: true, force: true });
    make();
    assert.deepEqual(session(at).changes, [change(GUARD)]);
    assert.deepEqual(session(at).changes, []);
  }
  chmodSync(file, 0o600);
});

test('a change behind a link is shown, and a fifo is not opened', () => {
  const at = setup();
  const elsewhere = join(tmp(), 'target');
  put(elsewhere, '1');
  mkdirSync(join(at.root, '.outerkit'));
  symlinkSync(elsewhere, join(at.root, GUARD));
  assert.equal(spawnSync('mkfifo', [join(at.root, '.outerkit', 'config.json')]).status, 0);
  session(at);
  put(elsewhere, '2');
  assert.deepEqual(session(at).changes, [change(GUARD)]);
});

test('a rules folder with a link in it, or that is a link, is followed one level and never loops', () => {
  const at = setup();
  const outside = tmp();
  put(join(outside, 'r.md'), '1');
  symlinkSync(outside, join(at.personal, 'rules'));
  symlinkSync(outside, join(outside, 'loop'));
  session(at);
  put(join(outside, 'r.md'), '2');
  assert.deepEqual(session(at).changes, [change('rules/r.md', 'changed', 'personal')]);
  const other = tmp();
  put(join(other, 'r.md'), '2');
  rmSync(join(at.personal, 'rules'));
  symlinkSync(other, join(at.personal, 'rules'));
  assert.deepEqual(session(at).changes, [change('rules', 'changed', 'personal'), change('rules/loop', 'removed', 'personal')]);
});

test('a .outerkit that is a link or a file is shown', () => {
  const at = setup();
  session(at);
  symlinkSync(tmp(), join(at.root, '.outerkit'));
  assert.deepEqual(session(at).changes, [change('.outerkit', 'added')]);
});

test('a damaged record is set aside, said so, and replaced', () => {
  for (const text of ['{broken', '{"v":1,"files":[]}', '{"v":1,"files":{"project:a":3}}', '{"v":9}']) {
    const at = setup();
    session(at);
    const file = join(at.state, 'digests', `${repoKey(at.root)}.json`);
    writeFileSync(file, text);
    assert.equal(session(at).record, 'damaged', text);
    assert.ok(readdirSync(dirname(file)).some((name) => name.includes('.bad-')), text);
    assert.equal(session(at).record, 'read', text);
  }
});

test('two sessions at the same moment both see the change, and the record stays whole', () => {
  const at = setup();
  session(at);
  put(join(at.root, GUARD));
  const args = { env: { OUTERKIT_STATE_DIR: at.state }, cwd: at.root, personalDir: at.personal, root: at.root, projectDirs: [join(at.root, '.outerkit')] };
  const [one, two] = [controlChanges(args), controlChanges(args)];
  one.save();
  two.save();
  assert.equal(one.changes.length, 1);
  assert.equal(two.changes.length, 1);
  assert.deepEqual(session(at).changes, []);
});

test('saving keeps what another session added to the record meanwhile', () => {
  const at = setup();
  put(join(at.root, 'a', GUARD));
  session({ ...at, dirs: [] });
  const args = { env: { OUTERKIT_STATE_DIR: at.state }, cwd: at.root, personalDir: at.personal, root: at.root, projectDirs: [] };
  const early = controlChanges(args);
  session({ ...at, dirs: [join(at.root, 'a', '.outerkit')] });
  early.save();
  rmSync(join(at.root, 'a', '.outerkit'), { recursive: true });
  assert.deepEqual(session({ ...at, dirs: [] }).changes, [change(`a/${GUARD}`, 'removed')]);
});

test('two repositories keep their own records', () => {
  const one = setup();
  const two = { ...one, root: repo() };
  put(join(one.root, GUARD), '1');
  put(join(two.root, GUARD), '2');
  session(one);
  assert.equal(session(two).record, 'none');
  assert.deepEqual(session(one).changes, []);
});

test('worktrees of one repository share one record', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  git(at.root, 'add', '-A');
  git(at.root, 'commit', '-qm', 'c');
  const other = join(tmp(), 'wt');
  git(at.root, 'worktree', 'add', '-q', other);
  session(at);
  const there = { ...at, root: other, cwd: other, dirs: [join(other, '.outerkit')] };
  const first = session(there);
  assert.equal(first.record, 'read');
  assert.deepEqual(first.changes, []);
  put(join(other, GUARD), '2');
  assert.deepEqual(session(there).changes, [change(GUARD)]);
});

test('with no personal or no project folder to read, their entries are kept and not called removed', () => {
  const at = setup();
  put(join(at.root, GUARD));
  put(join(at.personal, 'lessons.md'));
  session(at);
  assert.deepEqual(session({ ...at, personal: null }).changes, []);
  const noRoot = controlChanges({ env: { OUTERKIT_STATE_DIR: at.state }, cwd: at.root, personalDir: at.personal, root: null, projectDirs: [] });
  assert.deepEqual(noRoot.changes, []);
  noRoot.save();
  assert.deepEqual(session(at).changes, []);
});

test('outside a git repository the personal files are still tracked', () => {
  const at = { root: null, personal: tmp(), state: tmp(), cwd: tmp(), dirs: [] };
  session(at);
  put(join(at.personal, 'lessons.md'));
  assert.deepEqual(session(at).changes, [change('lessons.md', 'added', 'personal')]);
});


test('a control folder that cannot be read is one entry, and no file that never existed is called added', () => {
  const at = setup();
  const folder = join(at.root, '.outerkit');
  mkdirSync(folder);
  session(at);
  chmodSync(folder, 0);
  try {
    assert.deepEqual(session(at).changes, [change('.outerkit', 'added')]);
  } finally {
    chmodSync(folder, 0o700);
  }
});
