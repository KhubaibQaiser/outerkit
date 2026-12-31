import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkPaths } from '../../../gate/paths.mjs';
import { checkNotes, newDependencies } from './dep-note-check.mjs';
import './test-temp.mjs';

const SCRIPT = fileURLToPath(new URL('./dep-note-check.mjs', import.meta.url));
const NOTE = 'docs/plans/2026-12-31-search/decisions/01-zod.md';

const option = (name) => `### Option ${name}\n\nSome text.\n\nTrade-offs:\n- small\n- new to the team\n`;
const note = ({ options = ['zod', 'valibot'], chosen = 'zod@4.1.0' } = {}) =>
  `# Validation\n\n## Options\n\n${options.map(option).join('\n')}\nChosen: ${chosen}\n`;

const added = [{ name: 'zod', version: '4.1.0' }];
const check = (text, list = added) => checkNotes({ added: list, notes: text === undefined ? [] : [{ file: NOTE, text }] });
const problemsOf = (text, list) => {
  const { ok, problems } = check(text, list);
  assert.equal(ok, false);
  return problems.join('\n');
};

test('an added or changed package counts, in each of the four lists', () => {
  const base = { dependencies: { a: '1.0.0' }, devDependencies: { b: '1.0.0' } };
  const head = {
    dependencies: { a: '2.0.0' },
    devDependencies: { b: '1.0.0', c: '1.0.0' },
    optionalDependencies: { d: '1.0.0' },
    peerDependencies: { e: '^1.0.0' },
  };
  assert.deepEqual(newDependencies(base, head), [
    { name: 'a', version: '2.0.0' },
    { name: 'c', version: '1.0.0' },
    { name: 'd', version: '1.0.0' },
    { name: 'e', version: '^1.0.0' },
  ]);
});

test('a removal, a move between lists and an edit of another key count for nothing', () => {
  const base = { scripts: { test: 'a' }, dependencies: { a: '1.0.0', b: '1.0.0' } };
  assert.deepEqual(newDependencies(base, { scripts: { test: 'b' }, devDependencies: { b: '1.0.0' } }), []);
});

test('a package.json that did not exist adds everything', () => {
  assert.deepEqual(newDependencies(null, { dependencies: { a: '1.0.0' } }), [{ name: 'a', version: '1.0.0' }]);
});

test('a dependency list that is not a map of text names the file and the field', () => {
  assert.throws(() => newDependencies({}, { dependencies: ['a'] }, 'web/package.json'), /web\/package\.json: dependencies/);
  assert.throws(() => newDependencies({}, { devDependencies: { a: 1 } }, 'web/package.json'), /web\/package\.json: devDependencies\.a/);
  assert.throws(() => newDependencies({}, [], 'web/package.json'), /web\/package\.json: must be an object/);
});

test('a note that chooses the added version passes', () => {
  assert.deepEqual(check(note()), { ok: true, problems: [] });
  assert.equal(check(note({ options: ['a', 'b', 'c'] })).ok, true);
  assert.equal(check(note().replaceAll('\n', '\r\n')).ok, true);
  assert.equal(check(note({ chosen: '@types/node@24.1.0' }), [{ name: '@types/node', version: '24.1.0' }]).ok, true);
});

test('an added package needs a note', () => {
  assert.equal(problemsOf(undefined), 'package.json: zod@4.1.0: no decision note chooses zod');
});

test('a note that names another version, or a range in package.json, fails', () => {
  assert.equal(problemsOf(note({ chosen: 'zod@4.0.0' })), `${NOTE}: Chosen: names zod@4.0.0, package.json has 4.1.0`);
  assert.match(problemsOf(note(), [{ name: 'zod', version: '^4.1.0' }]), /Chosen: names zod@4\.1\.0, package\.json has \^4\.1\.0/);
});

test('a note has two or three options', () => {
  assert.match(problemsOf(note({ options: ['zod'] })), /01-zod\.md: Options: needs 2 or 3 "### Option" headings, found 1/);
  assert.match(problemsOf(note({ options: ['a', 'b', 'c', 'd'] })), /found 4/);
  assert.match(problemsOf(note().replace('## Options', '## Choices')), /01-zod\.md: Options: needs exactly one "## Options" section/);
});

