import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';

import { LayerError } from './layers.mjs';
import { findProjectRoot, loadProjectLayer, projectDirs } from './project-layer.mjs';
import './test-temp.mjs';

const EMAIL = ['t', 'example.invalid'].join('@');
const temp = (prefix = 'project layer ') => realpathSync(mkdtempSync(join(tmpdir(), prefix)));
const FILE = '.outerkit/guardrails.json';
const gitEnv = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: EMAIL, GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: EMAIL });

function write(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function git(root, ...args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: gitEnv() });
  assert.equal(r.status, 0, r.stderr);
}

function repo() {
  const root = temp();
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'first');
  return root;
}

function markerOf(root) {
  const r = spawnSync('git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-path', 'outerkit-work.json'], { encoding: 'utf8', env: gitEnv() });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.replace(/\n$/, '');
}

function workflowWorktree(marker = {}) {
  const main = repo();
  const worktree = join(temp(), 'builder tree');
  git(main, 'worktree', 'add', '-q', worktree, '-b', 'feature');
  mkdirSync(join(worktree, 'plan'));
  const text = typeof marker === 'string' ? marker : JSON.stringify({ planFolder: 'plan', role: 'builder', mainCheckout: main, ...marker });
  writeFileSync(markerOf(worktree), text);
  return { main, worktree };
}

const load = (root, names = ['guardrails.json']) => loadProjectLayer(join(root, '.outerkit'), names).files;

function withEnv(values, fn) {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function refuses(fn, path) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof LayerError, `${error}`);
    assert.equal(error.layer, 'project');
    assert.equal(error.file, path);
    assert.ok(error.message.includes(path), error.message);
    return true;
  });
}

test('a file in the working tree is read, edited and not committed included', () => {
  const root = repo();
  write(root, FILE, 'committed');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'switches');
  write(root, FILE, 'edited');
  assert.deepEqual(load(root), { 'guardrails.json': 'edited' });
});

test('a file that exists only on a feature branch is read while that branch is out', () => {
  const root = repo();
  git(root, 'checkout', '-q', '-b', 'feature');
  write(root, FILE, 'branch only');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'switches');
  assert.deepEqual(load(root), { 'guardrails.json': 'branch only' });
});

test('a file that does not exist is absent, and names with folders work', () => {
  const root = repo();
  write(root, '.outerkit/rules/a.md', 'rule');
  write(root, '.outerkit/notes..md', 'two dots inside a name');
  assert.deepEqual(load(root, ['rules/a.md', 'lessons.md', 'rules/b.md', 'notes..md']), { 'rules/a.md': 'rule', 'notes..md': 'two dots inside a name' });
});

test('a folder with no .outerkit/ gives no files and no error', () => {
  const root = repo();
  assert.deepEqual(load(root), {});
  assert.deepEqual(projectDirs(root, root), []);
});

test('a file that cannot be read throws and names the path', () => {
  const root = repo();
  mkdirSync(join(root, FILE), { recursive: true });
  refuses(() => load(root), join(root, FILE));
  write(root, '.outerkit/skills.json', 'x');
  chmodSync(join(root, '.outerkit/skills.json'), 0);
  if (process.getuid() !== 0) refuses(() => load(root, ['skills.json']), join(root, '.outerkit/skills.json'));
  write(root, '.outerkit/rules', 'a file where a folder is meant');
  refuses(() => load(root, ['rules/a.md']), join(root, '.outerkit/rules/a.md'));
});

test('a .outerkit that is a file, a link or a dangling link is refused', () => {
  for (const make of [
    (path) => writeFileSync(path, 'x'),
    (path) => symlinkSync(temp(), path),
    (path) => symlinkSync('/nonexistent/outerkit', path),
  ]) {
    const root = repo();
    make(join(root, '.outerkit'));
    refuses(() => load(root), join(root, '.outerkit'));
    refuses(() => projectDirs(root, root), join(root, '.outerkit'));
  }
});

test('a link inside .outerkit/ that points outside it is refused', () => {
  const root = repo();
  write(root, 'outside.json', 'outside');
  mkdirSync(join(root, '.outerkit'));
  symlinkSync(join(root, 'outside.json'), join(root, FILE));
  refuses(() => load(root), join(root, FILE));
  symlinkSync(root, join(root, '.outerkit/rules'));
  refuses(() => load(root, ['rules/outside.json']), join(root, '.outerkit/rules/outside.json'));
  symlinkSync('/nonexistent/file', join(root, '.outerkit/skills.json'));
  refuses(() => load(root, ['skills.json']), join(root, '.outerkit/skills.json'));
});

