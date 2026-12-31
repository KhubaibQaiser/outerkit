import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { HELD } from './held.mjs';

const RULES = [
  [1, 'The safety guard, and the secrets rules.', ['safety-guard', 'secrets-rules'], 'A hook, with a fixed id'],
  [2, 'Security findings go to Khubaib privately, never into a public issue.', ['security-findings-private'], 'Text only'],
  [3, 'The quality guards on edit and on commit.', ['react-practices-edit', 'react-practices-commit', 'backend-quality-edit', 'backend-quality-commit', 'postgres-quality-edit', 'postgres-quality-commit', 'no-workarounds-edit', 'no-workarounds-commit', 'web-security-edit', 'web-security-commit', 'lint-disable-edit'], 'A hook after the edit (it reports, it cannot prevent), and the commit hook and CI (they block)'],
  [4, 'Existing tests pass and CI is green before merge.', ['tests-and-ci-green-before-merge'], "The repository's branch protection (required CI checks), and the workflow's wait for checks"],
  [5, 'Merge needs his word, in every mode except `yolo`.', ['merge-needs-his-word'], "The workflow's question, answered in the app. GitHub cannot prove the answer. In `yolo` the workflow merges each slice PR when CI is green, and the one review runs at the end of the run"],
  [6, 'No claim without a check. What was not checked is stated.', ['no-claim-without-check'], 'Text only. No script can check it'],
  [7, 'Review findings are shared with him, including the ones not fixed.', ['review-findings-shared'], "Text, and the review step's typed result reaching his question"],
  [8, 'A workflow agent returns its questions as data.', ['workflow-ask', 'workflow-permission'], 'A hook on each prompt and subagent start (it instructs, it cannot prevent), and one that refuses a permission request'],
];

const DESIGN_ROWS = [
  ['The safety guard', 1],
  ['The secrets rules', 1],
  ['The quality guards on edit and on commit', 3],
  ['Existing tests pass and CI is green before merge', 4],
  ['Merge needs his word', 5],
  ['No claim without a check', 6],
  ['Review findings are shared with him', 7],
  ['Security findings go to him privately', 2],
  ['A workflow agent returns its questions as data', 8],
];

const designTable = () => {
  const lines = readFileSync(new URL('../../../docs/architecture/guided-flow-design.md', import.meta.url), 'utf8').split('\n');
  const head = lines.findIndex((line) => line.startsWith('| Held rule ('));
  assert.notEqual(head, -1, 'the held table is gone from the design');
  const rows = lines.slice(head + 2);
  return rows.slice(0, rows.findIndex((row) => !row.startsWith('|'))).map((row) => row.split('|')[1].trim());
};

test('HELD is the held rules, each with its number, ids and enforcer', () => {
  assert.deepEqual(HELD.map(({ rule, text, ids, enforcedBy }) => [rule, text, ids, enforcedBy]), RULES);
});

test('each row of the design held table has its HELD entry', () => {
  const rows = designTable();
  assert.equal(rows.length, DESIGN_ROWS.length);
  rows.forEach((row, i) => assert.ok(row.startsWith(DESIGN_ROWS[i][0]), row));
  assert.deepEqual([...new Set(DESIGN_ROWS.map(([, rule]) => rule))].sort(), HELD.map(({ rule }) => rule).sort());
});

test('the stricter rule is not held', () => {
  for (const { text, ids } of HELD) assert.doesNotMatch(`${text} ${ids.join(' ')}`, /stricter/i);
});

test('no other file in lib holds a list of held rules', () => {
  const lib = new URL('./', import.meta.url);
  const others = readdirSync(lib, { recursive: true }).filter((file) => file.endsWith('.mjs') && !file.endsWith('.test.mjs') && file !== 'held.mjs');
  assert.match(readFileSync(new URL('mode.mjs', lib), 'utf8'), /^import \{ HELD \} from '\.\/held\.mjs';$/m);
  for (const file of others) {
    const source = readFileSync(new URL(file, lib), 'utf8');
    assert.doesNotMatch(source, /\b(const|let|var)\s+\w*HELD\w*\s*=/, file);
    for (const { text } of HELD) {
      const [opening] = text.toLowerCase().split(/[,.]/);
      const copies = [`'${opening}`, `"${opening}`, `\`${opening}`, text.toLowerCase().slice(0, -1)];
      for (const copy of copies) assert.ok(!source.toLowerCase().includes(copy), `${file} repeats "${text}"`);
    }
  }
});

test('HELD cannot be changed', () => {
  assert.throws(() => HELD.push({}), TypeError);
  for (const entry of HELD) {
    assert.throws(() => { entry.text = 'x'; }, TypeError);
    assert.throws(() => entry.ids.push('x'), TypeError);
  }
});