test('each option lists its trade-offs', () => {
  const none = note().replace('Trade-offs:\n- small\n- new to the team\n', '');
  assert.match(problemsOf(none), /"### Option zod": needs a "Trade-offs:" line followed by a list/);
  assert.match(problemsOf(note().replace('- small\n- new to the team\n', 'none\n')), /"### Option zod": needs/);
});

test('options outside the Options section do not count', () => {
  assert.match(problemsOf(note().replace('### Option valibot', '## Other\n\n### Option valibot')), /found 1/);
});

test('the Chosen line is the last line, alone, with an exact version', () => {
  const field = /01-zod\.md: Chosen:/;
  assert.match(problemsOf(`${note()}\nmore\n`), field);
  assert.match(problemsOf(`${note()}\nChosen: zod@4.1.0\n`), field);
  assert.match(problemsOf(note().replace('\nChosen:', 'Chosen:')), field);
  assert.match(problemsOf(note({ chosen: 'zod@^4.1.0' })), field);
  assert.match(problemsOf(note({ chosen: 'zod' })), field);
});

test('a note holds no markup and no code fence', () => {
  for (const extra of ['<!-- x -->', '```', '~~~', '<b>']) {
    assert.match(problemsOf(note().replace('Some text.', extra)), /01-zod\.md: markup/);
  }
});

test('a note for a package that was not added is no error, and a bad note is one even then', () => {
  assert.equal(check(note(), []).ok, true);
  assert.equal(check(note({ options: ['zod'] }), []).ok, false);
});

test('the later of two notes for one package counts', () => {
  const notes = [
    { file: NOTE.replace('01-', '02-'), text: note() },
    { file: NOTE, text: note({ chosen: 'zod@4.0.0' }) },
  ];
  assert.equal(checkNotes({ added, notes }).ok, true);
});

test('a passing note is one the merge gate accepts too', () => {
  const manifest = (dependencies) => JSON.stringify({ name: 'x', dependencies }, null, 2);
  const files = [{ path: 'package.json', mode: '100644', base: manifest({ a: '1.0.0' }), head: manifest({ a: '1.0.0', zod: '4.1.0' }) }];
  const text = note();
  assert.equal(check(text).ok, true);
  assert.equal(checkPaths('build', 'docs/plans/2026-12-31-search', files, { chunk: '01-a', notes: [text] }).ok, true);
});

const EMAIL = ['t', 'example.invalid'].join('@');
const ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: EMAIL,
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: EMAIL,
};

const manifest = (dependencies = {}, extra = {}) => `${JSON.stringify({ name: 'x', dependencies, ...extra }, null, 2)}\n`;

function repo(t, files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'dnc-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...ENV, HOME: root, OUTERKIT_STATE_DIR: join(root, '.git', 'state') };
  const git = (...args) => {
    const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env });
    assert.equal(result.status, 0, result.stderr);
  };
  const write = (entries) => {
    for (const [name, text] of Object.entries(entries)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
  };
  const stage = (entries) => {
    write(entries);
    git('add', '-A');
  };
  const run = (args, input) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, input, encoding: 'utf8', env });
  const hook = (command = 'git commit -m x') =>
    run(['--tool', 'claude', '--commit-hook'], JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd: root, tool_input: { command } }));
  git('init', '-q', '-b', 'main');
  stage({ 'package.json': manifest(), ...files });
  git('commit', '-qm', 'first');
  return { root, git, write, stage, run, hook };
}

const denied = (result) => {
  assert.equal(result.status, 0, result.stderr);
  const { permissionDecision, permissionDecisionReason } = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(permissionDecision, 'deny');
  return permissionDecisionReason;
};
const allowed = (result) => assert.deepEqual([result.status, result.stdout], [0, ''], result.stderr);

test('the commit hook refuses a staged package with no note, and passes it with one', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': manifest({ zod: '4.1.0' }) });
  assert.match(denied(r.hook()), /package\.json: zod@4\.1\.0: no decision note chooses zod/);
  r.stage({ [NOTE]: note() });
  allowed(r.hook());
});

