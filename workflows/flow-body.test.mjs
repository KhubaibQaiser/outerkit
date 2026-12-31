import '../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const mail = (name) => [name, 'example.invalid'].join('@');
const git = (dir, ...args) => {
  for (let tries = 5; ; tries--) {
    try {
      return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
      if (tries === 0 || !String(error.stderr).includes('cannot lock ref')) throw error;
    }
  }
};
const put = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

const effect = (run) => ({ run, *[Symbol.iterator]() { return yield this; } });
async function drive(generator) {
  let input;
  for (;;) {
    const { value, done } = generator.next(input);
    if (done) return value;
    input = await value.run();
  }
}
const some = (value) => ({ some: true, value });
const none = { some: false };
const schema = new Proxy(function () {}, { get: () => schema, apply: () => schema });
globalThis.Schema = schema;
globalThis.Schedule = schema;
globalThis.Option = { isNone: (o) => !o.some, getOrNull: (o) => (o.some ? o.value : null) };
globalThis.Effect = {
  fn: (generator) => (...args) => effect(() => drive(generator(...args))),
  gen: (generator) => effect(() => drive(generator())),
  all: (effects) => effect(async () => {
    const ended = await Promise.allSettled(effects.map((e) => e.run()));
    const failed = ended.find(({ status }) => status === 'rejected');
    if (failed) throw failed.reason;
    return ended.map(({ value }) => value);
  }),
  tryPromise: ({ try: work, catch: wrap }) => effect(() => work().catch((error) => { throw new Error(wrap(error)); })),
  map: (e, f) => effect(async () => f(await e.run())),
  asVoid: (e) => effect(async () => { await e.run(); }),
  fail: (message) => effect(async () => { throw new Error(message); }),
};

class Stop extends Error {}
let world;
let body;
let defined;
const claim = (name, produce) =>
  effect(async () => {
    assert.ok(!world.claimed.has(name), `the step name ${name} is used twice`);
    world.claimed.add(name);
    world.onStep?.(name);
    if (world.resume && world.journal.has(name)) return world.journal.get(name);
    if (world.replay) {
      assert.ok(world.journal.has(name), `a replay reached the new step ${name}`);
      return world.journal.get(name);
    }
    const value = await produce();
    world.journal.set(name, value);
    return value;
  });
globalThis.T3 = {
  workflow: (name, options, run) => { body = run; defined = { name, ...options }; },
  step: (name, options, inner) => claim(name, async () => {
    for (let tries = options.retry?.times ?? 0; ; tries--) {
      try {
        let value = await inner.run();
        if (world.again?.(name)) value = await inner.run();
        return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
      } catch (error) {
        if (tries === 0) throw error;
      }
    }
  }),
  agent: { try: (name, options) => claim(name, () => world.agent(name, options)) },
  ask: (name, options) => claim(name, async () => {
    world.asked.push({ name, ...options });
    const reply = await world.answer(name, options);
    if (reply === null) return none;
    const value = typeof reply === 'string' ? { choice: reply } : reply;
    const choice = options.choices.find((c) => c.value === value.choice);
    assert.ok(choice, `${name} has no choice ${value.choice}: ${options.choices.map((c) => c.value)}`);
    assert.ok(!choice.requireReason || value.reason, `${name}: ${value.choice} needs words`);
    return some(value);
  }),
  within: (pool, { limit }, inner) => effect(async () => {
    world.pools.add(`${pool} ${limit}`);
    const places = world.held.get(pool) ?? world.held.set(pool, new Set()).get(pool);
    while (places.size >= limit) await Promise.race(places);
    let leave;
    const place = new Promise((resolve) => (leave = resolve));
    places.add(place);
    try {
      return await inner.run();
    } finally {
      places.delete(place);
      leave();
    }
  }),
  sleep: (name) => claim(name, async () => { world.slept.push(name); }),
  title: (text) => effect(async () => { world.titles.push(text); }),
  stop: (reason) => effect(async () => { throw new Stop(reason); }),
  store: { entry: (key) => ({
    get: effect(async () => (world.store.has(key) ? some(world.store.get(key)) : none)),
    set: (value) => effect(async () => { world.store.set(key, value); }),
    delete: effect(async () => { world.store.delete(key); }),
  }),
    entries: (prefix) => effect(async () => [...world.store].filter(([key]) => key.startsWith(prefix)).sort().map(([key, value]) => ({ key, value }))),
    transaction: (inner) => inner,
  },
  pullRequests: { wait: (name) => claim(name, async () => some(world.checks(name))) },
};

