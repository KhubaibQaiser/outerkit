import assert from 'node:assert/strict';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  LINE,
  WANTED,
  asks,
  bin,
  bodyFile,
  builderFixes,
  built,
  cannot,
  chunkFile,
  codeReadied,
  codeRepairs,
  contractRun,
  finding,
  fixedAfter,
  gate,
  git,
  later,
  lineReview,
  lineRun,
  ofPlan,
  open,
  planRed,
  put,
  readied,
  repaired,
  rewrites,
  shown,
  start,
  textRepairs,
  titled,
} from './flow-body-harness.mjs';

test('the plan pull request is read again after it is marked ready and its failing check is repaired before you are asked', async () => {
  const { flow } = await lineRun();
  const plan = textRepairs(flow).filter((b) => ofPlan(b.input));
  assert.equal(plan.length, 1);
  assert.equal(plan[0].input.line, null);
  assert.match(titled(flow, 'plan-'), /checks still fail: line/);
});

test('a check that stays red after ready gets two repairs, is written into the text and is told to you', async () => {
  const touch = (input) => {
    writeFileSync(bodyFile(input.pr), `still ${Math.random()}`);
    return { done: true, rest: [], stuck: [], summary: 's', questions: [] };
  };
  const { flow } = await lineRun({ prRepair: touch }, { handlerForgets: true });
  assert.equal(codeRepairs(flow).length, 4, 'two rounds for each of the two pull requests');
  assert.match(titled(flow, 'handover-'), /checks still fail: line/);
  assert.match(codeReadied(flow).at(-1).input.review.result, /checks still fail: line/);
});

test('a check skipped on the draft that never runs again is named to you as not run', async () => {
  const { flow, result } = await lineRun({}, { files: { noready: 'yes' } });
  for (const said of [titled(flow, 'handover-'), titled(flow, 'plan-'), codeReadied(flow).at(-1).input.review.result]) {
    assert.match(said, /every check that ran passed; skipped: line/);
    assert.doesNotMatch(said, /green/);
  }
  assert.equal(flow.world.slept.filter((name) => name.startsWith('ready-wait-one-')).length, 2);
  assert.equal(result.pullRequests[0].checks, 'skipped');
  assert.equal(textRepairs(flow).length, 0);
});

test('no line is written when the repository asks for none, or the reviewer followed none of its instructions', async () => {
  for (const review of [lineReview({ resultLine: null, followed: [] }), lineReview({ followed: [] })]) {
    const { flow } = await lineRun({ codeReview: review });
    for (const { input } of codeReadied(flow)) assert.equal(input.review.line, null);
    for (const { input } of codeRepairs(flow)) assert.equal(input.line, null);
  }
});

test('the reviewer is given the open findings of the screens, and the line of the last round is the one written', async () => {
  let rounds = 0;
  const { flow } = await lineRun({
    codeReview: (input) => {
      const blockers = input.screenFindings ? 1 : 0;
      return { ...lineReview()(), resultLine: `${WANTED} ${blockers} blockers` };
    },
    uiReview: (input) => ({ findings: input.pr.endsWith('one') && ++rounds === 1 ? [finding] : [], summary: 's', questions: [] }),
  });
  const reviews = flow.seen.briefs.filter((b) => b.input.kind === 'codeReview' && b.input.pr.endsWith('one'));
  assert.equal(reviews.length, 2);
  assert.match(reviews[0].input.screenFindings, /a\.txt:1: wrong/);
  assert.equal(reviews[1].input.screenFindings, undefined);
  for (const { input } of codeReadied(flow)) assert.equal(input.review.line.text, LINE);
});

test('a line from before a later change of the code is not written again and is taken out', async () => {
  let reviews = 0;
  const { flow } = await lineRun(
    {
      codeReview: (input) => (input.pr.endsWith('one') && ++reviews > 1 ? lineReview({ resultLine: null, followed: [] })() : lineReview()()),
      prRepair: (input) => (ofPlan(input) ? cannot(input) : { done: false, rest: input.failing, stuck: [], summary: 's', questions: [] }),
    },
    { handlerForgets: true },
  );
  assert.ok(builderFixes(flow).length > 0);
  const last = codeReadied(flow).filter((b) => b.input.pr.endsWith('one')).at(-1).input.review;
  assert.equal(last.line, null);
  assert.equal(last.earlierLine, LINE);
});

