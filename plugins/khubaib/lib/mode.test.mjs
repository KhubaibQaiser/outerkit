import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { HELD } from './held.mjs';
import {
  ADVICE, KNOBS, MODES, ModeError, PRESETS,
  checkState, checkTable, checkValue, formatMode, overridesText, parseArgs, parseDeadline, prBodyLine, resolveMode, timeLeft,
} from './mode.mjs';
import './test-temp.mjs';

const NOW = new Date('2026-12-23T10:00:00.000Z');
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const data = JSON.parse(read('./modes.json'));

const ROWS = [
  ['decisions', 'ask-each', 'ask-each', 'batch', 'batch'],
  ['plan', 'design-doc', 'plan', 'short', 'short'],
  ['mockup', 'first', 'first', 'build-then-show', 'first'],
  ['prSize', 'task', 'task', 'slice', 'slice'],
  ['tests', 'test-first-edges', 'test-first', 'breakable-logic', 'none'],
  ['reviews', 3, 2, 1, 1],
  ['reviewAt', 'each-pr', 'each-pr', 'each-pr', 'end'],
  ['uiEvidence', 'all', 'main', 'none', 'main-then-end-pass'],
  ['docs', 'per-pr-adr', 'per-pr', 'end', 'end'],
  ['brief', 'full', 'two-sizes', 'short', 'short'],
  ['findings', 'ask-each', 'ask-each', 'slice-end', 'end'],
  ['localChecks', 'full', 'full', 'touched', 'touched'],
  ['effort', 'high', 'medium', 'low', 'high'],
];

const STAGES = [
  ['Align', 'Full', 'Full', 'Short', 'Short'],
  ['Design (mock)', 'Detailed, approved before code', 'Rough, approved before code; detailed on request', 'Rough, approved before code', 'None by default: build, then show'],
  ['Plan', 'Design doc (`design.md`, O-5-3), then plan; reviewed by the other provider', 'Plan; reviewed by the other provider', 'Short plan, with a cut list when a deadline is set; reviewed', 'Short plan; not reviewed'],
  ['Tasks', 'Yes', 'Yes', 'Yes', 'Yes'],
  ['Build', 'One task per PR', 'One task per PR', 'One PR per slice', 'One PR per slice'],
  ['Tests', 'Test first, edge cases included', 'Test first', 'No new tests (O-yolo-tests); existing tests must pass', 'Only logic that can break'],
  ['Review', 'UI and code, up to 3 rounds, each PR', 'UI and code, 2 rounds, each PR', 'UI and code, 1 round, one review over everything at the end of the run (O-yolo-review)', 'Code only, 1 round, each slice PR (O-5-5)'],
  ['His answer', 'Each PR (he reviews and merges it, O-3-2)', 'Each PR', 'None: agents merge into `main` once all checks pass (O-yolo-merge)', 'Each PR'],
];

const column = (rows, index) => Object.fromEntries(rows.map((row) => [row[0], row[index]]));

test('the four modes', () => {
  assert.deepEqual(MODES, ['critical', 'standard', 'poc', 'yolo']);
  assert.deepEqual(Object.keys(PRESETS), MODES);
});

test('each preset equals its column of the knob table', () => {
  MODES.forEach((mode, i) => assert.deepEqual(PRESETS[mode], column(ROWS, i + 1), mode));
  assert.equal(PRESETS.yolo.tests, 'none');
});

test('every preset sets every knob to a legal value', () => {
  for (const mode of MODES) {
    assert.deepEqual(Object.keys(PRESETS[mode]), Object.keys(KNOBS), mode);
    for (const [knob, value] of Object.entries(PRESETS[mode])) assert.equal(checkValue(knob, value), value, `${mode}.${knob}`);
  }
});

test('the stage table equals the P2 table', () => {
  ['critical', 'standard', 'yolo', 'poc'].forEach((mode, i) => assert.deepEqual(data.stages[mode], column(STAGES, i + 1), mode));
  assert.deepEqual(Object.keys(data.stages).sort(), [...MODES].sort());
});

test('agents at once are 3, 3, 4, 4', () => {
  assert.deepEqual(data.agentsAtOnce, { critical: 3, standard: 3, yolo: 4, poc: 4 });
});

test('the workflow copy of modes.json is identical to the plugin copy', () => {
  assert.equal(read('../../../workflows/outerkit-flow/modes.json'), read('./modes.json'));
});

test('neither the resolver nor the table names a vendor or a model', () => {
  const words = [['clau', 'de'], ['son', 'net'], ['op', 'us'], ['hai', 'ku'], ['fab', 'le'], ['anthr', 'opic'], ['open', 'ai'], ['g', 'pt'], ['co', 'dex'], ['gem', 'ini'], ['goo', 'gle'], ['gr', 'ok'], ['cur', 'sor']].map((parts) => parts.join(''));
  for (const file of ['./mode.mjs', './modes.json']) {
    const text = read(file);
    for (const word of words) assert.doesNotMatch(text, new RegExp(`\\b${word}`, 'i'), `${file}: ${word}`);
  }
});

