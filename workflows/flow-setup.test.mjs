import '../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const mail = (name) => [name, 'example.invalid'].join('@');
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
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
  tryPromise: ({ try: work, catch: wrap }) => effect(() => work().catch((error) => { throw new Error(wrap(error)); })),
  map: (e, f) => effect(async () => f(await e.run())),
  tapError: (e, f) => effect(async () => {
    try {
      return await e.run();
    } catch (error) {
      if (!(error instanceof Restart)) await f(error).run();
      throw error;
    }
  }),
  asVoid: (e) => effect(async () => { await e.run(); }),
};

class Stop extends Error {}
class Restart extends Error {}
let world;
let body;
let defined;
const claim = (name, produce) =>
  effect(async () => {
    assert.ok(!world.claimed.has(name), `the step name ${name} is used twice`);
    world.claimed.add(name);
    if (world.replay) {
      assert.ok(world.journal.has(name), `a replay reached the new step ${name}`);
      return world.journal.get(name);
    }
    if ((world.restarts || world.resume) && world.journal.has(name)) return world.journal.get(name);
    const value = await produce();
    if (world.lose?.(name)) throw new Restart();
    world.journal.set(name, value);
    if (world.restarts) throw new Restart();
    return value;
  });
globalThis.T3 = {
  workflow: (name, options, run) => { body = run; defined = { name, ...options }; },
  step: (name, options, inner) => claim(name, async () => {
    const value = await inner.run();
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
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
  within: (pool, options, inner) => inner,
  sleep: (name) => claim(name, async () => {}),
  title: () => effect(async () => {}),
  stop: (reason) => effect(async () => { world.onStop?.(); throw new Stop(reason); }),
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

const BRIEFS = ['setupPlan', 'setupBuilder', 'setupReview', 'setupPr'];
const copy = mkdtempSync(join(tmpdir(), 'setup-code-'));
cpSync(new URL('./outerkit-flow', import.meta.url), join(copy, 'outerkit-flow'), { recursive: true });
cpSync(new URL('./outerkit-setup.ts', import.meta.url), join(copy, 'outerkit-setup.ts'));
cpSync(new URL('./outerkit-flow/setup-briefs.ts', import.meta.url), join(copy, 'outerkit-flow/setup-briefs-real.ts'));
put(
  join(copy, 'outerkit-flow/setup-briefs.ts'),
  "import * as real from './setup-briefs-real.ts'\n" +
    BRIEFS.map((kind) => `export const ${kind}Brief = (input: any) => (real.${kind}Brief(input), JSON.stringify({ kind: '${kind}', ...input }))\n`).join(''),
);
await import(pathToFileURL(join(copy, 'outerkit-setup.ts')).href);
const { buildProblem, requireTop, runApproved } = await import(pathToFileURL(join(copy, 'outerkit-flow/setup-machine.ts')).href);

const bin = mkdtempSync(join(tmpdir(), 'setup-bin-'));
const threads = join(bin, 'threads');
mkdirSync(threads);
const script = (name, text) => {
  put(join(bin, name), text);
  chmodSync(join(bin, name), 0o755);
};
script('t3', `#!/bin/sh\ncat "${threads}/$3.json"\n`);
script(
  'npx',
  `#!${process.execPath}
const fs = require('node:fs');
fs.appendFileSync(${JSON.stringify(join(bin, 'ran'))}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), found: fs.readdirSync('.') }) + '\\n');
if (process.argv[3].endsWith('@16.5.0')) { console.error('the starter broke on purpose'); process.exit(1); }
const extra = process.argv.includes('--with-workflow');
if (extra) {
  fs.mkdirSync('.github/workflows', { recursive: true });
  fs.writeFileSync('.github/workflows/ci.yml', 'from the starter\\n');
  fs.writeFileSync('local.settings', 'made\\n');
}
fs.writeFileSync('package.json', '{"name":"app","scripts":{"lint":"true","build":"true"}}\\n');
fs.writeFileSync(process.argv.includes('--use-pnpm') ? 'pnpm-lock.yaml' : 'package-lock.json', '{}\\n');
fs.writeFileSync('README.md', 'from the starter\\n');
fs.writeFileSync('.gitignore', extra ? 'node_modules\\nlocal.settings\\n' : 'node_modules\\n');
fs.mkdirSync('app');
fs.writeFileSync('app/page.tsx', 'page\\n');
for (const arg of process.argv) if (arg.startsWith('--mark=')) fs.writeFileSync(arg.slice(7), 'x\\n');
if (process.argv.includes('--odd')) {
  fs.writeFileSync(' lead.txt', 'x');
  fs.writeFileSync('\\u00fc "q".txt', 'x');
  fs.writeFileSync('\\u00fc.settings', 'x');
  fs.writeFileSync('repo-\\u00fc.txt', 'x');
  fs.appendFileSync('.gitignore', '\\u00fc.settings\\n');
}
if (process.argv[3].startsWith('create-turbo')) {
  for (const app of ['apps/web', 'apps/api']) {
    fs.mkdirSync(app + '/node_modules/y', { recursive: true });
    fs.writeFileSync(app + '/node_modules/y/index.js', 'y\\n');
    fs.writeFileSync(app + '/package.json', '{"scripts":{"start":"true"}}\\n');
  }
}
fs.mkdirSync('node_modules/x', { recursive: true });
fs.writeFileSync('node_modules/x/index.js', 'x\\n');
fs.mkdirSync('.git');
fs.writeFileSync('.git/config', 'other\\n');
`,
);
script(
  'npm',
  `#!${process.execPath}
const [verb, spec] = process.argv.slice(2);
if (verb !== 'view' || spec.endsWith('@0.0.0')) { console.error('no such package ' + spec); process.exit(1); }
console.log(JSON.stringify({ maintainers: ['ann <${mail('a')}>', 'bob <${mail('b')}>'], _npmUser: 'release-bot <${mail('r')}>' }));
`,
);
script('pnpm', '#!/bin/sh\necho 10.34.9\n');
script(
  'gh',
  `#!${process.execPath}
const { existsSync, readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const [area, verb] = process.argv.slice(2);
const gh = JSON.parse(readFileSync(${JSON.stringify(join(bin, 'gh.json'))}, 'utf8'));
if (area === 'auth') process.exit(gh.signedIn ? 0 : 1);
else if (area === 'repo') console.log(JSON.stringify({ viewerPermission: gh.permission }));
else if (verb === 'list') console.log(JSON.stringify(gh.open));
else if (gh.runs === 'error') { console.error('gh is down'); process.exit(1); }
else {
  const heads = execFileSync('git', ['-C', gh.origin, 'for-each-ref', '--format=%(objectname) %(refname:short)', 'refs/heads/setup/outerkit'], { encoding: 'utf8' }).trim().split(' ');
  const own = execFileSync('git', ['-C', gh.origin, 'ls-tree', heads[1], '.github/workflows/ci.yml'], { encoding: 'utf8' }) !== '';
  const others = { skipped: [['release', 'SKIPPED', 'skipping']], none: [] }[gh.runs];
  const checks = !own && others ? others : (gh.checks ?? [['checks', 'SUCCESS', 'pass']]);
  if (verb === 'checks') console.log(JSON.stringify(checks.map(([name, state, bucket]) => ({ name, workflow: 'ci', event: 'pull_request', state, bucket, startedAt: '2026-01-01T00:00:00Z', link: 'https://github.com/o/r/actions/runs/1/job/' + name }))));
  else console.log(JSON.stringify({ state: 'OPEN', number: 1, mergeable: 'MERGEABLE', headRefName: heads[1], baseRefName: 'trunk', headRefOid: heads[0], statusCheckRollup: checks.map(([name, state]) => ({ name, conclusion: state })) }));
}
`,
);
process.env.PATH = `${bin}:${process.env.PATH}`;
let count = 0;

function repo(files, links = {}) {
  const base = mkdtempSync(join(tmpdir(), 'setup-repo-'));
  const origin = join(base, 'origin.git');
  const root = join(base, 'root');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'trunk', origin]);
  execFileSync('git', ['clone', '-q', origin, root], { stdio: 'ignore' });
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', mail('t'));
  git(root, 'config', `url.${origin}.insteadOf`, 'https://github.com/o/r.git');
  git(root, 'remote', 'set-url', 'origin', 'https://github.com/o/r.git');
  git(root, 'checkout', '-qb', 'trunk');
  if (files) {
    for (const [file, text] of Object.entries(files)) put(join(root, file), text);
    for (const [file, target] of Object.entries(links)) symlinkSync(target, join(root, file));
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'start');
    git(root, 'push', '-q', 'origin', 'trunk');
  }
  return { base, origin, root };
}