test('a text repair after a fix of the code gets no line from the review before it', async () => {
  const { flow } = await lineRun(
    { prRepair: (input) => (ofPlan(input) ? cannot(input) : { done: false, rest: input.failing, stuck: [], summary: 's', questions: [] }) },
    { handlerForgets: true, checks: (name) => ({ state: 'open', checks: name === 'checks-one-2' ? 'failing' : 'passing' }) },
  );
  const [first, second] = codeRepairs(flow).filter((b) => b.input.pr.endsWith('one')).map((b) => b.input.line);
  assert.equal(first.text, LINE);
  assert.equal(second, null);
});

test('a replay of a run with a check that skips drafts asks and reads nothing new', async () => {
  const { flow } = await lineRun({}, { handlerForgets: true });
  const asked = flow.world.asked.length;
  Object.assign(flow.world, { claimed: new Set(), replay: true });
  await flow.run();
  assert.equal(flow.world.asked.length, asked);
});

const labelled = (flow, kind) => flow.seen.briefs.filter((b) => b.input.kind === kind);

test('a failing check the PR handler names in neither list goes to the builder when the text is unchanged', async () => {
  const { flow } = await contractRun({ replies: { prRepair: () => ({ done: false, rest: [], stuck: [], summary: 's', questions: [] }) } });
  assert.ok(builderFixes(flow).length > 0);
  assert.match(builderFixes(flow)[0].input.findings, /Failing: contract/);
});

test('one name in a workflow for push and for pull requests is two checks: the one that did not run again goes to the builder', async () => {
  const { flow } = await lineRun({ prRepair: rewrites('TRACK').prRepair }, { files: { twice: 'TRACK', line: '' }, checks: () => ({ state: 'open', checks: 'failing' }) });
  assert.ok(builderFixes(flow).length > 0);
  assert.match(builderFixes(flow)[0].input.findings, /Failing: both/);
  assert.match(titled(flow, 'handover-'), /checks still fail: both/);
});

test('a label, a base branch or a draft state the PR handler changed is told to you and the checks are not counted', async () => {
  for (const [file, value, said] of [['labels', '[{"name":"skip"}]', /the labels are now: skip/], ['base', 'other', /the base branch is now other/]]) {
    const { flow } = await lineRun({}, {
      handlerForgets: true,
      fails: (name, input) => {
        if (input.kind === 'prRepair' && !ofPlan(input)) writeFileSync(join(bin, `${file}-${input.pr.split('/').pop()}`), value);
        return null;
      },
    });
    assert.match(titled(flow, 'handover-'), said);
    assert.match(titled(flow, 'handover-'), /the checks are not counted as passed/);
    assert.equal(codeRepairs(flow).length, 2);
  }
});

test('a pull request that is left a draft is told to you', async () => {
  const { flow } = await lineRun({}, {
    fails: (name, input) => {
      if (input.kind === 'prHandler' && input.review && !ofPlan(input)) writeFileSync(join(bin, `drafted-${input.pr.split('/').pop()}`), 'yes');
      return null;
    },
  });
  assert.match(titled(flow, 'handover-'), /it is a draft/);
});

test('a pull request that was closed is not handed to the PR handler for a repair', async () => {
  const flow = await lineRun({}, {
    handlerForgets: true,
    fails: (name, input) => {
      if (input.kind === 'prHandler' && input.review && !ofPlan(input)) writeFileSync(join(bin, `closed-${input.pr.split('/').pop()}`), 'yes');
      return null;
    },
  });
  assert.equal(codeRepairs(flow.flow).length, 0);
});

