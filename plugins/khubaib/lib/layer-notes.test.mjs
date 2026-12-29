import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { mock, test } from 'node:test';

import { controlChanges, controlDigests, diffDigests, layerNotes, logLayers } from './layer-notes.mjs';
import { GUARDRAILS } from './guardrail-registry.mjs';
import { resolveSwitches } from './layers.mjs';
import { projectDirs } from './project-layer.mjs';
import { parseLock } from './project-lock.mjs';
import { loadRules } from './rules-loader.mjs';
import { repoKey } from './state.mjs';
import { resolvedSwitches } from './switches.mjs';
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
      ...(personal !== undefined && { personal: { text: personal, file: ['', 'home', 'someone', '.config/outerkit/personal/guardrails.json'].join('/') } }),
      ...(project !== undefined && { project: { text: project, file: '/work/app/.outerkit/guardrails.json' } }),
    },
  }),
  skills: resolveSwitches({ kind: 'skills', registryIds: ['tdd', 'other'], alwaysIds: ['tdd'], files: skillFiles }),
});
const quiet = { rules: { rules: [], conflicts: [], errors: [] }, digests: { record: 'read', changes: [], unseen: [] }, versions: { installed: '1.0.0' } };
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
    unseen: [],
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
  assert.deepEqual(notes({ digests: { record: 'none', changes: [], unseen: [] } }), ['no earlier record of the control files: changes are not shown this time']);
  assert.deepEqual(notes({ digests: { record: 'damaged', changes: [], unseen: [] } }), ['the record of the control files was damaged and set aside: changes are not shown this time']);
  assert.deepEqual(logged({ digests: { record: 'none', changes: [], unseen: [] } }), []);
  assert.deepEqual(brief(logged({ digests: { record: 'damaged', changes: [], unseen: [] } })), [['error', 'digest-record', undefined]]);
});

test('a name with a line break or hidden characters cannot break the line', () => {
  const name = 'rules/a\nb\u2028c\u202e.md';
  const digests = { record: 'read', changes: [{ name, layer: 'project', change: 'added' }], unseen: [] };
  assert.deepEqual(notes({ digests }), ['control file added: rules/a\\u{a}b\\u{2028}c\\u{202e}.md (project)']);
  const long = notes({ digests: { record: 'read', changes: [{ name: 'x'.repeat(500), layer: 'project', change: 'added' }], unseen: [] } })[0];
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

const records = (at) => join(at.state, 'layers', 'digests');
const recordFile = (at) => join(records(at), readdirSync(records(at)).find((name) => name.startsWith(repoKey(at.root))));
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
  const first = session(at);
  assert.equal(first.record, 'none');
  assert.deepEqual(first.changes, []);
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
  const folder = 'a/.outerkit-old/.outerkit';
  put(join(at.root, folder, 'guardrails.json'));
  session({ ...at, dirs: [join(at.root, folder)] });
  put(join(at.personal, 'rules', 'new.md'));
  rmSync(join(at.root, folder), { recursive: true });
  assert.deepEqual(session({ ...at, dirs: [] }).changes, [change('rules/new.md', 'added', 'personal'), change(`${folder}/guardrails.json`, 'removed')]);
});

