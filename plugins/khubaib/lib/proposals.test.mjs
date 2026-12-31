import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as later } from 'node:timers/promises';

import { GUARDRAILS } from './guardrail-registry.mjs';
import { SERVER_LIST_NOTICE } from './pool.mjs';
import { gatherPool, proposeAll } from './proposals.mjs';

const pool = {
  skills: [{ id: 'kit:lint', source: 'plugin' }, { id: 'linear', source: 'personal' }],
  plugins: [{ id: 'kit@market', source: 'plugin' }],
  mcp: [{ id: 'linear', source: 'configured' }],
};
const registry = { guardrails: GUARDRAILS, lintRules: ['no-use-effect'] };
const profile = { topics: { frontend: { status: 'confirmed' }, data: { status: 'not-decided' } } };

const line = (kind, id, more = {}) => ({ kind, id, state: 'on', reason: 'The front end is React', cites: [{ topic: 'frontend' }], ...more });
const run = (...lists) => proposeAll({ profile, pool, registry, sources: lists.map((list) => () => list) });

const SIX = [
  line('skill', 'linear'),
  line('skill', 'kit:lint'),
  line('plugin', 'kit@market'),
  line('mcp', 'linear'),
  line('guardrail', 'lint-edit', { state: 'off' }),
  line('lint', 'no-use-effect'),
];

test('six valid proposals all come back, ordered by kind and id, whatever the order of the sources', () => {
  const expected = [SIX[4], SIX[5], SIX[3], SIX[2], SIX[1], SIX[0]];
  assert.deepEqual(run(SIX.slice(0, 3), SIX.slice(3)), { proposals: expected, rejected: [] });
  assert.deepEqual(run(SIX.slice(3).reverse(), SIX.slice(0, 3).reverse()), { proposals: expected, rejected: [] });
});

test('every source gets the profile and the pool', () => {
  const seen = [];
  proposeAll({ profile, pool, registry, sources: [(given) => seen.push(given) && [], (given) => seen.push(given) && []] });
  assert.deepEqual(seen, [{ profile, pool }, { profile, pool }]);
});

for (const [name, proposal, problem] of [
  ['cites a topic that is not confirmed', line('skill', 'linear', { cites: [{ topic: 'data' }] }), /"data".*not confirmed/],
  ['cites a topic that does not exist', line('skill', 'linear', { cites: [{ topic: 'colour' }] }), /"colour"/],
  ['cites nothing', line('skill', 'linear', { cites: [] }), /cites/],
  ['has a reason of two lines', line('skill', 'linear', { reason: 'one\ntwo' }), /reason/],
  ['has a reason over 160 characters', line('skill', 'linear', { reason: 'a'.repeat(161) }), /reason/],
  ['has no reason', line('skill', 'linear', { reason: ' ' }), /reason/],
  ['names a skill outside the pool', line('skill', 'absent'), /pool/],
  ['names a plugin outside the pool', line('plugin', 'linear'), /pool/],
  ['names a server outside the pool', line('mcp', 'kit@market'), /pool/],
  ['names a guardrail outside the registry', line('guardrail', 'linear'), /registry/],
  ['names a lint rule outside the list', line('lint', 'lint-edit'), /lint/],
  ['switches a held guardrail off', line('guardrail', 'safety-guard', { state: 'off' }), /held/],
  ['has an unknown kind', line('tool', 'linear'), /kind/],
  ['has an unknown state', line('skill', 'linear', { state: 'maybe' }), /state/],
  ['is not an object', null, /object/],
]) {
  test(`a proposal that ${name} is rejected with its problem`, () => {
    const { proposals, rejected } = run([proposal]);
    assert.deepEqual(proposals, []);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].proposal, proposal);
    assert.match(rejected[0].problem, problem);
  });
}

test('the same kind and id twice keeps the first and rejects the second', () => {
  const second = line('skill', 'linear', { state: 'off' });
  const { proposals, rejected } = run([line('skill', 'linear')], [second]);
  assert.deepEqual(proposals, [line('skill', 'linear')]);
  assert.deepEqual(rejected, [{ proposal: second, problem: 'proposed twice' }]);
});

test('a source that does not return a list throws', () => {
  assert.throws(() => run(undefined), /list/);
});

function listing(answer) {
  const events = [];
  const deps = {
    loadInventory: () => ({ skills: [] }),
    queryRows: () => [],
    spawn: () => {
      events.push('command run');
      return { status: 0, stdout: 'No MCP servers configured.' };
    },
  };
  const ask = async (notice) => {
    events.push(notice);
    await later();
    events.push('answered');
    return answer;
  };
  return { events, run: () => gatherPool({ env: { HOME: '/nowhere' }, repoRoot: '/nowhere', ask, deps }) };
}

test('the notice is shown and answered before the server list command runs', async () => {
  const made = listing(true);
  await made.run();
  assert.deepEqual(made.events, [SERVER_LIST_NOTICE, 'answered', 'command run']);
});

test('after a no the command never runs', async () => {
  const made = listing(false);
  assert.deepEqual((await made.run()).mcp, []);
  assert.deepEqual(made.events, [SERVER_LIST_NOTICE, 'answered']);
});

test('an answer that is not yes or no runs nothing', async () => {
  const made = listing(undefined);
  await assert.rejects(made.run(), /listServers/);
  assert.deepEqual(made.events, [SERVER_LIST_NOTICE, 'answered']);
});
