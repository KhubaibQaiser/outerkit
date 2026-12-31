import '../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const mail = (name) => [name, 'example.invalid'].join('@');
export const git = (dir, ...args) => {
  for (let tries = 5; ; tries--) {
    try {
      return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
      if (tries === 0 || !String(error.stderr).includes('cannot lock ref')) throw error;
    }
  }
};
export const put = (path, text) => {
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
export const none = { some: false };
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
  tapError: (e, f) => effect(async () => {
    try {
      return await e.run();
    } catch (error) {
      await f(error).run();
      throw error;
    }
  }),
};

export class Stop extends Error {}
let world;
let body;
export let defined;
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

export const bin = mkdtempSync(join(tmpdir(), 'flow-bin-'));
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
const numbered = (text) => String([...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 100000, 0));
const head = heads.trim().split('\\n').map((line) => line.split(' ')).find(([, name]) => [name.replace(/\\W/g, ''), numbered(name)].includes(key));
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
const comments = () => JSON.parse(read('/comments-' + key, '[]'));
if (process.argv[2] === 'run') {
  writeFileSync(dir + '/reruns', read('/reruns', '') + process.argv.slice(2).join(' ') + '\\n');
  process.exit(0);
}
if (process.argv[3] === 'comment') {
  writeFileSync(dir + '/comments-' + key, JSON.stringify([...comments(), { body: process.argv[6], viewerDidAuthor: true }]));
  process.exit(0);
}
if (process.argv.includes('number,comments')) {
  console.log(JSON.stringify({ number: Number(key) || 7, comments: comments() }));
  process.exit(0);
}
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
if (process.argv[3] === 'checks' && process.argv.includes('name,event,bucket,link')) {
  console.log(JSON.stringify([{ name: 'merge / outerkit-gate', event: 'pull_request_target', bucket: 'fail', link: 'https://github.com/o/r/actions/runs/' + key + '/job/1' }]));
  process.exit(0);
}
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

export const LINEAR_SETTING = { tracker: 'Linear', space: 'Team', container: 'Web / App' };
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
export const chunkFile = (name, tracker) => `# ${name}\n\n${tracker ? '' : 'Status: todo\n'}Builder: builder\n\n## Acceptance criteria\n- ${name} exists.\n`;
export const finding = { where: 'a.txt:1', problem: 'wrong', example: 'x', fix: 'y' };
export const firstFinding = () => {
  let found = false;
  return (input) => {
    const findings = found || !input.pr.endsWith('one') ? [] : [finding];
    found ||= findings.length > 0;
    return { findings, summary: 's', questions: [] };
  };
};

export function start(script = {}) {
  const at = repo(script.setting);
  process.env.FLOW_ORIGIN = at.origin;
  put(join(bin, 'unlisted'), String(script.unlisted ?? 0));
  put(join(bin, 'wrongbase'), String(script.wrongBase ?? 0));
  put(join(bin, 'red'), script.red ?? '');
  put(join(bin, 'optional'), script.optional ?? '');
  put(join(bin, 'merged'), String(script.merged ?? 0));
  for (const file of readdirSync(bin)) if (file.startsWith('views-') || file.includes('-used-') || /^(ready|drafted|shut|closed|labels|base|line|late|slow|twice|body|runs|comments)-/.test(file)) rmSync(join(bin, file));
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
      const dir = script.folder?.(options) ?? join(at.base, id);
      git(at.root, 'fetch', '-q', 'origin');
      assert.equal(realpathSync(options.project), realpathSync(at.root), `a run of an earlier test opened ${options.title}`);
      if (existsSync(dir)) git(dir, 'checkout', '-q', '--detach', options.workspace.baseRef);
      else git(at.root, 'worktree', 'add', '-q', '--detach', dir, options.workspace.baseRef);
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
      save(dir, Object.fromEntries(CHUNKS.map((name) => [`${work(input)}/tasks/${name}.md`, chunkFile(name, input.tracker)])), 'tasks');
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
      if (name.startsWith('approve-plan')) return { choice: 'Approve', answeredBy: 'T3 Code Desktop', answeredAt: '2026-01-02T01:00:00.000Z' };
      if (name.startsWith('repair-') || name.startsWith('recut')) return { choice: 'Approve', answeredBy: 'T3 Code Desktop', answeredAt: '2026-01-02T02:00:00.000Z' };
      if (name.startsWith('alignment-')) return { choice: 'Approve', answeredBy: 'T3 Code Desktop', answeredAt: '2026-01-02T00:00:00.000Z' };
      if (name.startsWith('plan-')) {
        git(at.root, 'fetch', '-q', 'origin');
        const branch = git(at.root, 'branch', '-r', '--no-merged', 'trunk', '--list', 'origin/work/*').split('\n').map((line) => line.trim()).find((line) => !line.includes('--'));
        git(at.root, 'merge', '-q', '--no-ff', '--no-edit', branch);
        git(at.root, 'push', '-q', 'origin', 'trunk');
        return 'I merged it, start building';
      }
      if (name.startsWith('handover-')) return "I'll take it from here";
      if (name.startsWith('consent-')) return 'Yes';
      return options.choices[0].value;
    },
  };
  const run = () => body({ project: script.project ?? at.root, request: 'Add an export of the list' }, { id: script.id ?? 'run-1' }).run();
  const resume = () => (Object.assign(world, { claimed: new Set(), resume: true }), run());
  return { at, world, seen, run, resume, replies: defaults, use: (more) => Object.assign(replies, more) };
}

export const shown = (q) => `${q.title}\n${q.data?.body ?? ''}`;
export const onOrigin = (at, branch, file) => git(at.origin, 'show', `${branch}:${file}`);
export const branchOf = (at, end) => git(at.origin, 'branch', '--list', `*-${end}`).replace(/^[* ]+/, '');

