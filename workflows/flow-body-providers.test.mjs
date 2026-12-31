import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  CHUNK_OF,
  LINEAR_SETTING,
  Stop,
  asks,
  astra,
  bin,
  branchOf,
  built,
  choose,
  chosenKeys,
  finding,
  fixes,
  gate,
  git,
  later,
  offered,
  onOrigin,
  open,
  opening,
  put,
  rolesFile,
  shown,
  sonnet,
  start,
  switchTo,
  switchable,
  tracked,
} from './flow-body-harness.mjs';

test('one request ends in the plan pull request and then each pull request, none of them merged by the flow', async () => {
  const flow = start();
  const trunkBefore = git(flow.at.origin, 'rev-parse', 'trunk');
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => [pr.slug, pr.state, pr.checks, pr.openFindings, pr.crossReviewed]),
    [['one', 'yours to merge', 'passing', 0, true], ['two', 'yours to merge', 'passing', 0, true]]);
  assert.match(result.planPullRequest, /^https:/);
  assert.equal(onOrigin(flow.at, branchOf(flow.at, 'one'), '01-a.txt'), 'built');
  assert.equal(onOrigin(flow.at, branchOf(flow.at, 'one'), '02-b.txt'), 'built');
  assert.equal(onOrigin(flow.at, branchOf(flow.at, 'two'), '03-c.txt'), 'built');
  const listFile = git(flow.at.origin, 'ls-tree', '-r', '--name-only', 'trunk').split('\n').find((path) => path.endsWith('/pull-requests.json'));
  assert.deepEqual(JSON.parse(onOrigin(flow.at, 'trunk', listFile)), { one: ['01-a', '02-b'], two: ['03-c'] });
  const stepsOn = (slug) => JSON.parse(onOrigin(flow.at, branchOf(flow.at, slug), listFile.replace('pull-requests.json', `prs/${slug}.json`)));
  assert.deepEqual([stepsOn('one'), stepsOn('two')], [{ steps: ['01-a', '02-b'] }, { steps: ['03-c'] }]);
  assert.equal(git(flow.at.origin, 'log', '--format=%s', `${trunkBefore}..trunk`).includes('01-a'), false);
  const asked = flow.world.asked.map((q) => q.name.replace(/-\d+$/, '')).sort();
  assert.deepEqual(asked, ['alignment', 'approve-plan', 'consent', 'handover-one', 'handover-two', 'mockup', 'plan', 'question-planner']);
  assert.deepEqual([...flow.world.pools].filter((pool) => !pool.startsWith('outerkit-merge-')), ['outerkit-builders 3']);
  assert.match(readFileSync(join(bin, 'opened'), 'utf8'), /mockups\/tabs\.html/);
  assert.match(shown(flow.world.asked.find((q) => q.name.startsWith('plan-'))), /2 pull request\(s\).*First; Second[\s\S]*Two, they stand alone/);
  const builders = flow.seen.briefs.filter((b) => b.input.kind === 'builder');
  assert.equal(builders.length, 3);
  assert.equal(builders[0].input.mockup.endsWith('mockups/tabs.html'), true);
  for (const title of ['interview', 'design', 'plan', 'building']) assert.ok(flow.world.titles.some((t) => t.includes(title)), title);
});

test('a replay of the same run reaches the same steps and runs nothing again', async () => {
  const flow = start();
  const first = await flow.run();
  flow.world.claimed = new Set();
  flow.world.replay = true;
  assert.deepEqual(await flow.run(), first);
  assert.equal(flow.world.claimed.size, flow.world.journal.size);
});

test('saying the plan is merged when it is not asks again and builds nothing before', async () => {
  let times = 0;
  const flow = start({ answer: (name) => (name.startsWith('plan-') && ++times === 1 ? 'I merged it, start building' : undefined) });
  await flow.run();
  const plan = flow.world.asked.filter((q) => q.name.startsWith('plan-'));
  assert.equal(plan.length, 2);
  assert.match(shown(plan[1]), /not merged/);
});

test('a question with no answer stops the run and builds nothing', async () => {
  const flow = start({ answer: (name) => (name.startsWith('alignment-') ? null : undefined) });
  await assert.rejects(flow.run(), Stop);
  assert.equal(flow.seen.briefs.some((b) => b.input.kind === 'builder'), false);
});

test('stopping at the plan opens no branch for a pull request', async () => {
  const flow = start({ answer: (name) => (name.startsWith('plan-') ? 'Stop' : undefined) });
  await assert.rejects(flow.run(), Stop);
  assert.equal(git(flow.at.origin, 'branch', '--list', 'feature/*'), '');
});