test('a note committed earlier still counts', (t) => {
  const r = repo(t, { [NOTE]: note() });
  r.stage({ 'web/package.json': manifest({ zod: '4.1.0' }) });
  allowed(r.hook());
});

test('the commit hook reads what commit -a and add-then-commit would hold', (t) => {
  const r = repo(t);
  r.write({ 'package.json': manifest({ zod: '4.1.0' }) });
  assert.match(denied(r.hook('git commit -am x')), /zod/);
  assert.match(denied(r.hook('git add -A && git commit -m x')), /zod/);
  allowed(r.hook());
});

test('the commit hook checks a new note that is committed on its own', (t) => {
  const r = repo(t);
  r.stage({ [NOTE]: note({ options: ['zod'] }) });
  assert.match(denied(r.hook()), /01-zod\.md: Options:/);
});

test('an older bad note that nothing uses blocks nothing', (t) => {
  const r = repo(t, { [NOTE]: 'old' });
  r.stage({ 'a.txt': 'x' });
  allowed(r.hook());
});

test('a file in decisions/ is named NN-slug.md', (t) => {
  const r = repo(t);
  r.stage({ [NOTE.replace('01-zod', 'zod')]: note() });
  assert.match(denied(r.hook()), /decisions\/zod\.md: name: must be NN-<package>\.md/);
});

test('a file renamed to package.json counts as new', (t) => {
  const r = repo(t, { 'template.json': manifest({ zod: '4.1.0' }, { private: true, description: 'a longer body keeps the two files alike' }) });
  r.git('mv', 'template.json', 'web.json');
  mkdirSync(join(r.root, 'web'));
  r.git('mv', 'web.json', 'web/package.json');
  assert.match(denied(r.hook()), /web\/package\.json: zod@4\.1\.0/);
  r.git('commit', '-qm', 'rename');
  assert.match(r.run(['--ci', '--base', 'HEAD~1']).stderr, /web\/package\.json: zod@4\.1\.0/);
});

test('a lock file and a script edit need no note', (t) => {
  const r = repo(t);
  r.stage({ 'package-lock.json': '{}', 'package.json': manifest({}, { scripts: { a: 'b' } }) });
  allowed(r.hook());
});

test('a dependency file of another kind fails', (t) => {
  for (const file of ['pyproject.toml', 'api/requirements-dev.txt', 'Cargo.toml', 'go.mod']) {
    const r = repo(t);
    r.stage({ [file]: 'x' });
    assert.ok(denied(r.hook()).includes(`dependency file of a kind this check does not read: ${file}`), file);
  }
});

test('a fault blocks the commit and names the file', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': '{' });
  const result = r.hook();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /package\.json: is not valid JSON/);
});

test('a command that commits nothing passes', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': manifest({ zod: '4.1.0' }) });
  allowed(r.hook('git status'));
});

test('--ci compares the head with its merge base on the base branch', (t) => {
  const r = repo(t);
  r.git('checkout', '-qb', 'work');
  r.stage({ 'package.json': manifest({ zod: '4.1.0' }) });
  r.git('commit', '-qm', 'add');
  r.git('checkout', '-q', 'main');
  r.stage({ 'go.mod': 'x' });
  r.git('commit', '-qm', 'other work on main');
  r.git('checkout', '-q', 'work');

  const without = r.run(['--ci', '--base', 'main']);
  assert.equal(without.status, 1);
  assert.match(without.stderr, /zod@4\.1\.0: no decision note/);
  assert.doesNotMatch(without.stderr, /go\.mod/);

  r.stage({ [NOTE]: note() });
  r.git('commit', '-qm', 'note');
  const passed = r.run(['--ci', '--base', 'main']);
  assert.equal(passed.status, 0, passed.stderr);
});

test('--ci fails when the base cannot be read, and a bare call says how to use it', (t) => {
  const r = repo(t);
  assert.notEqual(r.run(['--ci', '--base', 'no-such-branch']).status, 0);
  assert.match(r.run([]).stderr, /usage:/);
});

test('a note counts only when the commit would hold it', (t) => {
  const r = repo(t);
  r.write({ 'package.json': manifest({ zod: '4.1.0' }), [NOTE]: note() });
  for (const command of ['git commit -am x', 'git commit -m x package.json']) assert.match(denied(r.hook(command)), /zod@4\.1\.0: no decision note/, command);
  allowed(r.hook('git add -A && git commit -m x'));
  allowed(r.hook(`git add ${NOTE} && git commit -am x`));
});

