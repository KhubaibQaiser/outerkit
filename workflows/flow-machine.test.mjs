import '../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { workflowThread } from '../plugins/khubaib/lib/workflow-ask.mjs';
import * as m from './outerkit-flow/machine.ts';

const mail = (name) => [name, 'example.invalid'].join('@');
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const put = (dir, file, text) => {
  mkdirSync(join(dir, file, '..'), { recursive: true });
  writeFileSync(join(dir, file), text);
};
const commit = (dir, file, text) => {
  put(dir, file, text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', file);
  return git(dir, 'rev-parse', 'HEAD');
};
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'flow-'));
  const origin = join(base, 'origin.git');
  const root = join(base, 'root');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'trunk', origin]);
  execFileSync('git', ['clone', '-q', origin, root], { stdio: 'ignore' });
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', mail('t'));
  git(root, 'checkout', '-qb', 'trunk');
  commit(root, 'a.txt', 'one\n');
  git(root, 'push', '-q', 'origin', 'trunk');
  const worktree = (name, from = 'origin/trunk') => {
    const dir = join(base, name);
    git(root, 'worktree', 'add', '-q', '--detach', dir, from);
    return dir;
  };
  return { base, origin, root, worktree };
}

test('the repository is read for its root, its default branch and the works it holds', async () => {
  const { root, origin } = repo();
  const read = await m.repository(root);
  assert.equal(read.defaultBranch, 'trunk');
  assert.equal(read.remote, origin);
  assert.match(read.root, /\/root$/);
  assert.deepEqual(await m.takenSlugs(root), []);
  git(root, 'push', '-q', 'origin', 'trunk:refs/heads/work/export');
  assert.deepEqual(await m.takenSlugs(root), ['export']);
});

test('a branch is created from another and pushed to without force', async () => {
  const { root, worktree } = repo();
  const sha = await m.createBranch(root, 'feature/x', 'trunk');
  assert.equal(git(root, 'rev-parse', 'origin/feature/x'), sha);
  const first = worktree('first');
  const second = worktree('second');
  commit(first, 'b.txt', 'b');
  await m.pushHead(first, 'feature/x');
  commit(second, 'c.txt', 'c');
  await assert.rejects(m.pushHead(second, 'feature/x'), /rejected|non-fast-forward/);
});

test('a worktree is brought up to the branch, or left alone when the branch is not there', async () => {
  const { worktree } = repo();
  const first = worktree('first');
  const second = worktree('second');
  await m.syncWorktree(second, 'work/x');
  const sha = commit(first, 'b.txt', 'b');
  await m.pushHead(first, 'work/x');
  await m.syncWorktree(second, 'work/x');
  assert.equal(await m.headOf(second), sha);
});

test('chunk commits are merged into the branch, and a conflicting one is left out and named', async () => {
  const { root, worktree } = repo();
  await m.createBranch(root, 'feature/x', 'trunk');
  const a = commit(worktree('a'), 'a.txt', 'from a\n');
  const b = commit(worktree('b'), 'a.txt', 'from b\n');
  const c = commit(worktree('c'), 'c.txt', 'c\n');
  const merged = await m.mergeChunks(root, 'feature/x', [{ chunk: '01', sha: a }, { chunk: '02', sha: b }, { chunk: '03', sha: c }]);
  assert.deepEqual(merged.conflicts, [{ chunk: '02', sha: b }]);
  git(root, 'fetch', '-q');
  assert.equal(git(root, 'show', 'origin/feature/x:a.txt'), 'from a');
  assert.equal(git(root, 'show', 'origin/feature/x:c.txt'), 'c');
  assert.equal(git(root, 'worktree', 'list').split('\n').length, 4);
  assert.equal(await m.holds(root, 'feature/x', a), true);
  assert.equal(await m.holds(root, 'feature/x', b), false);
});

test('a merge that fails for another reason than a conflict is an error', async () => {
  const { root } = repo();
  await m.createBranch(root, 'feature/x', 'trunk');
  await assert.rejects(m.mergeChunks(root, 'feature/x', [{ chunk: '01', sha: 'f'.repeat(40) }]), /merge/);
});

test('unfinished work is committed and pushed for the next agent', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  put(dir, 'a.txt', 'half');
  assert.deepEqual(await m.handOver(dir, 'feature/x--handover-1', 'docs'), []);
  git(root, 'fetch', '-q');
  assert.equal(git(root, 'show', 'origin/feature/x--handover-1:a.txt'), 'half');
  await m.handOver(dir, 'feature/x--handover-1', 'docs');
});

