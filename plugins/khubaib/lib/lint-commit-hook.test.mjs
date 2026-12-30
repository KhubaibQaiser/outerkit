import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const EMAIL = ['t', 'example.invalid'].join('@');
const HOOK = fileURLToPath(new URL('./lint-commit-hook.mjs', import.meta.url));

const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function temp() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'lch-')));
  made.push(dir);
  return dir;
}

const home = temp();
const ENV = {
  ...process.env,
  HOME: home,
  OUTERKIT_STATE_DIR: join(home, 'state'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: EMAIL,
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: EMAIL,
};

const LINTER = `
const fs = require('node:fs');
const files = process.argv.slice(2);
fs.appendFileSync(process.env.LINT_RUNS, JSON.stringify({ cwd: process.cwd(), files }) + '\\n');
let bad = 0;
for (const file of files) {
  if (fs.readFileSync(file, 'utf8').includes('BAD')) { console.log(file + ': error rule no-bad'); bad = 1; }
}
process.exitCode = bad;
`;

const lintPackage = (script = 'node lint.cjs', extra = {}) => JSON.stringify({ name: 'fixture', scripts: { lint: script }, ...extra });

function repo(files = {}, { commit = true } = {}) {
  const root = temp();
  const runs = join(temp(), 'runs');
  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: ENV });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const write = (name, text) => {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  };
  const stage = (entries) => {
    for (const [name, text] of Object.entries(entries)) write(name, text);
    git('add', '-A');
  };
  git('init', '-q', '-b', 'main');
  stage({ 'package.json': lintPackage(), 'lint.cjs': LINTER, ...files });
  if (commit) git('commit', '-qm', 'first');
  const linted = () => (existsSync(runs) ? readFileSync(runs, 'utf8').trim().split('\n').map(JSON.parse) : []);
  return { root, git, write, stage, linted, env: { ...ENV, LINT_RUNS: runs } };
}

function hook(r, command = 'git commit -m x', { cwd = r.root, args = ['--tool', 'claude', '--commit-hook'], stdin } = {}) {
  const input = stdin ?? JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd, tool_input: { command } });
  const result = spawnSync(process.execPath, [HOOK, ...args], { input, encoding: 'utf8', env: r.env });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

function passes(result) {
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout, '');
}

function denied(result) {
  assert.equal(result.code, 0, result.stderr);
  const out = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  return out.permissionDecisionReason;
}

function blocked(result) {
  assert.equal(result.code, 2, result.stdout + result.stderr);
  assert.match(result.stderr, /commit is blocked/);
  return result.stderr;
}

const logged = (r) => readFileSync(join(r.env.OUTERKIT_STATE_DIR, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).at(-1);

test('a staged violation is denied with the file and rule named, and logged', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  const reason = denied(hook(r));
  assert.match(reason, new RegExp(`${join(r.root, 'a.js')}: error rule no-bad`));
  assert.deepEqual([logged(r).hook, logged(r).decision, logged(r).rule], ['lint-commit-hook:commit-hook', 'deny', 'lint']);
});

test('a clean commit passes and lints exactly the files it holds', () => {
  const r = repo({ 'old.js': 'BAD\n' });
  r.stage({ 'a.js': 'ok\n' });
  passes(hook(r));
  assert.deepEqual(r.linted(), [{ cwd: r.root, files: [join(r.root, 'a.js')] }]);
  assert.equal(logged(r).decision, 'allow');
});

test('a Bash call that is not a commit never starts the lint', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  for (const command of ['git status', 'echo commit', 'git log --grep=commit', 'git commit --dry-run', 'ls']) passes(hook(r, command));
  passes(hook(r, '', { stdin: JSON.stringify({ tool_name: 'Read', cwd: r.root, tool_input: {} }) }));
  assert.deepEqual(r.linted(), []);
});

test('no staged files, a deletion, a link and a submodule start no lint', () => {
  const r = repo({ 'gone.js': 'ok\n' });
  passes(hook(r));
  r.git('rm', '-q', 'gone.js');
  symlinkSync('nowhere', join(r.root, 'link.js'));
  r.git('add', 'link.js');
  r.git('update-index', '--add', '--cacheinfo', `160000,${r.git('rev-parse', 'HEAD').trim()},sub.js`);
  passes(hook(r));
  assert.deepEqual(r.linted(), []);
});

