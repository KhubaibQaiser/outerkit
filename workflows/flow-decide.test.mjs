import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  MAX_ROUNDS, afterReview, checksLine, checksNow, checksState, consentQuestion, githubBlob, groupingProblem, insideFolder, mayMerge, otherVendors, providerChoices, providerFailed, resultText, section, withoutConsent,
} from './outerkit-flow/decide.ts';
import { readRoles } from './outerkit-flow/roles.ts';

const roles = () => readRoles(readFileSync(new URL('./outerkit-flow/roles.json', import.meta.url), 'utf8'));
const pr = (slug, ...steps) => ({ slug, title: slug, steps });

test('a grouping holds every chunk in exactly one place', () => {
  const names = ['01-a', '02-b', '03-c'];
  assert.equal(groupingProblem([pr('x', ['01-a', '02-b'], ['03-c'])], names), null);
  assert.match(groupingProblem([pr('x', ['01-a', '02-b'])], names), /03-c.*no pull request/);
  assert.match(groupingProblem([pr('x', ['01-a'], ['01-a', '02-b', '03-c'])], names), /01-a.*more than once/);
  assert.match(groupingProblem([pr('x', ['01-a', '02-b', '03-c', '09-z'])], names), /09-z.*not a chunk/);
});

test('a grouping needs pull requests with their own slug and no empty step', () => {
  assert.match(groupingProblem([], ['01-a']), /no pull request/);
  assert.match(groupingProblem([pr('x', ['01-a']), pr('x', ['02-b'])], ['01-a', '02-b']), /slug x/);
  assert.match(groupingProblem([pr('A b', ['01-a'])], ['01-a']), /slug/);
  assert.match(groupingProblem([pr('x', [], ['01-a'])], ['01-a']), /empty/);
  assert.match(groupingProblem([pr('x')], ['01-a']), /empty/);
});

test('findings are fixed for at most two rounds and then stay open', () => {
  assert.equal(MAX_ROUNDS, 2);
  assert.equal(afterReview(0, 0), 'clean');
  assert.equal(afterReview(0, 3), 'fix');
  assert.equal(afterReview(1, 1), 'fix');
  assert.equal(afterReview(2, 1), 'open');
  assert.equal(afterReview(2, 0), 'clean');
});

test('a turn that was cut short or could not start is a failure of the provider, an agent that answered badly is not', () => {
  for (const reason of [
    "the agent's turn was cut short: failed: You've hit your 5-hour limit",
    "the agent's turn was cut short: failed: API Error: 529 overloaded",
    'the agent could not be started: not signed in',
    'the agent could not be started: model not available',
  ]) assert.equal(providerFailed(reason), true, reason);
  assert.equal(providerFailed("the agent's turn was stopped: it was not done after 3m"), false);
  assert.equal(providerFailed('the agent did not return a result: its turn ended with none accepted'), false);
  assert.equal(providerFailed("the agent's result did not fit: x"), false);
});

test('another provider is offered with its model of the same level first', () => {
  const shipped = roles();
  const of = (role, authors) => providerChoices(shipped, role, true, authors).map((p) => `${p.model} ${p.level}`);
  assert.deepEqual(of(shipped.roles.designer), ['gpt-6.3-astra frontier']);
  assert.deepEqual(of(shipped.roles.builder), ['gpt-6.3-astra mid']);
  assert.deepEqual(of(shipped.roles.tracker), ['gpt-6.3-astra mid']);
  const three = roles();
  three.roles.tracker = { instance: 'third', model: 'small', vendor: 'google', level: 'low' };
  three.roles.prHandler = { instance: 'fourth', model: 'other', vendor: 'xai', level: 'frontier' };
  assert.deepEqual(providerChoices(three, three.roles.designer, true).map((p) => p.instance), ['cursor', 'fourth', 'third']);
  assert.deepEqual(providerChoices(three, three.roles.codeReviewer, true, ['anthropic']).map((p) => p.instance), ['fourth', 'third', 'claudeAgent']);
});

test('checks that never settle are failing and a repository without checks passes', () => {
  assert.equal(checksState({ state: 'open', checks: 'passing' }), 'passing');
  assert.equal(checksState({ state: 'open', checks: 'none' }), 'missing');
  assert.equal(checksState({ state: 'open', checks: 'failing' }), 'failing');
  assert.equal(checksState({ state: 'open', checks: 'pending' }), 'pending');
  assert.equal(checksState(null), 'pending');
  assert.equal(checksState({ state: 'merged', checks: 'passing' }), 'closed');
  assert.equal(checksState({ state: 'closed', checks: 'failing' }), 'closed');
});

