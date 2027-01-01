import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  CHUNK_OF,
  chunkFile,
  LINEAR_SETTING,
  Stop,
  asks,
  built,
  cannot,
  choose,
  chosenKeys,
  defined,
  finding,
  gate,
  git,
  limitsAsked,
  none,
  offered,
  onOrigin,
  open,
  opening,
  option,
  put,
  questionsAsked,
  shown,
  sonnet,
  start,
  switchTo,
  switchable,
  titled,
  tracked,
} from './flow-body-harness.mjs';

test('a pull request is not called cross-reviewed when the reviewer company wrote part of it in an abandoned thread', async () => {
  let stuck = 0;
  const flow = start({ answer: (name, options) => (name.startsWith('stuck-build-two') ? choose(options, stuck++ ? 'opus' : 'gpt-6.3-astra') : undefined) });
  const normal = flow.replies.builder;
  flow.use({
    builder: (input, dir) => (input.chunk === CHUNK_OF.two && stuck < 2 ? { done: false, summary: 'no', tests: [], installs: [], questions: [] } : normal(input, dir)),
  });
  const result = await flow.run();
  assert.equal(stuck, 2);
  assert.deepEqual(result.pullRequests.map((pr) => pr.crossReviewed), [true, false]);
});

test('the result says whether the plan was cross-reviewed', async () => {
  assert.equal((await start().run()).planCrossReviewed, true);
  let cut = 0;
  const flow = start({ fails: (name) => (name.startsWith('plan-reviewer') && !cut++ ? "the agent's turn was cut short: failed" : null), answer: switchTo('sonnet') });
  assert.equal((await flow.run()).planCrossReviewed, false);
});

test('a conflict question offers another provider although no fix gave up', async () => {
  const flow = start({
    replies: {
      builder: (input, dir) => {
        if (!input.findings) put(join(dir, input.chunk === '03-c' ? '03-c.txt' : 'same.txt'), `${input.chunk}\n`);
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', input.chunk, '--allow-empty');
        if (input.findings) git(dir, 'push', '-q', 'origin', `HEAD:${input.branch}`);
        return { done: true, summary: 's', tests: ['t'], installs: [], questions: [] };
      },
    },
    answer: (name) => (name.startsWith('failed-conflict') ? 'Stop' : undefined),
  });
  await flow.run();
  const [asked] = asks(flow, 'failed-conflict');
  assert.deepEqual(offered(asked), ['Try again', 'Continue on gpt-6.3-astra (cursor), same level', 'Stop']);
});

test('a run does not see the choice of another run, and removes its own when it ends', async () => {
  let cut = 0;
  const flow = start({ fails: (name) => (name.startsWith('build-two-') && !cut++ ? "the agent's turn was cut short: failed" : null), answer: switchTo('gpt-6.3-astra') });
  const other = 'outerkit-flow/instead/run-2/claudeAgent/sonnet';
  flow.world.store.set(other, { to: { instance: 'cursor', model: 'gpt-6.3-astra', vendor: 'openai', level: 'mid' }, by: 'x' });
  await flow.run();
  assert.equal(flow.seen.briefs.find((b) => b.name.startsWith('build-two-')).model.instanceId, 'claudeAgent');
  assert.equal(switchable(flow).length, 1);
  assert.ok([...flow.world.pools].some((pool) => pool.startsWith('outerkit-limit-run-1-')), [...flow.world.pools].join());
  assert.deepEqual(chosenKeys(flow), ['claudeAgent/sonnet']);
  await defined.onEnd({}, { id: 'run-1' }).run();
  assert.deepEqual([...flow.world.store.keys()].filter((key) => key.includes('/instead/')), [other]);
});

test('every worktree is marked with the role of its thread and the plan folder', async () => {
  const seen = new Map();
  const flow = start({ fails: (name, input, info) => void seen.set(info.dir, JSON.parse(readFileSync(join(git(info.dir, 'rev-parse', '--absolute-git-dir'), 'outerkit-work.json'), 'utf8'))) });
  await flow.run();
  assert.ok(seen.size > 5);
  for (const marker of seen.values()) assert.match(marker.planFolder, /^docs\/plans\/[0-9]{4}-/);
});

const stateOf = (brief) => brief.input.items.slice(1).map((item) => `${item.id.split('/')[1]} ${item.status}`).join(', ');

