// Tests for the QA level resolver. Run: node --test plugins/khubaib/skills/pr-pipeline/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { FILE, KNOBS, LEVELS, QaError, parseFile, resolve } from './qa-level.mjs';

const script = fileURLToPath(new URL('./qa-level.mjs', import.meta.url));

function project(fileText) {
  const root = mkdtempSync(join(tmpdir(), 'qa-'));
  if (fileText !== undefined) {
    mkdirSync(join(root, '.claude'));
    writeFileSync(join(root, FILE), fileText);
  }
  return root;
}

function run(root, ...args) {
  const r = spawnSync('node', [script, '--dir', root, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// Runs the script from `cwd` with no --dir, so the project root comes from git.
function runIn(cwd, ...args) {
  const r = spawnSync('node', [script, ...args], { encoding: 'utf8', cwd });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('no file resolves to ship, from the default', () => {
  const res = resolve(project());
  assert.equal(res.level, 'ship');
  assert.equal(res.source, 'default');
  assert.deepEqual(res.knobs, LEVELS.ship);
});

test('each level resolves to its table values', () => {
  const table = {
    ship: { reviews: 1, codeReviewer: 'sonnet', uiReviewer: 'opus', screenshots: 'screens', localChecks: 'narrow', nonBlockers: 'file', prGrouping: 'shared' },
    standard: { reviews: 2, codeReviewer: 'sonnet', uiReviewer: 'opus', screenshots: 'ui', localChecks: 'narrow', nonBlockers: 'ask', prGrouping: 'single' },
    strict: { reviews: 3, codeReviewer: 'opus', uiReviewer: 'opus', screenshots: 'full', localChecks: 'full', nonBlockers: 'ask', prGrouping: 'single' },
  };
  for (const [level, want] of Object.entries(table)) {
    const res = resolve(project(JSON.stringify({ level })));
    assert.equal(res.source, 'file');
    assert.deepEqual(res.knobs, want, level);
  }
});

test('every level sets every knob to a legal value', () => {
  for (const [level, knobs] of Object.entries(LEVELS)) {
    assert.deepEqual(Object.keys(knobs).sort(), Object.keys(KNOBS).sort(), level);
    for (const [knob, value] of Object.entries(knobs)) {
      const spec = KNOBS[knob];
      assert.ok(spec.int ? Number.isInteger(value) && value >= spec.int[0] && value <= spec.int[1] : spec.values.includes(value), `${level}.${knob}`);
    }
  }
});

test('an override wins over the level and is marked as one', () => {
  const root = project(JSON.stringify({ level: 'standard', overrides: { reviews: 3, screenshots: 'full' } }));
  const res = resolve(root);
  assert.equal(res.knobs.reviews, 3);
  assert.equal(res.knobs.screenshots, 'full');
  assert.equal(res.knobs.codeReviewer, 'sonnet');
  assert.match(run(root).out, /reviews\s+3\s+\(override\)/);
});

test('a file that does not parse is an error, not ship', () => {
  for (const bad of ['{', '[]', '{"level":"loose"}', '{"level":"ship","extra":1}', '{"level":"ship","overrides":{"nope":1}}', '{"level":"ship","overrides":{"reviews":9}}', '{}']) {
    const root = project(bad);
    assert.throws(() => resolve(root), QaError, bad);
    const r = run(root);
    assert.equal(r.code, 1, bad);
    assert.match(r.err, /qa-level\.json/, bad);
  }
});

test('a number written as a string in the file is an error', () => {
  const root = project(JSON.stringify({ level: 'ship', overrides: { reviews: '2' } }));
  assert.throws(() => resolve(root), /write a number, not a string/);
});

test('from a subfolder of a git repo the root file is found', () => {
  const root = project(JSON.stringify({ level: 'strict' }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const sub = join(root, 'a', 'b');
  mkdirSync(sub, { recursive: true });
  const r = runIn(sub);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /QA level: strict \(from \.claude\/qa-level\.json\)/);
});

test('outside a git repo the current folder is the project', () => {
  const root = project(JSON.stringify({ level: 'standard' }));
  assert.match(runIn(root).out, /QA level: standard/);
  assert.match(runIn(project()).out, /QA level: ship \(default/);
});

test('parseFile names the file and the bad value', () => {
  assert.throws(() => parseFile('{"level":"ship","overrides":{"screenshots":"lots"}}'), /screenshots.*use one of none, screens, ui, full/);
});

test('no argument prints the level, every knob and where it came from', () => {
  const root = project(JSON.stringify({ level: 'strict' }));
  const r = run(root);
  assert.equal(r.code, 0);
  assert.match(r.out, /QA level: strict \(from \.claude\/qa-level\.json\)/);
  for (const spec of Object.values(KNOBS)) assert.ok(r.out.includes(spec.flag), spec.flag);
  assert.match(run(project()).out, /QA level: ship \(default, no \.claude\/qa-level\.json\)/);
});

test('--json prints the resolved knobs', () => {
  const res = JSON.parse(run(project(), '--json').out);
  assert.equal(res.level, 'ship');
  assert.equal(res.source, 'default');
  assert.deepEqual(res.knobs, LEVELS.ship);
});

test('a level without --write previews and writes nothing', () => {
  const root = project();
  const r = run(root, 'strict', '--reviews', '2');
  assert.equal(r.code, 0);
  assert.match(r.out, /Not written/);
  assert.match(r.out, /"reviews": 2/);
  assert.equal(existsSync(join(root, FILE)), false);
});

test('a level with --write writes a file that resolves back, overrides included', () => {
  const root = project();
  const r = run(root, 'standard', '--reviews', '3', '--screenshots=full', '--write');
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(root, FILE), 'utf8')), { level: 'standard', overrides: { reviews: 3, screenshots: 'full' } });
  const res = resolve(root);
  assert.equal(res.knobs.reviews, 3);
  assert.equal(res.knobs.screenshots, 'full');
});

test('bad input fails with a message and writes nothing', () => {
  const cases = [
    { args: ['loose'], msg: /unknown level "loose"/ },
    { args: ['ship', '--reviews', '0'], msg: /whole number from 1 to 5/ },
    { args: ['ship', '--reviews', 'two'], msg: /whole number from 1 to 5/ },
    { args: ['ship', '--screenshots', 'lots'], msg: /use one of none, screens, ui, full/ },
    { args: ['ship', '--colour', 'red'], msg: /unknown flag --colour/ },
    { args: ['ship', '--reviews'], msg: /--reviews needs a value/ },
    { args: ['--reviews', '2'], msg: /need a level/ },
    { args: ['ship', 'strict'], msg: /only one level/ },
    { args: [], msg: /--write needs a level/ },
  ];
  for (const { args, msg } of cases) {
    const root = project();
    const r = run(root, ...args, '--write');
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.err, msg, args.join(' '));
    assert.equal(existsSync(join(root, FILE)), false, `wrote a file for: ${args.join(' ')}`);
  }
});

test('bad input leaves an existing file untouched', () => {
  const original = JSON.stringify({ level: 'strict' });
  const root = project(original);
  const r = run(root, 'ship', '--non-blockers', 'sometimes', '--write');
  assert.equal(r.code, 1);
  assert.match(r.err, /non-blockers/);
  assert.equal(readFileSync(join(root, FILE), 'utf8'), original);
});

test('set can replace a broken file, and the preview shows what it replaces', () => {
  const root = project('{ not json');
  const preview = run(root, 'ship');
  assert.equal(preview.code, 0);
  assert.match(preview.out, /replaces:\n\{ not json/);
  assert.equal(run(root, 'ship', '--write').code, 0);
  assert.equal(resolve(root).level, 'ship');
});