test('consent is asked about each other vendor and names every company that gets the code', () => {
  assert.deepEqual(otherVendors(roles()), [{ instance: 'cursor', vendor: 'openai', roles: ['codeReviewer', 'uiReviewer'] }]);
  const title = consentQuestion(otherVendors(roles()), 'o/r');
  for (const part of [/o\/r/, /Anysphere/, /Grok Build, formerly Cursor/, /OpenAI/, /"cursor"/]) assert.match(title, part);
  assert.doesNotMatch(title, /SpaceX/);
  const same = roles();
  for (const role of Object.values(same.roles)) Object.assign(role, { vendor: 'anthropic', instance: 'claudeAgent' });
  assert.deepEqual(otherVendors(same), []);
});

test('another provider is one the code may go to, never the one that stopped', () => {
  const shipped = roles();
  assert.deepEqual(providerChoices(shipped, shipped.roles.builder, true).map((p) => p.instance), ['cursor']);
  assert.deepEqual(providerChoices(shipped, shipped.roles.builder, false), []);
  assert.deepEqual(providerChoices(shipped, shipped.roles.codeReviewer, false).map((p) => p.instance), ['claudeAgent']);
});

test('the result of a pull request states what is still open and whether it was cross reviewed', () => {
  const open = [{ where: 'a.ts:1', problem: 'P', example: 'E', fix: 'F' }];
  const text = resultText({ summary: 'S', open, checks: 'failing', crossReviewed: false });
  for (const part of [/S/, /a\.ts:1: P/, /E/, /checks still fail/i, /not cross-reviewed/i]) assert.match(text, part);
  assert.match(text, /The pull request is not cross-reviewed\.$/);
  const clean = resultText({ summary: 'S', open: [], checks: 'passing', crossReviewed: true });
  assert.doesNotMatch(clean, /open finding|still fail|not cross-reviewed/i);
});

test('a section of a markdown file is read by its heading', () => {
  const text = '# Plan\n\n## Scope\nA\n\n## Pull requests\nTwo, because.\n- one\n\n## Next\nB';
  assert.equal(section(text, 'Pull requests'), 'Two, because.\n- one');
  assert.equal(section(text, 'Missing'), '');
});

test('a path an agent returned stays inside the folder', () => {
  const folder = 'docs/plans/w/mockups';
  assert.equal(insideFolder('a.html', folder), `${folder}/a.html`);
  assert.equal(insideFolder(`${folder}/a.html`, folder), `${folder}/a.html`);
  for (const bad of ['../x.html', '/etc/passwd', `${folder}/../../x`, '', folder]) {
    assert.equal(insideFolder(bad, folder), null);
  }
});

test('a link to a file on GitHub is built from the address of the remote', () => {
  const url = 'https://github.com/o/r/blob/abc/docs/a%20b.png?raw=true';
  assert.equal(githubBlob('git@github.com:o/r.git', 'abc', 'docs/a b.png'), url);
  assert.equal(githubBlob('https://github.com/o/r', 'abc', 'docs/a b.png'), url);
  assert.equal(githubBlob('/tmp/bare.git', 'abc', 'a.png'), null);
});

test('a clean result still says something', () => {
  assert.notEqual(resultText({ summary: '', open: [], checks: 'passing', crossReviewed: true }), '');
});

test('only passing checks are called green, and the others say what happened', () => {
  assert.equal(checksLine('passing'), 'checks are green');
  assert.match(checksLine('failing'), /still fail/);
  assert.match(checksLine('missing'), /no checks ran .*10 minutes/);
  assert.match(checksLine('conflicting'), /conflicts with its base/);
  assert.equal(checksLine('failing', ['gate', 'lint']), 'checks still fail: gate, lint');
  assert.equal(checksState({ state: 'open', checks: 'passing', mergeability: 'conflicting' }), 'conflicting');
  assert.match(checksLine('pending'), /still running/);
  for (const checks of ['failing', 'missing', 'pending', 'conflicting']) {
    assert.ok(resultText({ summary: 'S', open: [], checks, crossReviewed: true }).includes(checksLine(checks)), checks);
  }
});

test('an absolute path counts only when it lies inside the folder of that worktree', () => {
  assert.equal(insideFolder('/w/docs/m/a.html', 'docs/m', '/w'), 'docs/m/a.html');
  assert.equal(insideFolder('/other/docs/m/a.html', 'docs/m', '/w'), null);
  assert.equal(insideFolder('/w/secret', 'docs/m', '/w'), null);
});