const onTrunk = (flow, path) => onOrigin(flow.at, 'trunk', `docs/plans/${path}`);
const workOf = (flow) => flow.seen.briefs[0].input.work;
const cutInto = (dir, input, names) => {
  for (const name of names) put(join(dir, `docs/plans/${input.work}/tasks/${name}.md`), chunkFile(name, input.tracker));
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'tasks', '--allow-empty');
  return { done: true, summary: 's', questions: [], pullRequests: [{ slug: 'one', title: 'First', steps: [names.slice(0, 2)] }, ...(names[2] ? [{ slug: 'two', title: 'Second', steps: [[names[2]]] }] : [])] };
};

test('with a tracker the items are made after your approval, before the plan pull request, and their keys stand in the chunk files', async () => {
  let beforePlanPr;
  let flow;
  flow = start({ setting: LINEAR_SETTING, fails: (name, input) => void (input.kind === 'prHandler' && (beforePlanPr ??= tracked(flow).map(stateOf))) });
  await flow.run();
  assert.deepEqual(beforePlanPr, ['01 todo, 02 todo, 03 todo']);
  const seen = tracked(flow).map(stateOf);
  assert.deepEqual(seen.sort(), ['01 building, 02 building', '01 in review, 02 in review', '01 todo, 02 todo, 03 todo', '03 building', '03 in review']);
  assert.deepEqual(opening(flow).map((b) => b.input.issues).sort(), [['KEY-01', 'KEY-02'], ['KEY-03']]);
  for (const [name, key] of [['01-a', 'KEY-01'], ['02-b', 'KEY-02'], ['03-c', 'KEY-03']]) {
    const text = onTrunk(flow, `${workOf(flow)}/tasks/${name}.md`);
    assert.ok(text.split('\n').includes(`issue: ${key}`), text);
    assert.doesNotMatch(text, /^Status:/mu);
  }
  assert.throws(() => onTrunk(flow, `status/${workOf(flow)}.md`));
});

test('with a tracker you go on without, that plan has status lines and a status file', async () => {
  const flow = start({
    fails: (name) => (name.startsWith('track-') ? "the agent's turn was cut short: failed" : null),
    setting: LINEAR_SETTING,
    answer: (name) => (name.startsWith('tracker-failed') ? 'Go on without the tracker' : undefined),
  });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('tracker-failed')).length, 1);
  assert.deepEqual(opening(flow).map((b) => b.input.issues), [undefined, undefined]);
  for (const pr of result.pullRequests) assert.match(pr.tracker, /you chose to go on without it/);
  assert.equal(onTrunk(flow, `status/${workOf(flow)}.md`), ['01-a', '02-b', '03-c'].map((name) => `## ${name}\nStatus: todo`).join('\n\n'));
  const text = onTrunk(flow, `${workOf(flow)}/tasks/01-a.md`);
  assert.match(text, /^Status: todo$/mu);
  assert.doesNotMatch(text, /^issue:/mu);
});

test('a run you stop before the plan is merged names the tasks that stay in the tracker', async () => {
  const flow = start({ setting: LINEAR_SETTING, answer: (name) => (name.startsWith('plan-') ? null : undefined) });
  await assert.rejects(flow.run(), /The tasks KEY-01, KEY-02, KEY-03 stay in Linear\./u);
});

test('a plan you change later updates its tasks and names the ones that stay', async () => {
  let cuts = 0;
  let changed = false;
  const flow = start({
    setting: LINEAR_SETTING,
    replies: {
      taskCreator: (input, dir) => {
        const names = ++cuts === 1 ? ['01-a', '02-b', '03-c'] : ['01-a', '02-b'];
        if (cuts > 1) rmSync(join(dir, `docs/plans/${input.work}/tasks/03-c.md`));
        return cutInto(dir, input, names);
      },
    },
    answer: (name) => {
      if (!name.startsWith('plan-') || changed) return undefined;
      changed = true;
      return { choice: 'Change something', reason: 'two steps are enough' };
    },
  });
  const result = await flow.run();
  assert.deepEqual(tracked(flow).map(stateOf).filter((state) => state.includes('todo')), ['01 todo, 02 todo, 03 todo', '01 todo, 02 todo']);
  const asked = flow.world.asked.filter((q) => q.name.startsWith('plan-')).at(-1);
  assert.match(shown(asked), /The tasks KEY-03 stay in Linear\./u);
  assert.equal(result.tasks, 'The tasks KEY-03 stay in Linear.');
});

