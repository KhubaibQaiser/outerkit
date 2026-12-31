import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TOPICS } from './interview.mjs';
import { affectedProposals, diffProfile } from './profile-diff.mjs';

function profile(changes = {}) {
  const topics = Object.fromEntries(
    TOPICS.map(({ key }) => [key, { status: 'confirmed', answer: key === 'scope' ? { shortTerm: 'a', longTerm: 'b' } : 'a', sources: [], confirmedAt: '2026-01-02T03:04:05Z' }]),
  );
  return { version: 1, channel: 'app', topics: { ...topics, ...Object.fromEntries(Object.entries(changes).map(([key, change]) => [key, { ...topics[key], ...change }])) } };
}

const open = { status: 'not-decided', answer: '' };
const proposal = (id, ...topics) => ({ kind: 'skill', id, state: 'on', reason: 'r', cites: topics.map((topic) => ({ topic })) });

test('an unchanged profile returns nothing, also when only dates and sources moved', () => {
  const moved = { backend: { confirmedAt: '2026-02-02T03:04:05Z', sources: [{ commit: 'abcdef1' }] } };
  assert.deepEqual(diffProfile(profile({ data: open }), profile({ data: open, ...moved })), { changed: [], reopened: [] });
  assert.deepEqual(affectedProposals([proposal('a', 'backend')], []), []);
});

test('a changed answer or status is changed, in the order of the topics', () => {
  const next = profile({ testing: { answer: 'z' }, scope: { answer: { shortTerm: 'a', longTerm: 'c' } }, data: open });
  assert.deepEqual(diffProfile(profile(), next).changed, ['scope', 'data', 'testing']);
});

test('a not-decided topic is reopened when another topic changes', () => {
  assert.deepEqual(diffProfile(profile({ data: open }), profile({ data: open, backend: { answer: 'z' } })), { changed: ['backend'], reopened: ['data'] });
});

test('spaces and empty lines are not a change', () => {
  const before = profile({ backend: { answer: 'one\ntwo' }, scope: { answer: { shortTerm: 'a\nb', longTerm: 'b' } } });
  const after = profile({ backend: { answer: ' one \n\ntwo ' }, scope: { answer: { shortTerm: 'a\n b\n', longTerm: 'b ' } } });
  assert.deepEqual(diffProfile(before, after), { changed: [], reopened: [] });
});

test('a new order of lines, or a line under another heading, is a change', () => {
  const before = profile({ backend: { answer: 'one\ntwo' }, conventions: { answer: 'Always:\ntabs\nNever:' }, scope: { answer: { shortTerm: 'a\nb', longTerm: 'b' } } });
  const after = profile({ backend: { answer: 'two\none' }, conventions: { answer: 'Always:\nNever:\ntabs' }, scope: { answer: { shortTerm: 'b\na', longTerm: 'b' } } });
  assert.deepEqual(diffProfile(before, after).changed, ['scope', 'backend', 'conventions']);
});

test('a topic decided in this change is changed, not reopened', () => {
  assert.deepEqual(diffProfile(profile({ data: open, testing: open }), profile({ testing: open })), { changed: ['data'], reopened: ['testing'] });
});

test('a change to a topic returns every proposal that cites it and no other', () => {
  const proposals = [proposal('one', 'backend'), proposal('two', 'frontend'), proposal('three', 'data', 'backend')];
  assert.deepEqual(affectedProposals(proposals, ['backend']), [proposals[0], proposals[2]]);
});

test('a declined line comes back saying so', () => {
  const proposals = [proposal('one', 'backend'), proposal('two', 'backend')];
  const declined = [{ kind: 'skill', id: 'two' }, { kind: 'mcp', id: 'one' }];
  assert.deepEqual(affectedProposals(proposals, ['backend'], declined), [proposals[0], { ...proposals[1], note: 'you declined this earlier' }]);
});

test('a profile without a topic throws', () => {
  const broken = profile();
  delete broken.topics.data;
  assert.throws(() => diffProfile(broken, profile()), /data/);
});