test('what you type about the plan goes to the planner and the plan is asked again', async () => {
  let times = 0;
  const flow = start({ answer: (name) => (name.startsWith('plan-') && ++times === 1 ? { choice: 'Change something', reason: 'smaller please' } : undefined) });
  await flow.run();
  assert.ok(flow.seen.briefs.some((b) => b.input.kind === 'plan' && b.input.findings?.includes('smaller please')));
});

test('without consent the review stays with the vendor of the builder and says so', async () => {
  const flow = start({ answer: (name) => (name.startsWith('consent-') ? 'No' : undefined) });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.crossReviewed), [false, false]);
  assert.equal(flow.seen.briefs.some((b) => b.model.instanceId === 'cursor'), false);
  assert.ok(flow.seen.briefs.some((b) => b.input.review?.result.includes('not cross-reviewed')));
});

test('review findings are fixed for two rounds and then stated as open', async () => {
  const flow = start({ replies: { codeReview: () => ({ findings: [finding], summary: 's', questions: [] }) } });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.openFindings), [1, 1]);
  assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('fix-one-review')).length, 2);
  assert.match(flow.world.asked.find((q) => q.name.startsWith('handover-one')).title, /1 finding\(s\) open/);
});

test('failing checks get two fixing rounds and are then stated', async () => {
  const flow = start({ red: 'one', checks: (name) => ({ state: 'open', checks: name.startsWith('checks-one') ? 'failing' : 'passing' }) });
  const result = await flow.run();
  assert.equal(result.pullRequests[0].checks, 'failing');
  assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('fix-one-checks')).length, 2);
  assert.match(flow.world.asked.find((q) => q.name.startsWith('handover-one')).title, /checks still fail/);
});

test('a change asked at the handover starts a fixing round and asks again', async () => {
  let times = 0;
  const flow = start({ answer: (name) => (name.startsWith('handover-one') && ++times === 1 ? { choice: 'Change something', reason: 'rename it' } : undefined) });
  await flow.run();
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('handover-one')).length, 2);
  assert.match(onOrigin(flow.at, branchOf(flow.at, 'one'), '01-a.txt'), /rename it/);
});

test('a chunk that keeps failing gets two tries, one a level up, and then a question', async () => {
  const flow = start({
    fails: (name) => (name.startsWith('build-two') ? "the agent's turn was stopped: it was not done after 2 hours" : null),
    answer: (name) => (name.startsWith('stuck-') ? 'Stop' : undefined),
  });
  const result = await flow.run();
  assert.deepEqual(flow.seen.briefs.filter((b) => b.name.startsWith('build-two')).map((b) => b.model.model), ['sonnet', 'sonnet', 'opus']);
  assert.match(result.pullRequests[1].state, /^stopped/);
  assert.equal(result.pullRequests[0].state, 'yours to merge');
});

test('a turn that is cut short is asked about with its error and can go on at another provider with the work so far', async () => {
  let cut = 0;
  const flow = start({
    fails: (name, input, info) => {
      if (!name.startsWith('build-two') || ++cut > 1) return null;
      put(join(info.dir, 'half.txt'), 'half\n');
      git(info.dir, 'mv', 'a.txt', 'kept.txt');
      put(join(info.dir, 'kept.txt'), 'changed\n');
      return "the agent's turn was cut short: failed";
    },
    answer: (name, options) => (name.startsWith('limit-') ? options.choices.find((c) => c.value.startsWith('Continue on')).value : undefined),
  });
  const result = await flow.run();
  assert.ok(result.untracked.some((path) => path.endsWith('half.txt')));
  assert.ok(flow.world.asked.some((q) => q.name.startsWith('handover-') && /not committed[\s\S]*half\.txt/.test(shown(q))));
  assert.match(shown(flow.world.asked.find((q) => q.name.startsWith('limit-'))), /usage limit, resets at five/);
  const builds = flow.seen.briefs.filter((b) => b.name.startsWith('build-two'));
  assert.deepEqual(builds.map((b) => b.model.instanceId), ['claudeAgent', 'cursor']);
  assert.equal(onOrigin(flow.at, branchOf(flow.at, 'two'), 'kept.txt'), 'changed');
  assert.throws(() => onOrigin(flow.at, branchOf(flow.at, 'two'), 'half.txt'));
});

const onOther = (name, options) => (name.startsWith('limit-') ? options.choices.find((c) => c.value.startsWith('Continue on')).value : undefined);