test('a set-up repository is asked nothing about its tracker, and its consent only once', async () => {
  const flow = start({ setting: LINEAR_SETTING });
  await flow.run();
  flow.world.claimed = new Set();
  flow.world.journal = new Map();
  flow.world.asked = [];
  await flow.run();
  assert.equal(flow.world.asked.some((q) => /^(tracker-choice|tracker-space|consent)/.test(q.name)), false);
});

test('a tracker file that does not parse stops the run and names it', async () => {
  const flow = start();
  put(join(flow.at.root, '.outerkit/tracker.json'), '{');
  git(flow.at.root, 'add', '-A');
  git(flow.at.root, 'commit', '-qm', 'broken');
  git(flow.at.root, 'push', '-q', 'origin', 'trunk');
  await assert.rejects(flow.run(), /tracker\.json/);
});

test('a tracker lost after the plan is asked about and building goes on without it', async () => {
  const flow = start({
    fails: (name) => (name.startsWith('track-') && !name.startsWith('track-plan') ? "the agent's turn was cut short: failed" : null),
    setting: LINEAR_SETTING,
    answer: (name) => (name.startsWith('tracker-failed') ? 'Go on without the tracker' : undefined),
  });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('tracker-failed')).length, 2);
  assert.equal(tracked(flow).length, 3);
  assert.deepEqual(opening(flow).map((b) => b.input.issues), [undefined, undefined]);
  for (const pr of result.pullRequests) assert.match(pr.tracker, /you chose to go on without it/);
});

test('an unanswered tracker question never means go on: the run pauses and asks again when resumed', async () => {
  let asked = 0;
  const flow = start({
    fails: (name) => (name.startsWith('track-') ? "the agent's turn was cut short: failed" : null),
    setting: LINEAR_SETTING,
    answer: (name) => (name.startsWith('tracker-failed') ? (++asked <= 2 ? null : 'Go on without the tracker') : undefined),
  });
  await assert.rejects(flow.run(), /paused.*resume/i);
  assert.equal(opening(flow).length, 0);
  let result;
  for (let tries = 0; !result && tries < 5; tries++) {
    try {
      result = await flow.resume();
    } catch (error) {
      assert.match(error.message, /paused/i);
    }
  }
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  assert.equal(asked, 3);
});

test('checks are waited for until they are listed for the last commit', async () => {
  const flow = start({ unlisted: 4 });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.checks), ['passing', 'passing']);
  assert.equal(flow.world.slept.filter((name) => name.startsWith('appear-')).length, 3);
});

test('checks that never appear are named after ten minutes and are not called green', async () => {
  const flow = start({ unlisted: 1000 });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.checks), ['missing', 'missing']);
  assert.equal(flow.world.slept.filter((name) => name.startsWith('appear-one-')).length, 10);
  assert.equal(flow.world.slept.filter((name) => name.startsWith('ready-wait-one-')).length, 10);
  for (const q of flow.world.asked.filter((q) => /^(plan|handover)-/.test(q.name))) {
    assert.match(shown(q), /no checks ran/);
    assert.doesNotMatch(shown(q), /checks are green/);
  }
  assert.equal(flow.seen.briefs.some((b) => /-checks-/.test(b.name)), false);
});

test('a tracker that reads back something else is asked about and can be tried again', async () => {
  let calls = 0;
  const flow = start({
    setting: LINEAR_SETTING,
    replies: {
      tracker: (input) => {
        calls++;
        return { items: input.items.map((item) => ({ ...item, title: calls === 1 ? 'other' : item.title, key: `KEY-${item.id.split('/')[1]}` })), cannot: [], questions: [] };
      },
    },
  });
  await flow.run();
  const asked = flow.world.asked.filter((q) => q.name.startsWith('tracker-failed'));
  assert.equal(asked.length, 1);
  assert.match(asked[0].title, /is different/);
  assert.equal(tracked(flow).filter((b) => b.name.startsWith('track-')).length, 6);
});

test('a pull request that stops is shown as stopped in the tracker', async () => {
  const flow = start({
    fails: (name) => (name.startsWith('build-two') ? "the agent's turn was stopped: it was not done after 2 hours" : null),
    setting: LINEAR_SETTING,
    answer: (name) => (name.startsWith('stuck-') ? 'Stop' : undefined),
  });
  await flow.run();
  assert.ok(tracked(flow).some((b) => stateOf(b) === '03 stopped'));
});