const COMMAND = 'npx --yes create-next-app@16.5.3 . --ts --yes';
const planned = { done: true, summary: 'Next.js', questions: [], packageManager: 'npm', commands: [COMMAND], scripts: ['lint', 'test', 'build'] };
const framework = {
  question: 'Which framework?', why: 'w', decision: true, recommended: 'Next.js',
  choices: [{ value: 'Next.js', description: 'n', pros: ['a'], cons: ['b'] }, { value: 'Vite', description: 'v', pros: ['c'], cons: ['d'] }],
};

function start(options = {}) {
  const at = repo(options.files === undefined ? { 'README.md': 'mine\n' } : options.files, options.links);
  rmSync(join(bin, 'ran'), { force: true });
  put(join(bin, 'gh.json'), JSON.stringify({ origin: at.origin, signedIn: true, permission: 'ADMIN', open: [], ...options.gh }));
  const seen = [];
  const threadInfo = new Map();
  const commitAll = (dir, message) => {
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', message);
  };
  const defaults = {
    setupPlan: (input) => (input.answers.length === 0 ? { ...planned, done: false, commands: [], questions: [framework] } : planned),
    setupBuilder: (input, dir) => {
      put(join(dir, 'package.json'), '{"name":"app","scripts":{"lint":"true","test":"true","build":"true"}}\n');
      put(join(dir, 'app/page.test.tsx'), `test ${seen.length}\n`);
      commitAll(dir, 'Add the test');
      return { done: true, summary: 'ready', tests: ['npm test: ok'], installs: [], questions: [] };
    },
    setupReview: () => ({ findings: [], summary: 'fine', questions: [] }),
    setupPr: (input) => ({ done: true, url: 'https://github.com/o/r/pull/1', number: 1, head: input.branch, summary: 's', questions: [] }),
  };
  const replies = { ...defaults, ...options.replies };
  world = {
    claimed: new Set(), journal: new Map(), asked: [], opened: [], store: new Map(), replay: false,
    checks: options.checks ?? (() => ({ state: 'open', checks: 'passing' })),
    agent: async (name, call) => {
      if (!call.thread) {
        const id = `t${++count}`;
        const dir = join(at.base, id);
        git(at.root, 'fetch', '-q', 'origin');
        git(at.root, 'worktree', 'add', '-q', '--detach', dir, call.workspace.baseRef);
        put(join(threads, `${id}.json`), JSON.stringify({ thread: { worktreePath: dir }, error: null }));
        threadInfo.set(id, dir);
        world.opened.push(call.model.instanceId);
        return { outcome: 'done', value: { ready: true }, thread: { threadId: id } };
      }
      const input = JSON.parse(call.brief);
      const dir = threadInfo.get(call.thread.threadId);
      seen.push({ name, input, dir });
      const value = replies[input.kind](input, dir);
      const reason = options.fails?.(name, input, dir);
      return reason ? { outcome: 'failed', reason, thread: call.thread } : { outcome: 'done', value, thread: call.thread };
    },
    answer: async (name, call) => {
      const scripted = await options.answer?.(name, call);
      if (scripted !== undefined) return scripted;
      if (name.startsWith('kind-')) return options.files && options.files['package.json'] ? 'Existing project' : 'New project';
      if (name.startsWith('approve-')) return 'Approve';
      if (name.startsWith('tracker-choice')) return 'None';
      if (name.startsWith('checks-file')) return 'Add the checks file';
      if (name.startsWith('consent-')) return 'No';
      return call.choices[0].value;
    },
  };
  const run = () => body({ project: options.project ?? at.root, request: 'a weather page' }, { id: 'run-1' }).run();
  const ran = () => (existsSync(join(bin, 'ran')) ? readFileSync(join(bin, 'ran'), 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  return { at, world, seen, run, ran, threadDirs: threadInfo };
}

const stopped = async (flow, reason) => {
  await assert.rejects(flow.run, (error) => error instanceof Stop && reason.test(error.message));
  assert.deepEqual(flow.ran(), [], 'nothing may run');
  assert.equal(git(flow.at.origin, 'for-each-ref', 'refs/heads/setup'), '', 'nothing may be pushed');
};
const branchFile = (flow, path) => git(flow.at.origin, 'show', `setup/outerkit:${path}`);
const branchFiles = (flow) => git(flow.at.origin, 'ls-tree', '-r', '--name-only', 'setup/outerkit').split('\n').sort();

test('a new project ends in one setup pull request with the app, the checks and the tracker, and nothing merged', async () => {
  const flow = start();
  const trunk = git(flow.at.origin, 'rev-parse', 'trunk');
  const result = await flow.run();
  assert.equal(result.pullRequest, 'https://github.com/o/r/pull/1');
  assert.equal(git(flow.at.origin, 'rev-parse', 'trunk'), trunk);
  assert.deepEqual(branchFiles(flow), ['.github/workflows/ci.yml', '.gitignore', '.outerkit/tracker.json', 'README.md', 'app/page.test.tsx', 'app/page.tsx', 'package-lock.json', 'package.json']);
  assert.equal(branchFile(flow, 'README.md'), 'mine');
  assert.match(branchFile(flow, '.github/workflows/ci.yml'), /contents: read[\s\S]*npm ci[\s\S]*npm run lint[\s\S]*npm run test[\s\S]*npm run build/);
  assert.equal(JSON.parse(branchFile(flow, '.outerkit/tracker.json')).tracker, 'none');
  const [command, ...more] = flow.ran();
  assert.deepEqual(more, []);
  assert.deepEqual(command.args, COMMAND.split(' ').slice(1));
  assert.deepEqual(command.found, [], 'the starter runs in an empty folder');
  assert.ok(!realpathSync(flow.at.base).startsWith(command.cwd) && !command.cwd.startsWith(realpathSync(flow.at.base)));
  assert.ok(!existsSync(command.cwd), 'the folder of the commands is removed');
  assert.deepEqual(flow.seen.find((s) => s.input.kind === 'setupBuilder').input.clashes.files, ['README.md']);
  assert.match(result.next, /github\.com\/o\/r\/settings\/branches[\s\S]*require the check "checks" only after/);
  assert.equal(result.crossReviewed, false);
  const approval = flow.world.asked.find((q) => q.name.startsWith('approve-'));
  assert.ok(approval.data.body.includes(COMMAND));
  assert.ok(approval.data.body.includes(branchFile(flow, '.github/workflows/ci.yml')));
  assert.deepEqual(flow.world.asked.map((q) => q.name.replace(/-\d+$/, '')), ['kind', 'consent', 'tracker-choice', 'question-planner', 'approve', 'first-commit']);
});

test('without a yes nothing runs', async () => {
  for (const reply of ['Stop', null]) {
    const flow = start({ answer: (name) => (name.startsWith('approve-') ? reply : undefined) });
    await assert.rejects(flow.run, (error) => error instanceof Stop);
    assert.deepEqual(flow.ran(), []);
  }
});

test('a wanted change goes back to the planner, and only the commands approved afterwards run', async () => {
  let asked = 0;
  const other = 'npx --yes create-next-app@16.5.2 . --ts --yes';
  const flow = start({
    answer: (name) => (name.startsWith('approve-') && ++asked === 1 ? { choice: 'Change something', reason: 'the older one' } : undefined),
    replies: { setupPlan: (input) => (input.findings ? { ...planned, commands: [other] } : planned) },
  });
  await flow.run();
  assert.deepEqual(flow.ran().map((c) => c.args.join(' ')), [other.slice(4)]);
});

test('a command that is not a starter or an exact install is never offered or run', async () => {
  const flow = start({ replies: { setupPlan: () => ({ ...planned, commands: [COMMAND, 'npm run postinstall'] }) }, answer: (name) => (name.startsWith('failed-') ? 'Stop' : undefined) });
  await stopped(flow, /stop/);
  assert.ok(!flow.world.asked.some((q) => q.name.startsWith('approve-')));
});

test('a start that cannot work stops with what is missing', async () => {
  await stopped(start({ files: null }), /no commit yet/);
  await stopped(start({ gh: { signedIn: false } }), /gh auth login/);
  await stopped(start({ gh: { permission: 'READ' } }), /write access/);
  await stopped(start({ gh: { open: [{ url: 'https://github.com/o/r/pull/4', headRefName: 'setup/outerkit' }] } }), /pull\/4/);
  await stopped(start({ files: { '.outerkit/tracker.json': '{"tracker":"none"}\n' } }), /already set up/);
  await stopped(start({ files: { '.gitignore': '.outerkit/\n' } }), /gitignore/);
  await stopped(start({ project: 'relative/path' }), /full path/);
});

test('a repository that already holds a package file is not new, and nothing runs', async () => {
  const flow = start({ files: { 'package.json': '{}\n' }, answer: (name) => (name.startsWith('kind-') ? 'New project' : undefined) });
  await stopped(flow, /is not new/);
});

test('an existing project gets the tracker and, on a yes, the checks from its own scripts, and no app', async () => {
  const flow = start({ files: { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n' } });
  await flow.run();
  assert.deepEqual(flow.ran(), []);
  assert.deepEqual(branchFiles(flow), ['.github/workflows/ci.yml', '.outerkit/tracker.json', 'package-lock.json', 'package.json']);
  assert.match(branchFile(flow, '.github/workflows/ci.yml'), /npm run test/);
  assert.doesNotMatch(branchFile(flow, '.github/workflows/ci.yml'), /run lint/);
  assert.match(flow.world.asked.find((q) => q.name.startsWith('checks-file')).data.body, /lint, build/);
  assert.ok(!flow.seen.some((s) => s.input.kind === 'setupBuilder' || s.input.kind === 'setupPlan'));

  const without = start({ files: { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n' }, answer: (name) => (name.startsWith('checks-file') ? 'Go on without checks' : undefined) });
  await without.run();
  assert.deepEqual(branchFiles(without), ['.outerkit/tracker.json', 'package-lock.json', 'package.json']);
});

test('checks that are already there stay as they are and are not asked about', async () => {
  const flow = start({ files: { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n', '.github/workflows/test.yml': 'mine\n' } });
  await flow.run();
  assert.equal(branchFile(flow, '.github/workflows/test.yml'), 'mine');
  assert.ok(!branchFiles(flow).includes('.github/workflows/ci.yml'));
  assert.ok(!flow.world.asked.some((q) => q.name.startsWith('checks-file')));
});

test('a builder that changes the checks or commits installed packages is sent back', async () => {
  for (const [path, reason] of [['.github/workflows/mine.yml', /\.github/], ['node_modules/a/b.js', /node_modules/]]) {
    let turn = 0;
    const flow = start({
      replies: {
        setupBuilder: (input, dir) => {
          if (++turn === 1) {
            put(join(dir, path), 'x\n');
            git(dir, 'add', '-A', '-f');
            git(dir, 'commit', '-qm', 'wrong');
          } else {
            assert.match(input.findings, reason);
            git(dir, 'reset', '-q', '--hard', 'HEAD~1');
            put(join(dir, 'package.json'), '{"scripts":{"lint":"x","test":"x","build":"x"}}\n');
            git(dir, 'add', 'package.json');
            git(dir, 'commit', '-qm', 'right');
          }
          return { done: true, summary: 's', tests: [], installs: [], questions: [] };
        },
      },
    });
    await flow.run();
    assert.equal(turn, 2);
    assert.ok(!branchFiles(flow).includes(path), path);
  }
});

test('a builder that leaves out a script of the checks is sent back', async () => {
  let turn = 0;
  const flow = start({
    replies: {
      setupBuilder: (input, dir) => {
        if (++turn === 2) {
          assert.match(input.findings, /test/);
          put(join(dir, 'package.json'), '{"scripts":{"lint":"x","test":"x","build":"x"}}\n');
        }
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', `turn ${turn}`, '--allow-empty');
        return { done: true, summary: 's', tests: [], installs: [], questions: [] };
      },
    },
  });
  await flow.run();
  assert.equal(turn, 2);
});

test('the builder that takes over finds the files of the commands', async () => {
  const dirs = [];
  const flow = start({
    replies: {
      setupBuilder: (input, dir) => {
        dirs.push(dir);
        assert.ok(existsSync(join(dir, 'app/page.tsx')), 'the files of the commands');
        assert.ok(!existsSync(join(dir, 'node_modules')), 'installed packages are not copied');
        if (dirs.length < 3) return { done: false, summary: 'stuck', tests: [], installs: [], questions: [] };
        put(join(dir, 'package.json'), '{"scripts":{"lint":"x","test":"x","build":"x"}}\n');
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', 'app');
        return { done: true, summary: 's', tests: [], installs: [], questions: [] };
      },
    },
  });
  await flow.run();
  assert.equal(new Set(dirs).size, 2);
  assert.equal(flow.ran().length, 1, 'the commands run once per approval');
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('first-commit')).length, 1);
  assert.ok(branchFiles(flow).includes('app/page.tsx'));
});

test('findings are fixed and reviewed again', async () => {
  let reviews = 0;
  const flow = start({ replies: { setupReview: () => ({ findings: ++reviews === 1 ? [{ where: 'a', problem: 'wrong thing', example: 'e', fix: 'f' }] : [], summary: 's', questions: [] }) } });
  const result = await flow.run();
  assert.equal(reviews, 2);
  assert.equal(result.openFindings, '');
  assert.match(flow.seen.filter((s) => s.input.kind === 'setupBuilder').at(-1).input.findings, /wrong thing/);
  assert.equal(git(flow.at.origin, 'log', '-1', '--format=%s', 'setup/outerkit'), 'Add the test');
});

test('a replay repeats nothing', async () => {
  const flow = start();
  const first = await flow.run();
  const before = [flow.ran().length, flow.seen.length, git(flow.at.origin, 'for-each-ref')];
  Object.assign(flow.world, { claimed: new Set(), replay: true });
  assert.deepEqual(await flow.run(), first);
  assert.deepEqual([flow.ran().length, flow.seen.length, git(flow.at.origin, 'for-each-ref')], before);
});

test('another package manager is named as not covered before anything is approved', async () => {
  const flow = start({
    replies: { setupPlan: (input) => (input.findings ? planned : { ...planned, packageManager: 'yarn', commands: ['npx --yes create-next-app@16.5.3 . --use-yarn --yes'] }) },
  });
  await flow.run();
  const names = flow.world.asked.map((q) => q.name.replace(/-\d+$/, ''));
  assert.ok(names.indexOf('not-covered') >= 0 && names.indexOf('not-covered') < names.indexOf('approve'), names.join());
  assert.match(flow.world.asked.find((q) => q.name.startsWith('not-covered')).title, /yarn[\s\S]*npm and pnpm|npm and pnpm[\s\S]*yarn/);
  assert.match(flow.seen.filter((s) => s.input.kind === 'setupPlan').at(-1).input.findings, /npm or pnpm/);

  const stops = start({ replies: { setupPlan: () => ({ ...planned, packageManager: 'bun' }) }, answer: (name) => (name.startsWith('not-covered') ? 'Stop' : undefined) });
  await stopped(stops, /stop/);
});

test('an existing project the checks file does not cover says so before the setup goes on', async () => {
  const files = { 'package.json': '{"scripts":{"test":"x"}}\n', 'yarn.lock': 'x\n' };
  const stops = start({ files, answer: (name) => (name.startsWith('no-checks') ? 'Stop' : undefined) });
  await stopped(stops, /stop/);
  assert.match(stops.world.asked.find((q) => q.name.startsWith('no-checks')).title, /lock file of npm or pnpm/);
  const goes = start({ files });
  await goes.run();
  assert.deepEqual(branchFiles(goes), ['.outerkit/tracker.json', 'package.json', 'yarn.lock']);
});

test('a new app on top of files of another language is asked for once more, with their names', async () => {
  const files = { 'go.mod': 'module x\n', 'pyproject.toml': '[project]\n' };
  const kind = (name) => (name.startsWith('kind-') ? 'New project' : undefined);
  const stops = start({ files, answer: (name) => kind(name) ?? (name.startsWith('on-top') ? 'Stop' : undefined) });
  await stopped(stops, /stop/);
  assert.match(stops.world.asked.find((q) => q.name.startsWith('on-top')).title, /go\.mod, pyproject\.toml/);
  assert.equal(stops.world.asked.length, 2);
  const goes = start({ files, answer: (name) => kind(name) ?? (name.startsWith('on-top') ? 'Add a new app' : undefined) });
  await goes.run();
  assert.equal(goes.ran().length, 1);
});

test('without consent no thread of setup runs at another company', async () => {
  const path = join(copy, 'outerkit-flow/roles.json');
  const real = readFileSync(path, 'utf8');
  const file = JSON.parse(real);
  file.roles.planner = { instance: 'cursor', model: 'm', vendor: 'openai', level: 'frontier' };
  put(path, JSON.stringify(file));
  try {
    const refused = start();
    await refused.run();
    assert.deepEqual([...new Set(refused.world.opened)], ['claudeAgent']);
    const agreed = start({ answer: (name) => (name.startsWith('consent-') ? 'Yes' : undefined) });
    const result = await agreed.run();
    assert.ok(agreed.world.opened.includes('cursor'));
    assert.equal(result.crossReviewed, true);
  } finally {
    put(path, real);
  }
});

test('a new project that has checks already keeps them and gets no second file', async () => {
  const flow = start({ files: { 'README.md': 'mine\n', '.github/workflows/test.yml': 'mine\n' } });
  await flow.run();
  assert.equal(branchFile(flow, '.github/workflows/test.yml'), 'mine');
  assert.ok(!branchFiles(flow).includes('.github/workflows/ci.yml'));
  assert.match(flow.world.asked.find((q) => q.name.startsWith('approve-')).data.body, /checks already \(\.github\/workflows\/test\.yml\)/);
});

async function restartedAfterEachStep(flow) {
  flow.world.restarts = true;
  for (let restarts = 0; ; restarts++) {
    flow.world.claimed = new Set();
    try {
      return { result: await flow.run(), restarts };
    } catch (error) {
      if (!(error instanceof Restart)) throw error;
    }
  }
}

const outcome = (flow, result) => ({
  result,
  asked: flow.world.asked.map((q) => q.name),
  turns: JSON.parse(JSON.stringify(flow.seen.map((s) => [s.name, { ...s.input, clashes: s.input.clashes?.files }])).replace(/\b[0-9a-f]{12,40}\b/g, 'a commit').replace(/\/[^" ]*\/t\d+\b/g, 'a worktree')),
  commands: flow.ran().length,
  files: branchFiles(flow),
  commits: git(flow.at.origin, 'log', '--format=%s', 'setup/outerkit'),
});

async function same(options) {
  const clean = start(options());
  const expected = outcome(clean, await clean.run());
  const flow = start(options());
  const { result, restarts } = await restartedAfterEachStep(flow);
  assert.equal(restarts, flow.world.journal.size);
  assert.deepEqual(outcome(flow, result), expected);
  return expected;
}

test('a restart after any step runs the commands once and asks nothing twice', async () => {
  const { commands, asked } = await same(() => ({}));
  assert.equal(commands, 1);
  assert.equal(new Set(asked).size, asked.length);
});

test('a restart after any step takes the same turns through every loop of a new project', async () => {
  const { asked, turns } = await same(() => {
    let plans = 0;
    let builds = 0;
    let reviews = 0;
    let checks = 0;
    let approvals = 0;
    return {
      answer: (name, call) => {
        if (name.startsWith('approve-') && ++approvals === 1) return { choice: 'Change something', reason: 'r' };
        if (name.startsWith('install-')) return 'Installed';
        return undefined;
      },
      replies: {
        setupPlan: () => {
          plans++;
          if (plans === 1) return { ...planned, done: false, commands: [], questions: [framework] };
          if (plans === 2) return { ...planned, packageManager: 'yarn' };
          if (plans === 3) return { ...planned, commands: ['rm x'] };
          return planned;
        },
        setupBuilder: (input, dir) => {
          builds++;
          if (builds <= 2) return { done: false, summary: 'stuck', tests: [], installs: [], questions: [] };
          if (builds === 3) return { done: false, summary: 'needs', tests: [], installs: ['x@1.0.0'], questions: [] };
          put(join(dir, 'package.json'), '{"scripts":{"lint":"x","test":"x","build":"x"}}\n');
          put(join(dir, 'app/page.test.tsx'), `${builds}\n`);
          git(dir, 'add', '-A');
          git(dir, 'commit', '-qm', `build ${builds}`);
          return { done: true, summary: 's', tests: [], installs: [], questions: [] };
        },
        setupReview: () => ({ findings: ++reviews === 1 ? [{ where: 'a', problem: 'p', example: 'e', fix: 'f' }] : [], summary: 's', questions: [] }),
      },
      checks: () => ({ state: 'open', checks: ++checks === 1 ? 'failing' : 'passing' }),
    };
  });
  for (const name of ['question-planner', 'not-covered', 'approve', 'install']) assert.ok(asked.some((each) => each.startsWith(name)), name);
  assert.ok(turns.length > 8);
});

const WORKFLOW = 'npx --yes create-next-app@16.5.3 . --with-workflow --yes';
const onBranch = (flow) => git(flow.at.origin, 'log', '--reverse', '--format=%H', 'trunk..setup/outerkit').split('\n');
const prText = (flow) => flow.seen.filter((s) => s.input.kind === 'setupPr').at(-1).input.result;
const scripts = '{"scripts":{"lint":"x","test":"x","build":"x"}}\n';
const builds = (dir, note) => {
  put(join(dir, 'package.json'), scripts);
  put(join(dir, 'note.txt'), `${note}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', `build ${note}`);
};
const built = (summary) => ({ done: true, summary, tests: [], installs: [], questions: [] });
const oneFinding = () => {
  let reviews = 0;
  return () => ({ findings: ++reviews === 1 ? [{ where: 'a', problem: 'p', example: 'e', fix: 'f' }] : [], summary: 's', questions: [] });
};

test('the question after the last try of the setup builder offers the other providers, and the chosen one builds', async () => {
  const flow = start({
    replies: {
      setupBuilder: (input, dir) => {
        if (flow.world.opened.at(-1) !== 'cursor') return { done: false, summary: 'stuck', tests: [], installs: [], questions: [] };
        builds(dir, 1);
        return built('s');
      },
    },
    answer: (name, options) => {
      if (name.startsWith('consent')) return 'Yes';
      return name.startsWith('stuck-') ? (options.choices.find((c) => c.value.startsWith('Continue on gpt-6.3-astra'))?.value ?? 'Stop') : undefined;
    },
  });
  await flow.run();
  const [asked] = flow.world.asked.filter((q) => q.name.startsWith('stuck-'));
  assert.deepEqual(asked.choices.map((c) => c.value), ['Try again', 'Continue on gpt-6.3-astra (cursor), same level', 'Stop']);
  assert.match(asked.choices[1].description, /Same company as the reviewer/);
  assert.match(asked.data.body, /for this pull request only/);
});

test('the workflow commits what the commands wrote before the builder starts', async () => {
  let first = null;
  const flow = start({
    replies: {
      setupBuilder: (input, dir) => {
        first = git(dir, 'rev-parse', 'HEAD');
        assert.equal(git(dir, 'status', '--porcelain'), '', 'the builder starts on committed files');
        assert.equal(git(flow.at.origin, 'rev-parse', 'setup/outerkit'), first, 'the first commit is pushed');
        builds(dir, 1);
        return built('s');
      },
    },
  });
  await flow.run();
  assert.equal(onBranch(flow)[0], first);
  assert.equal(git(flow.at.origin, 'show', `${first}:package.json`), '{"name":"app","scripts":{"lint":"true","build":"true"}}');
  assert.deepEqual(git(flow.at.origin, 'diff', '--name-only', 'trunk', first).split('\n'), ['.gitignore', 'app/page.tsx', 'package-lock.json', 'package.json']);
});

test('the checks file is written although the starter has its own, and every file left out is in the pull request text', async () => {
  let turn = 0;
  const flow = start({
    files: { 'README.md': 'mine\n', '.gitignore': 'dist\nnode_modules\n' },
    replies: {
      setupPlan: () => ({ ...planned, commands: [WORKFLOW] }),
      setupBuilder: (input, dir) => {
        builds(dir, ++turn);
        return built(`turn ${turn} left out thing ${turn}`);
      },
      setupReview: oneFinding(),
    },
  });
  await flow.run();
  assert.match(branchFile(flow, '.github/workflows/ci.yml'), /contents: read/);
  assert.ok(!branchFiles(flow).includes('local.settings'), 'what the starter ignores is not committed');
  for (const part of [/thing 1/, /thing 2/, /README\.md/, /\.gitignore/, /\.github\/workflows\/ci\.yml/, /local\.settings/]) assert.match(prText(flow), part);
});

test('a failing command runs once, and its output goes to the planner for commands that are approved again', async () => {
  const broken = 'npx --yes create-next-app@16.5.0 . --yes';
  const flow = start({ replies: { setupPlan: (input) => (input.findings ? planned : { ...planned, commands: [broken] }) } });
  await flow.run();
  assert.deepEqual(flow.ran().map((c) => c.args[1]), ['create-next-app@16.5.0', 'create-next-app@16.5.3']);
  assert.match(flow.seen.filter((s) => s.input.kind === 'setupPlan').at(-1).input.findings, /the starter broke on purpose/);
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('approve-')).length, 2);

  const stays = start({ replies: { setupPlan: () => ({ ...planned, commands: [broken] }) }, answer: (name) => (name.startsWith('approve-') && stays.ran().length === 1 ? 'Stop' : undefined) });
  await assert.rejects(stays.run, (error) => error instanceof Stop);
  assert.equal(stays.ran().length, 1);
});

test('the approval names who publishes each starter and package on npm, with the link', async () => {
  const flow = start({ replies: { setupPlan: () => ({ ...planned, commands: [COMMAND, 'npm install --save-dev vitest@3.2.4'] }) }, answer: (name) => (name.startsWith('approve-') ? 'Stop' : undefined) });
  await assert.rejects(flow.run, (error) => error instanceof Stop);
  const { body } = flow.world.asked.find((q) => q.name.startsWith('approve-')).data;
  for (const [name, version] of [['create-next-app', '16.5.3'], ['vitest', '3.2.4']]) {
    const line = body.split('\n').find((each) => each.includes(`https://www.npmjs.com/package/${name}/v/${version}`));
    assert.match(line, /release-bot.*ann, bob/, name);
  }
  assert.doesNotMatch(body, /example\.invalid/);

  const unknown = start({ replies: { setupPlan: () => ({ ...planned, commands: ['npx --yes create-next-app@0.0.0 .'] }) }, answer: (name) => (name.startsWith('failed-') ? 'Stop' : undefined) });
  await stopped(unknown, /stop/);
  assert.ok(!unknown.world.asked.some((q) => q.name.startsWith('approve-')));
});

test('the folder of the commands stays through the fixes of red checks and is removed on every way out', async () => {
  const folders = [];
  let looks = 0;
  const seesFolder = (input, dir) => {
    assert.ok(existsSync(join(input.clashes.folder, 'README.md')), 'the folder named in the brief exists');
    folders.push(input.clashes.folder);
    builds(dir, folders.length);
    return built('s');
  };
  const flow = start({ replies: { setupBuilder: seesFolder }, checks: () => ({ state: 'open', checks: ++looks === 1 ? 'failing' : 'passing' }) });
  await flow.run();
  assert.equal(folders.length, 2);
  assert.ok(!existsSync(dirname(folders.at(-1))));

  const given = start({
    replies: { setupBuilder: (input) => (folders.push(input.clashes.folder), { done: false, summary: 'no', tests: [], installs: [], questions: [] }) },
    answer: (name) => (name.startsWith('stuck-') ? 'Stop' : undefined),
  });
  given.world.onStop = () => assert.ok(!existsSync(dirname(folders.at(-1))), 'the folder is gone before the run stops');
  await assert.rejects(given.run, (error) => error instanceof Stop);
  assert.ok(!existsSync(dirname(folders.at(-1))), 'a stopped run leaves no folder');

  const fails = start({ replies: { setupBuilder: seesFolder }, gh: { runs: 'error' } });
  await assert.rejects(fails.run, (error) => !(error instanceof Stop) && /gh is down/.test(error.message));
  assert.ok(!existsSync(dirname(folders.at(-1))), 'a failed run leaves no folder');
});

test('two runs on one checkout keep their commands apart', async () => {
  const at = repo({ 'README.md': 'mine\n' });
  const base = git(at.root, 'rev-parse', 'origin/trunk');
  const owners = ['a', 'b'].map((name) => mkdtempSync(join(tmpdir(), `setup-owner-${name}-`)));
  const mark = (name) => [`npx --yes create-next-app@16.5.3 . --mark=from-${name} --yes`];
  const [a, b] = await Promise.all(['a', 'b'].map((name, n) => runApproved(mark(name), 'npm', 'o/r', owners[n], at.root, base)));
  assert.notEqual(dirname(a.folder), dirname(b.folder));
  for (const [run, own, other] of [[a, 'from-a', 'from-b'], [b, 'from-b', 'from-a']]) {
    assert.ok(run.files.includes(own) && !run.files.includes(other), run.files.join());
    assert.ok(git(at.root, 'ls-tree', '--name-only', run.head).split('\n').includes(own));
    assert.ok(existsSync(join(run.folder, own)));
  }
  assert.equal(git(at.root, 'worktree', 'list').split('\n').length, 1, 'the worktree of the commit is removed');
  assert.equal(git(at.root, 'status', '--porcelain'), '');

  rmSync(owners[0], { recursive: true });
  const unmarked = mkdtempSync(join(tmpdir(), 'outerkit-setup-unmarked-'));
  const c = await runApproved(mark('c'), 'npm', 'o/r', mkdtempSync(join(tmpdir(), 'setup-owner-c-')), at.root, base);
  assert.ok(!existsSync(dirname(a.folder)), 'the folder of a run whose worktree is gone is removed');
  assert.ok(existsSync(b.folder), 'the folder of a run that is still going stays');
  assert.ok(existsSync(unmarked), 'a folder that names no worktree stays');
  for (const folder of [dirname(b.folder), dirname(c.folder), unmarked]) rmSync(folder, { recursive: true });
});

test('only the top folder of a worktree counts as the worktree', async () => {
  const at = repo({ 'app/a': 'x\n' });
  await requireTop(at.root);
  await assert.rejects(requireTop(join(at.root, 'app')), /not the top folder/);
});

test('a restart in the middle of the commands and the copy starts both again from nothing', async () => {
  const flow = start();
  let scratch = '';
  let tree = '';
  flow.world.lose = (name) => {
    if (!name.startsWith('run-commands')) return false;
    flow.world.lose = null;
    scratch = flow.ran()[0].cwd;
    tree = join(dirname(scratch), '.tree');
    git(flow.at.root, 'worktree', 'add', '-q', '--detach', tree, 'origin/trunk');
    put(join(tree, 'cache/.gitignore'), '*\n');
    put(join(tree, 'cache/half'), 'x\n');
    put(join(tree, 'app/half'), 'x\n');
    put(join(scratch, 'left'), 'x\n');
    return true;
  };
  await assert.rejects(flow.run, (error) => error instanceof Restart);
  flow.world.resume = true;
  flow.world.claimed = new Set();
  await flow.run();
  assert.equal(flow.ran().length, 2);
  assert.equal(flow.ran()[1].cwd, scratch, 'the same folder, emptied');
  assert.deepEqual(flow.ran()[1].found, []);
  assert.ok(!branchFiles(flow).some((file) => file.endsWith('half')));
  assert.ok(!existsSync(tree) && !existsSync(scratch));
  assert.equal(onBranch(flow).length, 4);
});

const remoteSetup = (flow) => git(flow.at.origin, 'for-each-ref', 'refs/heads/setup');
const everPushed = (flow) => git(flow.at.origin, 'log', '--all', '--format=', '--name-only').split('\n').filter(Boolean);

test('the first commit is listed and stays local until it is answered', async () => {
  let asked = null;
  const flow = start({
    answer: (name, call) => {
      if (!name.startsWith('first-commit')) return undefined;
      assert.equal(remoteSetup(flow), '', 'nothing is pushed yet');
      assert.ok(!flow.seen.some((s) => s.input.kind === 'setupBuilder'), 'the builder has not started');
      assert.equal(flow.world.opened.length, 1, 'only the planner has a thread');
      asked = call;
      return 'Push';
    },
  });
  await flow.run();
  assert.deepEqual(asked.choices.map((c) => c.value), ['Push', 'Leave some out', 'Stop']);
  assert.match(asked.title, /4 files/);
  assert.match(asked.data.body, /\napp\/: 1 file\n[\s\S]*At the root:\n\n```\n\.gitignore\npackage-lock\.json\npackage\.json\n```[\s\S]*app\/page\.tsx/);

  for (const reply of ['Stop', null]) {
    const stops = start({ answer: (name) => (name.startsWith('first-commit') ? reply : undefined) });
    await assert.rejects(stops.run, (error) => error instanceof Stop);
    assert.equal(remoteSetup(stops), '');
    assert.ok(!existsSync(dirname(stops.ran()[0].cwd)));
    assert.equal(git(stops.at.root, 'status', '--porcelain'), '');
  }
});

test('what is left out of the first commit is in no pushed commit, also not a later one', async () => {
  const replies = [{ choice: 'Leave some out', reason: 'app, nothing-here' }, { choice: 'Leave some out', reason: 'app/' }, 'Push'];
  let turn = 0;
  const flow = start({
    answer: (name) => (name.startsWith('first-commit') ? replies.shift() : undefined),
    replies: {
      setupBuilder: (input, dir) => {
        assert.deepEqual(input.leftOut, ['app/page.tsx']);
        put(join(dir, 'package.json'), '{"scripts":{"lint":"x","test":"x","build":"x"}}\n');
        if (++turn === 1) {
          assert.ok(!existsSync(join(dir, 'app/page.tsx')), 'the builder starts without the file');
          put(join(dir, 'app/page.tsx'), 'again\n');
        } else {
          assert.match(input.findings, /app\/page\.tsx/);
          git(dir, 'reset', '-q', '--hard', 'HEAD~1');
          put(join(dir, 'package.json'), '{"scripts":{"lint":"x","test":"x","build":"x"}}\n');
        }
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', `turn ${turn}`);
        return { done: true, summary: 's', tests: [], installs: [], questions: [] };
      },
    },
  });
  await flow.run();
  assert.equal(turn, 2);
  const [first, unknown, last, ...more] = asks(flow, 'first-commit');
  assert.deepEqual(more, []);
  assert.match(unknown.title, /nothing-here/);
  assert.match(unknown.data.body, /app\/page\.tsx/);
  assert.match(first.title, /4 files/);
  assert.match(last.title, /3 files/);
  assert.doesNotMatch(last.data.body.split('Every file:')[1], /app\/page/);
  assert.ok(!everPushed(flow).includes('app/page.tsx'));
  assert.match(prText(flow), /you left out[\s\S]*app\/page\.tsx/i);
});

test('package.json and the lock file cannot be left out, and the question says why', async () => {
  const replies = [{ choice: 'Leave some out', reason: 'package.json' }, { choice: 'Leave some out', reason: 'app, package-lock.json' }, 'Push'];
  const flow = start({ answer: (name) => (name.startsWith('first-commit') ? replies.shift() : undefined) });
  await flow.run();
  const [, first, second] = asks(flow, 'first-commit');
  assert.match(first.title, /package\.json cannot be left out[\s\S]*could not finish/);
  assert.match(second.title, /package-lock\.json cannot be left out/);
  assert.match(second.title, /4 files/);
  assert.ok(everPushed(flow).includes('app/page.tsx'), 'nothing of a refused answer is left out');
});

test('what is being left out is shown and can be taken back', async () => {
  const replies = [
    { choice: 'Leave some out', reason: 'app\n.gitignore' },
    { choice: 'Take some back', reason: 'nope' },
    { choice: 'Take some back', reason: 'app/' },
    'Push',
  ];
  const flow = start({ answer: (name) => (name.startsWith('first-commit') ? replies.shift() : undefined) });
  await flow.run();
  const [first, left, unknown, back] = asks(flow, 'first-commit');
  assert.ok(!first.choices.some((c) => c.value === 'Take some back'));
  assert.match(left.data.body, /Being left out:\n\n```\napp\/page\.tsx\n\.gitignore\n```/);
  assert.match(unknown.title, /nope/);
  assert.match(back.data.body, /Being left out:\n\n```\n\.gitignore\n```/);
  assert.match(back.title, /3 files/);
  assert.ok(everPushed(flow).includes('app/page.tsx'));
  assert.ok(!everPushed(flow).includes('.gitignore'));
});

test('names with a leading space, quotes or other letters are read as they are', async () => {
  const at = repo({ '.gitignore': 'repo-*\n' });
  const owner = mkdtempSync(join(tmpdir(), 'setup-owner-odd-'));
  const run = await runApproved(['npx --yes create-next-app@16.5.3 . --odd --yes'], 'npm', 'o/r', owner, at.root, git(at.root, 'rev-parse', 'origin/trunk'));
  assert.ok(run.files.includes(' lead.txt') && run.files.includes('\u00fc "q".txt'), JSON.stringify(run.files));
  assert.ok(!run.files.includes('\u00fc.settings'), 'what the starter ignores is not committed');
  assert.ok(run.left.includes('\u00fc.settings'), JSON.stringify(run.left));
  assert.ok(run.left.includes('repo-\u00fc.txt') && !run.files.includes('repo-\u00fc.txt'), JSON.stringify(run.left));
  rmSync(dirname(run.folder), { recursive: true });
});

test('a left-out file is noticed under any name and through a merge', async () => {
  const names = [' lead.txt', '\u00fc "q".txt', 'tab\there.txt', 'plain.txt'];
  for (const name of names) {
    for (const merged of [false, true]) {
      const { root } = repo({ 'package.json': '{"scripts":{}}\n' });
      const base = git(root, 'rev-parse', 'HEAD');
      if (merged) {
        git(root, 'checkout', '-qb', 'side');
        put(join(root, 'other'), 'x\n');
        git(root, 'add', '-A');
        git(root, 'commit', '-qm', 'side');
        git(root, 'checkout', '-q', 'trunk');
        git(root, 'merge', '-q', '--no-ff', '--no-commit', 'side');
      }
      put(join(root, name), 'x\n');
      git(root, 'add', '-A');
      git(root, 'commit', '-qm', 'back');
      const wrong = await buildProblem(root, base, [], 'npm', base, [name]);
      assert.match(String(wrong), /left out/, `${JSON.stringify(name)} merged=${merged}`);
    }
  }
});

test('a restart after any step with files left out asks and pushes the same', async () => {
  const { asked, files } = await same(() => {
    const replies = [{ choice: 'Leave some out', reason: 'app/page.tsx' }, 'Push'];
    const answered = new Map();
    return { answer: (name) => (name.startsWith('first-commit') ? (answered.has(name) || answered.set(name, replies.shift()), answered.get(name)) : undefined) };
  });
  assert.equal(asked.filter((name) => name.startsWith('first-commit')).length, 2);
  assert.ok(!files.includes('app/page.tsx'));
});

test('a new project says that setup creates JavaScript and TypeScript only, and another language ends the run cleanly', async () => {
  const flow = start({ replies: { setupPlan: () => ({ ...planned, done: false, commands: [], otherLanguage: 'PHP with Laravel' }) } });
  const result = await flow.run();
  assert.match(asks(flow, 'kind')[0].choices.find((c) => c.value === 'New project').description, /JavaScript or TypeScript/);
  for (const part of [/PHP with Laravel/, /create the project yourself/i, /commit/, /"Existing project"/]) assert.match(result.next, part);
  assert.equal(result.pullRequest, '');
  assert.deepEqual(flow.ran(), []);
  assert.equal(remoteSetup(flow), '');
  assert.deepEqual(asks(flow, 'approve'), []);
});

test('an existing project without package.json gets no checks file and is told so', async () => {
  const flow = start({ files: { 'composer.json': '{}\n' }, answer: (name) => (name.startsWith('kind-') ? 'Existing project' : undefined) });
  await flow.run();
  assert.match(asks(flow, 'no-checks')[0].title, /no package\.json/);
  assert.deepEqual(branchFiles(flow), ['.outerkit/tracker.json', 'composer.json']);
});

test('a monorepo goes through with its apps, root scripts and no installed packages', async () => {
  const flow = start({ replies: { setupPlan: () => ({ ...planned, commands: ['npx --yes create-turbo@2.5.0 . --yes'] }) } });
  await flow.run();
  const files = branchFiles(flow);
  assert.ok(files.includes('apps/web/package.json') && files.includes('apps/api/package.json'));
  assert.ok(!files.some((file) => file.includes('node_modules')));
  assert.match(asks(flow, 'first-commit')[0].data.body, /\napps\/: 2 files\n/);
  assert.match(branchFile(flow, '.github/workflows/ci.yml'), /npm run build/);
});

test('a restart after any step of an existing project changes nothing', async () => {
  const files = { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n' };
  const { asked, commands } = await same(() => ({ files }));
  assert.equal(commands, 0);
  assert.ok(asked.some((name) => name.startsWith('checks-file')));
});

test('nothing is written through a folder that is a symbolic link', async () => {
  const existing = { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n' };
  for (const [link, files] of [['app', undefined], ['.github', existing]]) {
    const outside = mkdtempSync(join(tmpdir(), 'setup-outside-'));
    const flow = start({ files, links: { [link]: outside } });
    await assert.rejects(flow.run, (error) => error instanceof Stop && error.message.includes('symbolic link') && error.message.includes(link));
    assert.deepEqual(readdirSync(outside), []);
    assert.ok(!flow.seen.some((s) => s.input.kind === 'setupBuilder' || s.input.kind === 'setupPr'));
  }
});

const release = { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n', '.github/workflows/release.yml': 'mine\n' };
const asks = (flow, name) => flow.world.asked.filter((q) => q.name.replace(/-\d+$/, '') === name);
const handlerTurns = (flow) => flow.seen.filter((s) => s.input.kind === 'setupPr');

test('when no check runs on the setup pull request the checks file is offered then, and its checks are read', async () => {
  for (const runs of ['none', 'skipped']) {
    const flow = start({ files: release, gh: { runs } });
    const result = await flow.run();
    const [asked, ...more] = asks(flow, 'checks-file');
    assert.deepEqual(more, []);
    assert.match(asked.title, /no check ran on the setup pull request within 10 minutes/);
    assert.match(asked.title, /release\.yml/);
    assert.match(branchFile(flow, '.github/workflows/ci.yml'), /npm run test/);
    assert.equal(branchFile(flow, '.github/workflows/release.yml'), 'mine');
    assert.match(result.checks, /green/);
    assert.match(result.next, /require the check "checks" only after/);
    assert.equal(handlerTurns(flow).length, 2, 'the text of the pull request is brought up to date');
    assert.match(handlerTurns(flow).at(-1).input.result, /ci\.yml/);
  }

  const without = start({ files: release, gh: { runs: 'none' }, answer: (name) => (name.startsWith('checks-file') ? 'Go on without checks' : undefined) });
  await without.run();
  assert.ok(!branchFiles(without).includes('.github/workflows/ci.yml'));

  const app = start({ files: { 'README.md': 'mine\n', '.github/workflows/release.yml': 'mine\n' }, gh: { runs: 'none' } });
  await app.run();
  assert.match(branchFile(app, '.github/workflows/ci.yml'), /npm run build/);
});

test('a restart after any step keeps the late offer of the checks file the same', async () => {
  const { asked } = await same(() => ({ files: release, gh: { runs: 'none' } }));
  assert.ok(asked.some((name) => name.startsWith('checks-file')));
});

test('a new pnpm project gets the version that ran the commands, in a commit of the workflow', async () => {
  const pnpm = { ...planned, packageManager: 'pnpm', commands: ['npx --yes create-next-app@16.5.3 . --use-pnpm --yes'] };
  let pinned = '';
  const flow = start({
    replies: {
      setupPlan: () => pnpm,
      setupBuilder: (input, dir) => {
        const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
        pinned = manifest.packageManager;
        put(join(dir, 'package.json'), JSON.stringify({ ...manifest, scripts: { lint: 'x', test: 'x', build: 'x' } }));
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', 'test');
        return { done: true, summary: 's', tests: [], installs: [], questions: [] };
      },
    },
  });
  await flow.run();
  assert.equal(pinned, 'pnpm@10.34.9');
  const [first, second] = git(flow.at.origin, 'rev-list', '--reverse', 'trunk..setup/outerkit').split('\n');
  assert.doesNotMatch(git(flow.at.origin, 'show', `${first}:package.json`), /packageManager/);
  assert.match(git(flow.at.origin, 'show', `${second}:package.json`), /pnpm@10\.34\.9/);
  assert.doesNotMatch(branchFile(flow, '.github/workflows/ci.yml'), /version: "/);
});

test('an existing pnpm project that names no version is asked for it, and its files stay', async () => {
  const files = { 'package.json': '{"scripts":{"test":"x"}}\n', 'pnpm-lock.yaml': 'x\n' };
  const local = start({ files });
  await local.run();
  assert.match(branchFile(local, '.github/workflows/ci.yml'), /version: "10\.34\.9"/);
  assert.equal(branchFile(local, 'package.json'), '{"scripts":{"test":"x"}}');

  let tries = 0;
  const typed = start({ files, answer: (name) => (name.startsWith('pnpm-version') ? { choice: 'Another version', reason: ++tries === 1 ? 'latest; x' : '9.15.0' } : undefined) });
  await typed.run();
  assert.equal(tries, 2);
  assert.match(branchFile(typed, '.github/workflows/ci.yml'), /version: "9\.15\.0"/);

  const stops = start({ files, answer: (name) => (name.startsWith('pnpm-version') ? 'Stop' : undefined) });
  await stopped(stops, /stop/);
});

const cutShort = "the agent's turn was cut short: failed";
const onAnother = (name, call) => {
  if (name.startsWith('consent-')) return 'Yes';
  if (name.startsWith('limit-')) return call.choices.find((c) => c.value.startsWith('Continue on')).value;
  return undefined;
};
const once = (kind) => {
  let done = false;
  return (name, input) => {
    if (done || input.kind !== kind) return null;
    done = true;
    return cutShort;
  };
};
const turnsOf = (flow, kind) => flow.seen.filter((s) => s.input.kind === kind);

test('a builder that is cut short can go on at another provider with the commits it has', async () => {
  const flow = start({ answer: onAnother, fails: once('setupBuilder') });
  const result = await flow.run();
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('limit-')).length, 1);
  const [first, second] = turnsOf(flow, 'setupBuilder');
  assert.notEqual(first.dir, second.dir);
  assert.notEqual(flow.world.opened.at(-1), undefined);
  assert.equal(git(flow.at.origin, 'log', '--format=%s', 'setup/outerkit').split('\n').filter((line) => line === 'Add the test').length, 2);
  assert.equal(result.limits.length, 1);
});

test('unfinished work that holds a left-out file is not handed to another agent, and is pushed nowhere', async () => {
  let cut = false;
  let left = false;
  const flow = start({
    answer: (name, call) => {
      if (left || !name.startsWith('first-commit')) return onAnother(name, call);
      left = true;
      return { choice: 'Leave some out', reason: 'app/page.tsx' };
    },
    replies: {
      setupBuilder: (input, dir) => {
        if (!cut) put(join(dir, 'app/page.tsx'), 'secret of mine\n');
        put(join(dir, 'package.json'), '{"name":"app","scripts":{"lint":"true","test":"true","build":"true"}}\n');
        put(join(dir, 'app/page.test.tsx'), 'test\n');
        git(dir, 'add', '-A');
        git(dir, 'commit', '-qm', cut ? 'Add the test' : 'Half done');
        return { done: true, summary: 'ready', tests: [], installs: [], questions: [] };
      },
    },
    fails: (name, input) => {
      if (cut || input.kind !== 'setupBuilder') return null;
      cut = true;
      return cutShort;
    },
  });
  const result = await flow.run();
  assert.equal(git(flow.at.origin, 'log', '--all', '--format=%H', '--', 'app/page.tsx'), '');
  assert.match(result.notes.join('\n'), /not handed over[\s\S]*app\/page\.tsx/);
});

test('a planner that is cut short before the approval pushes nothing', async () => {
  let refs = null;
  const flow = start({
    fails: once('setupPlan'),
    answer: (name, call) => {
      if (name.startsWith('approve-')) refs = git(flow.at.origin, 'for-each-ref', '--format=%(refname)');
      return onAnother(name, call);
    },
  });
  await flow.run();
  assert.equal(flow.world.asked.filter((q) => q.name.startsWith('limit-')).length, 1);
  assert.equal(refs, 'refs/heads/trunk');
});

test('a red, running or skipped check is never reported as green', async () => {
  const files = { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n', '.github/workflows/ci.yml': 'mine\n' };
  const good = ['checks', 'SUCCESS', 'pass'];
  for (const [other, said] of [
    [['lint', 'FAILURE', 'fail'], /checks still fail: lint/],
    [['slow', 'IN_PROGRESS', 'pending'], /still running/],
    [['release', 'SKIPPED', 'skipping'], /skipped: release/],
  ]) {
    const flow = start({ files, gh: { checks: [good, other] } });
    const result = await flow.run();
    assert.match(result.checks, said);
    assert.doesNotMatch(result.checks, /green/);
  }
  const green = await start({ files, gh: { checks: [good] } }).run();
  assert.equal(green.checks, 'checks are green');
});

const withLine = (followed) => () => ({ findings: [], summary: 's', questions: [], resultLine: 'Reviewed: 0 open', followed });

test('the line the project asks a reviewer for goes into the setup pull request, only when its instructions were followed', async () => {
  const flow = start({ replies: { setupReview: withLine(['CLAUDE.md']) } });
  await flow.run();
  const [handler] = handlerTurns(flow);
  assert.equal(handler.input.line.text, 'Reviewed: 0 open');
  assert.deepEqual(handler.input.line.followed, ['CLAUDE.md']);
  assert.match(handler.input.line.by, /from anthropic/);

  const none = start({ replies: { setupReview: withLine([]) } });
  const result = await none.run();
  assert.equal(handlerTurns(none)[0].input.line, null);
  assert.match(result.notes.join('\n'), /review line is not written/);
});

test('code that changes after the review is reviewed again, and the text says what the new review found', async () => {
  let looks = 0;
  let reviews = 0;
  const flow = start({
    checks: () => ({ state: 'open', checks: ++looks === 1 ? 'failing' : 'passing' }),
    replies: { setupReview: () => ({ findings: ++reviews === 2 ? [{ where: 'a', problem: 'late one', example: 'e', fix: 'f' }] : [], summary: `review ${reviews}`, questions: [], resultLine: `line ${reviews}`, followed: ['CLAUDE.md'] }) },
  });
  const result = await flow.run();
  const [first, second, third, ...more] = turnsOf(flow, 'setupReview');
  assert.deepEqual(more, []);
  assert.equal(first.input.reviewedBefore, undefined);
  assert.match(second.input.reviewedBefore, /^[0-9a-f]{40}$/);
  assert.notEqual(third.input.reviewedBefore, second.input.reviewedBefore);
  assert.match(turnsOf(flow, 'setupBuilder').at(-1).input.findings, /late one/);
  const last = handlerTurns(flow).at(-1).input;
  assert.match(last.result, /review 3/);
  assert.equal(last.line.text, 'line 3');
  assert.equal(result.openFindings, '');
});

test('after two rounds of fixes a later finding is named in the pull request and fixed no further', async () => {
  let looks = 0;
  const flow = start({
    checks: () => ({ state: 'open', checks: ++looks === 1 ? 'failing' : 'passing' }),
    replies: { setupReview: () => ({ findings: [{ where: 'a', problem: 'stays', example: 'e', fix: 'f' }], summary: 's', questions: [] }) },
  });
  const result = await flow.run();
  assert.equal(turnsOf(flow, 'setupBuilder').length, 5);
  assert.match(result.openFindings, /stays/);
  assert.match(handlerTurns(flow).at(-1).input.result, /stays/);
});

test('a restart after any step with a cut short turn and a late review takes the same turns', async () => {
  await same(() => {
    let looks = 0;
    let reviews = 0;
    return {
      answer: onAnother,
      fails: once('setupBuilder'),
      checks: () => ({ state: 'open', checks: ++looks === 1 ? 'failing' : 'passing' }),
      replies: { setupReview: () => ({ findings: ++reviews === 1 ? [{ where: 'a', problem: 'p', example: 'e', fix: 'f' }] : [], summary: 's', questions: [] }) },
    };
  });
});

test('setup is version 3, so a run of an earlier version never reaches this code', () => {
  assert.deepEqual([defined.name, defined.version], ['outerkit-setup', 3]);
});

const trackerAnswers = (tool, texts, checks = []) => (name) => {
  if (name.startsWith('tracker-choice')) return tool;
  if (/^tracker-(tool|space|container)-/.test(name)) return { choice: 'Type it', reason: texts.shift() };
  if (name.startsWith('tracker-check-')) return checks.shift();
  return undefined;
};
const bodyOf = (flow, name) => asks(flow, name)[0].data.body;

test('the Linear questions say what to type and where to find it, and the two answers are shown back', async () => {
  const flow = start({ answer: trackerAnswers('Linear', ['Web', 'none', 'Web Platform', 'Website'], ['Type them again']) });
  await flow.run();
  assert.match(bodyOf(flow, 'tracker-space'), /full name[\s\S]*sidebar[\s\S]*"none"[\s\S]*every Linear project belongs to a team[\s\S]*stops the feature run/);
  assert.match(bodyOf(flow, 'tracker-container'), /exact name[\s\S]*Projects page[\s\S]*create it[\s\S]*stops the feature run/);
  const cards = asks(flow, 'tracker-check');
  assert.equal(cards.length, 2);
  assert.match(cards[0].data.body, /Linear[\s\S]*Web[\s\S]*none/);
  assert.match(cards[1].data.body, /Web Platform[\s\S]*Website/);
  assert.deepEqual(JSON.parse(branchFile(flow, '.outerkit/tracker.json')), { tracker: 'Linear', space: 'Web Platform', container: 'Website' });
});

test('the questions for another tool ask for the space and the project or board', async () => {
  const flow = start({ answer: trackerAnswers('Another tool', ['Jira', 'Eng', 'Board']) });
  await flow.run();
  assert.match(bodyOf(flow, 'tracker-space'), /workspace or space[\s\S]*stops the feature run/);
  assert.match(bodyOf(flow, 'tracker-container'), /project or board[\s\S]*has to exist[\s\S]*stops the feature run/);
  assert.match(bodyOf(flow, 'tracker-check'), /Jira[\s\S]*Eng[\s\S]*Board/);
});

test('the closing hint names the checks seen on the pull request when the setup added no checks file', async () => {
  const files = { 'package.json': '{"scripts":{"test":"x"}}\n', 'package-lock.json': '{}\n', '.github/workflows/test.yml': 'mine\n' };
  const flow = start({ files, gh: { checks: [['build', 'SUCCESS', 'pass'], ['lint', 'SUCCESS', 'pass']] } });
  const { next } = await flow.run();
  assert.match(next, /require the checks seen on this pull request: "build", "lint"/);
  assert.doesNotMatch(next, /"checks"/);
});

test('the closing hint leaves the choice to the person when no check is known', async () => {
  const flow = start({ files: { 'composer.json': '{}\n' }, answer: (name) => (name.startsWith('kind-') ? 'Existing project' : undefined), gh: { runs: 'none' } });
  const { next } = await flow.run();
  assert.match(next, /choose the project's own checks/);
  assert.doesNotMatch(next, /"checks"/);
});
