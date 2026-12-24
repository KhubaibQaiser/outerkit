import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextAttempt } from './outerkit-flow/retry.ts';

const twoLevels = { builder: {}, builderUp: {} };
const oneLevel = { builder: {} };
const failed = { outcome: 'failed' };
const limit = { outcome: 'limit' };

const next = (history, roles = twoLevels, start = 'builder') => nextAttempt(history, roles, start);

test('an empty history gives the builder', () => {
  assert.equal(next([]), 'builder');
});

test('one failed try gives the builder again', () => {
  assert.equal(next([failed]), 'builder');
});

test('two failed tries give builderUp', () => {
  assert.equal(next([failed, failed]), 'builderUp');
});

test('a failed try at builderUp gives ask', () => {
  assert.equal(next([failed, failed, failed]), 'ask');
  assert.equal(next([failed, failed, failed, failed]), 'ask');
});

test('without a builderUp role, two failed tries give ask', () => {
  assert.equal(next([], oneLevel), 'builder');
  assert.equal(next([failed], oneLevel), 'builder');
  assert.equal(next([failed, failed], oneLevel), 'ask');
});

test('a chunk marked builderUp gets two tries there, then ask', () => {
  assert.equal(next([], twoLevels, 'builderUp'), 'builderUp');
  assert.equal(next([failed], twoLevels, 'builderUp'), 'builderUp');
  assert.equal(next([failed, failed], twoLevels, 'builderUp'), 'ask');
});

test('a chunk marked builderUp without a builderUp role runs at builder: two tries, then ask', () => {
  assert.equal(next([], oneLevel, 'builderUp'), 'builder');
  assert.equal(next([failed], oneLevel, 'builderUp'), 'builder');
  assert.equal(next([failed, failed], oneLevel, 'builderUp'), 'ask');
});

test('a limit as the latest entry gives limit', () => {
  assert.equal(next([limit]), 'limit');
  assert.equal(next([failed, limit]), 'limit');
  assert.equal(next([failed, failed, failed, limit]), 'limit');
});

test('a limit between two failed tries does not change the count', () => {
  assert.equal(next([failed, limit, failed]), 'builderUp');
});

test('a history that starts with a limit counts only the failed tries', () => {
  assert.equal(next([limit, failed]), 'builder');
});

test('several limits in a row are not counted', () => {
  assert.equal(next([failed, limit, limit, limit]), 'limit');
  assert.equal(next([limit, limit, failed, limit, limit, failed]), 'builderUp');
});

test('an unknown outcome throws, also when a limit follows it', () => {
  assert.throws(() => next([{ outcome: 'passed' }]), /unknown outcome: passed/);
  assert.throws(() => next([{}]), /unknown outcome: undefined/);
  assert.throws(() => next([{ outcome: 'passed' }, limit]), /unknown outcome: passed/);
});

test('an unknown builder line throws', () => {
  assert.throws(() => next([], twoLevels, 'planner'), /unknown builder line: planner/);
  assert.throws(() => next([], twoLevels, null), /unknown builder line: null/);
});

test('roles without a builder throw', () => {
  assert.throws(() => next([], { roles: twoLevels }), /no builder role/);
});
