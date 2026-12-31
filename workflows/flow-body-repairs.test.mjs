import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  LINE,
  asks,
  bin,
  bodyFile,
  builderFixes,
  chunkFile,
  codeReadied,
  codeRepairs,
  contractRun,
  firstFinding,
  fixes,
  gate,
  git,
  later,
  limitsAsked,
  lineRun,
  ofPlan,
  open,
  planRed,
  put,
  questionsAsked,
  readied,
  repaired,
  repairs,
  rewrites,
  rolesFile,
  shown,
  start,
  textRepairs,
  titled,
} from './flow-body-harness.mjs';

test('the planner repairs red checks on the plan pull request and the change goes to you before the plan', async () => {
  const flow = start(planRed(1));
  await flow.run();
  assert.equal(repairs(flow).length, 1);
  assert.match(repairs(flow)[0].input.findings, /gate/);
  assert.match(titled(flow, 'repair-'), /plan\.md/);
  const names = flow.world.asked.map((q) => q.name.replace(/-\d+$/, ''));
  assert.ok(names.indexOf('repair') < names.indexOf('plan'));
  assert.equal(asks(flow, 'plan-').length, 1);
  assert.doesNotMatch(titled(flow, 'plan-'), /checks still fail/);
});

test('red checks on the plan pull request get two repairs and the rest is reported', async () => {
  const flow = start(planRed(1000));
  await flow.run();
  assert.equal(repairs(flow).length, 2);
  assert.match(titled(flow, 'plan-'), /checks still fail: gate/);
});

test('a repair you do not approve goes back to the planner with what you typed', async () => {
  let times = 0;
  const flow = start({ ...planRed(1), answer: (name) => (name.startsWith('repair-') && ++times === 1 ? { choice: 'Change something', reason: 'keep the scope' } : undefined) });
  await flow.run();
  assert.ok(flow.seen.briefs.some((b) => b.input.kind === 'plan' && b.input.findings?.includes('keep the scope')));
});

test('a repair that changes nothing of the plan asks nothing more', async () => {
  let calls = 0;
  const flow = start({ ...planRed(1), replies: { plan: (input, dir) => (++calls === 1 ? flow.replies.plan(input, dir) : { done: true, summary: 'nothing to change', questions: [] }) } });
  await flow.run();
  assert.equal(repairs(flow).length, 1);
  assert.equal(asks(flow, 'repair-').length, 0);
});

test('the builders get the chunks as the repair left them', async () => {
  let calls = 0;
  const flow = start({
    ...planRed(1),
    replies: {
      plan: (input, dir) => {
        if (++calls > 1) put(join(dir, `docs/plans/${input.work}/tasks/01-a.md`), chunkFile('01-a').replace('exists', 'is repaired'));
        if (calls > 1) git(dir, 'commit', '-qam', 'repair');
        return calls > 1 ? { done: true, summary: 's', questions: [] } : flow.replies.plan(input, dir);
      },
    },
  });
  await flow.run();
  assert.match(flow.seen.briefs.find((b) => b.name.startsWith('build-one-01')).input.chunkText, /is repaired/);
});

async function withRoles(change, run) {
  const shipped = readFileSync(rolesFile(), 'utf8');
  const file = JSON.parse(shipped);
  change(file.roles, file);
  writeFileSync(rolesFile(), JSON.stringify(file));
  try {
    return await run();
  } finally {
    writeFileSync(rolesFile(), shipped);
  }
}

const away = (...names) => (roles) => names.forEach((name) => Object.assign(roles[name], { instance: 'cursor', model: 'gpt-6.3-astra', vendor: 'openai' }));
const answering = (word) => ({ answer: (name) => (name.startsWith('consent') ? word : undefined) });

test('consent is asked for every role that sends the code to another company, and yes lets it work there', async () => {
  await withRoles(away('planner', 'designer'), async () => {
    const flow = start(answering('Yes'));
    await flow.run();
    assert.match(titled(flow, 'consent'), /planner[\s\S]*designer|designer[\s\S]*planner/);
    assert.equal(flow.seen.briefs.find((b) => b.name.startsWith('planner')).model.instanceId, 'cursor');
  });
});