test('the plan counts as merged only when the default branch holds the same folder', async () => {
  const { root, worktree } = repo();
  const dir = worktree('plan');
  const sha = commit(dir, 'docs/plans/w/plan.md', 'plan\n');
  await m.pushHead(dir, 'work/w');
  assert.equal(await m.planMerged(root, 'trunk', 'work/w', sha, 'docs/plans/w'), false);
  git(root, 'merge', '-q', '--squash', sha);
  git(root, 'commit', '-qm', 'squashed');
  git(root, 'push', '-q', 'origin', 'trunk');
  assert.equal(await m.planMerged(root, 'trunk', 'work/w', sha, 'docs/plans/w'), true);
  const newer = commit(dir, 'docs/plans/w/plan.md', 'changed\n');
  assert.equal(await m.planMerged(root, 'trunk', 'work/gone', newer, 'docs/plans/w'), false);
  await m.pushHead(dir, 'work/w');
  assert.equal(await m.planMerged(root, 'trunk', 'work/w', sha, 'docs/plans/w'), false);
  git(root, 'merge', '-q', '--squash', '-X', 'theirs', newer);
  git(root, 'commit', '-qm', 'edited on the pull request');
  git(root, 'push', '-q', 'origin', 'trunk');
  assert.equal(await m.planMerged(root, 'trunk', 'work/w', sha, 'docs/plans/w'), true);
});

test('the marker is written in the git folder of the worktree', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  await m.writeMarker(dir, { planFolder: 'docs/plans/w', role: 'builder', checkout: root });
  const path = join(git(dir, 'rev-parse', '--absolute-git-dir'), 'outerkit-work.json');
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { planFolder: 'docs/plans/w', role: 'builder', checkout: root });
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('the hooks read the marker the workflow writes, before the plan folder exists', async () => {
  const { root, worktree } = repo();
  const dir = realpathSync(worktree('a'));
  await m.writeMarker(dir, { planFolder: 'docs/plans/w', role: 'planner', checkout: root });
  const { role, planFolder, checkout } = workflowThread(dir);
  assert.deepEqual({ role, planFolder, checkout }, { role: 'planner', planFolder: join(dir, 'docs/plans/w'), checkout: root });
});

test('a file of a worktree is read, and a link out of it is refused', async () => {
  const { worktree, base } = repo();
  const dir = worktree('a');
  put(dir, 'docs/x.md', 'x');
  assert.equal(await m.readIn(dir, 'docs/x.md'), 'x');
  put(base, 'secret', 's');
  symlinkSync(join(base, 'secret'), join(dir, 'docs/link.md'));
  await assert.rejects(m.readIn(dir, 'docs/link.md'), /outside/);
  await assert.rejects(m.readIn(dir, 'docs/none.md'), /ENOENT/);
});

test('a thread is asked for its worktree and its last error', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'bin-'));
  put(bin, 't3', `#!/bin/sh\necho '{"thread":{"worktreePath":"/w/'"$3"'"},"error":"limit reached"}'\n`);
  chmodSync(join(bin, 't3'), 0o755);
  process.env.PATH = `${bin}:${process.env.PATH}`;
  assert.equal(await m.threadWorktree('abc'), '/w/abc');
  assert.equal(await m.threadError('abc'), 'limit reached');
  put(bin, 't3', `#!/bin/sh\necho '{"thread":{"worktreePath":null},"error":null}'\n`);
  await assert.rejects(m.threadWorktree('abc'), /no worktree/);
  assert.match(await m.threadError('abc'), /no error/);
});

test('a file of the default branch is read, or nothing when it is not there', async () => {
  const { root, worktree } = repo();
  assert.equal(await m.readDefault(root, 'trunk', '.outerkit/tracker.json'), null);
  const dir = worktree('a');
  commit(dir, '.outerkit/tracker.json', '{}\n');
  await m.pushHead(dir, 'trunk');
  assert.equal(await m.readDefault(root, 'trunk', '.outerkit/tracker.json'), '{}');
});

test('a file is written and committed once', async () => {
  const { worktree } = repo();
  const dir = worktree('a');
  await m.commitFile(dir, '.outerkit/tracker.json', '{}\n', 'Record the tracker');
  const head = git(dir, 'rev-parse', 'HEAD');
  assert.equal(git(dir, 'show', 'HEAD:.outerkit/tracker.json'), '{}');
  await m.commitFile(dir, '.outerkit/tracker.json', '{}\n', 'Record the tracker');
  assert.equal(git(dir, 'rev-parse', 'HEAD'), head);
});

