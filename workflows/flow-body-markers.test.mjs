import { LINEAR_SETTING, git, planRed, start } from './flow-body-harness.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { removeMarkers, writeMarker } from './outerkit-flow/machine.ts';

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

const handedOver = () => {
  const turns = [];
  let cut = false;
  return {
    turns,
    fails: (name, input, info) => {
      if (!name.startsWith('build-one-01-a')) return null;
      turns.push({ dir: info.dir, marked: existsSync(markerOf(info.dir)), first: turns[0] ? existsSync(markerOf(turns[0].dir)) : null });
      if (cut) return null;
      cut = true;
      return "the agent's turn was cut short: failed";
    },
    answer: (name, asked) => (name.startsWith('limit-') ? asked.choices.find((c) => c.value.startsWith('Continue on')).value : undefined),
  };
};

test('work that moves to another thread keeps its marker there and leaves none behind', async () => {
  const { turns, ...script } = handedOver();
  await start(script).run();
  assert.equal(turns.length, 2);
  assert.notEqual(turns[1].dir, turns[0].dir);
  assert.deepEqual([turns[1].marked, turns[1].first], [true, false]);
});

test('a folder that the next thread gets again keeps its marker', async () => {
  const { turns, ...script } = handedOver();
  const folder = join(mkdtempSync(join(tmpdir(), 'marker-reused-')), 'thread');
  await start({ ...script, folder: (options) => (options.title.endsWith(': build-one-01-a') ? folder : undefined) }).run();
  assert.equal(turns.length, 2);
  assert.equal(turns[1].dir, turns[0].dir);
  assert.equal(turns[1].marked, true);
});

test('only the marker of this run is removed, and a deleted folder holds none', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'marker-own-'));
  git(dir, 'init', '-q');
  const marker = { planFolder: 'docs/plans/2026-01-02-other', role: 'builder', checkout: dir };
  await writeMarker(dir, marker);
  assert.deepEqual(await removeMarkers([dir, join(dir, 'gone')], 'docs/plans/2026-01-02-mine'), []);
  assert.deepEqual(JSON.parse(readFileSync(markerOf(dir), 'utf8')), marker);
  assert.deepEqual(await removeMarkers([dir], marker.planFolder), []);
  assert.equal(existsSync(markerOf(dir)), false);
});

const breaking = (prefix, more = {}) => {
  const broken = [];
  return {
    broken,
    fails: (name, input, info) => {
      if (name.startsWith(prefix) && broken.length === 0) broken.push(info.dir);
      return more.fails?.(name, input, info);
    },
    answer: (name, asked) => {
      if (name.startsWith(more.at) && broken.length > 0) writeFileSync(markerOf(broken[0]), '{');
      return more.answer?.(name, asked);
    },
  };
};

test('a marker that cannot be removed is reported and the other pull requests go on', async () => {
  const { broken, ...script } = breaking('build-one', { at: 'handover-one', answer: (name) => (name.startsWith('handover-') ? "I'll take it from here" : undefined) });
  const result = await start(script).run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  assert.match(result.unremoved, /^The marker file could not be removed: /u);
  assert.ok(result.unremoved.includes(broken[0]));
});

test('a run you stop says so first and names a marker it could not remove', async () => {
  const { broken, ...script } = breaking('planner', { at: 'approve-plan', answer: (name) => (name.startsWith('approve-plan') ? null : undefined) });
  await assert.rejects(start(script).run(), /^\w*(Error: )?no answer to: [\s\S]*The marker file could not be removed: /u);
});

test('a run that fails shows its error and names a marker it could not remove', async () => {
  let flow;
  const broken = [];
  flow = start({
    fails: (name, input, info) => {
      if (name.startsWith('planner')) broken[0] ??= info.dir;
      if (!name.startsWith('pr-')) return null;
      writeFileSync(markerOf(broken[0]), '{');
      throw new Error('boom');
    },
  });
  await assert.rejects(flow.run(), /boom[\s\S]*The marker file could not be removed: /u);
});
