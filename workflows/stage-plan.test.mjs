import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import modes from './outerkit-flow/modes.json' with { type: 'json' };
import { stagePlan } from './outerkit-flow/stage-plan.ts';

const common = { tasks: true };
const TABLE = {
  critical: { ...common, align: 'full', plan: 'design-doc', planReviewed: true, prSize: 'task', tests: 'test-first-edges', reviewRounds: 3, reviewers: { ui: true, code: true }, reviewAt: 'each-pr', answerEach: true },
  standard: { ...common, align: 'full', plan: 'plan', planReviewed: true, prSize: 'task', tests: 'test-first', reviewRounds: 2, reviewers: { ui: true, code: true }, reviewAt: 'each-pr', answerEach: true },
  poc: { ...common, align: 'short', plan: 'short', planReviewed: false, prSize: 'slice', tests: 'breakable-logic', reviewRounds: 1, reviewers: { ui: false, code: true }, reviewAt: 'each-pr', answerEach: true },
  yolo: { ...common, align: 'short', plan: 'short', planReviewed: true, prSize: 'slice', tests: 'none', reviewRounds: 1, reviewers: { ui: true, code: true }, reviewAt: 'end', answerEach: false },
};

test('each mode has the stage plan of the ruled tables, and only yolo goes without his answer on each PR', () => {
  for (const [mode, plan] of Object.entries(TABLE)) assert.deepEqual(stagePlan(mode), plan, mode);
});

test('the UI reviewer of a mode agrees with the preset roles table', () => {
  const { modes } = JSON.parse(readFileSync(new URL('./outerkit-flow/config.default.json', import.meta.url), 'utf8'));
  for (const mode of Object.keys(TABLE)) assert.equal(stagePlan(mode).reviewers.ui, modes[mode].roles.uiReviewer.level !== 'none', mode);
});

test('an unknown mode throws', () => {
  for (const bad of ['fast', 'toString', '', undefined]) assert.throws(() => stagePlan(bad), /unknown mode/, String(bad));
});

const damaged = (table, column, value, check) => {
  const row = modes[table].standard;
  const kept = row[column];
  if (value === undefined) delete row[column];
  else row[column] = value;
  try {
    check();
  } finally {
    row[column] = kept;
  }
};

test('a damaged or missing cell is refused, naming the table, mode and column', () => {
  const cells = {
    stages: ['Align', 'Plan', 'Tasks', 'Review', 'His answer'],
    presets: ['plan', 'prSize', 'tests', 'reviews', 'reviewAt'],
  };
  for (const [table, columns] of Object.entries(cells)) {
    for (const column of columns) {
      for (const value of ['x', 0, undefined]) {
        damaged(table, column, value, () =>
          assert.throws(() => stagePlan('standard'), new RegExp(`modes\\.json: ${table}\\.standard\\.${column} `), `${column} ${value}`));
      }
    }
  }
});

const refused = (table, column, value) =>
  damaged(table, column, value, () =>
    assert.throws(() => stagePlan('standard'), new RegExp(`modes\\.json: ${table}\\.standard\\.${column} `), `${column} ${JSON.stringify(value)}`));

test('a stage cell that is not a string is refused', () => {
  refused('stages', 'Align', ['Full']);
  refused('stages', 'His answer', ['None']);
});

test('a missing or null row is refused, naming the table and mode', () => {
  for (const table of ['stages', 'presets']) {
    const kept = modes[table].standard;
    try {
      for (const value of [undefined, null]) {
        if (value === undefined) delete modes[table].standard;
        else modes[table].standard = value;
        assert.throws(() => stagePlan('standard'), new RegExp(`modes\\.json: ${table}\\.standard is missing`), `${table} ${value}`);
      }
    } finally {
      modes[table].standard = kept;
    }
  }
});

test('a cell that only holds the words of another meaning is refused', () => {
  refused('stages', 'His answer', 'Nonetheless each PR');
  refused('stages', 'His answer', 'Each PRs are merged by agents');
  refused('stages', 'Plan', 'Plan; unreviewed');
});