test('sessions in two packages of one repository do not report each other as removed', () => {
  const at = setup();
  put(join(at.root, 'a', GUARD));
  put(join(at.root, 'b', GUARD));
  const dirs = (name) => [join(at.root, name, '.outerkit')];
  session({ ...at, dirs: dirs('a') });
  const first = session({ ...at, dirs: dirs('b') });
  assert.deepEqual([first.changes, first.unseen], [[], ['b/.outerkit']]);
  const again = session({ ...at, dirs: dirs('a') });
  assert.deepEqual([again.changes, again.unseen], [[], []]);
  put(join(at.root, 'b', '.outerkit', 'lessons.md'));
  assert.deepEqual(session({ ...at, dirs: dirs('a') }).changes, [change('b/.outerkit/lessons.md', 'added')]);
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
  rmSync(join(at.root, '.outerkit', 'config.json'));
  mkdirSync(join(at.root, '.outerkit', 'config.json'));
  assert.deepEqual(session(at).changes, [change('.outerkit/config.json')]);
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

test('a damaged record is set aside, said so, and replaced', () => {
  for (const text of ['{broken', '{"v":1,"files":[],"seen":[]}', '{"v":1,"files":{"project:a":3},"seen":[]}', '{"v":1,"files":{}}', '{"v":1,"files":{},"seen":[3]}', '{"v":9}']) {
    const at = setup();
    session(at);
    const file = recordFile(at);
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

const worktree = (at) => {
  git(at.root, 'add', '-A');
  git(at.root, 'commit', '-qm', 'c');
  const root = join(tmp(), 'wt');
  git(at.root, 'worktree', 'add', '-q', root);
  return { ...at, root, cwd: root, dirs: [join(root, '.outerkit')] };
};

test('each working copy has its own record, and a change is reported in the copy it was made in', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  const copy = worktree(at);
  put(join(copy.root, GUARD), '2');
  assert.equal(session(at).record, 'none');
  const first = session(copy);
  assert.deepEqual([first.record, first.changes, first.unseen], ['none', [], []]);
  for (const one of [at, copy, at, copy]) assert.deepEqual(session(one).changes, []);
  put(join(copy.root, GUARD), '3');
  assert.deepEqual(session(at).changes, []);
  assert.deepEqual(session(copy).changes, [change(GUARD)]);
});

test('the record of a deleted working copy stays, and the other copies are unaffected', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  const copy = worktree(at);
  session(at);
  session(copy);
  git(at.root, 'worktree', 'remove', '--force', copy.root);
  assert.deepEqual(session(at).changes, []);
  assert.equal(readdirSync(records(at)).length, 2);
});

test('a first .outerkit folder made after the record is reported as added files', () => {
  const at = setup();
  session({ ...at, dirs: [] });
  put(join(at.root, GUARD));
  assert.deepEqual(session(at).changes, [change(GUARD, 'added')]);
});

test('the personal folder read for the first time lists none of its files', () => {
  const at = setup();
  put(join(at.personal, 'lessons.md'));
  session({ ...at, personal: null });
  const first = session(at);
  assert.deepEqual([first.changes, first.unseen], [[], ['personal']]);
});

test('a folder seen for the first time gets one note naming it and no log line', () => {
  const digests = { record: 'read', changes: [], unseen: ['personal', 'a\nb/.outerkit'] };
  assert.deepEqual(notes({ digests }), [
    'no earlier record of the personal folder: changes there are not shown this time',
    'no earlier record of a\\u{a}b/.outerkit: changes there are not shown this time',
  ]);
  assert.deepEqual(logged({ digests }), []);
});

test('a .outerkit replaced by a file shows its files as removed', () => {
  const at = setup();
  put(join(at.root, GUARD));
  session(at);
  rmSync(join(at.root, '.outerkit'), { recursive: true });
  put(join(at.root, '.outerkit'));
  assert.deepEqual(session(at).changes, [change(GUARD, 'removed')]);
});

test('a file in a folder that can be listed but not searched is changed, not called unlisted', () => {
  const at = setup();
  put(join(at.root, RULE));
  session(at);
  withModes(join(at.root, '.outerkit', 'rules'), 0o600, () => {
    assert.deepEqual(session(at).changes, [change(RULE)]);
  });
});

test('under a rules folder that cannot be listed, an earlier unlisted marker and a file that became a folder are not read as files', () => {
  const at = setup();
  const rules = join(at.root, '.outerkit', 'rules');
  put(join(at.root, RULE));
  mkdirSync(join(rules, 'sub'));
  chmodSync(join(rules, 'sub'), 0o311);
  session(at);
  rmSync(join(at.root, RULE));
  mkdirSync(join(at.root, RULE));
  withModes(rules, 0o311, () => {
    assert.deepEqual(session(at).changes, [change(UNLISTED, 'added'), change(RULE, 'removed'), change('.outerkit/rules/sub (cannot be listed)', 'removed')]);
  });
  session(at);
  withModes(rules, 0, () => {
    assert.deepEqual(session(at).changes, [change(UNLISTED, 'added'), change('.outerkit/rules/sub (cannot be listed)', 'removed')]);
  });
  chmodSync(join(rules, 'sub'), 0o700);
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

const withModes = (path, mode, run) => {
  chmodSync(path, mode);
  try {
    run();
  } finally {
    chmodSync(path, 0o700);
  }
};

test('a control folder that cannot be listed still has its files with fixed names digested', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  session(at);
  withModes(join(at.root, '.outerkit'), 0o311, () => {
    assert.deepEqual(session(at).changes, []);
    put(join(at.root, GUARD), '2');
    assert.deepEqual(session(at).changes, [change(GUARD)]);
  });
});

test('a control folder that cannot be opened shows its recorded files as changed, never removed or added', () => {
  const at = setup();
  put(join(at.root, GUARD));
  put(join(at.root, '.outerkit', 'rules', 'a.md'));
  session(at);
  withModes(join(at.root, '.outerkit'), 0, () => {
    assert.deepEqual(session(at).changes, [change(GUARD), change('.outerkit/rules (cannot be listed)', 'added'), change('.outerkit/rules/a.md')]);
  });
});

const RULE = '.outerkit/rules/a.md';
const UNLISTED = '.outerkit/rules (cannot be listed)';

test('a rules folder that cannot be listed is said so, and its recorded files are still read', () => {
  const at = setup();
  const rules = join(at.root, '.outerkit', 'rules');
  put(join(at.root, RULE), '1');
  put(join(at.root, '.outerkit', 'rules', 'sub', 'b.md'), '1');
  session(at);
  withModes(rules, 0o311, () => {
    assert.deepEqual(session(at).changes, [change(UNLISTED, 'added')]);
    put(join(at.root, RULE), '2');
    assert.deepEqual(session(at).changes, [change(RULE)]);
  });
  assert.deepEqual(session(at).changes, [change(UNLISTED, 'removed')]);
  withModes(rules, 0, () => {
    assert.deepEqual(session(at).changes, [change(UNLISTED, 'added'), change(RULE), change('.outerkit/rules/sub/b.md')]);
  });
});

test('a rule removed from a folder that cannot be listed is removed', () => {
  const at = setup();
  put(join(at.root, RULE));
  session(at);
  rmSync(join(at.root, RULE));
  withModes(join(at.root, '.outerkit', 'rules'), 0o311, () => {
    assert.deepEqual(session(at).changes, [change(UNLISTED, 'added'), change(RULE, 'removed')]);
  });
});

test('a .outerkit that is a link is refused by projectDirs, and the line says it through the switch resolver', () => {
  const at = setup();
  symlinkSync(tmp(), join(at.root, '.outerkit'));
  assert.throws(() => projectDirs(at.root, at.root), /must be a folder, not a file or a link/);
  const guardrails = resolvedSwitches({ env: { OUTERKIT_STATE_DIR: at.state, XDG_CONFIG_HOME: tmp() }, cwd: at.root, sessionId: 's1' });
  assert.deepEqual(notes({ resolved: { ...resolve(), guardrails } }), ['layer file invalid: .outerkit: must be a folder, not a file or a link']);
  assert.deepEqual(session({ ...at, dirs: [] }).changes, []);
});

test('the record lies under layers/ and the pruning of the switch cache leaves it there', () => {
  const at = setup();
  session(at);
  const stale = join(at.state, 'layers', 'stale.json');
  put(stale);
  const old = new Date(Date.now() - 90 * 86_400_000);
  for (const file of [stale, recordFile(at), dirname(recordFile(at))]) utimesSync(file, old, old);
  resolvedSwitches({ env: { OUTERKIT_STATE_DIR: at.state, XDG_CONFIG_HOME: tmp() }, cwd: at.root, sessionId: 's1' });
  assert.ok(!existsSync(stale));
  assert.ok(existsSync(recordFile(at)));
});

test('an invalid skills.json gives a note and a layer-invalid line', () => {
  const resolved = resolve({ skillFiles: { project: { text: '{', file: '/work/app/.outerkit/skills.json' } } });
  assert.deepEqual(notes({ resolved }), ['layer file invalid: .outerkit/skills.json: not JSON']);
  assert.deepEqual(brief(logged({ resolved })), [['layer-invalid', undefined, 'project']]);
});

test('a record that cannot be read for another reason than damage is thrown as it is and left in place', () => {
  const at = setup();
  session(at);
  const file = recordFile(at);
  rmSync(file);
  mkdirSync(file);
  assert.throws(() => session(at), { code: 'EISDIR' });
  assert.equal(readdirSync(records(at)).length, 1);
});

test('a dangling link is recorded, and a new target or a repointed one is a change', () => {
  const at = setup();
  const target = join(tmp(), 'target');
  mkdirSync(join(at.root, '.outerkit'));
  session(at);
  symlinkSync(target, join(at.root, GUARD));
  assert.deepEqual(session(at).changes, [change(GUARD, 'added')]);
  put(target);
  assert.deepEqual(session(at).changes, [change(GUARD)]);
  rmSync(join(at.root, GUARD));
  symlinkSync(join(tmp(), 'other'), join(at.root, GUARD));
  assert.deepEqual(session(at).changes, [change(GUARD)]);
});

test('a hidden .md file in rules/ is digested', () => {
  const at = setup();
  session(at);
  put(join(at.root, '.outerkit', 'rules', '.note.md'));
  assert.deepEqual(session(at).changes, [change('.outerkit/rules/.note.md', 'added')]);
});

test('hidden characters in a rule name or a file path are escaped', () => {
  const rules = { rules: [], conflicts: [{ name: 'a\nb\u2029.md', winner: 'project', loser: 'baseline' }], errors: [{ layer: 'project', file: '/w/.outerkit/rules/c\u2028d.md', message: 'project layer file /w/.outerkit/rules/c\u2028d.md: not a regular file' }] };
  assert.deepEqual(notes({ rules }), ['layer file invalid: .outerkit/rules/c\\u{2028}d.md: not a regular file', 'rule a\\u{a}b\\u{2029}.md from project replaces baseline']);
});

const ID_FILE = 'outerkit-copy-id';
const idFile = (at) => join(at.root, '.git', ID_FILE);

test('a working copy removed and added again at the same path has no earlier record', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  const copy = worktree(at);
  put(join(copy.root, '.outerkit', 'lessons.md'));
  session(copy);
  assert.equal(session(copy).record, 'read');
  git(at.root, 'worktree', 'remove', '--force', copy.root);
  git(at.root, 'worktree', 'add', '-q', '--force', copy.root);
  const again = session(copy);
  assert.deepEqual([again.record, again.changes], ['none', []]);
  assert.equal(session(copy).record, 'read');
});

const together = (at, count) => {
  const module = new URL('./layer-notes.mjs', import.meta.url).href;
  const script = `
    const { controlChanges } = await import(${JSON.stringify(module)});
    const [root, personal, state, start] = process.argv.slice(1);
    while (Date.now() < Number(start));
    controlChanges({ env: { OUTERKIT_STATE_DIR: state }, cwd: root, personalDir: personal, root, projectDirs: [] }).save();
  `;
  const start = String(Date.now() + 1500);
  return Promise.all(Array.from({ length: count }, () => new Promise((done) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, at.root, at.personal, at.state, start], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (status) => done({ status, stderr }));
  })));
};

