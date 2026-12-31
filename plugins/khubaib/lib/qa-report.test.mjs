import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { exitOf, readQaReport, renderQaBlock, scoreOf, validateQaReport } from './qa-report.mjs';
import './test-temp.mjs';

const fixture = (name) => fileURLToPath(new URL(`fixtures/qa/${name}`, import.meta.url));
const load = (name) => JSON.parse(readFileSync(fixture(name), 'utf8'));
const chunk = load('chunk-criteria.json');

function report(change = () => {}) {
  const value = load('report.json');
  change(value);
  return value;
}

function problemsAfter(change) {
  const { ok, problems } = validateQaReport(report(change), chunk);
  assert.equal(ok, false);
  return problems.join('\n');
}

function written(content) {
  const file = join(mkdtempSync(join(tmpdir(), 'qa-')), 'qa.json');
  writeFileSync(file, content);
  return file;
}

test('a valid report has no problems', () => {
  assert.deepEqual(validateQaReport(report(), chunk), { ok: true, problems: [] });
});

test('the score and the confidence are computed from the criteria', () => {
  assert.deepEqual(scoreOf(report()), { passed: 4, total: 5, machineChecked: 3, confidence: 60 });
});

test('the confidence is never rounded up', () => {
  const two = report((r) => { r.criteria = [r.criteria[0], r.criteria[1], r.criteria[4]]; });
  assert.equal(scoreOf(two).confidence, 66);
});

test('a pass needs evidence', () => {
  assert.match(problemsAfter((r) => { r.criteria[3].evidence = null; }), /criteria\[3\]\.evidence/);
});

test('a machine result needs a test or a command, not a screenshot', () => {
  assert.match(problemsAfter((r) => { r.criteria[0].evidence.type = 'screenshot'; }), /criteria\[0\]\.evidence\.type/);
  assert.match(problemsAfter((r) => { Object.assign(r.criteria[0], { result: 'fail', evidence: null }); }), /criteria\[0\]\.evidence/);
});

test('a check that did not run cannot be a pass or a fail', () => {
  for (const result of ['pass', 'fail']) {
    assert.match(problemsAfter((r) => { r.criteria[3].result = result; r.criteria[3].how = 'none'; }), /criteria\[3\]\.how/);
  }
});

test('an unchecked criterion says it was not run and carries no evidence', () => {
  assert.match(problemsAfter((r) => { r.criteria[4].how = 'reading'; }), /criteria\[4\]\.how/);
  assert.match(problemsAfter((r) => { r.criteria[4].evidence = { type: 'test', ref: 'x' }; }), /criteria\[4\]\.evidence/);
});

test('the criteria are exactly the ones of the chunk', () => {
  assert.match(problemsAfter((r) => { r.criteria.splice(1, 1); }), /criteria: "2" of the chunk is missing/);
  assert.match(problemsAfter((r) => { r.criteria.push({ ...r.criteria[0], id: '9' }); }), /criteria\[5\]\.id: is not a criterion/);
  assert.match(problemsAfter((r) => { r.criteria.push(r.criteria[0]); }), /criteria\[5\]\.id: is listed twice/);
  assert.match(problemsAfter((r) => { r.criteria[0].text = 'Something easier'; }), /criteria\[0\]\.text/);
});

test('refuses a chunk with no criteria or a repeated id', () => {
  assert.throws(() => validateQaReport(report(), []), /chunk criteria/);
  assert.throws(() => validateQaReport(report(), [chunk[0], chunk[0]]), /chunk criteria/);
});

test('a number the agent wrote itself is refused', () => {
  assert.match(problemsAfter((r) => { r.score = 100; }), /score: is not a field/);
  assert.match(problemsAfter((r) => { r.criteria[0].confidence = 1; }), /criteria\[0\]\.confidence: is not a field/);
  assert.match(problemsAfter((r) => { r.criteria[0].evidence.output = 'ok'; }), /criteria\[0\]\.evidence\.output: is not a field/);
});

test('names the field of every wrong value', () => {
  const wrong = [
    [(r) => { r.version = 2; }, /version:/],
    [(r) => { r.pr = ''; }, /pr:/],
    [(r) => { r.criteria = []; }, /criteria:/],
    [(r) => { r.criteria[0] = null; }, /criteria\[0\]:/],
    [(r) => { r.criteria[0].id = 1; }, /criteria\[0\]\.id:/],
    [(r) => { r.criteria[0].result = 'passed'; }, /criteria\[0\]\.result:/],
    [(r) => { r.criteria[0].how = 'guess'; }, /criteria\[0\]\.how:/],
    [(r) => { r.criteria[0].evidence.type = 'opinion'; }, /criteria\[0\]\.evidence\.type:/],
    [(r) => { r.criteria[0].evidence.ref = 'line one\nline two'; }, /criteria\[0\]\.evidence\.ref:/],
    [(r) => { r.appRun.command = ''; }, /appRun\.command:/],
    [(r) => { r.appRun.url = 'localhost'; }, /appRun\.url:/],
  ];
  for (const [change, field] of wrong) assert.match(problemsAfter(change), field);
  assert.equal(validateQaReport(null, chunk).ok, false);
});

test('appRun may be left out', () => {
  assert.equal(validateQaReport(report((r) => { delete r.appRun; }), chunk).ok, true);
});

test('the exit passes with unchecked criteria and names them', () => {
  assert.deepEqual(exitOf(report()), { ok: true, needsHim: ['5: The total is readable on a small phone'] });
});