test('without consent no role sends the code to another company', async () => {
  await withRoles(away('planner', 'designer', 'prHandler'), async () => {
    const flow = start(answering('No'));
    await flow.run();
    assert.equal(flow.seen.briefs.some((b) => b.model.instanceId !== 'claudeAgent'), false);
  });
});

test('without consent and with no role to fall back on the run stops and says why, before any agent', async () => {
  await withRoles((roles) => away(...Object.keys(roles))(roles), async () => {
    const flow = start(answering('No'));
    await assert.rejects(flow.run(), /No consent[\s\S]*roles\.json/);
    assert.equal(flow.seen.briefs.length, 0);
    assert.equal(git(flow.at.root, 'worktree', 'list').split('\n').length, 1);
  });
});

test('a provider you continue on keeps that role to the end, and another role is asked for itself', async () => {
  const cut = new Set();
  const flow = start({
    fails: (name) => {
      const which = /^(planner|build-one-01)/.exec(name)?.[1];
      if (!which || cut.has(which)) return null;
      cut.add(which);
      return "the agent's turn was cut short: failed";
    },
    answer: (name, options) => (name.startsWith('limit-') ? options.choices.find((c) => c.value.startsWith('Continue on')).value : undefined),
    replies: { codeReview: firstFinding() },
  });
  await flow.run();
  const limits = asks(flow, 'limit-');
  assert.equal(limits.length, 2);
  assert.match(shown(limits[0]), /planner[\s\S]*every later step of this run/);
  assert.match(shown(limits[1]), /builder[\s\S]*every later step of this run/);
  const fixes = flow.seen.briefs.filter((b) => b.name.startsWith('fix-'));
  assert.ok(fixes.length > 0);
  assert.equal(fixes.every((b) => b.model.instanceId === 'cursor'), true);
});

test('a chunk that was still waiting for an agent place when the answer came is asked about again', async () => {
  const answered = gate();
  const turns = [];
  const chunks = new Set();
  let held = 0;
  const flow = start({
    hold: (name) => (name.startsWith('build-') && ++held === 2 ? answered.passed : undefined),
    fails: (name) => {
      if (!name.startsWith('build-')) return null;
      turns.push(name);
      const chunk = name.replace(/-\d+$/, '');
      const first = !chunks.has(chunk);
      chunks.add(chunk);
      return turns.length === 1 || (first && chunks.size === 3) ? "the agent's turn was cut short: failed" : null;
    },
    answer: (name) => {
      if (!name.startsWith('limit-')) return undefined;
      setImmediate(answered.open);
      return 'Wait, then try again';
    },
  });
  await withRoles((_roles, file) => (file.agentsAtOnce = 1), () => flow.run());
  assert.equal(chunks.size, 3);
  assert.equal(limitsAsked(flow).length, 2);
});

test('a red check about the text of a pull request is repaired by the PR handler, on the plan and on the feature pull requests', async () => {
  const { flow } = await contractRun({ replies: rewrites('TRACK') });
  assert.equal(textRepairs(flow).length, 3);
  for (const repair of textRepairs(flow)) {
    assert.deepEqual(repair.input.failing, ['contract']);
    assert.ok(repair.input.known);
  }
  assert.equal(repairs(flow).length, 0);
  assert.equal(builderFixes(flow).length, 0);
  assert.equal(asks(flow, 'repair-').length, 0);
  assert.doesNotMatch(titled(flow, 'plan-'), /checks still fail/);
});

test('a text that stays red gets two repairs and is reported', async () => {
  const { flow } = await contractRun({ replies: rewrites('nothing') });
  assert.equal(textRepairs(flow).length, 6);
  assert.match(titled(flow, 'plan-'), /checks still fail: contract/);
  assert.equal(builderFixes(flow).length, 0);
});

test('a text check the PR handler cannot satisfy goes to nobody who cannot edit the text and is reported', async () => {
  const { flow } = await contractRun({ replies: { prRepair: (input) => ({ done: false, rest: [], stuck: input.failing, summary: 'it asks for a review nobody did', questions: [] }) } });
  assert.equal(textRepairs(flow).length, 3);
  assert.equal(repairs(flow).length, 0);
  assert.equal(builderFixes(flow).length, 0);
  assert.match(titled(flow, 'plan-'), /checks still fail: contract/);
});