for (const [what, reason, happened] of [
  ['an outage', "the agent's turn was cut short: failed: API Error: 529 overloaded", 'failed'],
  ['a signed out provider', 'the agent could not be started: not signed in', 'could not start'],
  ['a turn that is stopped', "the agent's turn was stopped: cancelled", 'was stopped'],
  ['an answer that cannot be used', "the agent's result did not fit: x", 'gave no usable answer'],
  ['a turn that takes too long', "the agent's turn was stopped: it was not done after 1 hour", 'took too long'],
]) {
  test(`${what} is asked about with the counterpart suggested, and nothing switches by itself`, async () => {
    let failed = 0;
    const flow = start({ fails: (name, input) => (input.kind === 'design' && !failed++ ? reason : null), answer: onOther });
    const result = await flow.run();
    const [asked] = switchable(flow);
    assert.match(asked.title, new RegExp(`, step designer: the designer on fable \\(claudeAgent\\) ${happened}\\. `));
    assert.equal(asked.title.includes('resets at five'), happened === 'failed');
    assert.equal(result.limits.length, happened === 'failed' ? 1 : 0);
    assert.match(asked.choices[0].description, /guardrails/);
    assert.deepEqual(offered(asked), ['Continue on gpt-6.3-astra (cursor), same level (recommended)', 'Wait, then try again', 'Stop']);
    assert.match(shown(asked), /does not tell a workflow/);
    assert.deepEqual(flow.seen.briefs.filter((b) => b.input.kind === 'design').map((b) => b.model.instanceId), ['claudeAgent', 'cursor']);
  });
}

test('a second provider that fails too is asked about, and the first one is offered again', async () => {
  let failed = 0;
  const flow = start({ fails: (name, input) => (input.kind === 'design' && failed++ < 2 ? "the agent's turn was cut short: failed" : null), answer: onOther });
  await flow.run();
  const [, again] = switchable(flow);
  assert.match(again.title, /gpt-6\.3-astra \(cursor\) failed\./);
  assert.equal(offered(again)[0], 'Continue on fable (claudeAgent), same level (recommended)');
});

for (const [what, reason] of [
  ['was cut short', "the agent's turn was cut short: failed"],
  ['did not finish', "the agent's turn was stopped: it was not done after 1 hour"],
]) {
  test(`a reviewer that ${what} is asked about, not replaced by itself`, async () => {
    let failed = 0;
    const flow = start({ fails: (name, input) => (input.kind === 'codeReview' && !failed++ ? reason : null), answer: (name) => (name.startsWith('limit-') ? 'Wait, then try again' : undefined) });
    const result = await flow.run();
    const [asked] = switchable(flow);
    assert.match(asked.title, /, step code-(one|two): the codeReviewer on/);
    assert.deepEqual(offered(asked).slice(0, 2), ['Wait, then try again', 'Continue on sonnet (claudeAgent), same level']);
    assert.match(asked.choices[1].description, /not cross-reviewed/);
    assert.deepEqual([...new Set(flow.seen.briefs.filter((b) => b.input.kind === 'codeReview').map((b) => b.model.instanceId))], ['cursor']);
    assert.equal(result.pullRequests[0].crossReviewed, true);
  });
}

test('a builder that cannot start is asked about and does not use up a try', async () => {
  let failed = 0;
  const flow = start({ fails: (name) => (name.startsWith('build-two') && !failed++ ? 'the agent could not be started: not signed in' : null), answer: switchTo('gpt-6.3-astra') });
  await flow.run();
  const [asked] = switchable(flow);
  assert.match(asked.title, /, step build-two-03-c: the builder on sonnet \(claudeAgent\) could not start\./);
  assert.deepEqual(flow.seen.briefs.filter((b) => b.name.startsWith('build-two')).map((b) => b.model.instanceId), ['claudeAgent', 'cursor']);
});

test('the question after the last try of a builder offers the other providers, and the chosen one builds', async () => {
  const flow = start({
    fails: (name, input, info) => (name.startsWith('build-two') && info.options.model.instanceId === 'claudeAgent' ? "the agent's turn was stopped: it was not done after 2 hours" : null),
    answer: (name, options) => (name.startsWith('stuck-') ? switchTo('gpt-6.3-astra')(name, options) : undefined),
  });
  const result = await flow.run();
  const [asked] = flow.world.asked.filter((q) => q.name.startsWith('stuck-'));
  assert.match(asked.data.body, /for this pull request only/);
  assert.deepEqual(offered(asked), ['Try again', 'Continue on gpt-6.3-astra (cursor), same level', 'Stop']);
  assert.match(asked.choices[1].description, /Same company as the reviewer/);
  assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('build-two')).at(-1).model.instanceId, 'cursor');
  assert.equal(onOrigin(flow.at, branchOf(flow.at, 'two'), '03-c.txt'), 'built');
  assert.equal(result.pullRequests[1].state, 'yours to merge');
});