test('a note the commit removes no longer counts', (t) => {
  const r = repo(t, { [NOTE]: note() });
  r.stage({ 'package.json': manifest({ zod: '4.1.0' }) });
  rmSync(join(r.root, NOTE));
  allowed(r.hook());
  assert.match(denied(r.hook('git commit -am x')), /zod@4\.1\.0: no decision note/);
});

test('the note is read as staged, whatever the working folder holds', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': manifest({ zod: '4.1.0' }), [NOTE]: note() });
  r.write({ [NOTE]: note({ chosen: 'zod@4.0.0' }) });
  allowed(r.hook());
  r.git('add', '-A');
  r.write({ [NOTE]: note() });
  assert.match(denied(r.hook()), /names zod@4\.0\.0/);
});

test('a Chosen line with a version that is not exact fails, even where package.json has the same text', () => {
  for (const version of ['^4.1.0', '~4.1.0', '4.1', 'v4.1.0', 'latest', '04.1.0']) {
    assert.match(problemsOf(note({ chosen: `zod@${version}` }), [{ name: 'zod', version }]), /01-zod\.md: Chosen: the note ends with/, version);
  }
});

test('a removed manifest or note is skipped', (t) => {
  const r = repo(t, { 'web/package.json': manifest({ zod: '4.1.0' }), [NOTE]: note() });
  r.git('rm', '-q', 'web/package.json', NOTE);
  allowed(r.hook());
  r.git('commit', '-qm', 'remove');
  const result = r.run(['--ci', '--base', 'HEAD~1']);
  assert.equal(result.status, 0, result.stderr);
});

test('--ci does not count what the base branch changed after the branch left it', (t) => {
  const r = repo(t, { 'package.json': manifest({ zod: '4.1.0' }) });
  r.git('checkout', '-qb', 'work');
  r.stage({ 'a.txt': 'x' });
  r.git('commit', '-qm', 'work');
  r.git('checkout', '-q', 'main');
  r.stage({ 'package.json': manifest() });
  r.git('commit', '-qm', 'main drops zod');
  r.git('checkout', '-q', 'work');
  const result = r.run(['--ci', '--base', 'main']);
  assert.equal(result.status, 0, result.stderr);
});

test('a manifest that is a link fails, at commit and in CI', (t) => {
  const r = repo(t, { 'shared.json': manifest({ zod: '4.1.0' }) });
  mkdirSync(join(r.root, 'web'));
  symlinkSync('../shared.json', join(r.root, 'web/package.json'));
  r.git('add', '-A');
  assert.match(denied(r.hook()), /web\/package\.json: is not a plain file/);
  r.git('commit', '-qm', 'link');
  assert.match(r.run(['--ci', '--base', 'HEAD~1']).stderr, /web\/package\.json: is not a plain file/);
});

test('the manifest name is read in any letter case', (t) => {
  const r = repo(t);
  r.stage({ 'web/Package.JSON': manifest({ zod: '4.1.0' }) });
  assert.match(denied(r.hook()), /web\/Package\.JSON: zod@4\.1\.0: no decision note/);
  const other = repo(t);
  other.stage({ 'CARGO.TOML': 'x' });
  assert.match(denied(other.hook()), /does not read: CARGO\.TOML/);
});

test('the other manifest formats of pnpm fail', (t) => {
  for (const file of ['package.yaml', 'web/package.json5']) {
    const r = repo(t);
    r.stage({ [file]: 'x' });
    assert.ok(denied(r.hook()).includes(`dependency file of a kind this check does not read: ${file}`), file);
  }
});

const newIn = (head, base = {}) => newDependencies(base, head).map(({ name, version }) => `${name} ${version}`);

test('an npm override counts, nested, with a version selector and with the "." key', () => {
  const overrides = { a: '1.0.0', 'b@^2': '2.1.0', '@s/c': { '.': '3.0.0', d: { 'e@1': '1.5.0' } } };
  assert.deepEqual(newIn({ overrides }), ['a 1.0.0', 'b 2.1.0', '@s/c 3.0.0', 'e 1.5.0']);
  assert.deepEqual(newIn({ overrides }, { overrides }), []);
});