test('a pull request is read with its branches, the commit the branch holds and its failing checks', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  commit(dir, 'b.txt', 'b\n');
  const sha = await m.pushHead(dir, 'feature/x');
  const bin = mkdtempSync(join(tmpdir(), 'flow-gh-'));
  const answer = join(bin, 'answer.json');
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nif [ "$2" = checks ]; then cat "${bin}/checks.json"; else echo "$@" > "${bin}/asked"; cat "${answer}"; fi\n`);
  writeFileSync(join(bin, 'checks.json'), JSON.stringify([['a', 'SUCCESS'], ['b', 'FAILURE'], ['c', 'ERROR'], ['d', '']].map(([name, state]) => ({ name, state, bucket: 'pass', startedAt: '', link: '' }))));
  chmodSync(join(bin, 'gh'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    writeFileSync(answer, JSON.stringify({
      state: 'OPEN', number: 7, mergeable: 'CONFLICTING', headRefName: 'feature/x', baseRefName: 'trunk', headRefOid: sha,
      statusCheckRollup: [{ name: 'a', conclusion: 'SUCCESS' }, { name: 'b', conclusion: 'FAILURE' }, { context: 'c', state: 'ERROR' }, { name: 'd', conclusion: '' }],
    }));
    const { latest, ...seen } = await m.pullRequestSeen(root, 'https://github.com/o/r/pull/1', 'feature/x');
    assert.deepEqual(seen, { open: true, number: 7, conflicting: true, head: 'feature/x', base: 'trunk', commit: sha, pushed: sha, checks: 4, failing: ['b', 'c'] });
    assert.deepEqual(latest.map((each) => each.name), ['a', 'b', 'c', 'd']);
    assert.match(readFileSync(join(bin, 'asked'), 'utf8'), /^pr view https:\/\/github.com\/o\/r\/pull\/1 --json state,number,mergeable,headRefName,baseRefName,headRefOid,statusCheckRollup/);
  } finally {
    process.env.PATH = path;
  }
});

test('the checks of a pull request are read as GitHub shows them, one latest run for each workflow and event', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  commit(dir, 'b.txt', 'b\n');
  const sha = await m.pushHead(dir, 'feature/y');
  const bin = mkdtempSync(join(tmpdir(), 'flow-gh-'));
  const answer = join(bin, 'answer.json');
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nif [ "$2" = checks ]; then echo "$@" > "${bin}/asked"; cat "${bin}/checks.json"; else cat "${answer}"; fi\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  const ran = (name, event, state, bucket) => ({ name, workflow: 'one', event, state, bucket, startedAt: '2', link: `run/${event}` });
  try {
    writeFileSync(answer, JSON.stringify({ state: 'OPEN', number: 7, mergeable: 'MERGEABLE', headRefName: 'feature/y', baseRefName: 'trunk', headRefOid: sha, statusCheckRollup: [{}, {}, {}] }));
    writeFileSync(join(bin, 'checks.json'), JSON.stringify([ran('text', 'pull_request', 'SUCCESS', 'pass'), ran('text', 'push', 'FAILURE', 'fail'), ran('build', 'push', 'IN_PROGRESS', 'pending'), ran('start', 'push', 'STARTUP_FAILURE', 'pending')]));
    const seen = await m.pullRequestSeen(root, 'https://github.com/o/r/pull/1', 'feature/y');
    assert.deepEqual(seen.failing, ['text', 'start']);
    assert.deepEqual(seen.latest.map(({ name, run, running, failed }) => [name, run, running, failed]), [
      ['text', '2 run/pull_request', false, false], ['text', '2 run/push', false, true], ['build', '2 run/push', true, false], ['start', '2 run/push', false, true],
    ]);
    assert.match(readFileSync(join(bin, 'asked'), 'utf8'), /^pr checks https:\/\/github.com\/o\/r\/pull\/1 --json name,workflow,event,state,bucket,startedAt,link/);
    assert.equal(await m.pullRequestText('https://github.com/o/r/pull/1'), readFileSync(answer, 'utf8'));
  } finally {
    process.env.PATH = path;
  }
});

test('a handover commits what is tracked and its own folder, and names the other files', async () => {
  const { worktree } = repo();
  const dir = worktree('a');
  writeFileSync(join(dir, 'a.txt'), 'changed\n');
  mkdirSync(join(dir, 'docs'), { recursive: true });
  writeFileSync(join(dir, 'docs/own.md'), 'own\n');
  writeFileSync(join(dir, 'secret.env'), 'x\n');
  assert.deepEqual(await m.handOver(dir, 'feature/h', 'docs'), ['secret.env']);
  assert.equal(git(dir, 'show', 'HEAD:docs/own.md'), 'own');
  assert.equal(git(dir, 'show', 'HEAD:a.txt'), 'changed');
  assert.equal(git(dir, 'status', '--porcelain'), '?? secret.env');
});

test('files of a folder that are not in the commit are named', async () => {
  const { worktree } = repo();
  const dir = worktree('a');
  commit(dir, 'docs/a.md', 'a\n');
  assert.deepEqual(await m.unsaved(dir, 'docs', ['docs/a.md']), []);
  writeFileSync(join(dir, 'docs/a.md'), 'b\n');
  writeFileSync(join(dir, 'docs/b.md'), 'b\n');
  assert.deepEqual(await m.unsaved(dir, 'docs', ['docs/c.md']), ['docs/a.md', 'docs/b.md', 'docs/c.md']);
});

test('a new branch starts at the branch asked for, also when another fetch runs beside it', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  const other = commit(dir, 'other.txt', 'other\n');
  await m.pushHead(dir, 'other');
  const bin = mkdtempSync(join(tmpdir(), 'flow-git-'));
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  writeFileSync(join(bin, 'git'), `#!/bin/sh\n"${real}" "$@" || exit 1\ncase "$*" in *" fetch "*trunk) "${real}" -C "$2" fetch -q origin other ;; esac\n`);
  chmodSync(join(bin, 'git'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    const sha = await m.createBranch(root, 'feature/new', 'trunk');
    assert.equal(sha, git(root, 'rev-parse', 'origin/trunk'));
    assert.notEqual(sha, other);
  } finally {
    process.env.PATH = path;
  }
});