test('the question about a conflict the builder could not solve offers the other providers', async () => {
  const flow = start({
    replies: {
      builder: (input, dir) => {
        if (input.findings) return { done: false, summary: 'no', tests: [], installs: [], questions: [] };
        put(join(dir, input.chunk === '03-c' ? '03-c.txt' : 'same.txt'), `${input.chunk}\n`);
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', input.chunk);
        return { done: true, summary: 's', tests: ['t'], installs: [], questions: [] };
      },
    },
    answer: (name) => (name.startsWith('stuck-') || name.startsWith('failed-conflict') ? 'Stop' : undefined),
  });
  await flow.run();
  const [asked] = flow.world.asked.filter((q) => q.name.startsWith('failed-conflict'));
  assert.match(asked.data.body, /for this pull request only/);
  assert.deepEqual(offered(asked), ['Try again', 'Continue on gpt-6.3-astra (cursor), same level', 'Stop']);
  assert.match(asked.choices[1].description, /Same company as the reviewer/);
});

test('a tracker step that fails offers another provider, and the tracker goes on there', async () => {
  const flow = start({
    setting: LINEAR_SETTING,
    fails: (name, input, info) => (input.kind === 'tracker' && info.options.model.instanceId === 'claudeAgent' ? "the agent's turn was cut short: failed" : null),
    answer: (name, options) => (name.startsWith('tracker-failed') ? switchTo('gpt-6.3-astra')(name, options) : undefined),
  });
  const result = await flow.run();
  const [asked] = flow.world.asked.filter((q) => q.name.startsWith('tracker-failed'));
  assert.match(shown(asked), /usage limit, resets at five/);
  assert.deepEqual(result.limits, ['claudeAgent (haiku): usage limit, resets at five']);
  assert.match(asked.data.body, /in every later step of this run, reviews included/);
  assert.deepEqual(offered(asked), ['Try again', 'Continue on gpt-6.3-astra (cursor)', 'Go on without the tracker']);
  assert.equal(tracked(flow).at(-1).model.instanceId, 'cursor');
  assert.deepEqual(opening(flow).map((b) => b.input.issues).sort(), [['KEY-01', 'KEY-02'], ['KEY-03']]);
});

test('the second question about a role suggests the level of the role, not of the provider it moved to', async () => {
  const file = readFileSync(rolesFile(), 'utf8');
  const roles = JSON.parse(file);
  Object.assign(roles.roles.taskCreator, { instance: 'third', model: 'middle', vendor: 'google', level: 'mid' });
  Object.assign(roles.roles.tracker, { instance: 'third', model: 'small', vendor: 'google', level: 'low' });
  writeFileSync(rolesFile(), JSON.stringify(roles));
  try {
    let failed = 0;
    const flow = start({ fails: (name, input) => (input.kind === 'prHandler' && failed++ < 2 ? "the agent's turn was cut short: failed" : null), answer: switchTo('gpt-6.3-astra') });
    await flow.run();
    const [, again] = switchable(flow);
    assert.ok(offered(again).includes('Continue on small (third), same level'), offered(again).join());
  } finally {
    writeFileSync(rolesFile(), file);
  }
});

test('two pull requests reviewed side by side each name their own authors, also after a restart', async () => {
  const second = gate();
  const answered = gate();
  let cut = 0;
  const reviews = new Set();
  const built = gate();
  const flow = start({
    hold: (name) => {
      if (name.startsWith('open-pr-one')) built.open();
      if (name.startsWith('open-build-two')) return built.passed;
      if (name.startsWith('open-code-two')) {
        second.open();
        return answered.passed;
      }
      return name.startsWith('code-one') ? second.passed : undefined;
    },
    openFails: (name) => (name.startsWith('open-build-two') && !cut++ ? { outcome: 'failed', reason: 'the agent could not be started: not signed in' } : null),
    fails: (name, input) => {
      if (input.kind !== 'codeReview' || reviews.has(input.pr)) return null;
      reviews.add(input.pr);
      return "the agent's turn was cut short: failed";
    },
    answer: (name, options) => {
      if (!name.startsWith('limit-')) return undefined;
      if (!name.includes('-code-one')) return options.choices.find((c) => c.value.startsWith('Continue on')).value;
      answered.open();
      return 'Wait, then try again';
    },
  });
  const result = await flow.run();
  const about = (slug) => switchable(flow).find((q) => q.title.includes(`step code-${slug}:`)).choices.find((c) => c.value.startsWith('Continue on'));
  assert.match(about('one').description, /not cross-reviewed/);
  assert.doesNotMatch(about('one').value, /recommended/);
  assert.match(about('two').value, /same level \(recommended\)$/);
  assert.deepEqual(result.pullRequests.map((pr) => pr.crossReviewed), [true, false]);
  const asked = flow.world.asked.length;
  Object.assign(flow.world, { claimed: new Set(), replay: true });
  assert.deepEqual(await flow.run(), result);
  assert.equal(flow.world.asked.length, asked);
});