const BRIEFS = ['align', 'design', 'plan', 'taskCreator', 'builder', 'planReview', 'codeReview', 'uiReview', 'prHandler', 'prRepair', 'tracker'];
const copy = mkdtempSync(join(tmpdir(), 'flow-code-'));
cpSync(new URL('./outerkit-flow', import.meta.url), join(copy, 'outerkit-flow'), { recursive: true });
cpSync(new URL('./outerkit-flow.ts', import.meta.url), join(copy, 'outerkit-flow.ts'));
cpSync(new URL('./outerkit-flow/briefs.ts', import.meta.url), join(copy, 'outerkit-flow/briefs-real.ts'));
put(
  join(copy, 'outerkit-flow/briefs.ts'),
  "import * as real from './briefs-real.ts'\n" +
    BRIEFS.map((kind) => `export const ${kind}Brief = (input: any) => (real.${kind}Brief(input), JSON.stringify({ kind: '${kind}', ...input }))\n`).join(''),
);
await import(pathToFileURL(join(copy, 'outerkit-flow.ts')).href);

const bin = mkdtempSync(join(tmpdir(), 'flow-bin-'));
const threads = join(bin, 'threads');
mkdirSync(threads);
put(join(bin, 't3'), `#!/bin/sh\ncat "${threads}/$3.json"\n`);
put(join(bin, 'open'), `#!/bin/sh\necho "$1" >> "${bin}/opened"\n`);
put(
  join(bin, 'gh'),
  `#!${process.execPath}
const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const url = process.argv[4];
const key = url.split('/').pop();
const heads = execFileSync('git', ['-C', process.env.FLOW_ORIGIN, 'for-each-ref', '--format=%(objectname) %(refname:short)', 'refs/heads'], { encoding: 'utf8' });
const head = heads.trim().split('\\n').map((line) => line.split(' ')).find(([, name]) => name.replace(/\\W/g, '') === key);
const dir = ${JSON.stringify(bin)};
const left = (file) => {
  const n = existsSync(dir + file) ? Number(readFileSync(dir + file, 'utf8')) : 0;
  for (let used = 0; used < n; used++) {
    try {
      writeFileSync(dir + file + '-used-' + used, '', { flag: 'wx' });
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  return false;
};
const red = existsSync(dir + '/red') ? readFileSync(dir + '/red', 'utf8') : '';
const views = () => {
  const n = existsSync(dir + '/views-' + key) ? Number(readFileSync(dir + '/views-' + key, 'utf8')) : 0;
  writeFileSync(dir + '/views-' + key, String(n + 1));
  return n + 1;
};
const read = (file, none) => (existsSync(dir + file) ? readFileSync(dir + file, 'utf8') : none);
const body = read('/body-' + key, 'opened');
if (process.argv.includes('state,baseRefName,headRefOid,isDraft,labels')) {
  console.log(JSON.stringify({ state: existsSync(dir + '/closed-' + key) || existsSync(dir + '/shut-' + key) ? 'MERGED' : 'OPEN', baseRefName: read('/base-' + key, 'trunk'), headRefOid: head[0], isDraft: existsSync(dir + '/drafted-' + key) || !existsSync(dir + '/ready-' + key), labels: JSON.parse(read('/labels-' + key, '[]')) }));
  process.exit(0);
}
if (process.argv.includes('title,body,labels')) {
  console.log(JSON.stringify({ title: 't', body, labels: [] }));
  process.exit(0);
}
const contract = () => {
  const wanted = read('/contract', '');
  if (!wanted) return [];
  const runs = JSON.parse(read('/runs-' + key, '[]'));
  if (runs.length === 0 || (runs.at(-1) !== body && !read('/norerun', ''))) writeFileSync(dir + '/runs-' + key, JSON.stringify([...runs, body]));
  return JSON.parse(read('/runs-' + key, '[]')).map((seen, at) => ({ name: 'contract', workflowName: 'c', status: 'COMPLETED', conclusion: seen.includes(wanted) ? 'SUCCESS' : 'FAILURE', startedAt: '2000-01-01T00:00:0' + at + 'Z', detailsUrl: 'run/' + at }));
};
const first = (file) => {
  const used = file + '-' + key + '-used';
  const n = Number(read(used, '0'));
  if (n >= Number(read(file, '0'))) return false;
  writeFileSync(dir + used, String(n + 1));
  return true;
};
const skipsDrafts = () => {
  const wanted = read('/line', '');
  if (!wanted) return [];
  const ready = existsSync(dir + '/ready-' + key);
  const runs = JSON.parse(read('/line-' + key, '[]'));
  const now = JSON.stringify([ready, body]);
  if (runs.at(-1)?.now !== now && !(ready && (read('/noready', '') || first('/late')))) {
    runs.push({ now, conclusion: !ready ? 'SKIPPED' : body.includes(wanted) ? 'SUCCESS' : 'FAILURE' });
    writeFileSync(dir + '/line-' + key, JSON.stringify(runs));
  }
  const last = runs.at(-1);
  const conclusion = ready && last.conclusion !== 'SKIPPED' && first('/slow') ? 'IN_PROGRESS' : last.conclusion;
  return [{ name: 'line', workflowName: 'l', status: 'COMPLETED', conclusion, startedAt: '2000-01-01T00:00:0' + runs.length + 'Z', detailsUrl: 'line/' + runs.length }];
};
const twice = () => {
  const wanted = read('/twice', '');
  if (!wanted) return [];
  const runs = JSON.parse(read('/twice-' + key, '[]'));
  if (runs.at(-1) !== body) writeFileSync(dir + '/twice-' + key, JSON.stringify([...runs, body]));
  const last = JSON.parse(read('/twice-' + key, '[]'));
  return [
    { name: 'both', workflowName: 'w', event: 'push', conclusion: read('/pushed', 'FAILURE'), startedAt: '2000-01-01T00:00:00Z', detailsUrl: 'push/1' },
    { name: 'both', workflowName: 'w', event: 'pull_request', conclusion: body.includes(wanted) ? 'SUCCESS' : 'FAILURE', startedAt: '2000-01-01T00:00:0' + last.length + 'Z', detailsUrl: 'pr/' + last.length },
  ];
};
const listed = () => [{ name: 'lint', conclusion: 'SUCCESS' }, ...twice(), ...skipsDrafts(), ...contract(), ...(read('/optional', '') ? [{ name: 'optional', conclusion: 'SKIPPED' }] : []), ...(red && key.includes(red) ? [{ name: 'gate', conclusion: 'FAILURE' }] : [])];
if (process.argv[3] === 'checks') {
  console.log(JSON.stringify([...new Map(listed().map((each) => [each.name + each.workflowName + each.event, { name: each.name, workflow: each.workflowName ?? '', event: each.event ?? '', state: each.conclusion, bucket: { SKIPPED: 'skipping', IN_PROGRESS: 'pending' }[each.conclusion] ?? 'pass', startedAt: each.startedAt ?? '', link: each.detailsUrl ?? '' }])).values()]));
  process.exit(0);
}
console.log(JSON.stringify({
  state: left('/merged') || existsSync(dir + '/closed-' + key) ? 'MERGED' : 'OPEN', number: 7, mergeable: left('/conflicting') ? 'CONFLICTING' : 'MERGEABLE', headRefName: head[1], headRefOid: views() > 1 && left('/stale') ? 'the commit before' : head[0], baseRefName: left('/wrongbase') ? 'other' : 'trunk',
  statusCheckRollup: left('/unlisted') ? [] : listed(),
}));
`,
);
chmodSync(join(bin, 'gh'), 0o755);
chmodSync(join(bin, 't3'), 0o755);
chmodSync(join(bin, 'open'), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;
let threadCount = 0;

const LINEAR_SETTING = { tracker: 'Linear', space: 'Team', container: 'Web / App' };
function repo(setting = { tracker: 'none' }) {
  const base = mkdtempSync(join(tmpdir(), 'flow-repo-'));
  const origin = join(base, 'origin.git');
  const root = join(base, 'root');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'trunk', origin]);
  execFileSync('git', ['clone', '-q', origin, root], { stdio: 'ignore' });
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', mail('t'));
  git(root, 'checkout', '-qb', 'trunk');
  put(join(root, 'a.txt'), 'one\n');
  if (setting === 'no tracker file') put(join(root, '.outerkit/rules/a.md'), 'r\n');
  else if (setting) put(join(root, '.outerkit/tracker.json'), `${JSON.stringify(setting)}\n`);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'start');
  git(root, 'push', '-q', 'origin', 'trunk');
  return { base, origin, root };
}