const repairingPlanner = (edit, merge, more = {}) => {
  let calls = 0;
  const flow = start({
    ...planRed(1),
    ...more,
    ...(merge ? { answer: (name) => (name.startsWith('plan-') ? 'I merged it, start building' : undefined) } : {}),
    replies: {
      plan: (input, dir) => {
        if (++calls === 1) return flow.replies.plan(input, dir);
        put(join(dir, `docs/plans/${input.work}/${edit.file}`), edit.text);
        git(dir, 'commit', '-qam', 'repair');
        if (merge) {
          const branch = `work/${input.work.slice('yyyy-mm-dd-'.length)}`;
          git(dir, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
          git(flow.at.root, 'fetch', '-q', 'origin');
          git(flow.at.root, 'merge', '-q', '--no-ff', '--no-edit', `origin/${branch}`);
          git(flow.at.root, 'push', '-q', 'origin', 'trunk');
          writeFileSync(join(bin, `closed-${branch.replace(/\W/g, '')}`), 'yes');
        }
        return { done: true, summary: 's', questions: [] };
      },
    },
  });
  return flow;
};

const forgetClosed = () => {
  for (const file of readdirSync(bin).filter((name) => /^(closed-|ready-)/.test(name))) rmSync(join(bin, file));
};

test('a repaired chunk file that you merged during the repair is what gets built', async () => {
  const flow = repairingPlanner({ file: 'tasks/01-a.md', text: chunkFile('01-a').replace('exists', 'is repaired') }, true);
  try {
    await flow.run();
    assert.match(built(flow, '01-a').input.chunkText, /is repaired/);
    assert.equal(asks(flow, 'recut-').length, 0);
  } finally {
    forgetClosed();
  }
});

test('a merged list of pull requests that no cut of the run wrote stops the run', async () => {
  const flow = repairingPlanner({ file: 'pull-requests.json', text: '{"one":["01-a"],"two":["02-b","03-c"]}\n' }, true);
  try {
    await assert.rejects(flow.run(), /do not match the pull requests/);
    assert.equal(built(flow, '01-a'), undefined);
  } finally {
    forgetClosed();
  }
});

test('a repaired plan that you merged before its chunk files were cut again is cut again and shown to you', async () => {
  const flow = repairingPlanner({ file: 'plan.md', text: '# Plan\n\n## Pull requests\nTwo, repaired.\n' }, true);
  try {
    await flow.run();
    assert.equal(labelled(flow, 'taskCreator').length, 2);
    assert.equal(asks(flow, 'recut-').length, 1);
  } finally {
    forgetClosed();
  }
});

test('after a new cut the text of the plan pull request is given the pull requests as they are now', async () => {
  let cuts = 0;
  const flow = repairingPlanner({ file: 'plan.md', text: '# Plan\n\n## Pull requests\nOne.\n' }, false);
  flow.use({
    taskCreator: (input, dir) => {
      const reply = flow.replies.taskCreator(input, dir);
      return ++cuts === 1 ? reply : { ...reply, pullRequests: [{ slug: 'one', title: 'All of it', steps: [['01-a', '02-b'], ['03-c']] }] };
    },
  });
  await flow.run();
  assert.deepEqual(readied(flow).filter((b) => ofPlan(b.input)).at(-1).input.review.pullRequests, ['All of it']);
});

test('a run of the same name that passed on push and did not run again sends nobody after it', async () => {
  const { flow } = await lineRun({ prRepair: rewrites('TRACK').prRepair }, { files: { twice: 'TRACK', pushed: 'SUCCESS', line: '' }, checks: () => ({ state: 'open', checks: 'failing' }) });
  assert.ok(textRepairs(flow).length > 0);
  assert.equal(builderFixes(flow).length, 0);
});

test('what the PR handler changed while it wrote the result is written into the text and told to you', async () => {
  const { flow } = await lineRun({}, {
    fails: (name, input) => {
      if (input.kind === 'prHandler' && input.review && !ofPlan(input)) writeFileSync(join(bin, `labels-${input.pr.split('/').pop()}`), `[{"name":"n${input.review.result.length}"}]`);
      return null;
    },
  });
  assert.match(codeReadied(flow).at(-1).input.review.result, /the checks are not counted as passed/);
  assert.match(titled(flow, 'handover-'), /the labels are now/);
});

test('a pull request closed before the repair of its text is not handed to the PR handler for it', async () => {
  const { flow } = await lineRun({}, {
    files: { twice: 'TRACK', line: '' },
    checks: () => ({ state: 'open', checks: 'failing' }),
    fails: (name, input) => {
      if (input.kind === 'prHandler' && input.title && /(one|two)$/.test(input.branch)) writeFileSync(join(bin, `shut-${input.branch.replace(/\W/g, '')}`), 'yes');
      return null;
    },
  });
  assert.equal(codeRepairs(flow).length, 0);
});

const reviewsOfOne = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'codeReview' && b.input.pr.endsWith('one'));
const fixesOfOne = (flow) => builderFixes(flow).filter((b) => b.name.startsWith('fix-one-'));