test('a reviewer that could not start and is opened again still names its authors', async () => {
  let refused = 0;
  let cut = 0;
  const flow = start({
    openFails: (name) => (name.startsWith('open-code-one') && !refused++ ? { outcome: 'failed', reason: 'the agent could not be started: not signed in' } : null),
    fails: (name) => (name.startsWith('code-one') && !cut++ ? "the agent's turn was cut short: failed" : null),
    answer: (name) => (name.startsWith('limit-') ? 'Wait, then try again' : undefined),
  });
  await flow.run();
  const [, again] = switchable(flow);
  assert.match(again.choices.find((c) => c.value.startsWith('Continue on')).description, /not cross-reviewed/);
});

const restarted = (restart, at) => {
  let done = !restart;
  return (name) => {
    if (done || !name.startsWith(at)) return;
    done = true;
    throw new Error('the app restarted');
  };
};

const finish = async (flow, restart) => {
  if (!restart) return flow.run();
  await assert.rejects(flow.run(), /the app restarted/);
  return flow.resume();
};

const variants = ['one', 'two'].flatMap((first) => [false, true].map((restart) => ({ first, second: first === 'one' ? 'two' : 'one', restart })));

for (const { first, second, restart } of variants) {
  const title = `pull request ${first} first${restart ? ', with a restart' : ''}`;

  test(`a provider chosen for a stuck builder serves each builder level of its own pull request only: ${title}`, async (t) => {
    const file = readFileSync(rolesFile(), 'utf8');
    const roles = JSON.parse(file);
    roles.roles.uiReviewer.model = 'big';
    writeFileSync(rolesFile(), JSON.stringify(roles));
    const tries = { one: 0, two: 0 };
    t.after(() => writeFileSync(rolesFile(), file));
    const gone = gate();
    const crash = restarted(restart, 'handover-two');
    const changed = new Set();
    const flow = start({
      hold: (name) => (name.startsWith(`open-build-${second}-`) ? gone.passed : undefined),
      answer: (name, options) => {
        if (name.startsWith(`stuck-build-${first}`)) {
          gone.open();
          return choose(options, 'big');
        }
        crash(name);
        const slug = /^handover-(one|two)/.exec(name)?.[1];
        if (!slug || changed.has(slug)) return undefined;
        changed.add(slug);
        return { choice: 'Change something', reason: 'rename it' };
      },
    });
    const normal = flow.replies.builder;
    flow.use({
      builder: (input, dir) => {
        const stuckOn = input.chunk === CHUNK_OF[first] && flow.seen.briefs.at(-1).model.instanceId === 'claudeAgent';
        const slug = input.chunk === CHUNK_OF.two ? 'two' : 'one';
        const fails = input.branch ? tries[slug]++ < 2 : stuckOn;
        return fails ? { done: false, summary: 'no', tests: [], installs: [], questions: [] } : normal(input, dir);
      },
    });
    const result = await finish(flow, restart);
    assert.deepEqual(result.switches, [`${first}: opus (claudeAgent) to big (cursor)`]);
    const on = (slug) => [...new Set(fixes(flow).filter((b) => b.name.startsWith(`fix-${slug}-`)).map((b) => b.model.model))];
    assert.deepEqual(on(first), ['gpt-6.3-astra', 'big']);
    assert.deepEqual(on(second), ['sonnet', 'opus']);
    assert.deepEqual(chosenKeys(flow), []);
  });

  test(`a provider that stays down is asked about once, for every review of the run: ${title}`, async () => {
    const answered = gate();
    const crash = restarted(restart, 'handover-two');
    const changed = new Set();
    const flow = start({
      hold: (name) => (name.startsWith(`open-code-${second}-`) ? answered.passed : undefined),
      fails: (name, input, info) => (info.options.model.instanceId === 'cursor' ? "the agent's turn was cut short: failed" : null),
      answer: (name, options) => {
        if (name.startsWith('limit-')) {
          answered.open();
          return choose(options, 'sonnet');
        }
        crash(name);
        const slug = /^handover-(one|two)/.exec(name)?.[1];
        if (!slug || changed.has(slug)) return undefined;
        changed.add(slug);
        return { choice: 'Change something', reason: 'rename it' };
      },
    });
    const result = await finish(flow, restart);
    assert.equal(new Set(switchable(flow).map((q) => q.name)).size, 1);
    assert.match(shown(switchable(flow)[0]), /in every later step of this run, reviews included[\s\S]*not cross-reviewed/);
    assert.deepEqual(result.pullRequests.map((pr) => pr.crossReviewed), [false, false]);
    assert.deepEqual(result.switches, ['gpt-6.3-astra (cursor) to sonnet (claudeAgent)']);
  });

  test(`the switch chosen at a merge conflict is used by the very next fix: ${title}`, async (t) => {
    const file = readFileSync(rolesFile(), 'utf8');
    t.after(() => writeFileSync(rolesFile(), file));
    const roles = JSON.parse(file);
    roles.roles.uiReviewer.model = 'big';
    writeFileSync(rolesFile(), JSON.stringify(roles));
    const gone = gate();
    const crash = restarted(restart, 'failed-conflict-one-2');
    let asked = 0;
    let before = 0;
    const flow = start({
      hold: (name) => (name.startsWith(first === 'one' ? 'open-build-two' : 'open-build-one-01') ? gone.passed : undefined),
      answer: (name, options) => {
        if (first === 'two' && name.startsWith('handover-two')) gone.open();
        if (name.startsWith('stuck-')) return 'Stop';
        if (!name.startsWith('failed-conflict')) return undefined;
        gone.open();
        crash(name);
        asked += 1;
        if (asked === 1) {
          before = fixes(flow).length;
          return choose(options, 'gpt-6.3-astra');
        }
        return asked === 2 ? 'Try again' : 'Stop';
      },
    });
    const normal = flow.replies.builder;
    flow.use({
      builder: (input, dir) => {
        if (input.findings) return { done: false, summary: 'no', tests: [], installs: [], questions: [] };
        if (input.chunk === '03-c') return normal(input, dir);
        put(join(dir, 'same.txt'), `${input.chunk}\n`);
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', input.chunk);
        return { done: true, summary: 's', tests: ['t'], installs: [], questions: [] };
      },
    });
    await finish(flow, restart);
    assert.ok(fixes(flow).length > before);
    assert.deepEqual([...new Set(fixes(flow).slice(before).map((b) => b.model.model))], ['gpt-6.3-astra', 'big']);
    assert.equal(fixes(flow)[before].model.model, 'gpt-6.3-astra');
    assert.deepEqual(chosenKeys(flow), []);
  });

}