test('only JavaScript and TypeScript files are handed to the lint', () => {
  const r = repo();
  r.stage({ 'a.md': 'BAD\n', 'a.json': '"BAD"\n' });
  passes(hook(r));
  assert.deepEqual(r.linted(), []);
  const names = ['a.js', 'a.jsx', 'a.ts', 'a.tsx', 'a.mjs', 'a.cjs', 'a.mts', 'a.cts'];
  r.stage(Object.fromEntries(names.map((name) => [name, 'ok\n'])));
  passes(hook(r));
  assert.deepEqual(r.linted()[0].files.sort(), names.map((name) => join(r.root, name)).sort());
});

test('each package is linted once, and only the failing one is reported', () => {
  const r = repo({ 'packages/a/package.json': lintPackage('node ../../lint.cjs'), 'packages/b/package.json': lintPackage('node ../../lint.cjs') });
  r.stage({ 'packages/a/one.js': 'ok\n', 'packages/a/src/two.js': 'ok\n', 'packages/b/one.js': 'BAD\n', 'packages/b/two.js': 'ok\n' });
  const reason = denied(hook(r, 'git commit -m x && git commit -m y'));
  assert.deepEqual(r.linted().map((run) => [run.cwd, run.files.length]).sort(), [[join(r.root, 'packages/a'), 2], [join(r.root, 'packages/b'), 2]]);
  assert.match(reason, /packages\/b\/one\.js: error rule no-bad/);
  assert.doesNotMatch(reason, /packages\/a/);
});

test('a package without a lint command is silent', () => {
  const r = repo({ 'package.json': '{"name":"fixture"}' });
  r.stage({ 'a.js': 'BAD\n' });
  passes(hook(r));
  assert.deepEqual(r.linted(), []);
});

test('paths with spaces and a leading dash reach the lint whole', () => {
  const r = repo();
  r.stage({ '-dash.js': 'BAD\n', 'my dir/a b.js': 'ok\n' });
  denied(hook(r));
  assert.deepEqual(r.linted()[0].files.sort(), [join(r.root, '-dash.js'), join(r.root, 'my dir/a b.js')]);
});

test('git -C and cd lead to the repository that commits', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n', 'sub/x.txt': '' });
  const cwd = temp();
  denied(hook(r, `git -C "${r.root}" commit -m x`, { cwd }));
  denied(hook(r, `cd "${r.root}/sub" && git commit -m x`, { cwd }));
});

test('git commit -a and an add before the commit are judged', () => {
  const r = repo({ 'a.js': 'ok\n' });
  r.write('a.js', 'BAD\n');
  passes(hook(r));
  denied(hook(r, 'git commit -am x'));
  denied(hook(r, 'git add a.js && git commit -m x'));
});

test('--amend judges the files of the amended commit too', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  r.git('commit', '-qm', 'second');
  passes(hook(r));
  assert.match(denied(hook(r, 'git commit --amend --no-edit')), /a\.js: error rule no-bad/);
});

test('a first commit is judged', () => {
  const r = repo({ 'a.js': 'BAD\n' }, { commit: false });
  assert.match(denied(hook(r)), /a\.js: error rule no-bad/);
});

test('a merge in progress is left alone, as the other commit gates leave it', () => {
  const r = repo();
  r.git('checkout', '-qb', 'other');
  r.stage({ 'a.js': 'BAD\n' });
  r.git('commit', '-qm', 'other');
  r.git('checkout', '-q', 'main');
  r.git('merge', '--no-ff', '--no-commit', '-q', 'other');
  passes(hook(r));
  assert.deepEqual(r.linted(), []);
});

test('a held file that differs on disk from what is staged is denied and named', () => {
  const r = repo();
  r.stage({ 'my dir/a.js': 'BAD\n' });
  r.write('my dir/a.js', 'ok\n');
  for (const command of ['git commit -m x', 'git add other.js && git commit -m x', 'git commit -am x']) {
    const reason = denied(hook(r, command));
    assert.match(reason, /my dir\/a\.js/);
    assert.match(reason, /stage it|set the other change aside/);
  }
  assert.equal(logged(r).rule, 'unstaged-change');
  assert.deepEqual(r.linted(), []);
});