test('an override wins and is marked', () => {
  const state = { mode: 'standard', overrides: { reviews: 3, tests: 'none' } };
  const res = resolveMode(state);
  assert.equal(res.knobs.reviews, 3);
  assert.equal(res.knobs.tests, 'none');
  assert.equal(res.knobs.plan, 'plan');
  assert.equal(PRESETS.standard.reviews, 2);
  const lines = formatMode(state, 'this session', NOW).split('\n');
  assert.match(lines.find((l) => l.includes('reviews ')), /3 .*\(override\)/);
  assert.doesNotMatch(lines.find((l) => l.includes('plan ')), /override/);
});

test('checkValue normalises whole numbers and refuses the rest', () => {
  assert.equal(checkValue('reviews', '2'), 2);
  for (const bad of ['2.5', '0', '6', 'two', 2.5]) assert.throws(() => checkValue('reviews', bad), /whole number from 1 to 5/, String(bad));
  assert.throws(() => checkValue('plan', 'loose'), /use one of design-doc, plan/);
  for (const knob of ['nope', 'builder', 'codeReviewer', 'uiReviewer', 'constructor']) assert.throws(() => checkValue(knob, 'x'), ModeError, knob);
});

test('an unknown mode, knob or value is a ModeError naming the allowed ones', () => {
  const cases = [
    [['sprint'], { mode: 'sprint', overrides: {} }, /critical, standard, poc, yolo/],
    [['constructor'], { mode: 'constructor' }, /critical, standard, poc, yolo/],
    [['poc', '--builder', 'strong'], { mode: 'poc', overrides: { builder: 'strong' } }, /decisions/],
    [['poc', '--tests', 'lots'], { mode: 'poc', overrides: { tests: 'lots' } }, /test-first-edges/],
  ];
  for (const [argv, state, message] of cases) {
    for (const run of [() => parseArgs(argv, NOW), () => checkState(state)]) {
      assert.throws(run, ModeError);
      assert.throws(run, message);
    }
  }
});

test('checkState refuses a state that is not usable', () => {
  for (const bad of [null, [], 'poc', {}, { mode: 'poc', overrides: [] }, { mode: 'poc', overrides: null }]) {
    assert.throws(() => checkState(bad), ModeError, JSON.stringify(bad));
  }
  assert.throws(() => checkState({ mode: 'poc', overrides: { reviews: '2' } }), /write a number, not a string/);
  checkState({ mode: 'poc' });
  checkState({ mode: 'yolo', overrides: { reviews: 2 } });
});

test('parseArgs splits the mode, the knobs and the options', () => {
  assert.deepEqual(parseArgs([], NOW), { mode: null, overrides: {}, deadlineEnd: null, planFile: null, session: null, cwd: null, json: false });
  assert.deepEqual(parseArgs(['yolo', '--reviews=2', '--pr-size', 'task', '--deadline', '48h', '--plan-file', 'plan.md', '--session', 's1', '--cwd', 'dir', '--json'], NOW), {
    mode: 'yolo', overrides: { reviews: 2, prSize: 'task' }, deadlineEnd: '2026-12-25T10:00:00.000Z', planFile: 'plan.md', session: 's1', cwd: 'dir', json: true,
  });
});

test('parseArgs refuses bad input', () => {
  const cases = [
    [['--reviews', '2'], /need a mode/],
    [['poc', 'yolo'], /only one mode/],
    [['poc', '--colour', 'red'], /unknown flag --colour/],
    [['poc', '--write'], /unknown flag --write/],
    [['poc', '--reviews'], /--reviews needs a value/],
    [['poc', '--reviews', '--json'], /--reviews needs a value/],
    [['yolo', '--plan-file='], /--plan-file needs a value/],
    [['poc', '--json=1'], /--json takes no value/],
    [['poc', '--deadline', '48h'], /only with yolo/],
    [['standard', '--plan-file', 'plan.md'], /only with yolo/],
    [['--deadline', '48h'], /only with yolo/],
    [['poc', '--reviews', '2', '--reviews=3'], /--reviews is given twice/],
    [['yolo', '--deadline', '48h', '--deadline', '2d'], /--deadline is given twice/],
    [['yolo', '--plan-file', 'a.md', '--plan-file', 'a.md'], /--plan-file is given twice/],
    [['--session', 'a', '--session=b'], /--session is given twice/],
    [['--cwd', 'a', '--cwd', 'b'], /--cwd is given twice/],
    [['--json', '--json'], /--json is given twice/],
  ];
  for (const [argv, message] of cases) {
    assert.throws(() => parseArgs(argv, NOW), ModeError, argv.join(' '));
    assert.throws(() => parseArgs(argv, NOW), message, argv.join(' '));
  }
});