export const offered = (question) => question.choices.map((c) => c.value);
export const switchable = (flow) => flow.world.asked.filter((q) => q.name.startsWith('limit-'));
export const switchTo = (model) => (name, options) =>
  options.choices.find((c) => c.value.startsWith(`Continue on ${model} `))?.value ?? (name.startsWith('limit-') ? 'Wait, then try again' : undefined);
export const CHUNK_OF = { one: '01-a', two: '03-c' };
export const choose = (options, model) => options.choices.find((c) => c.value.startsWith(`Continue on ${model} `)).value;
export const chosenKeys = (flow) => [...flow.world.store.keys()].filter((key) => key.startsWith('outerkit-flow/instead/run-1/')).map((key) => key.slice('outerkit-flow/instead/run-1/'.length)).sort();
export const fixes = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'builder' && b.input.branch);
export const astra = { instance: 'cursor', model: 'gpt-6.3-astra', vendor: 'openai', level: 'mid' };
export const sonnet = { instance: 'claudeAgent', model: 'sonnet', vendor: 'anthropic', level: 'mid' };
export const tracked = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'tracker');
export const opening = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.chunks);
export const option = (value) => ({ value, description: value, pros: ['p'], cons: ['c'] });
export const open = (question, choices = [option('A'), option('B')]) => ({ question, why: 'w', decision: true, choices, recommended: 'A' });
export const questionsAsked = (flow, text) => flow.world.asked.filter((q) => q.title.includes(text));
export const titled = (flow, prefix) => shown(flow.world.asked.find((q) => q.name.startsWith(prefix)));
export const gate = () => {
  let open;
  const passed = new Promise((resolve) => (open = resolve));
  return { open, passed };
};
export const limitsAsked = (flow) => flow.world.asked.filter((q) => q.name.startsWith('limit-'));
export const fixedAfter = (times, prefix) => {
  let looked = 0;
  return (name) => {
    const failing = name.startsWith(prefix) && ++looked <= times;
    if (name.startsWith(prefix) && !failing) writeFileSync(join(bin, 'red'), '');
    return { state: 'open', checks: failing ? 'failing' : 'passing' };
  };
};
export const planRed = (times) => ({ red: 'work', checks: fixedAfter(times, 'checks-plan') });
export const repairs = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'plan' && b.input.findings?.includes('checks of the pull request fail'));
export const asks = (flow, prefix) => flow.world.asked.filter((q) => q.name.startsWith(prefix));
export const rolesFile = () => join(copy, 'outerkit-flow/roles.json');
export const bodyFile = (url) => join(bin, `body-${url.split('/').pop()}`);
export const contractRun = async (script, noRerun = false) => {
  writeFileSync(join(bin, 'contract'), 'TRACK');
  if (noRerun) writeFileSync(join(bin, 'norerun'), 'yes');
  try {
    const flow = start({ checks: () => ({ state: 'open', checks: 'failing' }), ...script });
    return { flow, result: await flow.run() };
  } finally {
    for (const file of readdirSync(bin).filter((name) => /^(contract|norerun|body-|runs-)/.test(name))) rmSync(join(bin, file));
  }
};
export const rewrites = (word) => ({
  prRepair: (input) => {
    writeFileSync(bodyFile(input.pr), `${word} ${Math.random()}`);
    return { done: true, rest: [], stuck: [], summary: 'set the text', questions: [] };
  },
});
export const textRepairs = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prRepair');
export const builderFixes = (flow) => flow.seen.briefs.filter((b) => b.name.startsWith('fix-'));
export const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const repaired = (input, dir, text) => {
  put(join(dir, `docs/plans/${input.work}/plan.md`), `# Plan\n\n## Pull requests\nTwo.\n${text}\n`);
  git(dir, 'commit', '-qam', text);
  return { done: true, summary: 'repaired', questions: [] };
};
export const WANTED = 'VERDICT:';
export const LINE = `${WANTED} 0 blockers`;
export const lineReview = (more = {}) => () => ({ findings: [], summary: 's', resultLine: LINE, followed: ['REVIEW.md'], questions: [], ...more });
const forgetful = (input) => {
  writeFileSync(join(bin, `ready-${input.pr.split('/').pop()}`), 'yes');
  return { done: true, url: input.pr ?? `https://github.com/o/r/pull/${input.branch.replace(/\W/g, '')}`, number: 7, head: input.branch, summary: 's', questions: [] };
};
const forgets = (flowReplies) => (input, dir) => (input.review ? forgetful(input) : flowReplies.prHandler(input, dir));
export const cannot = (input) => ({ done: false, rest: [], stuck: input.failing, summary: 'no line was given', questions: [] });
const adds = (input) => {
  if (!input.line) return cannot(input);
  writeFileSync(bodyFile(input.pr), `opened ${input.line.text}`);
  return { done: true, rest: [], stuck: [], summary: 'added the line', questions: [] };
};
export const lineRun = async (replies = {}, { files = {}, handlerForgets = false, ...script } = {}) => {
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
export const readied = (flow) => flow.seen.briefs.filter((b) => b.input.kind === 'prHandler' && b.input.review);
export const ofPlan = (input) => !/(one|two)$/.test(input.pr);
export const codeReadied = (flow) => readied(flow).filter((b) => !ofPlan(b.input));
export const codeRepairs = (flow) => textRepairs(flow).filter((b) => !ofPlan(b.input));
export const built = (flow, chunk) => flow.seen.briefs.find((b) => b.input.kind === 'builder' && b.input.chunk === chunk);
