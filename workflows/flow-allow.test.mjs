import '../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { allowanceProblem } from '../gate/allowance.mjs';

const effect = (run) => ({ run, *[Symbol.iterator]() { return yield this; } });
async function drive(generator) {
  let input;
  for (;;) {
    const { value, done } = generator.next(input);
    if (done) return value;
    input = await value.run();
  }
}
class Stop extends Error {}
const schema = new Proxy(function () {}, { get: () => schema, apply: () => schema });
let body;
let reply;
let asked;
globalThis.Schema = schema;
globalThis.Schedule = schema;
globalThis.Option = { isNone: (o) => !o.some };
globalThis.Effect = {
  fn: (generator) => (...args) => effect(() => drive(generator(...args))),
  tryPromise: ({ try: work, catch: wrap }) => effect(() => work().catch((error) => { throw new Error(wrap(error)); })),
};
globalThis.T3 = {
  workflow: (name, options, run) => { body = run; },
  step: (name, options, inner) => inner,
  ask: (name, options) => effect(async () => {
    asked.push(options);
    return reply === null ? { some: false } : { some: true, value: reply };
  }),
  title: () => effect(async () => {}),
  stop: (reason) => effect(async () => { throw new Stop(reason); }),
};
await import('./outerkit-allow.ts');
const { allowTarget, leaveRecord, rerunFailedGate } = await import('./outerkit-flow/machine.ts');