for (const restart of [false, true]) {
  test(`two models that stand in for each other are asked about each time one fails${restart ? ', with a restart' : ''}`, async () => {
    let cuts = 0;
    const answers = ['gpt-6.3-astra', 'sonnet', 'gpt-6.3-astra'];
    const crash = restarted(restart, 'limit-cursor-');
    let asked = 0;
    const flow = start({
      fails: (name) => (name.startsWith('build-two-') && cuts++ < 3 ? "the agent's turn was cut short: failed" : null),
      answer: (name, options) => {
        if (!name.startsWith('limit-')) return undefined;
        crash(name);
        return choose(options, answers[asked++]);
      },
    });
    await finish(flow, restart);
    assert.equal(asked, 3);
    const [first, back] = switchable(flow).map((q) => q.choices.find((c) => c.value.startsWith(`Continue on ${answers[0]} `) || c.value.startsWith(`Continue on ${answers[1]} `)).description ?? '');
    assert.doesNotMatch(first, /brings it back/);
    assert.match(back, /brings it back/);
    assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('build-two-')).at(-1).model.instanceId, 'cursor');
    assert.deepEqual(chosenKeys(flow), ['claudeAgent/sonnet', 'cursor/gpt-6.3-astra']);
    assert.deepEqual(chosenKeys(flow).map((key) => flow.world.store.get(`outerkit-flow/instead/run-1/${key}`).to?.model ?? null), ['gpt-6.3-astra', null]);
  });
}

const entryOf = (model) => `outerkit-flow/instead/run-1/${model.instance}/${model.model}`;

