import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRACKER_FILE, WITHOUT, issuesOf, keysOf, readSetting, settingFile, trackerAsk, trackerFailed, typedSetting } from './outerkit-flow/tracker.ts';

const linear = { tracker: 'Linear', space: 'Team', container: 'Project' };

test('the choice of tracker is read back from the file it was written to, none included', () => {
  assert.equal(TRACKER_FILE, '.outerkit/tracker.json');
  assert.deepEqual(readSetting(settingFile(linear)), linear);
  assert.equal(readSetting(settingFile(null)), null);
});

test('a tracker file that does not parse stops with its name', () => {
  for (const bad of ['{', '[]', 'null', '{}', '{"tracker":"Linear"}', '{"tracker":"Linear","space":"","container":"p"}', '{"tracker":"Linear","space":"s","container":"p","token":"x"}']) {
    assert.throws(() => readSetting(bad), /\.outerkit\/tracker\.json/, bad);
  }
});

test('the question offers none, Linear and another tool, the last two with typed names', () => {
  const asked = trackerAsk('o/r', '');
  assert.deepEqual(asked.choices.map((c) => [c.value, c.requireReason === true]), [['None', false], ['Linear', true], ['Another tool', true]]);
  assert.match(asked.title, /o\/r/);
});

test('the typed names make the setting, and anything else is asked again', () => {
  assert.equal(typedSetting({ choice: 'None' }), null);
  assert.deepEqual(typedSetting({ choice: 'Linear', reason: ' Team / Project ' }), linear);
  assert.deepEqual(typedSetting({ choice: 'Another tool', reason: 'Jira / APP / Board' }), { tracker: 'Jira', space: 'APP', container: 'Board' });
  for (const reason of ['Team', 'a / b / c', ' / b']) assert.equal(typedSetting({ choice: 'Linear', reason }), undefined, reason);
  assert.equal(typedSetting({ choice: 'Another tool', reason: 'a / b' }), undefined);
});

test('a failing tracker offers another try or to go on without it, never to stop', () => {
  assert.deepEqual(trackerFailed('x').choices.map((c) => c.value), ['Try again', WITHOUT]);
  assert.equal(WITHOUT, 'Go on without the tracker');
});

test('the keys of the chunks are read by their id', () => {
  const read = [{ id: 'w/overview', key: 'A-1' }, { id: 'w/01', key: 'A-2' }, { id: 'w/02', key: '' }];
  assert.deepEqual(keysOf('w', ['01-a', '02-b', '03-c'], read), { '01-a': 'A-2' });
});

test('a pull request is given one key per chunk, or none at all', () => {
  const keys = { '01-a': 'A-1', '02-b': 'A-2' };
  assert.deepEqual(issuesOf(keys, ['02-b', '01-a']), ['A-2', 'A-1']);
  assert.equal(issuesOf(keys, ['01-a', '03-c']), undefined);
  assert.equal(issuesOf({}, ['01-a']), undefined);
  assert.equal(issuesOf({ '01-a': 'see the board' }, ['01-a']), undefined);
});