const findsAt = (...rounds) => {
  let round = 0;
  return (input) => ({ findings: input.pr.endsWith('one') && rounds.includes(++round) ? [finding] : [], summary: 's', questions: [] });
};

const redOnce = (times = 1) => ({ red: 'one', checks: fixedAfter(times, 'checks-one') });
const handoverOfOne = (flow) => shown(asks(flow, 'handover-one').at(-1));
const textOfOne = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.review && b.input.pr.endsWith('one')).at(-1).input.review.result;
const oneOf = (result) => result.pullRequests.find((pr) => pr.slug === 'one');

const changesOnce = () => {
  let asked = false;
  return (name) => {
    if (!name.startsWith('handover-one') || asked) return undefined;
    asked = true;
    return { choice: 'Change something', reason: 'add a button' };
  };
};

const pushByHand = (root) => {
  git(root, 'fetch', '-q', 'origin');
  const [, ref] = git(root, 'ls-remote', '--heads', 'origin', 'refs/heads/feature/*one').split('\t');
  const tip = git(root, 'rev-parse', ref.replace('refs/heads/', 'origin/'));
  const commit = git(root, 'commit-tree', `${tip}^{tree}`, '-p', tip, '-m', 'by hand');
  git(root, 'push', '-q', 'origin', `${commit}:${ref}`);
};

test('a fix of a failing check is reviewed again, and what that finds is fixed and reviewed once more', async () => {
  const flow = start({ ...redOnce(), replies: { codeReview: findsAt(2) } });
  const result = await flow.run();
  const [first, second, third] = reviewsOfOne(flow).map((b) => b.input.reviewedBefore);
  assert.equal(reviewsOfOne(flow).length, 3);
  assert.equal(first, undefined);
  assert.match(second, /^[0-9a-f]{40}$/);
  assert.notEqual(third, second);
  assert.equal(fixesOfOne(flow).length, 2);
  assert.match(handoverOfOne(flow), /no open finding, cross-reviewed/);
  assert.doesNotMatch(textOfOne(flow), /not reviewed/);
  assert.equal(oneOf(result).reviewed, true);
  assert.equal(oneOf(result).openFindings, 0);
});

test('fixes of checks and of late findings share two rounds, and what is left is reviewed and named', async () => {
  const flow = start({ ...redOnce(), replies: { codeReview: findsAt(2, 3) } });
  const result = await flow.run();
  assert.equal(reviewsOfOne(flow).length, 3);
  assert.equal(fixesOfOne(flow).length, 2);
  assert.match(handoverOfOne(flow), /1 finding\(s\) open/);
  assert.match(textOfOne(flow), /a\.txt:1: wrong/);
  assert.equal(oneOf(result).openFindings, 1);
  assert.equal(oneOf(result).reviewed, true);
});

test('a change you ask for is reviewed, with two fresh rounds for what it brings', async () => {
  const flow = start({ ...redOnce(), answer: changesOnce(), replies: { codeReview: findsAt(2, 3, 4) } });
  const result = await flow.run();
  assert.equal(reviewsOfOne(flow).length, 5);
  assert.equal(fixesOfOne(flow).length, 4);
  assert.match(handoverOfOne(flow), /no open finding/);
  assert.equal(oneOf(result).openFindings, 0);
});

test('a text repair alone starts no second review', async () => {
  const { flow } = await contractRun({ replies: rewrites('TRACK') });
  assert.equal(reviewsOfOne(flow).length, 1);
});