test('a chunk built at another vendor is not counted as cross reviewed by that vendor', async () => {
  let cut = 0;
  const built = gate();
  const flow = start({
    hold: (name) => {
      if (name.startsWith('open-pr-one')) built.open();
      return name.startsWith('build-two') ? built.passed : undefined;
    },
    fails: (name) => (name.startsWith('build-two') && ++cut === 1 ? "the agent's turn was cut short: failed" : null),
    answer: (name, options) => (name.startsWith('limit-') ? options.choices.find((c) => c.value.startsWith('Continue on')).value : undefined),
  });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.crossReviewed), [true, false]);
});

const firstOnly = (questions, then) => {
  let calls = 0;
  return (input, dir) => {
    const value = then(input, dir);
    return calls++ === 0 ? { ...value, done: false, questions } : value;
  };
};

const corrections = (flow) => flow.seen.briefs.filter((b) => b.input.correction);

test('a decision without options or pros and cons goes back once and is then shown as incomplete', async () => {
  const bare = open('Which store?', [{ value: 'A', description: 'a' }]);
  const flow = start({ replies: { plan: (input, dir) => (input.answers.some((a) => a.question === 'Which store?') ? flow.replies.plan(input, dir) : { done: false, summary: '', questions: [bare] }) } });
  await flow.run();
  assert.equal(corrections(flow).length, 1);
  assert.match(corrections(flow)[0].input.correction, /pros and cons/);
  const asked = questionsAsked(flow, 'Which store?');
  assert.equal(asked.length, 1);
  assert.match(asked[0].title, /incomplete/);
  assert.ok(flow.seen.briefs.findIndex((b) => b.input.kind === 'planReview') > flow.seen.briefs.findIndex((b) => b.input.kind === 'plan' && b.input.answers.some((a) => a.question === 'Which store?')));
});

test('a decision completed on the second go is shown complete, and a dropped one is still shown', async () => {
  for (const [second, mark] of [[[open('Which store?')], false], [[], true]]) {
    let calls = 0;
    const flow = start({
      replies: {
        codeReview: (input) => {
          if (!input.pr.endsWith('one')) return { findings: [], summary: 's', questions: [] };
          calls++;
          const questions = calls === 1 ? [open('Which store?', [{ value: 'A', description: 'a' }])] : calls === 2 ? second : [];
          return { findings: [], summary: 's', questions };
        },
      },
    });
    await flow.run();
    const asked = questionsAsked(flow, 'Which store?');
    assert.equal(asked.length, 1);
    assert.equal(asked[0].title.includes('incomplete'), mark);
    assert.match(asked[0].data.body, mark ? /w/ : /For: p[\s\S]*Against: c/);
  }
});

test('every stage asks its questions and goes on in the same thread with the answers', async () => {
  const stages = ['plan', 'taskCreator', 'planReview', 'builder', 'codeReview', 'uiReview', 'prHandler', 'design'];
  const asks = (kind, then) => firstOnly([open(`About ${kind}?`)], then);
  const plain = start();
  await plain.run();
  const replies = {};
  const flow = start({ replies });
  for (const kind of stages) replies[kind] = asks(kind, (input, dir) => flow.replies[kind](input, dir));
  flow.use(replies);
  await flow.run();
  for (const kind of stages) {
    assert.ok(questionsAsked(flow, `About ${kind}?`).length >= 1, kind);
    const briefs = flow.seen.briefs.filter((b) => b.input.kind === kind);
    assert.ok(briefs.some((b, at) => briefs.slice(0, at).some((earlier) => earlier.thread === b.thread) && b.input.answers.some((a) => a.question === `About ${kind}?`)), `${kind} got no answer back in its thread`);
  }
});

test('a question while building holds only its own chunk', { timeout: 60000 }, async () => {
  let built;
  const others = new Promise((resolve) => (built = resolve));
  let asked = false;
  const flow = start({
    replies: {
      builder: (input, dir) => {
        if (input.chunk === '01-a' && !input.answers.some((a) => a.question === 'About 01?')) return { done: false, summary: '', tests: [], installs: [], questions: [open('About 01?')] };
        const value = flow.replies.builder(input, dir);
        if (input.chunk === '02-b') built();
        return value;
      },
    },
    answer: async (name, options) => {
      if (!options.title.includes('About 01?')) return undefined;
      await others;
      asked = true;
      return options.choices[0].value;
    },
  });
  await flow.run();
  assert.equal(asked, true);
});