test('an override that swaps in another package counts as that package', () => {
  assert.deepEqual(newIn({ overrides: { a: 'npm:@s/fork@2.0.0' } }), ['@s/fork 2.0.0']);
});

test('an npm reference to a direct dependency has that dependency version', () => {
  const dependencies = { a: '1.0.0' };
  assert.deepEqual(newIn({ dependencies, overrides: { p: { b: '$a' } } }, { dependencies }), ['b 1.0.0']);
  assert.deepEqual(newIn({ dependencies, overrides: { a: '$a' } }, { dependencies }), []);
});

test('a pnpm override counts for its target, and a removal does not', () => {
  const overrides = { 'qar@1>zoo': '2.0.0', 'foo@>=2': '2.5.0', '@s/p>@s/t@<3': '2.0.0', 'x:peer': '4.0.0', gone: '-' };
  assert.deepEqual(newIn({ pnpm: { overrides } }), ['zoo 2.0.0', 'foo 2.5.0', '@s/t 2.0.0', 'x 4.0.0']);
});

test('a yarn resolution counts for the last package of its key', () => {
  const resolutions = { 'd2/left-pad': '1.1.1', 'c/**/pad': '1.1.2', '@babel/core/@babel/generator': '7.3.4', 'lodash@^4': '4.17.21' };
  assert.deepEqual(newIn({ resolutions }), ['left-pad 1.1.1', 'pad 1.1.2', '@babel/generator 7.3.4', 'lodash 4.17.21']);
});

test('a catalog entry counts, at the top level and under workspaces', () => {
  assert.deepEqual(newIn({ catalog: { a: '1.0.0' }, catalogs: { t: { b: '2.0.0' } } }), ['a 1.0.0', 'b 2.0.0']);
  assert.deepEqual(newIn({ workspaces: { catalog: { c: '3.0.0' }, catalogs: { t: { d: '4.0.0' } } } }), ['c 3.0.0', 'd 4.0.0']);
  assert.deepEqual(newIn({ workspaces: ['packages/*'] }), []);
});

test('a catalog reference has the version of the catalog', () => {
  const head = { catalog: { a: '1.0.0' }, catalogs: { t: { b: '2.0.0' } }, dependencies: { a: 'catalog:', b: 'catalog:t' }, devDependencies: { a: 'catalog:default' } };
  assert.deepEqual(newIn(head), ['a 1.0.0', 'b 2.0.0']);
});

test('a bundled name that is a dependency is no new package', () => {
  const dependencies = { a: '1.0.0' };
  for (const field of ['bundleDependencies', 'bundledDependencies']) {
    assert.deepEqual(newIn({ dependencies, [field]: ['a'] }, { dependencies }), [], field);
    assert.deepEqual(newIn({ dependencies, [field]: true }, { dependencies }), [], field);
    assert.equal(newIn({ dependencies, [field]: ['b'] }, { dependencies }).length, 1, field);
  }
});

test('a field of the wrong shape names the file and the field', () => {
  assert.throws(() => newDependencies({}, { overrides: [] }), /package\.json: overrides: must be an object/);
  assert.throws(() => newDependencies({}, { resolutions: { a: 1 } }), /package\.json: resolutions\.a: must be text/);
  assert.throws(() => newDependencies({}, { bundleDependencies: 'a' }), /package\.json: bundleDependencies: must be a list of names or true or false/);
});

test('the commit hook asks for a note for an override', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': manifest({}, { overrides: { zod: '4.1.0' } }) });
  assert.match(denied(r.hook()), /package\.json: zod@4\.1\.0: no decision note/);
  r.stage({ [NOTE]: note() });
  allowed(r.hook());
});

test('a workspace package takes its catalog from the root package.json', (t) => {
  const r = repo(t, { 'package.json': manifest({}, { workspaces: { packages: ['web'], catalog: { zod: '4.1.0' } } }) });
  r.stage({ 'web/package.json': manifest({ zod: 'catalog:' }) });
  assert.match(denied(r.hook()), /web\/package\.json: zod@4\.1\.0: no decision note/);
  r.stage({ [NOTE]: note() });
  allowed(r.hook());
});