for (const [what, newer] of [
  ['the failed model', [[sonnet, { to: null, by: 'newer' }]]],
  ['the chosen model', [[astra, { to: sonnet, by: 'newer' }], [sonnet, { to: null, by: 'newer' }]]],
]) {
  test(`an answer step that runs a second time does not undo a newer answer for ${what}`, async () => {
    let cut = 0;
    let again = 0;
    const flow = start({
      fails: (name) => (name.startsWith('build-two-') && !cut++ ? "the agent's turn was cut short: failed" : null),
      answer: switchTo('gpt-6.3-astra'),
      again: (name) => {
        if (!name.startsWith('answer-') || again++) return false;
        for (const [model, value] of newer) flow.world.store.set(entryOf(model), value);
        return true;
      },
    });
    await flow.run();
    assert.equal(again, 1);
    for (const [model, value] of newer) assert.deepEqual(flow.world.store.get(entryOf(model)), value);
  });
}

test('a question about one pull request does not offer a model that a choice for the run replaced', async () => {
  const flow = start({
    replies: { builder: () => ({ done: false, summary: 'no', tests: [], installs: [], questions: [] }) },
    answer: (name) => (name.startsWith('stuck-') ? 'Stop' : undefined),
  });
  flow.world.store.set(entryOf(astra), { to: sonnet, by: 'x' });
  await flow.run();
  const asked = flow.world.asked.filter((q) => q.name.startsWith('stuck-'));
  assert.ok(asked.length > 0);
  for (const question of asked) assert.deepEqual(offered(question), ['Try again', 'Stop']);
});

for (const restart of [false, true]) {
  test(`of two chunks of one step switched to different providers, the later chunk of the step wins for the pull request${restart ? ', with a restart' : ''}`, async (t) => {
    const file = readFileSync(rolesFile(), 'utf8');
    t.after(() => writeFileSync(rolesFile(), file));
    const roles = JSON.parse(file);
    Object.assign(roles.roles.designer, { instance: 'third', model: 'middle', vendor: 'google', level: 'mid' });
    writeFileSync(rolesFile(), JSON.stringify(roles));
    const later = gate();
    const crash = restarted(restart, 'handover-one');
    let changed = 0;
    const flow = start({
      answer: async (name, options) => {
        if (name.startsWith('stuck-build-one-02-b')) {
          later.open();
          return choose(options, 'middle');
        }
        if (name.startsWith('stuck-build-one-01-a')) {
          await later.passed;
          return choose(options, 'gpt-6.3-astra');
        }
        crash(name);
        return name.startsWith('handover-one') && !changed++ ? { choice: 'Change something', reason: 'rename it' } : undefined;
      },
    });
    const normal = flow.replies.builder;
    flow.use({
      builder: (input, dir) => {
        const stuckOn = !input.branch && input.chunk !== CHUNK_OF.two && flow.seen.briefs.at(-1).model.instanceId === 'claudeAgent';
        return stuckOn ? { done: false, summary: 'no', tests: [], installs: [], questions: [] } : normal(input, dir);
      },
    });
    await finish(flow, restart);
    assert.deepEqual([...new Set(fixes(flow).filter((b) => b.name.startsWith('fix-one-')).map((b) => b.model.instanceId))], ['third']);
  });
}

test('a choice made while the same question is open is not undone by a reset of another model', async () => {
  const asked = gate();
  const taken = gate();
  let cuts = 0;
  let reviewCut = 0;
  let waits = 0;
  const flow = start({
    hold: (name) => {
      if (name.startsWith('code-one')) return asked.passed;
      if (name.startsWith('open-code-one') && reviewCut) taken.open();
      return undefined;
    },
    fails: (name, input, info) => {
      if (name.startsWith('build-two-') && cuts < 2) return cuts++, "the agent's turn was cut short: failed";
      if (input.kind === 'codeReview' && input.pr !== undefined && info.options.model.instanceId === 'cursor' && !reviewCut) return reviewCut++, "the agent's turn was cut short: failed";
      return null;
    },
    answer: async (name, options) => {
      if (name.startsWith('limit-cursor-')) return choose(options, 'sonnet');
      if (!name.startsWith('limit-claudeAgent-')) return undefined;
      if (!waits++) return 'Wait, then try again';
      asked.open();
      await taken.passed;
      return choose(options, 'gpt-6.3-astra');
    },
  });
  await flow.run();
  assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('build-two-')).at(-1).model.instanceId, 'cursor');
});

