import { asks, bodyFile, onOrigin, start } from './flow-body-harness.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { validateRecord } from '../gate/record.mjs';

const commentsOn = (slug) => {
  const key = `${slug}`;
  return JSON.parse(readFileSync(join(dirname(bodyFile(`x/${key}`)), `comments-${key}`), 'utf8'));
};

test('the plan you approve in the app is recorded in the plan and on each pull request', async () => {
  const flow = start();
  const result = await flow.run();
  const [asked] = asks(flow, 'approve-plan');
  assert.match(asked.title, /approve the plan\?/u);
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