const CHUNKS = ['01-a', '02-b', '03-c'];
const markedReady = (input) => {
  if (!input.review) return undefined;
  writeFileSync(join(bin, `ready-${input.pr.split('/').pop()}`), 'yes');
  if (existsSync(join(bin, 'line'))) writeFileSync(bodyFile(input.pr), `opened ${input.review.line?.text ?? ''}`);
  return undefined;
};
const chunkFile = (name) => `# ${name}\n\nStatus: todo\nBuilder: builder\n\n## Acceptance criteria\n- ${name} exists.\n`;
const finding = { where: 'a.txt:1', problem: 'wrong', example: 'x', fix: 'y' };
const firstFinding = () => {
  let found = false;
  return (input) => {
    const findings = found || !input.pr.endsWith('one') ? [] : [finding];
    found ||= findings.length > 0;
    return { findings, summary: 's', questions: [] };
  };
};

function start(script = {}) {
  const at = repo(script.setting);
  process.env.FLOW_ORIGIN = at.origin;
  put(join(bin, 'unlisted'), String(script.unlisted ?? 0));
  put(join(bin, 'wrongbase'), String(script.wrongBase ?? 0));
  put(join(bin, 'red'), script.red ?? '');
  put(join(bin, 'optional'), script.optional ?? '');
  put(join(bin, 'merged'), String(script.merged ?? 0));
  for (const file of readdirSync(bin)) if (file.startsWith('views-') || file.includes('-used-') || /^(ready|drafted|shut|closed|labels|base|line|late|slow|twice|body|runs)-/.test(file)) rmSync(join(bin, file));
  put(join(bin, 'stale'), String(script.stale ?? 0));
  put(join(bin, 'conflicting'), String(script.conflicting ?? 0));
  let worktrees = Promise.resolve();
  const seen = { briefs: [], agents: [], merged: false };
  const threadInfo = new Map();
  const lastInput = new Map();
  const save = (worktree, files, message) => {
    for (const [file, text] of Object.entries(files)) put(join(worktree, file), text);
    git(worktree, 'add', '-A');
    git(worktree, 'commit', '-qm', message, '--allow-empty');
  };
  const open = (options) => {
    const made = worktrees.then(() => {
      const id = `t${++threadCount}`;
      const dir = join(at.base, id);
      git(at.root, 'fetch', '-q', 'origin');
      assert.equal(realpathSync(options.project), realpathSync(at.root), `a run of an earlier test opened ${options.title}`);
      git(at.root, 'worktree', 'add', '-q', '--detach', dir, options.workspace.baseRef);
      put(join(threads, `${id}.json`), JSON.stringify({ thread: { worktreePath: dir }, error: 'usage limit, resets at five' }));
      threadInfo.set(id, { dir, options });
      return { outcome: 'done', value: { ready: true }, thread: { threadId: id } };
    });
    worktrees = made;
    return made;
  };
  const work = (input) => `docs/plans/${input.work}`;
  const defaults = {
    align: (input, dir) => {
      if (input.answers.length === 0) {
        return { done: false, ui: true, summary: '', questions: [{ question: 'Which format?', why: 'w', choices: [{ value: 'CSV', description: 'c' }, { value: 'PDF', description: 'p' }], recommended: 'CSV' }] };
      }
      save(dir, { [`${work(input)}/alignment.md`]: `agreed ${input.answers.length}\n` }, 'align');
      return { done: true, ui: true, summary: 'agreed', questions: [] };
    },
    design: (input, dir) => {
      save(dir, { [`${input.mockupFolder}/tabs.html`]: '<p>tabs</p>', [`${input.mockupFolder}/tabs.png`]: 'png', [`${input.mockupFolder}/list.html`]: '<p>list</p>', [`${input.mockupFolder}/list.png`]: 'png' }, 'design');
      return { done: true, questions: [], recommended: { name: 'Tabs', reason: 'r' }, mockups: [{ name: 'Tabs', idea: 'two tabs', page: 'tabs.html', screenshots: ['tabs.png'], pros: ['quick to scan'], cons: ['two clicks'] }, { name: 'List', idea: 'one list', page: 'list.html', screenshots: ['list.png'], pros: ['nothing hidden'], cons: ['long'] }] };
    },
    plan: (input, dir) => {
      save(dir, { [`${work(input)}/plan.md`]: `# Plan\n\n## Pull requests\nTwo, they stand alone.\n${input.findings ?? ''}\n` }, 'plan');
      return { done: true, summary: 'planned', questions: [] };
    },
    taskCreator: (input, dir) => {
      save(dir, Object.fromEntries(CHUNKS.map((name) => [`${work(input)}/tasks/${name}.md`, chunkFile(name)])), 'tasks');
      return { done: true, summary: 's', questions: [], pullRequests: [
        { slug: 'one', title: 'First', steps: [['01-a', '02-b']] },
        { slug: 'two', title: 'Second', steps: [['03-c']] },
      ] };
    },
    builder: (input, dir) => {
      save(dir, { [`${input.chunk}.txt`]: `${input.findings ?? 'built'}\n` }, input.chunk);
      if (input.branch) git(dir, 'push', '-q', 'origin', `HEAD:${input.branch}`);
      return { done: true, summary: `built ${input.chunk}`, tests: ['t'], installs: [], questions: [] };
    },
    planReview: () => ({ findings: [], summary: 'plan fine', questions: [] }),
    codeReview: () => ({ findings: [], summary: 'code fine', questions: [] }),
    uiReview: () => ({ findings: [], summary: 'screens fine', questions: [] }),
    tracker: (input) => ({ items: input.items.map((item) => ({ ...item, key: `KEY-${item.id.split('/')[1]}` })), cannot: [], questions: [] }),
    prHandler: (input) => markedReady(input) ?? ({ done: true, url: `https://github.com/o/r/pull/${input.branch.replace(/\W/g, '')}`, number: 7, head: input.branch, summary: 's', questions: [] }),
    prRepair: (input) => ({ done: false, rest: input.failing, stuck: [], summary: 's', questions: [] }),
  };
  const replies = { ...defaults, ...script.replies };

  world = {
    claimed: new Set(), held: new Map(), journal: new Map(), asked: [], slept: [], titles: [], pools: new Set(), store: new Map(), replay: false,
    checks: script.checks ?? (() => ({ state: 'open', checks: 'passing' })),
    onStep: script.onStep,
    again: script.again,
    agent: async (name, options) => {
      assert.ok(options.timeout, `${name} has no timeout`);
      assert.ok(options.returns, `${name} returns no data`);
      await script.hold?.(name);
      if (!options.thread) {
        const failure = script.openFails?.(name, options);
        return failure ?? open(options);
      }
      for (const key of ['model', 'workspace', 'project', 'title']) assert.equal(options[key], undefined, `${name} continues a thread with ${key}`);
      const info = threadInfo.get(options.thread.threadId);
      const fix = !options.brief.startsWith('{');
      const input = fix ? { ...lastInput.get(options.thread.threadId), correction: options.brief } : JSON.parse(options.brief);
      lastInput.set(options.thread.threadId, input);
      seen.briefs.push({ name, input, model: info.options.model, thread: options.thread.threadId });
      const failure = script.fails?.(name, input, info);
      if (failure) return { outcome: 'failed', reason: failure, thread: options.thread };
      return { outcome: 'done', value: replies[input.kind](input, info.dir, info), thread: options.thread };
    },
    answer: async (name, options) => {
      const scripted = await script.answer?.(name, options);
      if (scripted !== undefined) return scripted;
      if (name.startsWith('plan-')) {
        git(at.root, 'fetch', '-q', 'origin');
        const branch = git(at.root, 'branch', '-r', '--no-merged', 'trunk', '--list', 'origin/work/*').split('\n').map((line) => line.trim()).find((line) => !line.includes('--'));
        git(at.root, 'merge', '-q', '--no-ff', '--no-edit', branch);
        git(at.root, 'push', '-q', 'origin', 'trunk');
        return 'I merged it, start building';
      }
      if (name.startsWith('handover-')) return "I'll take it from here";
      if (name.startsWith('alignment-')) return 'Approve';
      if (name.startsWith('consent-')) return 'Yes';
      return options.choices[0].value;
    },
  };
  const run = () => body({ project: script.project ?? at.root, request: 'Add an export of the list' }, { id: script.id ?? 'run-1' }).run();
  const resume = () => (Object.assign(world, { claimed: new Set(), resume: true }), run());
  return { at, world, seen, run, resume, replies: defaults, use: (more) => Object.assign(replies, more) };
}