test('a check that does not run again for the new text is said so', async () => {
  const { flow } = await contractRun({ replies: rewrites('TRACK') }, true);
  assert.equal(textRepairs(flow).length, 6);
  assert.ok(builderFixes(flow).length > 0);
  assert.match(builderFixes(flow)[0].input.findings, /Failing: contract/);
  assert.match(titled(flow, 'plan-'), /checks still fail: contract/);
  assert.match(titled(flow, 'handover-'), /did not run again/);
});

test('a red check on a chunk file is repaired by the planner and the changed chunk goes to you', async () => {
  let calls = 0;
  const flow = start({
    ...planRed(1),
    replies: {
      plan: (input, dir) => {
        if (++calls === 1) return flow.replies.plan(input, dir);
        put(join(dir, `docs/plans/${input.work}/tasks/01-a.md`), chunkFile('01-a').replace('exists', 'is repaired'));
        git(dir, 'commit', '-qam', 'repair');
        return { done: true, summary: 's', questions: [] };
      },
    },
  });
  await flow.run();
  assert.equal(repairs(flow)[0].input.chunkFiles, true);
  assert.equal(flow.seen.briefs.filter((b) => b.input.kind === 'plan')[0].input.chunkFiles, undefined);
  assert.match(titled(flow, 'repair-'), /tasks\/01-a\.md/);
});

test('a red text check and a red code check are repaired in the same round, each by who can', async () => {
  const { flow } = await contractRun({
    red: 'one',
    replies: {
      prRepair: (input) => {
        writeFileSync(bodyFile(input.pr), 'TRACK');
        return { done: true, rest: ['gate'], stuck: [], summary: 'set the text', questions: [] };
      },
    },
    checks: () => ({ state: 'open', checks: 'failing' }),
  });
  assert.ok(builderFixes(flow).length > 0);
  for (const fix of builderFixes(flow)) {
    assert.match(fix.input.findings, /Failing: gate/);
    assert.doesNotMatch(fix.input.findings, /contract/);
  }
});

const firstTurns = /^build-(one-01|one-02|two-03)-[a-z]-1$/;

for (const [said, pick] of [['wait', () => 'Wait, then try again'], ['continue', (options) => options.choices.find((c) => c.value.startsWith('Continue on')).value]]) {
  for (const delays of [[0, 900, 1800], [1800, 900, 0], [900, 0, 1800]]) {
    test(`a replay that runs the parts in another order asks nothing new: ${said}, delays ${delays.join(' ')}`, async () => {
      const cut = new Set();
      const flow = start({
        hold: (name) => (firstTurns.test(name) ? later(delays[['one-01', 'one-02', 'two-03'].indexOf(firstTurns.exec(name)[1])]) : undefined),
        fails: (name) => {
          if (!firstTurns.test(name) || cut.has(name)) return null;
          cut.add(name);
          return "the agent's turn was cut short: failed";
        },
        answer: (name, options) => (name.startsWith('limit-') ? pick(options) : undefined),
      });
      const first = await flow.run();
      const asked = flow.world.asked.length;
      flow.world.claimed = new Set();
      flow.world.replay = true;
      const again = await flow.run();
      assert.equal(flow.world.asked.length, asked);
      assert.deepEqual(again.pullRequests, first.pullRequests);
      assert.equal(flow.world.claimed.size, flow.world.journal.size);
    });
  }
}

