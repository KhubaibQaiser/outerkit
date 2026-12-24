import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WORK_NAME } from './outerkit-flow/plan-folder.ts';
import { handoverBranch, mockupFolder, namer, planFolder, prBranch, slugOf, today, workBranch, workName } from './outerkit-flow/names.ts';

test('a slug is made of lower case words of the request, cut at a word', () => {
  assert.equal(slugOf('Add CSV export, please!'), 'add-csv-export-please');
  assert.equal(slugOf('Añadir exportación'), 'anadir-exportacion');
  assert.equal(slugOf('one two three four five six seven eight nine ten eleven'), 'one-two-three-four-five-six-seven-eight');
  assert.equal(slugOf('  --  '), 'work');
  assert.equal(slugOf('x'.repeat(90)), 'x'.repeat(40));
});

test('the name of a work is its date and slug, numbered when the slug is taken', () => {
  assert.equal(workName('2026-12-24', 'export', []), '2026-12-24-export');
  assert.equal(workName('2026-12-24', 'export', ['export', 'export-2']), '2026-12-24-export-3');
  assert.match(workName('2026-12-24', slugOf('ünïcode ✓ request'), []), WORK_NAME);
});

test('the date is the local calendar day', () => {
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('branches and folders are built from the name of the work', () => {
  const work = '2026-12-24-export';
  assert.equal(workBranch(work), 'work/export');
  assert.equal(prBranch(work, 'api'), 'feature/2026-12-24-export-api');
  assert.equal(handoverBranch('feature/x', 2), 'feature/x--handover-2');
  assert.equal(planFolder(work), 'docs/plans/2026-12-24-export');
  assert.equal(mockupFolder(work), 'docs/plans/2026-12-24-export/mockups');
});

test('names of one base are numbered and each base counts alone', () => {
  const next = namer();
  assert.deepEqual([next('a'), next('a'), next('b'), next('a')], ['a-1', 'a-2', 'b-1', 'a-3']);
});