const shown = (q) => `${q.title}\n${q.data?.body ?? ''}`;
const onOrigin = (at, branch, file) => git(at.origin, 'show', `${branch}:${file}`);
const branchOf = (at, end) => git(at.origin, 'branch', '--list', `*-${end}`).replace(/^[* ]+/, '');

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
  assert.equal(git(flow.at.origin, 'log', '--format=%s', `${trunkBefore}..trunk`).includes('01-a'), false);
  const asked = flow.world.asked.map((q) => q.name.replace(/-\d+$/, '')).sort();
  assert.deepEqual(asked, ['alignment', 'consent', 'handover-one', 'handover-two', 'mockup', 'plan', 'question-planner']);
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

const offered = (question) => question.choices.map((c) => c.value);
const switchable = (flow) => flow.world.asked.filter((q) => q.name.startsWith('limit-'));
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

const switchTo = (model) => (name, options) =>
  options.choices.find((c) => c.value.startsWith(`Continue on ${model} `))?.value ?? (name.startsWith('limit-') ? 'Wait, then try again' : undefined);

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

const CHUNK_OF = { one: '01-a', two: '03-c' };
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
const choose = (options, model) => options.choices.find((c) => c.value.startsWith(`Continue on ${model} `)).value;
const variants = ['one', 'two'].flatMap((first) => [false, true].map((restart) => ({ first, second: first === 'one' ? 'two' : 'one', restart })));
const chosenKeys = (flow) => [...flow.world.store.keys()].filter((key) => key.startsWith('outerkit-flow/instead/run-1/')).map((key) => key.slice('outerkit-flow/instead/run-1/'.length)).sort();
const fixes = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'builder' && b.input.branch);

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