for (const [said, pick] of [['wait', () => 'Wait, then try again'], ['continue', (options) => options.choices.find((c) => c.value.startsWith('Continue on')).value]]) {
  for (const slow of ['one-01', 'one-02', 'two-03']) {
    test(`a replay asks nothing new when ${slow} started after the answer in the first run: ${said}`, async () => {
      const cut = new Set();
      const answered = gate();
      const flow = start({
        hold: (name) => (name.startsWith(`open-build-${slow}`) ? answered.passed.then(() => later(1500)) : undefined),
        fails: (name) => {
          if (!firstTurns.test(name) || cut.has(name)) return null;
          cut.add(name);
          return "the agent's turn was cut short: failed";
        },
        answer: (name, options) => {
          if (!name.startsWith('limit-')) return undefined;
          answered.open();
          return pick(options);
        },
      });
      const first = await flow.run();
      const asked = flow.world.asked.length;
      flow.world.claimed = new Set();
      flow.world.replay = true;
      const again = await flow.run();
      assert.equal(flow.world.asked.length, asked);
      assert.deepEqual(again.pullRequests, first.pullRequests);
      assert.equal(flow.world.claimed.size, flow.world.journal.size);
    });
  }
}

const planCut = () => {
  let done = false;
  return (name) => {
    if (done || !/^planner-/.test(name)) return null;
    done = true;
    return "the agent's turn was cut short: failed";
  };
};

const continueOn = (name, options) => (name.startsWith('limit-') ? options.choices.find((c) => c.value.startsWith('Continue on')).value : undefined);

test('a plan written at the company of its reviewer is not called cross-reviewed', async () => {
  const flow = start({ fails: planCut(), answer: continueOn });
  await flow.run();
  assert.equal(flow.seen.briefs.filter((b) => b.input.kind === 'plan').at(-1).model.instanceId, 'cursor');
  assert.equal(flow.seen.briefs.find((b) => b.input.kind === 'planReview').model.instanceId, 'cursor');
  assert.match(titled(flow, 'plan-'), /plan was not cross-reviewed/);
});

const repairReplies = (flow, repair) => {
  let calls = 0;
  return (input, dir) => (++calls === 1 ? flow.replies.plan(input, dir) : repair(input, dir, calls - 1));
};

test('what you answer during a repair of the plan is kept for every later step', async () => {
  const flow = start({
    ...planRed(2),
    replies: {
      plan: (input, dir) => replies(input, dir),
    },
  });
  const replies = repairReplies(flow, (input, dir, call) =>
    call === 1 ? { done: false, summary: '', questions: [open('About the repair?')] } : repaired(input, dir, `repair ${call}`),
  );
  await flow.run();
  assert.equal(questionsAsked(flow, 'About the repair?').length, 1);
  const answered = (kind) => flow.seen.briefs.filter((b) => b.input.kind === kind).at(-1).input.answers.some((a) => a.question === 'About the repair?');
  assert.ok(answered('plan'));
  assert.ok(answered('builder'));
  assert.ok(answered('codeReview'));
});

test('a repair that changes the plan has the chunk files written again, and both are in one question', async () => {
  let cuts = 0;
  const flow = start({
    ...planRed(1),
    replies: {
      plan: (input, dir) => replies(input, dir),
      taskCreator: (input, dir) => {
        const value = flow.replies.taskCreator(input, dir);
        if (++cuts === 1) return value;
        put(join(dir, `docs/plans/${input.work}/tasks/01-a.md`), chunkFile('01-a').replace('exists', 'follows the repaired plan'));
        git(dir, 'commit', '-qam', 'tasks again');
        return value;
      },
    },
  });
  const replies = repairReplies(flow, (input, dir) => repaired(input, dir, 'repaired plan'));
  await flow.run();
  assert.equal(cuts, 2);
  assert.match(flow.seen.briefs.filter((b) => b.input.kind === 'taskCreator').at(-1).input.planText, /repaired plan/);
  assert.equal(asks(flow, 'repair-').length, 1);
  assert.match(titled(flow, 'repair-'), /plan\.md/);
  assert.match(titled(flow, 'repair-'), /tasks\/01-a\.md/);
  assert.match(flow.seen.briefs.find((b) => b.input.kind === 'builder' && b.input.chunk === '01-a').input.chunkText, /follows the repaired plan/);
});