test('reading a branch of origin touches no tracking ref, so work side by side cannot collide on one', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  const sha = commit(dir, 'docs/plans/w/plan.md', 'plan\n');
  await m.pushHead(dir, 'work/w');
  const elsewhere = worktree('b');
  const newer = commit(elsewhere, 'later.txt', 'later\n');
  git(elsewhere, 'push', '-q', 'origin', 'HEAD:trunk');
  git(root, 'update-ref', 'refs/remotes/origin/trunk', `${newer}~1`);
  const locks = ['origin/trunk', 'origin/work/w'].map((ref) => join(root, '.git/refs/remotes', `${ref}.lock`));
  for (const lock of locks) {
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, '');
  }
  assert.equal(await m.createBranch(root, 'feature/y', 'trunk'), newer);
  assert.equal(await m.holds(root, 'work/w', sha), true);
  assert.equal(await m.planMerged(root, 'trunk', 'work/w', sha, 'docs/plans/w'), false);
  assert.equal(await m.readDefault(root, 'trunk', 'later.txt'), 'later');
  assert.deepEqual(await m.mergeChunks(root, 'work/w', []), { conflicts: [] });
  await m.syncWorktree(elsewhere, 'trunk');
});

test('every merge works in a worktree folder of its own name', async () => {
  const { root, worktree } = repo();
  const dir = worktree('a');
  await m.pushHead(dir, 'feature/x');
  const bin = mkdtempSync(join(tmpdir(), 'flow-git-'));
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  writeFileSync(join(bin, 'git'), `#!/bin/sh\ncase "$*" in *"worktree add"*) echo "$@" >> "${bin}/added" ;; esac\nexec "${real}" "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    await m.mergeChunks(root, 'feature/x', []);
    await m.mergeChunks(root, 'feature/x', []);
  } finally {
    process.env.PATH = path;
  }
  const folders = readFileSync(join(bin, 'added'), 'utf8').trim().split('\n').map((line) => basename(line.split(' ').at(-2)));
  assert.equal(new Set(folders).size, 2);
  assert.ok(folders.every((folder) => folder.startsWith('outerkit-merge-')));
});

test('a user name and password in the address of origin are left out', async () => {
  const { base, origin, root } = repo();
  const ssh = join(base, 'ssh');
  writeFileSync(ssh, '#!/bin/sh\nfor last; do :; done\nexec sh -c "$last"\n');
  chmodSync(ssh, 0o755);
  git(root, 'config', 'core.sshCommand', ssh);
  git(root, 'remote', 'set-url', 'origin', `ssh://tester:not-a-real-pass@example.invalid${origin}`);
  assert.equal((await m.repository(root)).remote, `ssh://example.invalid${origin}`);
  git(root, 'remote', 'set-url', 'origin', `${mail('tester')}:${origin}`);
  assert.equal((await m.repository(root)).remote, `example.invalid:${origin}`);
});