test('a thread that is already open moves before its next turn when its model was replaced for the run', async () => {
  const asked = gate();
  const sent = gate();
  let cut = 0;
  let changedAt = null;
  const flow = start({
    setting: LINEAR_SETTING,
    hold: (name) => (name === 'pr-two-1' ? asked.passed : undefined),
    fails: (name) => {
      if (name === 'pr-two-1') sent.open();
      return name.startsWith('track-one-review') && !cut++ ? "the agent's turn was cut short: failed" : null;
    },
    answer: async (name, options) => {
      if (name.startsWith('tracker-failed')) {
        asked.open();
        await sent.passed;
        return switchTo('gpt-6.3-astra')(name, options);
      }
      if (!name.startsWith('handover-one') || changedAt !== null) return undefined;
      changedAt = flow.seen.briefs.length;
      return { choice: 'Change something', reason: 'rename it' };
    },
  });
  await flow.run();
  assert.equal(flow.seen.briefs.find((b) => b.name === 'pr-two-1').model.model, 'haiku');
  const after = flow.seen.briefs.slice(changedAt);
  assert.ok(after.some((b) => b.name.startsWith('pr-one-') && b.input.kind === 'prHandler'));
  assert.deepEqual(after.filter((b) => b.model.model === 'haiku').map((b) => b.name), []);
});

for (const restart of [false, true]) {
  test(`an install answered after the builder moved names the worktree you installed in${restart ? ', with a restart' : ''}`, async () => {
    const asked = gate();
    const moved = gate();
    const crash = restarted(restart, 'install-');
    let installs = 0;
    let cut = 0;
    let opened = 0;
    let installedIn = '';
    const flow = start({
      hold: (name) => {
        if (name.startsWith('open-build-one') && ++opened === 3) moved.open();
        return name.startsWith('build-one') ? asked.passed : undefined;
      },
      fails: (name) => (name.startsWith('build-one') && !cut++ ? "the agent's turn was cut short: failed" : null),
      answer: async (name, options) => {
        if (name.startsWith('limit-')) return switchTo('gpt-6.3-astra')(name, options);
        if (!name.startsWith('install-')) return undefined;
        asked.open();
        await moved.passed;
        installedIn = / in (.+), then answer/.exec(options.title)[1];
        crash(name);
        return 'Installed';
      },
    });
    const normal = flow.replies.builder;
    flow.use({
      builder: (input, dir) => (input.chunk === CHUNK_OF.two && !installs++ ? { done: false, summary: 'needs', tests: [], installs: ['x@1.0.0'], questions: [] } : normal(input, dir)),
    });
    await finish(flow, restart);
    const after = flow.seen.briefs.filter((b) => b.name.startsWith('build-two-')).at(-1);
    assert.equal(after.model.instanceId, 'cursor');
    assert.deepEqual(after.input.answers.filter((a) => a.question.startsWith('Are ')).map((a) => a.answer), [`Yes, in ${installedIn}`]);
  });
}

for (const [what, question] of [['a stuck builder', 'stuck-'], ['a conflict', 'failed-conflict']]) {
  test(`without a builderUp role, ${what} of a chunk that names it is still asked about`, async (t) => {
    const file = readFileSync(rolesFile(), 'utf8');
    t.after(() => writeFileSync(rolesFile(), file));
    const roles = JSON.parse(file);
    delete roles.roles.builderUp;
    writeFileSync(rolesFile(), JSON.stringify(roles));
    const flow = start({ answer: (name) => (name.startsWith('stuck-') || name.startsWith('failed-conflict') ? 'Stop' : undefined) });
    const { taskCreator } = flow.replies;
    flow.use({
      taskCreator: (input, dir) => {
        const value = taskCreator(input, dir);
        save(dir);
        return value;
      },
      builder: (input, dir) => {
        if (question === 'stuck-' || input.findings) return { done: false, summary: 'no', tests: [], installs: [], questions: [] };
        put(join(dir, input.chunk === '03-c' ? '03-c.txt' : 'same.txt'), `${input.chunk}\n`);
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', input.chunk);
        return { done: true, summary: 's', tests: ['t'], installs: [], questions: [] };
      },
    });
    function save(dir) {
      const folder = join(dir, 'docs/plans');
      for (const path of readdirSync(folder, { recursive: true }).filter((each) => /tasks\/.+\.md$/.test(each))) {
        const task = join(folder, path);
        writeFileSync(task, readFileSync(task, 'utf8').replace('Builder: builder', 'Builder: builderUp'));
      }
      git(dir, 'commit', '-qam', 'tasks for builderUp');
    }
    await flow.run();
    assert.ok(asks(flow, question).length > 0, flow.world.asked.map((q) => q.name).join());
  });
}