const astra = { instance: 'cursor', model: 'gpt-6.3-astra', vendor: 'openai', level: 'mid' };
const sonnet = { instance: 'claudeAgent', model: 'sonnet', vendor: 'anthropic', level: 'mid' };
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
  let cut = 0;
  let changed = 0;
  const flow = start({
    setting: LINEAR_SETTING,
    fails: (name) => (name.startsWith('track-one-review') && !cut++ ? "the agent's turn was cut short: failed" : null),
    answer: (name, options) => {
      if (name.startsWith('tracker-failed')) return switchTo('gpt-6.3-astra')(name, options);
      return name.startsWith('handover-one') && !changed++ ? { choice: 'Change something', reason: 'rename it' } : undefined;
    },
  });
  await flow.run();
  const after = flow.seen.briefs.slice(flow.seen.briefs.findIndex((b) => b.name.startsWith('track-one-review')) + 1);
  assert.ok(after.some((b) => b.input.kind === 'prHandler'));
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
  const flow = start();
  await flow.run();
  const dirs = git(flow.at.root, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).slice(1);
  assert.ok(dirs.length > 5);
  for (const dir of dirs) {
    const marker = join(git(dir, 'rev-parse', '--absolute-git-dir'), 'outerkit-work.json');
    assert.ok(existsSync(marker), dir);
    assert.match(JSON.parse(readFileSync(marker, 'utf8')).planFolder, /^docs\/plans\/[0-9]{4}-/);
  }
});