test('parseDeadline takes a length or an end time with a zone', () => {
  assert.equal(parseDeadline('48h', NOW), '2026-12-25T10:00:00.000Z');
  assert.equal(parseDeadline('90m', NOW), '2026-12-23T11:30:00.000Z');
  assert.equal(parseDeadline('2d', NOW), '2026-12-25T10:00:00.000Z');
  assert.equal(parseDeadline('2026-12-24T09:00+05:00', NOW), '2026-12-24T04:00:00.000Z');
  assert.equal(parseDeadline('2026-12-24T09:00:30Z', NOW), '2026-12-24T09:00:30.000Z');
});

test('parseDeadline refuses what it cannot read and the past', () => {
  for (const bad of ['yesterday', '2026-12-24', '2026-12-24T09:00', '2027-02-30T09:00Z', '2027-13-01T09:00Z', '999999999999d']) {
    assert.throws(() => parseDeadline(bad, NOW), /cannot read/, bad);
  }
  for (const past of ['0h', '2026-12-01T09:00Z']) assert.throws(() => parseDeadline(past, NOW), /not in the future/, past);
});

test('timeLeft counts hours, then minutes, then says passed', () => {
  assert.equal(timeLeft('2026-12-24T17:30:00.000Z', NOW), '31h left');
  assert.equal(timeLeft('2026-12-23T10:40:00.000Z', NOW), '40m left');
  assert.equal(timeLeft('2026-12-23T10:00:00.000Z', NOW), 'deadline passed');
  assert.equal(timeLeft('2026-12-01T00:00:00.000Z', NOW), 'deadline passed');
  assert.throws(() => timeLeft('soon', NOW), ModeError);
});

test('overridesText and prBodyLine', () => {
  assert.equal(overridesText({ mode: 'standard' }), '');
  assert.equal(overridesText({ mode: 'standard', overrides: { prSize: 'slice', reviews: 1 } }), '(pr-size slice, reviews 1)');
  assert.equal(prBodyLine({ mode: 'yolo', overrides: { reviews: 2 } }), 'Delivery mode: yolo (reviews 2)');
  assert.equal(prBodyLine({ mode: 'standard', overrides: {} }), 'Delivery mode: standard');
});

test('formatMode prints every knob, the advice and the held rules', () => {
  const out = formatMode({ mode: 'critical', overrides: {} }, 'this session', NOW);
  const lines = out.split('\n');
  assert.equal(lines[0], 'Delivery mode: critical (this session)');
  assert.ok(lines.includes('Main session: Strongest model, high effort'));
  for (const spec of Object.values(KNOBS)) assert.ok(out.includes(spec.flag) && out.includes(spec.note), spec.flag);
  assert.deepEqual(lines.slice(lines.indexOf('Held in every mode:') + 1), HELD.map(({ text }) => `  - ${text}`));
  assert.doesNotMatch(out, /Deadline|Plan file|override/);
});

test('formatMode shows a deadline and its plan file', () => {
  const out = formatMode({ mode: 'yolo', overrides: {}, deadlineEnd: '2026-12-25T10:00:00.000Z', planFile: 'plan.md' }, 'this session', NOW);
  assert.match(out, /^Deadline: 2026-12-25T10:00:00\.000Z \(48h left\)$/m);
  assert.match(out, /^Plan file: plan\.md$/m);
});

test('the held rules', () => {
  assert.deepEqual(HELD.map(({ text }) => text), [
    'The safety guard, and the secrets rules.',
    'Security findings go to Khubaib privately, never into a public issue.',
    'The quality guards on edit and on commit.',
    'Existing tests pass and CI is green before merge.',
    'Merge needs his word, in every mode except `yolo`.',
    'No claim without a check. What was not checked is stated.',
    'Review findings are shared with him, including the ones not fixed.',
    'A workflow agent returns its questions as data.',
  ]);
});

test('the flags and the values they accept', () => {
  const accepted = Object.fromEntries(Object.values(KNOBS).map((spec) => [spec.flag, spec.values ?? spec.int]));
  assert.deepEqual(accepted, {
    decisions: ['ask-each', 'batch'],
    plan: ['design-doc', 'plan', 'short'],
    mockup: ['first', 'build-then-show'],
    'pr-size': ['task', 'slice'],
    tests: ['test-first-edges', 'test-first', 'breakable-logic', 'none'],
    reviews: [1, 5],
    'review-at': ['each-pr', 'end'],
    'ui-evidence': ['all', 'main', 'none', 'main-then-end-pass'],
    docs: ['per-pr-adr', 'per-pr', 'end'],
    brief: ['full', 'two-sizes', 'short'],
    findings: ['ask-each', 'slice-end', 'end'],
    'local-checks': ['full', 'touched'],
    effort: ['low', 'medium', 'high'],
  });
});