test('a failed criterion keeps the report valid and stops the exit', () => {
  const failed = report((r) => { r.criteria[0].result = 'fail'; });
  assert.equal(validateQaReport(failed, chunk).ok, true);
  assert.equal(exitOf(failed).ok, false);
  assert.equal(scoreOf(failed).passed, 3);
});

test('no score, exit or block comes from an empty list of criteria', () => {
  const empty = report((r) => { r.criteria = []; });
  for (const use of [scoreOf, exitOf, renderQaBlock]) assert.throws(() => use(empty), /criteria: must be a list with at least one/);
});

test('no score, exit or block comes from a malformed report', () => {
  const bad = report((r) => { r.criteria[4].result = 'pass'; });
  for (const use of [scoreOf, exitOf, renderQaBlock]) assert.throws(() => use(bad), /criteria\[4\]/);
});

test('the block shows the score, each criterion with its evidence, and what needs him', () => {
  assert.equal(renderQaBlock(report((r) => { r.criteria[2].result = 'fail'; })), [
    'QA: 3 of 5 criteria passed; 60% checked by a machine run',
    '',
    '- passed (machine run): `1: The total adds every line of the order` (test: `total.test.mjs: adds every line`)',
    '- passed (machine run): `2: An empty order totals zero` (test: `total.test.mjs: empty order`)',
    '- FAILED (machine run): `3: A negative quantity is refused` (command: `npm run check:quantities`)',
    '- passed (by reading): `4: The error names the line that was refused` (screenshot: `docs/plans/2026-12-31-totals/evidence/error.png`)',
    '- NOT CHECKED: `5: The total is readable on a small phone`',
    '',
    'Needs you:',
    '- `5: The total is readable on a small phone`',
  ].join('\n'));
});

test('the block says when nothing needs him', () => {
  assert.match(renderQaBlock(report((r) => { r.criteria.pop(); })), /\n\nNeeds you: nothing$/);
});

test('the block keeps each criterion on one line and a backtick inside its evidence', () => {
  const block = renderQaBlock(report((r) => {
    r.criteria[0].text = 'The total adds up\n  check: npm test';
    r.criteria[0].evidence.ref = 'echo `date`';
  }));
  assert.match(block, /- passed \(machine run\): `1: The total adds up check: npm test` \(test: `` echo `date` ``\)\n/);
});

test('the values of the block are shown as plain text', () => {
  const values = ['Fixes #1 and @octocat', '<!-- note', '**bold** [link](https://example.com)', 'a ` and `` b', '`quoted`'];
  const block = renderQaBlock(report((r) => {
    r.criteria = values.map((value, index) => ({ ...r.criteria[0], id: value, text: value, evidence: { type: 'test', ref: value } }));
    Object.assign(r.criteria[0], { result: 'unchecked', how: 'none', evidence: null });
  }));
  const outside = block.replace(/(`+)(?!`).*?(?<!`)\1(?!`)/g, '');
  for (const raw of ['#1', '@', '<!--', '**', '](', '`']) assert.equal(outside.includes(raw), false, raw);
});

test('reads a valid report file', () => {
  assert.deepEqual(readQaReport(fixture('report.json'), chunk), report());
});

test('a bad report file is refused with its name and the field', () => {
  const file = written(JSON.stringify(report((r) => { r.pr = 7; })));
  assert.throws(() => readQaReport(file, chunk), (error) => error.message.includes(file) && /pr:/.test(error.message));
});

test('a report file that is missing or not JSON is refused with its name', () => {
  for (const file of [written('{'), join(tmpdir(), 'no-such-qa.json')]) {
    assert.throws(() => readQaReport(file, chunk), (error) => error.message.includes(file));
  }
});

test('a key given twice in a report file is refused', () => {
  const file = written(JSON.stringify(report()).replace('"result":"pass"', '"result":"fail","result":"pass"'));
  assert.throws(() => readQaReport(file, chunk), (error) => error.message === `${file}: the key "result" is given twice`);
});

test('a refusal names the file and the field and never repeats the content', () => {
  const marker = 'zq'.repeat(400);
  const files = [
    `{"pr": ${marker}`,
    `{"${marker}": 1, "${marker}": 2}`,
    JSON.stringify(report((r) => { r.criteria[0].id = marker; })),
    JSON.stringify(report((r) => { r.criteria.push({ ...r.criteria[0], id: marker }); })),
    JSON.stringify(report((r) => { r[marker] = 1; })),
  ].map(written);
  for (const file of files) {
    assert.throws(() => readQaReport(file, chunk), (error) => {
      const shown = `${error.message} ${error.cause?.message}`;
      return shown.includes(file) && !shown.includes(marker.slice(0, 60));
    });
  }
});

test('a long field name is cut and marked as cut', () => {
  assert.match(problemsAfter((r) => { r['k'.repeat(100)] = 1; }), /^k{40}… \(name cut\): is not a field$/m);
});

test('an evidence ref over 1000 characters is refused', () => {
  const sized = (length) => report((r) => { r.criteria[0].evidence.ref = 'x'.repeat(length); });
  assert.equal(validateQaReport(sized(1000), chunk).ok, true);
  assert.deepEqual(validateQaReport(sized(1001), chunk).problems, ['criteria[0].evidence.ref: is longer than 1000 characters']);
});

test('a report file too large to check for keys given twice is refused with its name', () => {
  const file = written(`{"pr":"${'\\n'.repeat(5_000_000)}"}`);
  assert.throws(() => readQaReport(file, chunk), (error) => error.message === `${file}: is too large to check for keys given twice`);
});