test('a text repair after a fix of the code is told that the code is not reviewed yet', async () => {
  const flow = start(redOnce(2));
  await flow.run();
  const [first, second] = textRepairs(flow).map((b) => b.input.known);
  assert.doesNotMatch(first, /not reviewed/);
  assert.match(second, /The last change of the code is not reviewed/);
});

test('a commit pushed while you were not asked yet is reviewed before the question', async () => {
  let pushed = false;
  const flow = start({
    fails: (name, input) => {
      if (!pushed && input.kind === 'prHandler' && input.review && input.pr.endsWith('one')) {
        pushed = true;
        pushByHand(flow.at.root);
      }
      return null;
    },
  });
  const result = await flow.run();
  assert.equal(reviewsOfOne(flow).length, 2);
  assert.equal(oneOf(result).reviewed, true);
});

test('a commit pushed while the question waited leaves the result saying it is not reviewed', async () => {
  const flow = start({
    answer: (name) => {
      if (name.startsWith('handover-one')) pushByHand(flow.at.root);
      return undefined;
    },
  });
  const result = await flow.run();
  assert.equal(oneOf(result).reviewed, false);
  assert.equal(oneOf(result).crossReviewed, false);
});

for (const [slow, other] of [['one', 'two'], ['two', 'one']]) {
  test(`a replay of late reviews in another order asks and reads nothing new, ${slow} late first`, async () => {
    let delayed = slow;
    let looked = 0;
    const flow = start({
      red: 'o',
      checks: (name) => ({ state: 'open', checks: /^checks-(one|two)/.test(name) && ++looked <= 2 ? 'failing' : 'passing' }),
      hold: (name) => (name.includes(delayed) ? later(100) : undefined),
    });
    const first = await flow.run();
    const asked = flow.world.asked.length;
    delayed = other;
    Object.assign(flow.world, { claimed: new Set(), replay: true });
    const again = await flow.run();
    assert.equal(flow.world.asked.length, asked);
    assert.deepEqual(again.pullRequests, first.pullRequests);
    assert.equal(flow.world.claimed.size, flow.world.journal.size);
  });
}

test('a check fixed after the pull request was marked ready is reviewed before the text and the question', async () => {
  const { flow, result } = await lineRun(
    { prRepair: (input) => (ofPlan(input) ? cannot(input) : { done: false, rest: input.failing, stuck: [], summary: 's', questions: [] }) },
    { handlerForgets: true },
  );
  assert.equal(reviewsOfOne(flow).length, 3);
  assert.equal(fixesOfOne(flow).length, 2);
  assert.match(reviewsOfOne(flow)[1].input.reviewedBefore, /^[0-9a-f]{40}$/);
  assert.equal(oneOf(result).reviewed, true);
});

test('a check that turns red just before the last question is named there and in the result', async () => {
  const flow = start({ onStep: (name) => name.startsWith('untracked-one') && writeFileSync(join(bin, 'red'), 'one') });
  const result = await flow.run();
  assert.match(titled(flow, 'handover-one'), /checks still fail: gate/);
  assert.equal(oneOf(result).checks, 'failing');
});

test('a check that turns red while the last question waits is in the result', async () => {
  const flow = start({
    answer: (name) => {
      if (name.startsWith('handover-one')) writeFileSync(join(bin, 'red'), 'one');
      return undefined;
    },
  });
  const result = await flow.run();
  assert.equal(oneOf(result).checks, 'failing');
});

test('a red check is named although other checks were still running when the wait gave up', async () => {
  const flow = start({ red: 'one', checks: (name) => ({ state: 'open', checks: name.startsWith('checks-one') ? 'pending' : 'passing' }) });
  const result = await flow.run();
  assert.match(titled(flow, 'handover-one'), /checks still fail: gate/);
  assert.match(textOfOne(flow), /checks still fail: gate/);
  assert.equal(oneOf(result).checks, 'failing');
});