test('a reference this check cannot follow fails and says so', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': manifest({ zod: 'catalog:' }, { overrides: { a: '$missing' }, bundleDependencies: ['b'] }) });
  const reason = denied(r.hook());
  assert.match(reason, /zod: "catalog:" points to a catalog that no package\.json holds/);
  assert.match(reason, /a: "\$missing" names no direct dependency/);
  assert.match(reason, /b: is bundled and is not a dependency/);
});

const noticed = (result) => {
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.hookSpecificOutput, undefined);
  return out.systemMessage;
};

test('a change to a list this check does not read passes with a notice, at commit and in CI', (t) => {
  for (const file of ['pnpm-workspace.yaml', 'web/.yarnrc.yml', 'PNPM-Workspace.yaml']) {
    const r = repo(t);
    r.stage({ [file]: 'catalog:\n  zod: 4.1.0\n' });
    const notice = `dependency-note: ${file} is not read, so packages added there have no checked note`;
    assert.equal(noticed(r.hook()), notice);
    r.git('commit', '-qm', 'list');
    const ci = r.run(['--ci', '--base', 'HEAD~1']);
    assert.deepEqual([ci.status, ci.stdout, ci.stderr], [0, `${notice}\n`, ''], file);
  }
});

test('a refused commit still says which list was not read', (t) => {
  const r = repo(t);
  r.stage({ 'pnpm-workspace.yaml': 'x', 'package.json': manifest({ zod: '4.1.0' }) });
  const reason = denied(r.hook());
  assert.match(reason, /zod@4\.1\.0: no decision note/);
  assert.match(reason, /pnpm-workspace\.yaml is not read/);
  const ci = r.run(['--ci', '--base', 'HEAD']);
  assert.equal(ci.status, 0, ci.stderr);
});

test('a catalog reference to a list that is not read needs a note, and passes with one', (t) => {
  for (const file of ['pnpm-workspace.yaml', '.yarnrc.yml']) {
    const r = repo(t, { [file]: 'x' });
    r.stage({ 'web/package.json': manifest({ zod: 'catalog:' }) });
    assert.match(denied(r.hook()), /web\/package\.json: zod@catalog:: no decision note chooses zod/, file);
    r.stage({ [NOTE]: note() });
    allowed(r.hook());
  }
});

test('a catalog that package.json holds keeps its exact version, beside a list that is not read', (t) => {
  const r = repo(t, { 'pnpm-workspace.yaml': 'x', 'package.json': manifest({}, { catalog: { zod: '4.0.0' } }) });
  r.stage({ 'web/package.json': manifest({ zod: 'catalog:' }), [NOTE]: note() });
  assert.match(denied(r.hook()), /names zod@4\.1\.0, web\/package\.json has 4\.0\.0/);
});

test('a workspace version passes for a package of this repository, and only for one', (t) => {
  const r = repo(t, { 'packages/ui/package.json': manifest({}, { name: '@app/ui' }) });
  r.stage({ 'web/package.json': manifest({ '@app/ui': 'workspace:*' }) });
  allowed(r.hook());
  r.stage({ 'web/package.json': manifest({ zod: 'workspace:*' }) });
  assert.match(denied(r.hook()), /zod: "workspace:\*" names no package of this repository/);
  r.stage({ 'web/package.json': manifest({ '@app/ui': 'workspace:zod@*' }) });
  assert.match(denied(r.hook()), /@app\/ui/);
});

test('a package added in the same commit counts as one of the repository', (t) => {
  const r = repo(t);
  r.stage({ 'package.json': manifest({ '@app/ui': 'workspace:^' }), 'packages/ui/package.json': manifest({}, { name: '@app/ui' }) });
  allowed(r.hook());
});

test('file: and link: versions still fail', (t) => {
  const r = repo(t, { 'packages/ui/package.json': manifest({}, { name: 'ui' }) });
  r.stage({ 'package.json': manifest({ ui: 'file:packages/ui' }) });
  assert.match(denied(r.hook()), /ui@file:packages\/ui/);
});
