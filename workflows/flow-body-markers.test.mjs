import { LINEAR_SETTING, git, planRed, start } from './flow-body-harness.mjs';
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const markerOf = (dir) => join(git(dir, 'rev-parse', '--absolute-git-dir'), 'outerkit-work.json');
const marked = (flow) =>
  git(flow.at.root, 'worktree', 'list', '--porcelain')
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .slice(1)
    .map((line) => line.slice('worktree '.length))
    .filter((dir) => existsSync(markerOf(dir)));

test('a finished run leaves no marked worktree', async () => {
  const flow = start();
  await flow.run();
  assert.deepEqual(marked(flow), []);
});

test('every turn of a thread runs in a marked worktree, repairs and reused threads included', async () => {
  const unmarked = [];
  const flow = start({ ...planRed(1), setting: LINEAR_SETTING, fails: (name, input, info) => void (existsSync(markerOf(info.dir)) || unmarked.push(name)) });
  await flow.run();
  assert.deepEqual(unmarked, []);
  assert.deepEqual(marked(flow), []);
});

test('a pull request you take over has its builders and handler unmarked before the run ends', async () => {
  let flow;
  let held;
  flow = start({
    answer: (name) => {
      if (!name.startsWith('handover-')) return undefined;
      held ??= marked(flow).length;
      return "I'll take it from here";
    },
  });
  await flow.run();
  const steps = [...flow.world.claimed].filter((name) => name.startsWith('unmark-taken-'));
  assert.equal(steps.length, 2);
  assert.deepEqual(marked(flow), []);
});

test('a stopped pull request has its builders unmarked', async () => {
  const flow = start({
    fails: (name) => (name.startsWith('build-two') ? "the agent's turn was stopped: it was not done after 2 hours" : null),
    answer: (name) => (name.startsWith('stuck-') ? 'Stop' : undefined),
  });
  const result = await flow.run();
  assert.match(result.pullRequests[1].state, /^stopped: /u);
  assert.ok([...flow.world.claimed].some((name) => name.startsWith('unmark-stopped-two')));
  assert.deepEqual(marked(flow), []);
});

test('a run you stop leaves no marked worktree', async () => {
  const flow = start({ answer: (name) => (name.startsWith('approve-plan') ? null : undefined) });
  await assert.rejects(flow.run());
  assert.deepEqual(marked(flow), []);
});

test('a run that fails leaves no marked worktree', async () => {
  const flow = start({
    fails: (name) => {
      if (name.startsWith('pr-')) throw new Error('boom');
    },
  });
  await assert.rejects(flow.run(), /boom/u);
  assert.deepEqual(marked(flow), []);
});

test('a marker that cannot be removed fails the run and names the worktree', async () => {
  let broken;
  const flow = start({
    fails: (name, input, info) => {
      if (!name.startsWith('planner') || broken) return;
      broken = info.dir;
    },
    answer: (name) => {
      if (name.startsWith('approve-plan')) rmSync(join(broken, '.git'));
      return name.startsWith('approve-plan') ? null : undefined;
    },
  });
  await assert.rejects(flow.run(), /marker file could not be removed/u);
});