test('no question is taken as answered when nobody answers it', async () => {
  for (const prefix of ['consent', 'question-planner', 'alignment', 'mockup', 'plan-']) {
    const flow = start({ answer: (name) => (name.startsWith(prefix) ? null : undefined) });
    await assert.rejects(flow.run(), Stop, prefix);
    assert.equal(flow.seen.briefs.some((b) => b.input.kind === 'builder'), false, prefix);
  }
});

test('the plan review is fixed for two rounds and no more', async () => {
  const flow = start({ replies: { planReview: () => ({ findings: [finding], summary: 's', questions: [] }) } });
  await flow.run();
  assert.equal(flow.seen.briefs.filter((b) => b.input.kind === 'planReview').length, 3);
});

test('chunk files that stay refused are asked about after two corrections', async () => {
  const flow = start({
    replies: { taskCreator: (input, dir) => ({ ...flow.replies.taskCreator(input, dir), pullRequests: [] }) },
    answer: (name) => (name.startsWith('failed-tasks') ? 'Stop' : undefined),
  });
  await assert.rejects(flow.run(), Stop);
  assert.equal(flow.seen.briefs.filter((b) => b.input.kind === 'taskCreator').length, 3);
});

test('without consent a builder that is cut short is not offered another vendor', async () => {
  let cut = 0;
  const flow = start({
    fails: (name) => (name.startsWith('build-two') && ++cut === 1 ? "the agent's turn was cut short: failed" : null),
    answer: (name, options) => (name.startsWith('consent') ? 'No' : name.startsWith('limit-') ? options.choices[0].value : undefined),
  });
  await flow.run();
  const limit = flow.world.asked.find((q) => q.name.startsWith('limit-'));
  assert.equal(limit.choices.some((c) => c.value.includes('cursor')), false);
});

test('a check that stays red and cannot be fixed still ends in the handover, which names it and says why', async () => {
  const flow = start({
    red: 'one',
    checks: (name) => ({ state: 'open', checks: name.startsWith('checks-one') ? 'failing' : 'passing' }),
    replies: { builder: (input, dir) => (input.findings ? { done: false, summary: 'the check reads a control file', tests: [], installs: [], questions: [] } : flow.replies.builder(input, dir)) },
  });
  const result = await flow.run();
  assert.equal(result.pullRequests[0].state, 'yours to merge');
  assert.equal(flow.world.asked.some((q) => q.name.startsWith('stuck-')), false);
  assert.match(titled(flow, 'handover-one'), /checks still fail: gate[\s\S]*the check reads a control file/);
});

test('a red check on the plan pull request is named in the question about the plan', async () => {
  const flow = start({ red: 'work', checks: (name) => ({ state: 'open', checks: name.startsWith('checks-plan') ? 'failing' : 'passing' }) });
  await flow.run();
  assert.match(titled(flow, 'plan-'), /checks still fail: gate/);
});

test('the text of a pull request is written after its checks ran', async () => {
  const flow = start({ red: 'one', checks: (name) => ({ state: 'open', checks: name.startsWith('checks-one') ? 'failing' : 'passing' }) });
  await flow.run();
  const written = flow.seen.briefs.filter((b) => b.input.review && b.input.branch.endsWith('-one'));
  assert.match(written[0].input.review.result, /checks still fail/);
});

test('a pull request that is not from the branch into the default branch is sent back', async () => {
  const flow = start({ wrongBase: 1 });
  await flow.run();
  assert.match(titled(flow, 'failed-plan-pr'), /other/);
});

test('a pull request the handler names with another number is sent back', async () => {
  let calls = 0;
  const flow = start({ replies: { prHandler: (input, dir) => ({ ...flow.replies.prHandler(input, dir), ...(++calls === 1 ? { number: 9 } : {}) }) } });
  await flow.run();
  assert.match(titled(flow, 'failed-plan-pr'), /9/);
});

test('a mockup path inside the worktree is taken, and any other goes back to the designer', async () => {
  let calls = 0;
  const flow = start({
    replies: {
      design: (input, dir) => {
        const value = flow.replies.design(input, dir);
        const page = ++calls === 1 ? '/etc/hosts' : `${dir}/${input.mockupFolder}/tabs.html`;
        return { ...value, mockups: [{ ...value.mockups[0], page }, value.mockups[1]] };
      },
    },
  });
  await flow.run();
  assert.equal(calls, 2);
});