test('a staged file that is deleted on disk is denied', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  rmSync(join(r.root, 'a.js'));
  assert.match(denied(hook(r)), /a\.js/);
});

test('a staged change that was reverted on disk is still caught when the command stages something else', () => {
  const r = repo({ 'a.js': 'ok\n' });
  r.stage({ 'a.js': 'BAD\n' });
  r.write('a.js', 'ok\n');
  r.write('b.js', 'ok\n');
  assert.match(denied(hook(r, 'git add b.js && git commit -m x')), /a\.js/);
});

test('a staged file whose folder is gone from disk is denied, not a fault', () => {
  const r = repo();
  r.stage({ 'sub/a.js': 'BAD\n' });
  rmSync(join(r.root, 'sub'), { recursive: true });
  assert.match(denied(hook(r)), /sub\/a\.js/);
});

test('part of a file may be staged where no lint would run', () => {
  const unlinted = repo({ 'package.json': '{"name":"fixture"}' });
  unlinted.stage({ 'a.js': 'BAD\n' });
  unlinted.write('a.js', 'ok\n');
  passes(hook(unlinted));
  const docsOnly = repo();
  docsOnly.stage({ 'a.md': 'one\n' });
  docsOnly.write('a.md', 'two\n');
  passes(hook(docsOnly));
  assert.deepEqual(docsOnly.linted(), []);
});

test('any file of a linted package that differs from what is staged is denied', () => {
  const r = repo();
  r.stage({ 'a.js': 'ok\n', 'config.json': '1\n' });
  r.write('config.json', '2\n');
  assert.match(denied(hook(r)), /config\.json/);
});

test('an unstaged change to a file the commit does not hold, or a new timestamp, does not stop it', () => {
  const r = repo({ 'other.js': 'ok\n' });
  r.stage({ 'a.js': 'ok\n' });
  r.write('other.js', 'BAD\n');
  utimesSync(join(r.root, 'a.js'), new Date(0), new Date(0));
  passes(hook(r));
});

test('a lint script that rewrites a staged file does not let the staged text through', () => {
  const r = repo({ 'fix.cjs': "require('node:fs').writeFileSync(process.argv[2], 'ok\\n')", 'package.json': lintPackage('node fix.cjs') });
  r.stage({ 'a.js': 'BAD\n' });
  assert.match(denied(hook(r)), /a\.js/);
});

test('very long lint output is cut, with every failing package still named', () => {
  const loud = (name) => `for (let i = 0; i < 4000; i++) console.log('${name} line ' + i); console.log('${name} last'); process.exitCode = 1;`;
  const r = repo({
    'packages/a/package.json': lintPackage('node loud.cjs'),
    'packages/a/loud.cjs': loud('AAA'),
    'packages/b/package.json': lintPackage('node loud.cjs'),
    'packages/b/loud.cjs': loud('BBB'),
  });
  r.stage({ 'packages/a/x.js': '\n', 'packages/b/x.js': '\n' });
  const reason = denied(hook(r));
  assert.ok(reason.length < 10000, String(reason.length));
  for (const kept of ['AAA line 0', 'AAA last', 'BBB line 0', 'BBB last', 'characters cut']) assert.ok(reason.includes(kept), kept);
});

const quotedBytes = (files) => files.reduce((sum, file) => sum + Buffer.byteLength(`'${file.replaceAll("'", "'\\''")}'`) + 1, 0);

test('a commit too large for one command line is linted in batches, and every batch counts', () => {
  const r = repo();
  const folder = `${"é'".repeat(60)}/${'é'.repeat(100)}`;
  const names = Array.from({ length: 300 }, (_, i) => `${folder}/${String(i).padStart(3, '0')}.js`);
  r.stage(Object.fromEntries(names.map((name, i) => [name, i === 0 || i === names.length - 1 ? 'BAD\n' : 'ok\n'])));
  const reason = denied(hook(r));
  assert.match(reason, /000\.js: error rule no-bad/);
  assert.match(reason, /299\.js: error rule no-bad/);
  assert.doesNotMatch(reason, /> node lint\.cjs/);
  const runs = r.linted();
  assert.ok(runs.length > 1, String(runs.length));
  for (const run of runs) assert.ok(quotedBytes(run.files) < 131072, String(quotedBytes(run.files)));
  assert.deepEqual(runs.flatMap((run) => run.files).sort(), names.map((name) => join(r.root, name)));
});