test('a plan pull request you merge during a repair is built as you merged it', async () => {
  const flow = start({
    ...planRed(1),
    answer: (name) => (name.startsWith('plan-') ? 'I merged it, start building' : undefined),
    replies: {
      plan: (input, dir) => replies(input, dir),
    },
  });
  const replies = repairReplies(flow, (input, dir) => {
    const branch = git(flow.at.origin, 'branch', '--list', 'work/*', '--format=%(refname:short)').split('\n')[0];
    git(flow.at.root, 'fetch', '-q', 'origin');
    git(flow.at.root, 'merge', '-q', '--no-ff', '--no-edit', `origin/${branch}`);
    git(flow.at.root, 'push', '-q', 'origin', 'trunk');
    writeFileSync(join(bin, `closed-${branch.replace(/\W/g, '')}`), 'yes');
    return repaired(input, dir, 'late repair');
  });
  try {
    const result = await flow.run();
    assert.equal(asks(flow, 'repair-').length, 0);
    assert.equal(asks(flow, 'failed-plan-pr').length, 0);
    assert.equal(asks(flow, 'plan-').length, 1);
    assert.match(titled(flow, 'plan-'), /is not in what you merged/);
    assert.equal(flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.pr?.includes('work')).length, 0);
    assert.doesNotMatch(flow.seen.briefs.find((b) => b.input.kind === 'builder').input.chunkText, /late repair/);
    assert.equal(result.pullRequests.length, 2);
  } finally {
    for (const file of readdirSync(bin).filter((name) => name.startsWith('closed-'))) rmSync(join(bin, file));
  }
});

for (const [said, answer] of [['Stop', 'Stop'], ['nothing', null]]) {
  test(`saying ${said} about a repair names it as still on the pull request`, async () => {
    const flow = start({ ...planRed(1), answer: (name) => (name.startsWith('repair-') ? answer : undefined) });
    await assert.rejects(flow.run(), /repair you did not approve[\s\S]*plan\.md[\s\S]*pull[/]/);
  });
}

for (const slow of ['one-01', 'one-02', 'two-03']) {
  test(`two limit questions keep their own answers in a replay that asks them in another order, ${slow} late`, async () => {
    const cut = new Set();
    const answered = gate();
    let limits = 0;
    const flow = start({
      hold: (name) => (name.startsWith(`open-build-${slow}`) ? answered.passed.then(() => later(1500)) : undefined),
      fails: (name) => {
        if (!firstTurns.test(name) || cut.has(name)) return null;
        cut.add(name);
        return "the agent's turn was cut short: failed";
      },
      answer: (name, options) => {
        if (!name.startsWith('limit-')) return undefined;
        answered.open();
        return ++limits === 1 ? 'Wait, then try again' : options.choices.find((c) => c.value.startsWith('Continue on')).value;
      },
    });
    const first = await flow.run();
    flow.world.claimed = new Set();
    flow.world.replay = true;
    const again = await flow.run();
    assert.deepEqual(again.pullRequests, first.pullRequests);
    assert.equal(flow.world.claimed.size, flow.world.journal.size);
  });
}

test('the line a repository asks its reviewer for reaches the PR handler unchanged, with who reviewed and what they followed', async () => {
  const { flow } = await lineRun();
  assert.equal(codeReadied(flow).length, 4);
  for (const { input } of codeReadied(flow)) {
    assert.equal(input.review.line.text, LINE);
    assert.match(input.review.line.by, /^gpt-6\.3-astra from openai$/);
    assert.deepEqual(input.review.line.followed, ['REVIEW.md']);
  }
  assert.equal(codeRepairs(flow).length, 0);
  assert.doesNotMatch(titled(flow, 'handover-'), /checks still fail|skipped/);
  for (const { input } of readied(flow).filter((b) => ofPlan(b.input))) assert.equal(input.review.line, null);
});

test('a check that skips drafts and fails once the pull request is ready is repaired with the line, on the newest run', async () => {
  for (const files of [{}, { late: '5' }, { slow: '5' }]) {
    const { flow } = await lineRun({}, { handlerForgets: true, files });
    assert.equal(codeRepairs(flow).length, 2, JSON.stringify(files));
    for (const { input } of codeRepairs(flow)) assert.equal(input.line.text, LINE);
    assert.doesNotMatch(titled(flow, 'handover-'), /checks still fail|skipped/);
  }
});