test('a link inside .outerkit/ that stays inside it is read', () => {
  const root = repo();
  write(root, '.outerkit/real.json', 'inside');
  symlinkSync('real.json', join(root, FILE));
  assert.deepEqual(load(root), { 'guardrails.json': 'inside' });
});

test('a name that could leave the folder is refused, whether or not the file exists', () => {
  const root = repo();
  write(root, 'outside.json', 'outside');
  write(root, FILE, 'x');
  for (const name of ['../outside.json', 'rules/../../outside.json', '..', '../missing', join(root, 'outside.json')]) {
    refuses(() => load(root, [name]), name);
  }
});

test('findProjectRoot gives the top folder of the repository holding cwd', () => {
  const root = repo();
  mkdirSync(join(root, 'a b/c'), { recursive: true });
  assert.equal(findProjectRoot(join(root, 'a b/c')), root);
});

test('findProjectRoot gives null outside a git repository', () => {
  assert.equal(findProjectRoot(temp()), null);
});

test('findProjectRoot is not misled by the GIT_DIR a git hook sets', () => {
  const root = repo();
  mkdirSync(join(root, 'src'));
  withEnv({ GIT_DIR: join(root, '.git'), GIT_WORK_TREE: join(root, 'src') }, () => {
    assert.equal(findProjectRoot(join(root, 'src')), root);
  });
});

test('git missing is an error, not "outside a repository"', () => {
  const root = repo();
  withEnv({ PATH: temp() }, () => {
    assert.throws(() => findProjectRoot(root), /could not run git.*ENOENT/);
  });
});

test('git failing is an error, not "outside a repository"', () => {
  const root = repo();
  const fails = (result) => ({ git: () => ({ status: 128, stdout: '', stderr: '', ...result }) });
  assert.throws(() => findProjectRoot(root, fails({ stderr: "fatal: detected dubious ownership in repository\n" })), /dubious ownership/);
  assert.throws(() => findProjectRoot(root, fails({ stderr: 'fatal: not a git repository: (null)\n' })), /not a git repository/);
  assert.throws(() => findProjectRoot(root, fails({ status: null, signal: 'SIGKILL' })), /SIGKILL/);
  const broken = temp();
  writeFileSync(join(broken, '.git'), 'gitdir: /nonexistent/gitdir\n');
  assert.throws(() => findProjectRoot(broken), /git rev-parse/);
  assert.throws(() => findProjectRoot(join(root, 'no such folder')), /git rev-parse/);
});

test('from a workflow worktree the main checkout is the project, and its uncommitted file is read', () => {
  const { main, worktree } = workflowWorktree();
  write(main, FILE, 'main, not committed');
  write(worktree, FILE, 'worktree copy');
  const root = findProjectRoot(worktree);
  assert.equal(root, main);
  const [nearest] = projectDirs(worktree, root);
  assert.deepEqual(loadProjectLayer(nearest, ['guardrails.json']).files, { 'guardrails.json': 'main, not committed' });
});

test('from a package in a workflow worktree the main checkout folders are listed, not the worktree ones', () => {
  const { main, worktree } = workflowWorktree();
  write(main, FILE, 'root');
  write(main, `packages/app/${FILE}`, 'package');
  write(worktree, `packages/app/src/${FILE}`, 'worktree copy');
  assert.deepEqual(projectDirs(join(worktree, 'packages/app/src'), main), [join(main, 'packages/app/.outerkit'), join(main, '.outerkit')]);
});

test('a marker naming a folder that does not exist or is not a repository is an error', () => {
  const inside = repo();
  mkdirSync(join(inside, 'sub'));
  for (const [mainCheckout, message] of [
    ['/nonexistent/main', /not a folder/],
    [temp(), /is not a repository/],
    [join(inside, 'sub'), /is not a repository/],
  ]) {
    const { worktree } = workflowWorktree({ mainCheckout });
    assert.throws(() => findProjectRoot(worktree), message, mainCheckout);
  }
});