test('sessions that start at once in a new copy end up with one id and one record', async () => {
  for (let round = 0; round < 3; round += 1) {
    const at = setup();
    for (const { status, stderr } of await together(at, 8)) assert.equal(status, 0, stderr);
    assert.equal(readdirSync(records(at)).length, 1);
    assert.match(readFileSync(idFile(at), 'utf8'), /^[0-9a-f-]{36}$/);
    assert.deepEqual(readdirSync(join(at.root, '.git')).filter((name) => name.startsWith(ID_FILE)), [ID_FILE]);
  }
});

test('a git folder that cannot be written gives the same lines, not an error', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  withModes(join(at.root, '.git'), 0o500, () => {
    assert.equal(session(at).record, 'none');
    put(join(at.root, GUARD), '2');
    const second = session(at);
    assert.deepEqual([second.record, second.changes], ['read', [change(GUARD)]]);
  });
  assert.ok(!existsSync(idFile(at)));
});

test('an id that is not one is set aside and replaced, and never reaches the record name', () => {
  const at = setup();
  session(at);
  writeFileSync(idFile(at), '../../elsewhere');
  assert.equal(session(at).record, 'none');
  assert.match(readFileSync(idFile(at), 'utf8'), /^[0-9a-f-]{36}$/);
  assert.equal(session(at).record, 'read');
  assert.equal(readdirSync(records(at)).length, 2);
});