test('short lint output is shown once, whole', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  const reason = denied(hook(r));
  assert.equal(reason.split('error rule no-bad').length, 2);
  assert.doesNotMatch(reason, /characters cut/);
});

test('a very long fault is cut and keeps the command and the last line', () => {
  const loud = "for (let i = 0; i < 4000; i++) console.log('noise ' + i); console.log('last words'); process.exitCode = 2;";
  const r = repo({ 'package.json': lintPackage('node loud.cjs'), 'loud.cjs': loud });
  r.stage({ 'a.js': 'ok\n' });
  const message = blocked(hook(r));
  assert.ok(message.length < 10000, String(message.length));
  for (const kept of ['npm run lint --', 'last words', 'characters cut']) assert.ok(message.includes(kept), kept);
});

test('a very long list of partly staged files is cut', () => {
  const r = repo();
  const names = Array.from({ length: 200 }, (_, i) => `${'d'.repeat(100)}/${i}.js`);
  r.stage(Object.fromEntries(names.map((name) => [name, 'ok\n'])));
  for (const name of names) r.write(name, 'changed\n');
  const reason = denied(hook(r));
  assert.ok(reason.length < 10000, String(reason.length));
  assert.match(reason, /characters cut[\s\S]*set the other change aside/);
});

test('a partly staged file held by two commits is named once', () => {
  const r = repo();
  r.stage({ 'a.js': 'ok\n' });
  r.write('a.js', 'changed\n');
  assert.equal(denied(hook(r, 'git commit -m x && git commit -m y')).split('a.js').length, 2);
});

test('a link turned into a file and then changed on disk is denied', () => {
  const r = repo();
  symlinkSync('nowhere', join(r.root, 'a.js'));
  r.git('add', 'a.js');
  r.git('commit', '-qm', 'link');
  rmSync(join(r.root, 'a.js'));
  r.stage({ 'a.js': 'BAD\n' });
  r.write('a.js', 'ok\n');
  assert.match(denied(hook(r)), /a\.js/);
});

for (const [flag, clear] of [['--assume-unchanged', '--no-assume-unchanged'], ['--skip-worktree', '--no-skip-worktree']]) {
  test(`a staged file marked ${flag} is denied and the command that clears it is given`, () => {
    const r = repo();
    r.stage({ 'my dir/a.js': 'BAD\n' });
    r.git('update-index', flag, 'my dir/a.js');
    r.write('my dir/a.js', 'ok\n');
    for (const command of ['git add -A && git commit -m x', 'git commit -am x']) assert.match(denied(hook(r, command)), /update-index/);
    const reason = denied(hook(r));
    assert.ok(reason.includes(`git -C '${r.root}' update-index ${clear} -- 'my dir/a.js'`), reason);
    assert.equal(logged(r).rule, 'ignored-change');
    assert.deepEqual(r.linted(), []);
  });
}

test('a file with both marks is given both commands', () => {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  r.git('update-index', '--assume-unchanged', 'a.js');
  r.git('update-index', '--skip-worktree', 'a.js');
  const reason = denied(hook(r));
  assert.match(reason, /--no-assume-unchanged -- 'a\.js'/);
  assert.match(reason, /--no-skip-worktree -- 'a\.js'/);
});

test('marked files that are not staged do not stop a commit', () => {
  const r = repo({ 'left/out.js': 'BAD\n', 'kept.js': 'ok\n' });
  r.git('update-index', '--skip-worktree', 'left/out.js');
  rmSync(join(r.root, 'left'), { recursive: true });
  r.git('update-index', '--assume-unchanged', 'kept.js');
  r.stage({ 'a.js': 'ok\n' });
  passes(hook(r));
  assert.deepEqual(r.linted().map((run) => run.files), [[join(r.root, 'a.js')]]);
});