test('the values no mode uses are refused by name, as an option and in saved state', () => {
  const removed = [['plan', 'plan', 'timeboxed'], ['mockup', 'mockup', 'show-at-slice-end'], ['tests', 'tests', 'core-flows'], ['docs', 'docs', 'readme-then-end']];
  for (const [knob, flag, value] of removed) {
    const message = new RegExp(`bad value "${value}" for ${flag}`);
    for (const run of [() => parseArgs(['yolo', `--${flag}`, value], NOW), () => checkState({ mode: 'yolo', overrides: { [knob]: value } })]) {
      assert.throws(run, ModeError, value);
      assert.throws(run, message, value);
    }
  }
});

test('the advice for the main session', () => {
  assert.deepEqual(ADVICE, {
    critical: 'Strongest model, high effort',
    standard: 'Your usual',
    poc: 'A faster model or lower effort',
    yolo: 'Your usual. Raise it for the plan',
  });
});

test('checkState accepts what a saved state holds', () => {
  checkState({ mode: 'yolo', overrides: {}, deadlineEnd: '2026-12-25T10:00:00.000Z', planFile: 'plan.md', setAt: '2026-12-23T10:00:00.000Z' });
  checkState({ mode: 'yolo', deadlineEnd: '2026-12-01T10:00:00.000Z' });
  checkState({ mode: 'poc', deadlineEnd: null, planFile: null });
});

test('checkState refuses a deadline, a plan file or a key it cannot use', () => {
  const cases = [
    [{ mode: 'poc', deadlineEnd: '2026-12-25T10:00:00.000Z' }, /only with yolo/],
    [{ mode: 'standard', planFile: 'plan.md' }, /only with yolo/],
    [{ mode: 'poc', overide: { reviews: 2 } }, /unknown key "overide"/],
    [{ mode: 'yolo', deadlineEnd: 'soon' }, /cannot read the deadline "soon"/],
    [{ mode: 'yolo', deadlineEnd: '2027-02-30T09:00:00.000Z' }, /cannot read the deadline/],
    [{ mode: 'yolo', deadlineEnd: 48 }, /cannot read the deadline 48/],
    [{ mode: 'yolo', deadlineEnd: '' }, /cannot read the deadline ""/],
    [{ mode: 'yolo', planFile: '' }, /"planFile" must be a path/],
    [{ mode: 'yolo', planFile: 7 }, /"planFile" must be a path/],
  ];
  for (const [state, message] of cases) {
    assert.throws(() => checkState(state), ModeError, JSON.stringify(state));
    assert.throws(() => checkState(state), message, JSON.stringify(state));
  }
});

const damaged = (change) => {
  const table = structuredClone(data);
  change(table);
  return table;
};

test('the committed table passes the shape check', () => {
  checkTable(data, 'modes.json');
});

test('a damaged table is an error naming the file, the mode and the flag', () => {
  const cases = [
    [(t) => delete t.presets.poc, /^Error: modes\.json: mode poc is missing$/],
    [(t) => delete t.presets.poc.tests, /^Error: modes\.json: mode poc: flag tests is missing$/],
    [(t) => delete t.presets.yolo.prSize, /^Error: modes\.json: mode yolo: flag pr-size is missing$/],
    [(t) => { t.presets.standard.tests = 'lots'; }, /^Error: modes\.json: mode standard: bad value "lots" for tests/],
    [(t) => { t.presets.critical.reviews = '3'; }, /^Error: modes\.json: mode critical: .*for reviews: write a number/],
    [(t) => { t.presets.poc.builder = 'strong'; }, /^Error: modes\.json: mode poc: unknown knob "builder"/],
    [(t) => { t.presets.sprint = t.presets.yolo; }, /^Error: modes\.json: unknown mode "sprint"/],
    [(t) => { t.tiers = {}; }, /^Error: modes\.json: unknown key "tiers"/],
    [(t) => delete t.presets, /^Error: modes\.json: "presets" must be an object$/],
  ];
  for (const [change, message] of cases) {
    const table = damaged(change);
    assert.throws(() => checkTable(table, 'modes.json'), ModeError, String(change));
    assert.throws(() => checkTable(table, 'modes.json'), message, String(change));
  }
});

test('loading the resolver beside a damaged table fails', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mode-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of ['mode.mjs', 'held.mjs']) copyFileSync(fileURLToPath(new URL(`./${file}`, import.meta.url)), join(dir, file));
  writeFileSync(join(dir, 'modes.json'), JSON.stringify(damaged((table) => delete table.presets.poc.tests)));
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(join(dir, 'mode.mjs')).href)})`], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /modes\.json: mode poc: flag tests is missing/);
});