test('a folder duplicated from a working copy shares its id and still has its own record', () => {
  const at = setup();
  put(join(at.root, GUARD), '1');
  const copy = worktree(at);
  session(copy);
  const root = join(tmp(), 'duplicate');
  cpSync(copy.root, root, { recursive: true });
  put(join(root, GUARD), '2');
  const first = session({ ...copy, root, cwd: root, dirs: [join(root, '.outerkit')] });
  assert.deepEqual([first.record, first.changes], ['none', []]);
  assert.deepEqual(session(copy).changes, []);
});

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const BY_PATH_ALONE = /^[0-9a-f]{16}-[0-9a-f]{16}\.json$/;
const aloneInChild = (at) => {
  const module = new URL('./layer-notes.mjs', import.meta.url).href;
  const script = `
    const { controlChanges } = await import(${JSON.stringify(module)});
    const [root, personal, state] = process.argv.slice(1);
    const result = controlChanges({ env: { OUTERKIT_STATE_DIR: state }, cwd: root, personalDir: personal, root, projectDirs: [] });
    result.save();
    process.stdout.write(result.record);
  `;
  return spawnSync(process.execPath, ['--input-type=module', '-e', script, at.root, at.personal, at.state], { encoding: 'utf8', timeout: 20_000 });
};

const UUID_TEXT = '12345678-1234-1234-1234-123456789012';
const NOT_PLAIN = {
  folder: (file) => mkdirSync(file),
  pipe: (file) => assert.equal(spawnSync('mkfifo', [file]).status, 0),
  'dangling link': (file) => symlinkSync(join(tmp(), 'nowhere'), file),
  'link to a file holding an id': (file) => {
    const target = join(tmp(), 'id');
    put(target, UUID_TEXT);
    symlinkSync(target, file);
  },
};