test('an option called Stop by an agent does not stop the run', async () => {
  const flow = start({
    replies: { align: (input, dir) => (input.answers.length ? flow.replies.align(input, dir) : { done: false, ui: false, summary: '', questions: [{ ...open('What on error?', [option('Stop'), option('Retry')]), recommended: 'Retry' }] }) },
    answer: (name) => (name.startsWith('question-') ? 'Stop' : undefined),
  });
  await flow.run();
  assert.ok(flow.seen.briefs.some((b) => b.input.answers.some((a) => a.answer === 'Stop')));
});

test('a stage that says done with files it did not commit goes back to the agent', async () => {
  let calls = 0;
  const flow = start({
    replies: {
      plan: (input, dir) => {
        if (++calls > 1) return flow.replies.plan(input, dir);
        put(join(dir, `docs/plans/${input.work}/plan.md`), '# Plan\n');
        return { done: true, summary: 's', questions: [] };
      },
    },
  });
  await flow.run();
  const plans = flow.seen.briefs.filter((b) => b.input.kind === 'plan');
  assert.equal(plans.length, 2);
  assert.match(plans[1].input.answers.at(-1).answer, /plan\.md/);
});

const limitRun = (script) => {
  const retried = gate();
  let turns = 0;
  return start({
    hold: (name) => {
      if (name.startsWith('build-one-01') && ++turns === 2) retried.open();
      return script.held?.(name) ? retried.passed : undefined;
    },
    fails: script.fails,
    answer: async (name) => {
      if (!name.startsWith('limit-')) return undefined;
      await script.before;
      return 'Wait, then try again';
    },
  });
};

test('one limit of one provider is one question, whatever the number of chunks, and is in the result', async () => {
  const both = gate();
  const once = cutOnce(['01', '02']);
  let cuts = 0;
  const flow = limitRun({
    before: both.passed,
    fails: (name) => {
      const cut = once(name);
      if (cut && ++cuts === 2) both.open();
      return cut;
    },
  });
  const result = await flow.run();
  assert.equal(limitsAsked(flow).length, 1);
  assert.match(limitsAsked(flow)[0].choices.find((c) => c.value.startsWith('Continue on')).description, /guardrail/i);
  assert.equal(result.limits.length, 1);
  assert.match(result.limits[0], /claudeAgent/);
});

test('a chunk that starts after the answer and is cut short is asked about again', async () => {
  const flow = limitRun({ held: (name) => name.startsWith('open-build-one-02'), fails: cutOnce(['01', '02']) });
  await flow.run();
  assert.equal(limitsAsked(flow).length, 2);
});

test('a chunk that was running when the answer came is not asked about again', async () => {
  const started = gate();
  const running = (name) => {
    if (!name.startsWith('build-one-02')) return false;
    started.open();
    return true;
  };
  const flow = limitRun({ held: running, before: started.passed, fails: cutOnce(['01', '02']) });
  await flow.run();
  assert.equal(limitsAsked(flow).length, 1);
});

test('the question after three tries names the chunk and what the builder last said', async () => {
  const flow = start({
    replies: { builder: (input, dir) => (input.chunk === '03-c' ? { done: false, summary: 'the port is taken', tests: [], installs: [], questions: [] } : flow.replies.builder(input, dir)) },
    answer: (name) => (name.startsWith('stuck-') ? 'Stop' : undefined),
  });
  await flow.run();
  const title = titled(flow, 'stuck-');
  assert.match(title, /03-c[\s\S]*the port is taken/);
  assert.doesNotMatch(title, /build-/);
});

test('a fix that reports done without a new commit is not done', async () => {
  const flow = start({
    replies: {
      codeReview: () => ({ findings: [finding], summary: 's', questions: [] }),
      builder: (input, dir) => (input.findings ? { done: true, summary: 'nothing to change', tests: [], installs: [], questions: [] } : flow.replies.builder(input, dir)),
    },
  });
  await flow.run();
  assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('fix-one-review')).length, 3);
  assert.match(titled(flow, 'handover-one'), /nothing to change/);
});

test('a project id is refused with a sentence before anything starts', async () => {
  const flow = start({ project: 'prj_123' });
  await assert.rejects(flow.run(), /folder/);
  assert.equal(flow.world.claimed.size, 0);
});

test('each mockup is offered with its pros and cons', async () => {
  const flow = start();
  await flow.run();
  assert.match(titled(flow, 'mockup-'), /For: quick to scan[\s\S]*Against: two clicks/);
});