test('a marked staged file that no lint reads does not stop a commit', () => {
  const r = repo();
  r.stage({ 'a.js': 'ok\n', 'data.json': '{}\n' });
  r.git('update-index', '--assume-unchanged', 'data.json');
  passes(hook(r));
});

test('a marked staged file whose name looks like a path pattern is denied', () => {
  const r = repo();
  r.write(':x.js', 'BAD\n');
  r.git('--literal-pathspecs', 'add', '--', ':x.js');
  r.write(':x.js', 'ok\n');
  r.git('--literal-pathspecs', 'update-index', '--assume-unchanged', ':x.js');
  assert.match(denied(hook(r)), /:x\.js/);
});

test('a marked staged file is found among more names than one command line takes', () => {
  const r = repo();
  const folder = Array(4).fill('é'.repeat(100)).join('/');
  const names = Array.from({ length: 2800 }, (_, i) => `${folder}/${String(i).padStart(4, '0')}.js`);
  r.stage(Object.fromEntries(names.map((name) => [name, 'ok\n'])));
  r.git('update-index', '--assume-unchanged', names.at(-1));
  assert.match(denied(hook(r)), /2799\.js/);
});

test('a renamed file with a staged violation and a clean disk copy is denied', () => {
  const body = Array.from({ length: 20 }, (_, i) => `const line${i} = ${i};\n`).join('');
  const r = repo({ 'a.js': body });
  r.git('mv', 'a.js', 'b.js');
  r.stage({ 'b.js': `${body}BAD\n` });
  r.write('b.js', body);
  assert.match(denied(hook(r)), /b\.js/);
});

test('a missing node_modules blocks the commit and names the cause', () => {
  const r = repo({ 'package.json': lintPackage('node lint.cjs', { devDependencies: { eslint: '10.17.0' } }) });
  r.stage({ 'a.js': 'ok\n' });
  assert.match(blocked(hook(r)), /node_modules is missing/);
  assert.equal(logged(r).decision, 'error');
});

test('a linter that cannot give a result blocks the commit', () => {
  const r = repo({ 'package.json': lintPackage('node broken.cjs'), 'broken.cjs': "console.log('broken-config'); process.exitCode = 2;" });
  r.stage({ 'a.js': 'ok\n' });
  assert.match(blocked(hook(r)), /broken-config/);
});

test('a fault in the hook itself blocks the commit', () => {
  const r = repo();
  blocked(hook(r, '', { stdin: 'not json' }));
  blocked(hook(r, '', { stdin: '{"tool_name":"Bash","tool_input":{}}' }));
  blocked(hook(r, 'cd "$SOMEWHERE" && git commit -m x'));
  blocked(hook(r, 'git commit', { args: ['--tool', 'nope', '--commit-hook'] }));
});

test('without --commit-hook it prints its usage and fails', () => {
  const result = hook(repo(), 'git commit', { args: [] });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /usage/);
});