const head = 'a'.repeat(40);
const url = 'https://github.com/owner/name/pull/8';
const bin = mkdtempSync(join(tmpdir(), 'allow-bin-'));
const calls = join(bin, 'calls');
const view = join(bin, 'view.json');
const log = join(bin, 'log.txt');
const listed = join(bin, 'checks.json');
const broken = join(bin, 'broken');
const line = (job, text) => `${job}\tCheck it\t2026-01-02T03:04:05.000Z ${text}`;
const refused = ['no-record-no-allowance: the PR has no stage record', 'control-path-touched: "gate/check.mjs" is part of the gate'];
writeFileSync(log, [line('merge / outerkit-gate', '##[group]Run node gate.mjs'), ...refused.map((text) => line('merge / outerkit-gate', text)), line('lint', 'no-unused-vars: other job'), line('merge / outerkit-gate', '##[error]Process completed with exit code 1.')].join('\n'));
writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[1] === 'checks') {
  if (existsSync(${JSON.stringify(broken)})) { process.stderr.write('HTTP 502: Bad Gateway'); process.exit(1); }
  if (!JSON.parse(readFileSync(${JSON.stringify(view)}, 'utf8')).statusCheckRollup.length) { process.stderr.write("no checks reported on the 'x' branch"); process.exit(1); }
  process.stdout.write(readFileSync(${JSON.stringify(listed)}, 'utf8'));
}
else if (args[1] === 'view') process.stdout.write(readFileSync(args[0] === 'run' ? ${JSON.stringify(log)} : ${JSON.stringify(view)}, 'utf8'));
else appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + '\\n');
`);
chmodSync(join(bin, 'gh'), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;

const app = { choice: 'Allow', answeredBy: 'T3 Code Desktop', answeredAt: '2026-01-02T03:04:05.000Z' };
const gate = { name: 'merge / outerkit-gate', event: 'pull_request_target', bucket: 'fail', link: 'https://github.com/owner/name/actions/runs/5/job/77' };

async function start(answer, { request = url, state = 'OPEN', checks = [gate] } = {}) {
  reply = answer;
  asked = [];
  writeFileSync(calls, '');
  writeFileSync(view, JSON.stringify({ number: 8, url, title: 'fix: a typo', headRefOid: head, state, statusCheckRollup: checks }));
  writeFileSync(listed, JSON.stringify(checks));
  const result = await body({ request }, { id: 'run-1' }).run();
  return { result, made: readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) };
}

test('an answer in the app leaves an allowance for that commit and runs the check again', async () => {
  const { made } = await start(app);
  assert.equal(asked.length, 1);
  assert.match(asked[0].title, /#8 .*aaaaaaa/u);
  assert.equal(asked[0].data.body.split('\n').filter((each) => each.startsWith('    ')).join('\n'), refused.map((text) => `    ${text}`).join('\n'));
  const [comment, rerun] = made;
  assert.deepEqual(comment.slice(0, 4), ['pr', 'comment', url, '--body']);
  const [marker, record] = comment[4].split('\n');
  assert.equal(marker, '<!-- outerkit-allowance -->');
  assert.equal(allowanceProblem(record, { number: 8, head }), null);
  assert.deepEqual(rerun, ['run', 'rerun', '5', '--failed', '--repo', 'owner/name']);
});

test('nothing but Allow in the app leaves an allowance', async () => {
  for (const [label, answer, options] of [
    ['no answer in time', null],
    ['refused', { ...app, choice: "Don't allow" }],
    ['an answer by command', { ...app, answeredBy: 't3 workflow signal' }],
    ['a closed pull request', app, { state: 'MERGED' }],
    ['not a pull request URL', app, { request: '8' }],
    ['no failed merge check to show', app, { checks: [{ ...gate, bucket: 'pass' }] }],
    ['a failed check of that name from another event', app, { checks: [{ ...gate, event: 'pull_request' }] }],
  ]) {
    await assert.rejects(start(answer, options), Stop, label);
    assert.ok(!existsSync(calls) || readFileSync(calls, 'utf8') === '', label);
  }
});

test('a record comment is left once, and only a failed merge check runs again', async () => {
  const made = () => readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)[1]);
  const seen = (extra) => writeFileSync(view, JSON.stringify({ number: 8, url, title: 't', headRefOid: head, state: 'OPEN', comments: [], statusCheckRollup: [], ...extra }));
  writeFileSync(calls, '');
  seen({ comments: [{ body: '<!-- outerkit-record -->\n{}', viewerDidAuthor: false }] });
  await leaveRecord(url, { v: 1 });
  seen({ comments: [{ body: '<!-- outerkit-record -->\n{"v":1,"pr":8}', viewerDidAuthor: true }] });
  await leaveRecord(url, { v: 1 });
  assert.deepEqual(made(), ['comment']);
  seen({ statusCheckRollup: [{}] });
  writeFileSync(listed, JSON.stringify([{ ...gate, bucket: 'pass' }]));
  await rerunFailedGate(url);
  writeFileSync(listed, JSON.stringify([gate]));
  await rerunFailedGate(url);
  assert.deepEqual(made(), ['comment', 'rerun']);
});

test('an approval record already on the pull request is kept only when it says the same', async () => {
  const record = { v: 1, run: 'new' };
  const left = async (comments) => {
    writeFileSync(calls, '');
    writeFileSync(view, JSON.stringify({ number: 8, comments }));
    await leaveRecord(url, record);
    return readFileSync(calls, 'utf8');
  };
  const own = (value) => ({ viewerDidAuthor: true, body: `<!-- outerkit-record -->\r\n${JSON.stringify(value)}` });
  assert.match(await left([]), /outerkit-record/u);
  assert.equal(await left([own({ ...record, pr: 8 })]), '');
  await assert.rejects(left([own({ v: 1, run: 'old', pr: 8 })]), /differs/u);
});

test('a pull request with no check yet has nothing to run again, and a gh error stops', async () => {
  const seen = (statusCheckRollup) => writeFileSync(view, JSON.stringify({ number: 8, url, title: 't', headRefOid: head, state: 'OPEN', statusCheckRollup }));
  seen([]);
  assert.equal((await allowTarget(url)).failedRun, null);
  seen([{}]);
  writeFileSync(listed, JSON.stringify([gate]));
  assert.equal((await allowTarget(url)).failedRun, '5');
  writeFileSync(broken, '');
  try {
    await assert.rejects(allowTarget(url), /502/u);
  } finally {
    rmSync(broken);
  }
});