test('what was decided while building reaches the reviewers and the text of the pull request', async () => {
  const flow = start({
    replies: {
      builder: (input, dir) => (input.chunk === '01-a' && !input.answers.some((a) => a.question === 'Which port?') ? { done: false, summary: '', tests: [], installs: [], questions: [open('Which port?')] } : flow.replies.builder(input, dir)),
    },
  });
  await flow.run();
  const reviews = flow.seen.briefs.filter((b) => b.input.kind === 'codeReview');
  const handled = flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.branch.endsWith('-one'));
  assert.ok(reviews.some((b) => b.input.answers.some((a) => a.question === 'Which port?' && a.answer === 'A')));
  assert.equal(handled.length, 2);
  for (const b of handled) assert.deepEqual(b.input.decisions, [{ question: 'Which port?', options: ['A', 'B'], chosen: 'A' }]);
});

test('a list of small decisions can be confirmed or changed in words', async () => {
  const list = { question: 'Small things', why: 'w', choices: [{ value: 'All fine as listed', description: 'x' }], recommended: 'All fine as listed' };
  const flow = start({
    replies: { align: (input, dir) => (input.answers.length ? flow.replies.align(input, dir) : { done: false, ui: false, summary: '', questions: [list] }) },
    answer: (name) => (name.startsWith('question-') ? { choice: 'Something else', reason: 'use blue' } : undefined),
  });
  await flow.run();
  assert.equal(corrections(flow).length, 0);
  assert.ok(flow.seen.briefs.some((b) => b.input.answers?.some((a) => a.answer === 'use blue')));
});

test('a repository that is not set up stops the run before anything is asked, and names the setup command', async () => {
  const flow = start({ setting: false });
  await assert.rejects(flow.run(), (error) => {
    assert.match(error.message, /not set up[\s\S]*\.outerkit\//);
    assert.match(error.message, /t3 workflow start outerkit-setup --input '\{"project":"[^"]+"\}' --key setup-/);
    assert.ok(error.message.includes(JSON.stringify({ project: realpathSync(flow.at.root) })));
    return true;
  });
  assert.deepEqual(flow.world.asked, []);
  assert.deepEqual(flow.seen.briefs, []);
  assert.equal(git(flow.at.origin, 'branch', '--list', 'work/*'), '');
});

test('a set-up repository without a stored tracker answer stops and names the file', async () => {
  const flow = start({ setting: 'no tracker file' });
  await assert.rejects(flow.run(), /\.outerkit\/tracker\.json is missing on trunk[\s\S]*"tracker": "none"[\s\S]*"tracker": "Linear", "space": [^}]*"container": /);
  assert.deepEqual(flow.world.asked, []);
  assert.deepEqual(flow.seen.briefs, []);
});

test('the feature run is defined as version 5, so a run of an earlier version never reaches this code', () => {
  assert.deepEqual([defined.name, defined.version], ['outerkit-flow', 5]);
});

test('merges into the shared repository take turns, also across pull requests', async () => {
  const flow = start();
  await flow.run();
  assert.ok([...flow.world.pools].some((pool) => /^outerkit-merge-.* 1$/.test(pool)));
});

const cutOnce = (chunks) => {
  const cut = new Set();
  return (name) => {
    const chunk = /^build-one-(\d\d)/.exec(name)?.[1];
    if (!chunks.includes(chunk) || cut.has(chunk)) return null;
    cut.add(chunk);
    return "the agent's turn was cut short: failed";
  };
};

test('two chunks of one pull request that are both handed over push to their own branches', async () => {
  const flow = start({
    fails: cutOnce(['01', '02']),
    answer: (name, asked) => (name.startsWith('limit-') ? asked.choices.find((c) => c.value.startsWith('Continue on')).value : undefined),
  });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  const handed = git(flow.at.origin, 'branch', '--list', '*--build-one-*handover*').split('\n').map((line) => line.trim());
  const handovers = [...flow.world.claimed].map((step) => /^hand-(build-one-.+)-(\d+)$/.exec(step)).filter(Boolean);
  assert.deepEqual(handed.map((branch) => branch.slice(branch.indexOf('--build-one-') + 2)).sort(), handovers.map(([, chunk, n]) => `${chunk}--handover-${n}`).sort());
  assert.deepEqual([...new Set(handovers.map(([, chunk]) => chunk))].sort(), ['build-one-01-a', 'build-one-02-b']);
});