test('a check your repository skips on purpose is named, and is neither green nor red', async () => {
  const flow = start({ optional: 'yes' });
  const result = await flow.run();
  for (const said of [titled(flow, 'handover-one'), titled(flow, 'plan-'), textOfOne(flow)]) {
    assert.equal(said.split('every check that ran passed; skipped: optional').length, 2);
    assert.equal(said.split('optional').length, 2);
    assert.doesNotMatch(said, /green|still fail/);
  }
  assert.equal(flow.world.slept.filter((name) => name.startsWith('ready-wait-one-')).length, 2);
  assert.equal(oneOf(result).checks, 'skipped');
  assert.equal(builderFixes(flow).length, 0);
  assert.equal(codeRepairs(flow).length + textRepairs(flow).length, 0);
});

test('the plan question does not ask you to merge a pull request you merged already', async () => {
  const flow = repairingPlanner({ file: 'tasks/01-a.md', text: chunkFile('01-a').replace('exists', 'is repaired') }, true);
  try {
    await flow.run();
    const asked = titled(flow, 'plan-');
    assert.match(asked, /its pull request is merged/);
    assert.doesNotMatch(asked, /Merge its pull request/);
  } finally {
    forgetClosed();
  }
});

test('a plan merged with its new grouping is built with that grouping', async () => {
  let cuts = 0;
  let merged = false;
  const mergeByHand = (name, input) => {
    if (merged || cuts < 2 || input.kind !== 'prHandler' || !input.review) return null;
    merged = true;
    git(flow.at.root, 'fetch', '-q', 'origin');
    git(flow.at.root, 'merge', '-q', '--no-ff', '--no-edit', `origin/${input.branch}`);
    git(flow.at.root, 'push', '-q', 'origin', 'trunk');
    writeFileSync(join(bin, `closed-${input.branch.replace(/\W/g, '')}`), 'yes');
    return null;
  };
  const flow = repairingPlanner({ file: 'plan.md', text: '# Plan\n\n## Pull requests\nOne.\n' }, false, { fails: mergeByHand, answer: (name) => (name.startsWith('plan-') ? 'I merged it, start building' : undefined) });
  flow.use({
    taskCreator: (input, dir) => {
      const reply = flow.replies.taskCreator(input, dir);
      return ++cuts === 1 ? reply : { ...reply, pullRequests: [{ slug: 'one', title: 'All of it', steps: [['01-a', '02-b'], ['03-c']] }] };
    },
  });
  try {
    const result = await flow.run();
    assert.deepEqual(result.pullRequests.map((pr) => pr.slug), ['one']);
  } finally {
    forgetClosed();
  }
});

const goneAfter = (when) => (name, input) => (when() && input.kind === 'codeReview' && input.pr.endsWith('one') ? 'the model is gone' : null);
const stopFailed = (name) => (name.startsWith('limit-cursor-code-one') ? 'Stop' : undefined);

const nothingPassed = (report) => {
  assert.match(report.state, /^stopped/);
  assert.deepEqual([report.checks, report.reviewed, report.crossReviewed], [null, false, false]);
};

test('a change you asked for whose review fails leaves nothing saying it passed', async () => {
  let asked = false;
  const flow = start({
    answer: (name) => {
      if (!name.startsWith('handover-one') || asked) return stopFailed(name);
      asked = true;
      writeFileSync(join(bin, 'red'), 'one');
      return { choice: 'Change something', reason: 'x' };
    },
    fails: goneAfter(() => asked),
  });
  nothingPassed(oneOf(await flow.run()));
});

test('a commit pushed by hand whose review fails leaves nothing saying it passed', async () => {
  let pushed = false;
  const gone = goneAfter(() => pushed);
  const flow = start({
    answer: stopFailed,
    fails: (name, input) => {
      if (!pushed && input.kind === 'prHandler' && input.review && input.pr.endsWith('one')) {
        pushed = true;
        pushByHand(flow.at.root);
      }
      return gone(name, input);
    },
  });
  nothingPassed(oneOf(await flow.run()));
});

test('a commit that arrives while the text is written is named as the reason no review line is written', async () => {
  const { flow } = await lineRun({}, { onStep: (name) => name.startsWith('line-head-one') && pushByHand(join(dirname(process.env.FLOW_ORIGIN), 'root')) });
  assert.match(handoverOfOne(flow), /the review line is not written: the code changed after the review/);
  assert.match(handoverOfOne(flow), /the last change of the code is not reviewed/);
});