const decisions = (r) => readFileSync(join(r.env.OUTERKIT_STATE_DIR, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).map(({ decision, rule }) => [decision, rule]);

function switched(text) {
  const r = repo();
  r.stage({ 'a.js': 'BAD\n' });
  r.env = { ...r.env, XDG_CONFIG_HOME: temp(), OUTERKIT_STATE_DIR: temp() };
  mkdirSync(join(r.root, '.outerkit'));
  writeFileSync(join(r.root, '.outerkit', 'guardrails.json'), text);
  return r;
}

test('the lint-commit switch set to off lets the commit pass, runs no lint and logs one switched-off line', () => {
  const r = switched('{"version":1,"switches":{"lint-commit":"off"}}');
  passes(hook(r));
  assert.deepEqual(r.linted(), []);
  assert.deepEqual(decisions(r), [['switched-off', 'lint-commit']]);
});

test('the lint-commit switch set to on keeps the check', () => {
  const r = switched('{"version":1,"switches":{"lint-commit":"on"}}');
  assert.match(hook(r).stdout, /no-bad/);
});

test('a broken layer file leaves the lint check on', () => {
  const r = switched('{"version":1,"switches":{"lint-commit":"off"');
  assert.match(hook(r).stdout, /no-bad/);
});

test('a switched-off check logs nothing about a git command that commits nothing', () => {
  const r = switched('{"version":1,"switches":{"lint-commit":"off"}}');
  passes(hook(r, 'git status'));
  assert.deepEqual(decisions(r), [['allow', undefined]]);
});


const eslintBin = (knowsOption) => `#!/usr/bin/env node
const fs = require('node:fs');
let args = process.argv.slice(2);
if (${!knowsOption} && args.includes('--no-warn-ignored')) { console.log("Invalid option '--no-warn-ignored'"); process.exit(2); }
if (args.includes('--version')) process.exit(0);
const quiet = args.includes('--no-warn-ignored');
args = args.filter((arg) => arg !== '--no-warn-ignored' && arg !== '--max-warnings' && arg !== '0');
let errors = 0;
let warnings = 0;
for (const file of args) {
  if (file.includes('ignored')) {
    if (!quiet) { console.log(file + ': warning File ignored'); warnings += 1; }
    continue;
  }
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('BAD')) { console.log(file + ': error rule no-bad'); errors += 1; }
  if (text.includes('MEH')) { console.log(file + ': warning rule no-meh'); warnings += 1; }
}
process.exitCode = errors + warnings > 0 ? 1 : 0;
`;

function eslintRepo({ script = 'eslint --max-warnings 0', knowsOption = true, hoisted = false } = {}) {
  const folder = hoisted ? 'packages/a/' : '';
  const r = repo({ '.gitignore': 'node_modules\n', [`${folder}package.json`]: lintPackage(script) });
  const bin = join(r.root, 'node_modules', '.bin', 'eslint');
  r.write('node_modules/.bin/eslint', eslintBin(knowsOption));
  chmodSync(bin, 0o755);
  return { ...r, add: (files) => r.stage(Object.fromEntries(Object.entries(files).map(([name, text]) => [folder + name, text]))) };
}

for (const [layout, hoisted] of [['its own', false], ['a hoisted', true]]) {
  test(`a commit holding only a file ESLint ignores passes, with ${layout} node_modules`, () => {
    const r = eslintRepo({ hoisted });
    r.add({ 'ignored.js': 'ok\n', 'ignored with space.js': 'ok\n', '-ignored.js': 'ok\n' });
    passes(hook(r));
  });
}

test('an ignored file does not hide the lint error of another file', () => {
  const r = eslintRepo();
  r.add({ 'ignored.js': 'ok\n', '-odd name.js': 'BAD\n' });
  const reason = denied(hook(r));
  assert.match(reason, /-odd name\.js: error rule no-bad/);
  assert.doesNotMatch(reason, /File ignored/);
});

test('a real warning still blocks under --max-warnings 0', () => {
  const r = eslintRepo();
  r.add({ 'a.js': 'MEH\n' });
  assert.match(denied(hook(r)), /warning rule no-meh/);
});

test('an ESLint without the option is run as before', () => {
  const r = eslintRepo({ knowsOption: false });
  r.add({ 'a.js': 'ok\n' });
  passes(hook(r));
  r.add({ 'ignored.js': 'ok\n' });
  assert.match(denied(hook(r)), /File ignored/);
});

for (const script of ['node lint.cjs', 'eslint && node lint.cjs', 'eslint; node lint.cjs', 'eslint | node lint.cjs', 'eslint\nnode lint.cjs', 'eslint --max-warnings 0 --', 'eslint-wrapper', 'biome lint']) {
  test(`the lint script ${JSON.stringify(script)} is given only the file names`, () => {
    const r = eslintRepo({ script });
    const seen = join(temp(), 'seen');
    r.write('node_modules/.bin/eslint', `#!/bin/sh\nprintf '%s\\n' "$@" >>'${seen}'\n`);
    for (const name of ['eslint-wrapper', 'biome']) {
      r.write(`node_modules/.bin/${name}`, `#!/bin/sh\nprintf '%s\\n' "$@" >>'${seen}'\n`);
      chmodSync(join(r.root, 'node_modules', '.bin', name), 0o755);
    }
    r.add({ 'a.js': 'ok\n' });
    passes(hook(r));
    const args = [existsSync(seen) ? readFileSync(seen, 'utf8') : '', JSON.stringify(r.linted())].join('');
    assert.match(args, /a\.js/);
    assert.doesNotMatch(args, /no-warn-ignored/);
  });
}