for (const [said, answer] of [['Stop', 'Stop'], ['nothing', null]]) {
  test(`saying ${said} to the limit question stops that part only`, async () => {
    const flow = start({ fails: cutOnce(['01']), answer: (name) => (name.startsWith('limit-') ? answer : undefined) });
    const result = await flow.run();
    assert.match(result.pullRequests[0].state, /^stopped: 01-a/);
    assert.equal(result.pullRequests[1].state, 'yours to merge');
  });
}

test('a pull request that is merged already is checked like any other', async () => {
  const flow = start({ merged: 1, wrongBase: 1 });
  await flow.run();
  assert.match(titled(flow, 'failed-plan-pr'), /other/);
});

test('a fix that is committed and not pushed is not done', async () => {
  const flow = start({
    replies: {
      codeReview: () => ({ findings: [finding], summary: 's', questions: [] }),
      builder: (input, dir) => (input.findings ? flow.replies.builder({ ...input, branch: undefined }, dir) : flow.replies.builder(input, dir)),
    },
  });
  await flow.run();
  assert.equal(flow.seen.briefs.filter((b) => b.name.startsWith('fix-one-review')).length, 3);
});

test('checks listed for an earlier commit do not count', async () => {
  const flow = start({ stale: 2 });
  await flow.run();
  assert.equal(flow.world.slept.filter((name) => name.startsWith('appear-')).length, 2);
});

test('a pull request that conflicts with its base is reported as conflicting', async () => {
  const flow = start({ conflicting: 1000 });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.checks), ['conflicting', 'conflicting']);
  assert.match(titled(flow, 'handover-one'), /conflicts with its base/);
});

test('the first mockups are two, each with pros and cons, and a changed one comes alone', async () => {
  let calls = 0;
  let changes = 0;
  const flow = start({
    replies: {
      design: (input, dir) => {
        const value = flow.replies.design(input, dir);
        const [tabs, list] = value.mockups;
        const given = [[tabs], [tabs, { ...list, cons: [' '] }], [tabs, { ...list, name: tabs.name }], [tabs, list], [{ ...tabs, pros: [] }], [tabs]][calls++];
        return { ...value, mockups: given };
      },
    },
    answer: (name) => (name.startsWith('mockup') && ++changes === 1 ? { choice: 'Change something', reason: 'bigger' } : undefined),
  });
  await flow.run();
  assert.equal(calls, 6);
  assert.deepEqual(flow.world.asked.filter((q) => q.name.startsWith('mockup')).map((q) => q.choices.length), [4, 3]);
  assert.match(titled(flow, 'failed-designer'), /pros and cons/);
});

test('a second go that leaves a question out is not taken, so every question is still asked', async () => {
  let calls = 0;
  const flow = start({
    replies: {
      codeReview: (input) => {
        if (!input.pr.endsWith('one')) return { findings: [], summary: 's', questions: [] };
        calls++;
        const questions = calls === 1 ? [open('Which store?', [{ value: 'A', description: 'a' }]), open('Which port?')] : calls === 2 ? [open('Which store?')] : [];
        return { findings: [], summary: 's', questions };
      },
    },
  });
  await flow.run();
  assert.equal(questionsAsked(flow, 'Which port?').length, 1);
  assert.equal(questionsAsked(flow, 'Which store?').length, 1);
});

test('a stored consent covers only the receivers it named', async () => {
  const flow = start();
  const key = `outerkit-flow/consent-to/${git(flow.at.root, 'remote', 'get-url', 'origin')}`;
  const again = async (stored) => {
    Object.assign(flow.world, { claimed: new Set(), journal: new Map(), asked: [] });
    flow.world.store = new Map(stored);
    await flow.run();
    return flow.world.asked.some((q) => q.name.startsWith('consent'));
  };
  await flow.run();
  const saved = flow.world.store.get(key);
  assert.deepEqual(saved, { yes: true, to: ['cursor openai'] });
  assert.equal(await again([[key, saved]]), false);
  assert.equal(await again([[key, { yes: true, to: ['another openai'] }]]), true);
  assert.equal(await again([[key.replace('consent-to', 'consent'), true]]), true);
});

test('no answer at the handover leaves a finished pull request yours to merge and its items as they are', async () => {
  const flow = start({ setting: LINEAR_SETTING, answer: (name) => (name.startsWith('handover-') ? null : undefined) });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  assert.equal(tracked(flow).map(stateOf).some((state) => state.includes('stopped')), false);
});