test('an id path that is not a plain file is set aside and replaced', () => {
  for (const [kind, make] of Object.entries(NOT_PLAIN)) {
    const at = setup();
    make(idFile(at));
    const run = aloneInChild(at);
    assert.deepEqual([run.status, run.stdout], [0, 'none'], `${kind}: ${run.stderr}`);
    assert.ok(lstatSync(idFile(at)).isFile(), kind);
    assert.match(readFileSync(idFile(at), 'utf8'), UUID, kind);
  }
});

test('an id with anything before or after it is replaced', () => {
  for (const text of [`../${UUID_TEXT}`, `${UUID_TEXT}/..`]) {
    const at = setup();
    put(idFile(at), text);
    session(at);
    const made = readFileSync(idFile(at), 'utf8');
    assert.match(made, UUID, text);
    assert.ok(readdirSync(records(at)).join().endsWith(`-${made}.json`), text);
  }
});

test('an id that cannot be read is thrown, naming the file', () => {
  const at = setup();
  session(at);
  withModes(idFile(at), 0, () => {
    assert.throws(() => session(at), /copy id .*outerkit-copy-id cannot be read: EACCES/);
  });
});

test('a folder git cannot say the git folder of is thrown', () => {
  const at = setup();
  assert.throws(() => session({ ...at, root: tmp(), cwd: at.root, dirs: [] }), /git can't say where the git folder of/);
});

const whenLinking = (link, run) => {
  mock.method(fs, 'linkSync', link);
  syncBuiltinESMExports();
  try {
    run();
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
  }
};

test('a write error that does not mean unwritable is thrown as it is', () => {
  const at = setup();
  const failure = Object.assign(new Error('input/output error'), { code: 'EIO' });
  whenLinking(() => {
    throw failure;
  }, () => assert.throws(() => session(at), (error) => error === failure));
});

test('an id another session made first is the one used', () => {
  const at = setup();
  whenLinking((from, to) => {
    writeFileSync(to, UUID_TEXT);
    throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  }, () => session(at));
  assert.ok(readdirSync(records(at)).join().endsWith(`-${UUID_TEXT}.json`));
});

test('an id that is not one right after making it gives the record named by the path alone', () => {
  const at = setup();
  whenLinking((from, to) => writeFileSync(to, 'something else'), () => session(at));
  assert.match(readdirSync(records(at)).join(), BY_PATH_ALONE);
});