const tracked = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'tracker');
const opening = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.chunks);
const stateOf = (brief) => brief.input.items.slice(1).map((item) => `${item.id.split('/')[1]} ${item.status}`).join(', ');

test('with a tracker the items are made after the plan is merged, follow the stages and close by their keys', async () => {
  let beforeMerge;
  let flow;
  flow = start({ setting: LINEAR_SETTING, answer: (name) => (name.startsWith('plan-') ? void (beforeMerge = tracked(flow).length) : undefined) });
  await flow.run();
  assert.equal(beforeMerge, 0);
  const seen = tracked(flow).map(stateOf);
  assert.deepEqual(seen.sort(), ['01 building, 02 building', '01 in review, 02 in review', '03 building', '03 in review']);
  assert.deepEqual(opening(flow).map((b) => b.input.issues).sort(), [['KEY-01', 'KEY-02'], ['KEY-03']]);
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

test('a tracker that cannot be reached is asked about and building goes on without it', async () => {
  const flow = start({
    fails: (name) => (name.startsWith('track-') ? "the agent's turn was cut short: failed" : null),
    setting: LINEAR_SETTING,
    answer: (name) => (name.startsWith('tracker-failed') ? 'Go on without the tracker' : undefined),
  });
  const result = await flow.run();
  assert.deepEqual(result.pullRequests.map((pr) => pr.state), ['yours to merge', 'yours to merge']);
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('tracker-failed')).length, 2);
  assert.equal(tracked(flow).length, 2);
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
  assert.ok(asked >= 4);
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
  assert.equal(tracked(flow).filter((b) => b.name.startsWith('track-')).length, 5);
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

const option = (value) => ({ value, description: value, pros: ['p'], cons: ['c'] });
const open = (question, choices = [option('A'), option('B')]) => ({ question, why: 'w', decision: true, choices, recommended: 'A' });
const firstOnly = (questions, then) => {
  let calls = 0;
  return (input, dir) => {
    const value = then(input, dir);
    return calls++ === 0 ? { ...value, done: false, questions } : value;
  };
};
const corrections = (flow) => flow.seen.briefs.filter((b) => b.input.correction);
const questionsAsked = (flow, text) => flow.world.asked.filter((q) => q.title.includes(text));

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

const titled = (flow, prefix) => shown(flow.world.asked.find((q) => q.name.startsWith(prefix)));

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

const gate = () => {
  let open;
  const passed = new Promise((resolve) => (open = resolve));
  return { open, passed };
};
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
const limitsAsked = (flow) => flow.world.asked.filter((q) => q.name.startsWith('limit-'));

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

test('the feature run is defined as version 4, so a run of an earlier version never reaches this code', () => {
  assert.deepEqual([defined.name, defined.version], ['outerkit-flow', 4]);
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
  assert.equal(new Set(handed).size, 2);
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

const fixedAfter = (times, prefix) => {
  let looked = 0;
  return (name) => {
    const failing = name.startsWith(prefix) && ++looked <= times;
    if (name.startsWith(prefix) && !failing) writeFileSync(join(bin, 'red'), '');
    return { state: 'open', checks: failing ? 'failing' : 'passing' };
  };
};
const planRed = (times) => ({ red: 'work', checks: fixedAfter(times, 'checks-plan') });
const repairs = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'plan' && b.input.findings?.includes('checks of the pull request fail'));
const asks = (flow, prefix) => flow.world.asked.filter((q) => q.name.startsWith(prefix));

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

const rolesFile = () => join(copy, 'outerkit-flow/roles.json');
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

const bodyFile = (url) => join(bin, `body-${url.split('/').pop()}`);
const contractRun = async (script, noRerun = false) => {
  writeFileSync(join(bin, 'contract'), 'TRACK');
  if (noRerun) writeFileSync(join(bin, 'norerun'), 'yes');
  try {
    const flow = start({ checks: () => ({ state: 'open', checks: 'failing' }), ...script });
    return { flow, result: await flow.run() };
  } finally {
    for (const file of readdirSync(bin).filter((name) => /^(contract|norerun|body-|runs-)/.test(name))) rmSync(join(bin, file));
  }
};
const rewrites = (word) => ({
  prRepair: (input) => {
    writeFileSync(bodyFile(input.pr), `${word} ${Math.random()}`);
    return { done: true, rest: [], stuck: [], summary: 'set the text', questions: [] };
  },
});
const textRepairs = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prRepair');
const builderFixes = (flow) => flow.seen.briefs.filter((b) => b.name.startsWith('fix-'));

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

const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
const repaired = (input, dir, text) => {
  put(join(dir, `docs/plans/${input.work}/plan.md`), `# Plan\n\n## Pull requests\nTwo.\n${text}\n`);
  git(dir, 'commit', '-qam', text);
  return { done: true, summary: 'repaired', questions: [] };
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

const WANTED = 'VERDICT:';
const LINE = `${WANTED} 0 blockers`;
const lineReview = (more = {}) => () => ({ findings: [], summary: 's', resultLine: LINE, followed: ['REVIEW.md'], questions: [], ...more });
const forgetful = (input) => {
  writeFileSync(join(bin, `ready-${input.pr.split('/').pop()}`), 'yes');
  return { done: true, url: input.pr ?? `https://github.com/o/r/pull/${input.branch.replace(/\W/g, '')}`, number: 7, head: input.branch, summary: 's', questions: [] };
};
const forgets = (flowReplies) => (input, dir) => (input.review ? forgetful(input) : flowReplies.prHandler(input, dir));
const cannot = (input) => ({ done: false, rest: [], stuck: input.failing, summary: 'no line was given', questions: [] });
const adds = (input) => {
  if (!input.line) return cannot(input);
  writeFileSync(bodyFile(input.pr), `opened ${input.line.text}`);
  return { done: true, rest: [], stuck: [], summary: 'added the line', questions: [] };
};
const lineRun = async (replies = {}, { files = {}, handlerForgets = false, ...script } = {}) => {
  writeFileSync(join(bin, 'line'), WANTED);
  for (const [name, value] of Object.entries(files)) writeFileSync(join(bin, name), value);
  try {
    const flow = start({ replies: { codeReview: lineReview(), prRepair: adds, ...replies }, ...script });
    if (handlerForgets) flow.use({ prHandler: forgets(flow.replies) });
    return { flow, result: await flow.run() };
  } finally {
    for (const file of readdirSync(bin).filter((name) => /^(line|noready|late|slow|body-|ready-|twice|pushed|labels-|base-|closed-|shut-|drafted-)/.test(name))) rmSync(join(bin, file));
  }
};
const readied = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.review);
const ofPlan = (input) => !/(one|two)$/.test(input.pr);
const codeReadied = (flow) => readied(flow).filter((b) => !ofPlan(b.input));
const codeRepairs = (flow) => textRepairs(flow).filter((b) => !ofPlan(b.input));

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
const built = (flow, chunk) => flow.seen.briefs.find((b) => b.input.kind === 'builder' && b.input.chunk === chunk);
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