test('a pull request without a title is refused with the grouping', () => {
  assert.match(groupingProblem([{ slug: 'one', title: '  ', steps: [['01-a']] }], ['01-a']), /one.*title/);
});

test('the same vendor at another company needs consent too', () => {
  const moved = roles();
  Object.assign(moved.roles.codeReviewer, { vendor: 'anthropic' });
  Object.assign(moved.roles.uiReviewer, { vendor: 'anthropic' });
  assert.deepEqual(otherVendors(moved), [{ instance: 'cursor', vendor: 'anthropic', roles: ['codeReviewer', 'uiReviewer'] }]);
  assert.deepEqual(providerChoices(moved, moved.roles.builder, false), []);
  assert.deepEqual(providerChoices(moved, moved.roles.builder, true).map((p) => p.instance), ['cursor']);
});

test('with consent a limit offers every company the question names', () => {
  const extra = roles();
  extra.roles.designer = { instance: 'third', model: 'm', vendor: 'google', level: 'mid' };
  assert.deepEqual(providerChoices(extra, extra.roles.builder, true).map((p) => p.instance), otherVendors(extra).map((c) => c.instance));
});

test('the question names the receiver of every role, and says what works there', () => {
  const extra = roles();
  extra.roles.designer = { instance: 'third', model: 'm', vendor: 'google', level: 'mid' };
  assert.deepEqual(otherVendors(extra).map(({ instance }) => instance), ['cursor', 'third']);
  const title = consentQuestion(otherVendors(extra), 'o/r');
  assert.match(title, /OpenAI, whose model reviews/);
  assert.match(title, /Google, whose model works as the designer/);
});

test('without consent a role elsewhere takes a role of Claude Code, and reviewers are left to the review plan', () => {
  const moved = roles();
  moved.roles.builder = { instance: 'cursor', model: 'gpt', vendor: 'openai', level: 'mid' };
  const { roles: kept } = withoutConsent(moved).file;
  assert.deepEqual(kept.builder, moved.roles.builderUp);
  assert.notEqual(kept.builder, kept.builderUp);
  assert.deepEqual(kept.codeReviewer, moved.roles.codeReviewer);
  for (const role of Object.values(moved.roles)) role.instance = 'cursor';
  assert.deepEqual(withoutConsent(moved).missing.slice(0, 2), ['planner', 'taskCreator']);
});

test('the checks are passing only when every check of the pushed head has finished and passed', () => {
  const run = (name, more = {}) => ({ name, running: false, failed: false, skipped: false, ...more });
  const seen = (latest, more = {}) => ({ open: true, conflicting: false, commit: 'a', pushed: 'a', latest, ...more });
  assert.equal(checksNow(seen([run('x')])).checks, 'passing');
  assert.equal(checksNow(seen([])).checks, 'missing');
  assert.equal(checksNow(seen([run('x')], { pushed: 'b' })).checks, 'missing');
  assert.equal(checksNow(seen([run('x')], { conflicting: true })).checks, 'conflicting');
  assert.equal(checksNow(seen([run('x')], { open: false })).checks, 'closed');
  assert.deepEqual(checksNow(seen([run('x', { failed: true }), run('y', { running: true }), run('z', { skipped: true })])), { checks: 'failing', failing: ['x'], skipped: ['z'] });
  assert.deepEqual(checksNow(seen([run('y', { running: true })])), { checks: 'pending', failing: ['y'], skipped: [] });
  assert.deepEqual(checksNow(seen([run('x'), run('z', { skipped: true })])), { checks: 'skipped', failing: [], skipped: ['z'] });
  assert.equal(checksLine('skipped', [], ['z']), 'every check that ran passed; skipped: z');
  assert.equal(checksNow(seen([run('z', { skipped: true })])).checks, 'unrun');
  assert.equal(checksLine('unrun', [], ['z']), 'no check ran; skipped: z');
  assert.equal(checksLine('failing', ['x'], ['z']), 'checks still fail: x; skipped: z');
});

test('the run merges only in yolo, and only with green checks', () => {
  const checks = ['passing', 'failing', 'missing', 'pending', 'conflicting', 'closed', 'skipped', 'unrun', 'uncounted'];
  for (const mode of ['critical', 'standard', 'poc']) {
    assert.deepEqual(checks.filter((state) => mayMerge(mode, state)), [], mode);
  }
  assert.deepEqual(checks.filter((state) => mayMerge('yolo', state)), ['passing']);
  for (const mode of ['', 'YOLO', 'toString']) assert.throws(() => mayMerge(mode, 'passing'), /unknown mode/u, mode);
});
