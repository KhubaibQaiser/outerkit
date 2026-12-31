import { asks, bin, branchOf, onOrigin, planRed, start } from './flow-body-harness.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateRecord } from '../gate/record.mjs';

const commentsOn = (slug) => {
  const key = `${slug}`;
  return JSON.parse(readFileSync(join(bin, `comments-${key}`), 'utf8'));
};

test('the plan you approve in the app is recorded in the plan and on each pull request', async () => {
  const flow = start();
  const result = await flow.run();
  const [asked] = asks(flow, 'approve-plan');
  assert.match(asked.title, /approve the plan and its 3 step\(s\)\?$/u);
  assert.match(asked.data.body, /^Steps: 01-a, 02-b, 03-c$/mu);
  assert.equal(asks(flow, 'approve-plan').length, 1);
  const { work } = flow.seen.briefs[0].input;
  const folder = `docs/plans/${work}`;
  const plan = JSON.parse(onOrigin(flow.at, 'trunk', `${folder}/record.json`));
  assert.deepEqual(validateRecord(plan, folder), { ok: true, problems: [] });
  assert.deepEqual(plan.approvals.map(({ what, at }) => `${what} ${at}`), ['alignment 2026-01-02T00:00:00.000Z', 'plan 2026-01-02T01:00:00.000Z', 'chunks 2026-01-02T01:00:00.000Z']);
  for (const [at, chunk] of [[0, '01-a'], [1, '03-c']]) {
    const key = result.pullRequests[at].url.split('/').pop();
    const [{ body }, ...more] = commentsOn(key);
    const [marker, text] = body.split('\n');
    const record = JSON.parse(text);
    assert.equal(more.length, 0);
    assert.equal(marker, '<!-- outerkit-record -->');
    assert.deepEqual(validateRecord(record, folder), { ok: true, problems: [] });
    assert.deepEqual([record.kind, record.chunk, record.pr, record.approvals], ['chunk', chunk, 7, plan.approvals]);
  }
});

test('a change asked at the plan approval goes back to the planner', async () => {
  let asked = 0;
  const flow = start({ answer: (name) => (name.startsWith('approve-plan') && ++asked === 1 ? { choice: 'Change something', reason: 'add a map' } : undefined) });
  await flow.run();
  assert.equal(asked, 2);
  const { work } = flow.seen.briefs[0].input;
  assert.match(onOrigin(flow.at, 'trunk', `docs/plans/${work}/plan.md`), /add a map/u);
});

test('each pull request sets its own chunks to done and no other', async () => {
  const flow = start();
  await flow.run();
  const { work } = flow.seen.briefs[0].input;
  const status = (branch) => onOrigin(flow.at, branch, `docs/plans/status/${work}.md`).split('\n\n');
  const entries = (...states) => ['01-a', '02-b', '03-c'].map((name, at) => `## ${name}\nStatus: ${states[at]}`);
  assert.deepEqual(status(branchOf(flow.at, 'one')), entries('done', 'done', 'todo'));
  assert.deepEqual(status(branchOf(flow.at, 'two')), entries('todo', 'todo', 'done'));
  assert.match(onOrigin(flow.at, branchOf(flow.at, 'one'), `docs/plans/${work}/tasks/01-a.md`), /^Status: done$/mu);
  assert.match(onOrigin(flow.at, branchOf(flow.at, 'one'), `docs/plans/${work}/tasks/03-c.md`), /^Status: todo$/mu);
});

test('an approval answered outside the app is asked again and not recorded', async () => {
  const asked = {};
  const once = (name) => {
    const kind = ['alignment-', 'approve-plan'].find((each) => name.startsWith(each));
    if (!kind) return undefined;
    asked[kind] = (asked[kind] ?? 0) + 1;
    return asked[kind] === 1 ? { choice: 'Approve', answeredBy: 'T3 Code CLI', answeredAt: '2026-01-02T00:30:00.000Z' } : undefined;
  };
  const flow = start({ answer: once });
  await flow.run();
  assert.deepEqual(asked, { 'alignment-': 2, 'approve-plan': 2 });
  for (const prefix of ['alignment-', 'approve-plan']) {
    assert.match(asks(flow, prefix)[1].data.body, /did not come from the T3 Code desktop app/u);
  }
  const { work } = flow.seen.briefs[0].input;
  const { approvals } = JSON.parse(onOrigin(flow.at, 'trunk', `docs/plans/${work}/record.json`));
  assert.deepEqual(approvals.map(({ at }) => at), ['2026-01-02T00:00:00.000Z', '2026-01-02T01:00:00.000Z', '2026-01-02T01:00:00.000Z']);
});

test('the approval of a repaired plan replaces the first one in the record and on each pull request', async () => {
  const flow = start(planRed(1));
  const result = await flow.run();
  assert.equal(asks(flow, 'repair-').length, 1);
  const { work } = flow.seen.briefs[0].input;
  const times = ['2026-01-02T00:00:00.000Z', '2026-01-02T02:00:00.000Z', '2026-01-02T02:00:00.000Z'];
  const plan = JSON.parse(onOrigin(flow.at, 'trunk', `docs/plans/${work}/record.json`));
  assert.deepEqual(plan.approvals.map(({ at }) => at), times);
  const [{ body }] = commentsOn(result.pullRequests[0].url.split('/').pop());
  assert.deepEqual(JSON.parse(body.split('\n')[1]).approvals, plan.approvals);
});

test('each pull request gets its own number in its record and the merge check is run again', async () => {
  let flow;
  const numbered = (text) => String([...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 100000, 0));
  flow = start({
    replies: {
      prHandler: (input, dir, info) => {
        const reply = flow.replies.prHandler(input, dir, info);
        return input.pr ? reply : { ...reply, url: `https://github.com/o/r/pull/${numbered(input.branch)}` };
      },
    },
  });
  const result = await flow.run();
  const numbers = result.pullRequests.map(({ url }) => Number(url.split('/').pop()));
  assert.equal(new Set(numbers).size, 2);
  for (const number of numbers) {
    const [{ body }] = commentsOn(number);
    assert.equal(JSON.parse(body.split('\n')[1]).pr, number);
    assert.match(readFileSync(join(bin, 'reruns'), 'utf8'), new RegExp(`^run rerun ${number} --failed --repo o/r$`, 'mu'));
  }
});