test('a damaged marker is an error', () => {
  const { main, worktree } = workflowWorktree('{ not json');
  assert.throws(() => findProjectRoot(worktree), /marker file .* can't be read/);
  assert.throws(() => projectDirs(worktree, main), /marker file .* can't be read/);
});

test('projectDirs lists the package folder then the root, nearest first, and skips folders without one', () => {
  const root = repo();
  write(root, FILE, 'root');
  write(root, `packages/app/${FILE}`, 'package');
  mkdirSync(join(root, 'packages/app/src'));
  const expected = [join(root, 'packages/app/.outerkit'), join(root, '.outerkit')];
  assert.deepEqual(projectDirs(join(root, 'packages/app/src'), root), expected);
  const link = join(temp(), 'link');
  symlinkSync(join(root, 'packages/app'), link);
  assert.deepEqual(projectDirs(link, root), expected);
});

test('projectDirs refuses a cwd that is not under the root', () => {
  const root = repo();
  assert.throws(() => projectDirs(temp(), root), /is not inside/);
});

test('loadProjectLayer runs no git command', () => {
  const root = repo();
  write(root, FILE, 'x');
  const bin = temp('bin-');
  const ran = join(bin, 'ran');
  writeFileSync(join(bin, 'git'), `#!/bin/sh\n: > '${ran}'\nexit 1\n`, { mode: 0o755 });
  withEnv({ PATH: bin }, () => {
    assert.deepEqual(load(root), { 'guardrails.json': 'x' });
    assert.equal(existsSync(ran), false);
    assert.throws(() => findProjectRoot(root));
    assert.equal(existsSync(ran), true);
  });
});

test('the test helpers leave a repository named by GIT_DIR and friends alone', () => {
  const decoy = repo();
  const head = () => readFileSync(join(decoy, '.git/refs/heads/main'), 'utf8');
  const before = head();
  withEnv({ GIT_DIR: join(decoy, '.git'), GIT_WORK_TREE: decoy, GIT_INDEX_FILE: join(decoy, '.git/index'), GIT_COMMON_DIR: join(decoy, '.git'), GIT_OBJECT_DIRECTORY: join(decoy, '.git/objects') }, () => {
    const root = repo();
    assert.equal(existsSync(join(root, '.git/refs/heads/main')), true);
  });
  assert.equal(head(), before);
});

test('the marker must name a worktree of this repository, by absolute or relative path', () => {
  const other = repo();
  for (const relativeName of [false, true]) {
    const { main, worktree } = workflowWorktree();
    const mainCheckout = relativeName ? relative(worktree, other) : other;
    writeFileSync(markerOf(worktree), JSON.stringify({ planFolder: 'plan', role: 'builder', mainCheckout }));
    const message = new RegExp(`marker file ${markerOf(worktree)} .*not a worktree of this repository`);
    assert.throws(() => findProjectRoot(worktree), message);
    assert.throws(() => projectDirs(worktree, other), message);
    assert.throws(() => projectDirs(worktree, main), message);
    withEnv({ GIT_COMMON_DIR: join(other, '.git') }, () => {
      assert.throws(() => findProjectRoot(worktree), message);
    });
  }
});

test('a damaged .git is an error, alone or inside another repository', () => {
  for (const damage of [
    (dir) => {
      git(dir, 'init', '-q');
      rmSync(join(dir, '.git/HEAD'));
    },
    (dir) => mkdirSync(join(dir, '.git')),
    (dir) => symlinkSync('/nonexistent/gitdir', join(dir, '.git')),
  ]) {
    for (const parent of [temp(), repo()]) {
      const dir = join(parent, 'damaged');
      mkdirSync(join(dir, 'src'), { recursive: true });
      damage(dir);
      assert.throws(() => findProjectRoot(join(dir, 'src')), /is damaged or cannot be read/, parent);
    }
  }
});

test('a damaged .git is an error even when a marker there names the repository around it', () => {
  const outer = repo();
  const dir = join(outer, 'damaged');
  mkdirSync(join(dir, '.git'), { recursive: true });
  mkdirSync(join(dir, 'plan'));
  writeFileSync(join(dir, '.git/outerkit-work.json'), JSON.stringify({ planFolder: 'plan', role: 'builder', mainCheckout: outer }));
  assert.throws(() => findProjectRoot(dir), /is damaged or cannot be read/);
  assert.throws(() => projectDirs(dir, outer), /is damaged or cannot be read/);
});

test('a git that cannot say where the marker is makes the project an error, not a plain checkout', () => {
  const { main, worktree } = workflowWorktree();
  const bin = temp();
  const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  writeFileSync(join(bin, 'git'), `#!/bin/sh\ncase "$*" in *--resolve-git-dir*) exit 3 ;; esac\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  withEnv({ PATH: `${bin}:${process.env.PATH}` }, () => {
    assert.throws(() => findProjectRoot(worktree), /can't say where outerkit keeps its marker/);
    assert.throws(() => projectDirs(worktree, main), /can't say where outerkit keeps its marker/);
  });
});

test('a core.worktree that points elsewhere is named as a possible cause', () => {
  const root = repo();
  git(root, 'config', 'core.worktree', temp());
  assert.throws(() => findProjectRoot(root), /or core\.worktree points elsewhere/);
});

test('a marker may name another worktree of this repository', () => {
  const { main, worktree } = workflowWorktree();
  const second = join(temp(), 'second');
  git(main, 'worktree', 'add', '-q', second, '-b', 'second');
  writeFileSync(markerOf(worktree), JSON.stringify({ planFolder: 'plan', role: 'builder', mainCheckout: second }));
  assert.equal(findProjectRoot(worktree), second);
});

test('a submodule and a plain worktree are their own project', () => {
  const root = repo();
  git(root, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', repo(), 'sub');
  assert.equal(findProjectRoot(join(root, 'sub')), join(root, 'sub'));
  const worktree = join(temp(), 'plain');
  git(root, 'worktree', 'add', '-q', worktree, '-b', 'plain');
  assert.equal(findProjectRoot(worktree), worktree);
});

test('a linked package folder in the main checkout that leads outside the project is refused', () => {
  const { main, worktree } = workflowWorktree();
  const outside = temp();
  write(outside, `app/${FILE}`, 'outside');
  mkdirSync(join(worktree, 'packages/app/src'), { recursive: true });
  symlinkSync(outside, join(main, 'packages'));
  for (const cwd of ['packages/app', 'packages/app/src']) {
    assert.throws(() => projectDirs(join(worktree, cwd), main), /leads outside the project/, cwd);
  }
});

test('a linked package folder that stays inside the project is followed', () => {
  const { main, worktree } = workflowWorktree();
  write(main, `apps/app/${FILE}`, 'inside');
  mkdirSync(join(worktree, 'packages'));
  mkdirSync(join(worktree, 'packages/app'));
  mkdirSync(join(main, 'packages'));
  symlinkSync(join(main, 'apps/app'), join(main, 'packages/app'));
  assert.deepEqual(projectDirs(join(worktree, 'packages/app'), main), [join(main, 'packages/app/.outerkit')]);
});

test('a folder in the worktree that is a file in the main checkout has no .outerkit there', () => {
  const { main, worktree } = workflowWorktree();
  write(main, FILE, 'root');
  write(main, 'packages', 'a file');
  mkdirSync(join(worktree, 'packages/app'), { recursive: true });
  for (const cwd of ['packages', 'packages/app']) {
    assert.deepEqual(projectDirs(join(worktree, cwd), main), [join(main, '.outerkit')], cwd);
  }
  assert.deepEqual(loadProjectLayer(join(main, 'packages/.outerkit'), ['guardrails.json']), { files: {} });
});

test('a linked folder inside .outerkit/ that points outside or nowhere is refused, file or no file', () => {
  for (const target of [temp(), '/nonexistent/rules']) {
    const root = repo();
    mkdirSync(join(root, '.outerkit'));
    symlinkSync(target, join(root, '.outerkit/rules'));
    for (const name of ['rules/missing.md', 'rules/deeper/missing.md']) {
      refuses(() => load(root, [name]), join(root, '.outerkit', name));
    }
  }
  const root = repo();
  write(root, '.outerkit/real/a.md', 'inside');
  symlinkSync('real', join(root, '.outerkit/rules'));
  assert.deepEqual(load(root, ['rules/a.md', 'rules/missing.md']), { 'rules/a.md': 'inside' });
});

test('git variables a caller has set do not move the answer', () => {
  const root = repo();
  mkdirSync(join(root, 'src'));
  for (const values of [
    { GIT_COMMON_DIR: '/nonexistent/common' },
    { GIT_OBJECT_DIRECTORY: '/nonexistent/objects' },
    { GIT_CEILING_DIRECTORIES: root },
  ]) {
    withEnv(values, () => assert.equal(findProjectRoot(join(root, 'src')), root, JSON.stringify(values)));
  }
});

test('git is asked in the C locale, so its "not a git repository" answer is recognised', () => {
  const bin = temp('bin-');
  const script = [
    '#!/bin/sh',
    'if [ "$LC_ALL" = C ]; then echo "fatal: not a git repository (or any of the parent directories): .git" >&2',
    'else echo "Schwerwiegend: Kein Git-Repository" >&2; fi',
    'exit 128',
  ];
  writeFileSync(join(bin, 'git'), `${script.join('\n')}\n`, { mode: 0o755 });
  const outside = temp();
  withEnv({ PATH: bin, LC_ALL: 'de_DE.UTF-8' }, () => assert.equal(findProjectRoot(outside), null));
});
