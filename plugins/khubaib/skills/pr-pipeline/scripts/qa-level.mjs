#!/usr/bin/env node
// Resolves and writes a project's QA level (.claude/qa-level.json).
//   node qa-level.mjs                      print the level and every knob, and where it comes from
//   node qa-level.mjs --json               the same as JSON, for scripts and briefs
//   node qa-level.mjs <level> [--knob v]   preview the file this would write
//   node qa-level.mjs <level> [--knob v] --write   write it
// No file means `ship`. A file that does not parse is an error, never a fallback.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FILE = '.claude/qa-level.json';
export const DEFAULT_LEVEL = 'ship';

// Each knob: its flag, its allowed values, and the value at each level.
export const KNOBS = {
  reviews: { flag: 'reviews', int: [1, 5], note: 'fresh-context review cycles per PR; later cycles re-check the fixes and stop early when clean' },
  codeReviewer: { flag: 'code-reviewer', values: ['sonnet', 'opus'], note: 'model for code review' },
  uiReviewer: { flag: 'ui-reviewer', values: ['sonnet', 'opus'], note: 'model for design or UI review' },
  screenshots: {
    flag: 'screenshots',
    values: ['none', 'screens', 'ui', 'full'],
    note: 'none; screen PRs only; every UI PR; every UI PR with all states, light and dark',
  },
  localChecks: { flag: 'local-checks', values: ['narrow', 'full'], note: 'touched packages, or the full workspace, before push' },
  nonBlockers: { flag: 'non-blockers', values: ['file', 'ask'], note: 'file a GitHub issue and notify, or ask before each' },
  prGrouping: { flag: 'pr-grouping', values: ['shared', 'single'], note: 'related units may share a PR, or one logical unit per PR' },
};

export const LEVELS = {
  ship: { reviews: 1, codeReviewer: 'sonnet', uiReviewer: 'opus', screenshots: 'screens', localChecks: 'narrow', nonBlockers: 'file', prGrouping: 'shared' },
  standard: { reviews: 2, codeReviewer: 'sonnet', uiReviewer: 'opus', screenshots: 'ui', localChecks: 'narrow', nonBlockers: 'ask', prGrouping: 'single' },
  strict: { reviews: 3, codeReviewer: 'opus', uiReviewer: 'opus', screenshots: 'full', localChecks: 'full', nonBlockers: 'ask', prGrouping: 'single' },
};

// Hold at every level; no knob turns them off.
export const INVARIANTS = [
  'Security-shaped findings go to Khubaib privately, never into a public issue.',
  'CI must be green before merge, and merge needs his word unless the project says otherwise.',
  'The PR body states the QA level and any overrides.',
  'Review findings are shared with him, including the ones not fixed.',
  "A project's own AGENTS.md or CLAUDE.md wins where it is stricter than the level.",
];

export class QaError extends Error {}

const FLAG_TO_KNOB = Object.fromEntries(Object.entries(KNOBS).map(([knob, spec]) => [spec.flag, knob]));

/** Validates one knob value; returns it normalised or throws a QaError naming the knob. */
export function checkValue(knob, raw) {
  const spec = KNOBS[knob];
  if (!spec) throw new QaError(`unknown knob "${knob}". Knobs: ${Object.keys(KNOBS).join(', ')}`);
  if (spec.int) {
    const [lo, hi] = spec.int;
    const n = typeof raw === 'number' ? raw : /^\d+$/.test(String(raw)) ? Number(raw) : NaN;
    if (!Number.isInteger(n) || n < lo || n > hi) throw new QaError(`bad value ${JSON.stringify(raw)} for ${spec.flag}: use a whole number from ${lo} to ${hi}`);
    return n;
  }
  if (!spec.values.includes(raw)) throw new QaError(`bad value ${JSON.stringify(raw)} for ${spec.flag}: use one of ${spec.values.join(', ')}`);
  return raw;
}

function checkLevel(level) {
  if (!Object.hasOwn(LEVELS, level)) throw new QaError(`unknown level ${JSON.stringify(level)}. Levels: ${Object.keys(LEVELS).join(', ')}`);
  return level;
}

/** Parses the text of a qa-level file into { level, overrides }. Throws a QaError with the file name on any problem. */
export function parseFile(text, name = FILE) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new QaError(`${name} is not valid JSON (${e.message}). Fix it or rewrite it with /khubaib:qa <level>; nothing falls back to ${DEFAULT_LEVEL}.`);
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new QaError(`${name} must be a JSON object with "level" and optional "overrides"`);
  for (const key of Object.keys(data)) if (key !== 'level' && key !== 'overrides') throw new QaError(`${name} has an unknown key "${key}"`);
  if (typeof data.level !== 'string') throw new QaError(`${name} needs a "level" string: ${Object.keys(LEVELS).join(', ')}`);
  let level;
  try {
    level = checkLevel(data.level);
  } catch (e) {
    throw new QaError(`${name}: ${e.message}`);
  }
  const overrides = {};
  if (data.overrides !== undefined) {
    if (data.overrides === null || typeof data.overrides !== 'object' || Array.isArray(data.overrides)) throw new QaError(`${name}: "overrides" must be an object`);
    for (const [knob, raw] of Object.entries(data.overrides)) {
      try {
        if (KNOBS[knob]?.int && typeof raw !== 'number') throw new QaError(`bad value ${JSON.stringify(raw)} for ${KNOBS[knob].flag}: write a number, not a string`);
        overrides[knob] = checkValue(knob, raw);
      } catch (e) {
        throw new QaError(`${name}: ${e.message}`);
      }
    }
  }
  return { level, overrides };
}

/** The project root: the git top level of `dir`, or `dir` itself outside a repo. */
export function projectRoot(dir) {
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (r.error) throw new QaError(`cannot run git to find the project root (${r.error.message}); pass --dir`);
  if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  // Only "not a git repo" means the folder itself is the project. Any other git failure would hide a real file at the repo root.
  if (/not a git repository/i.test(r.stderr)) return dir;
  throw new QaError(`git could not find the project root: ${r.stderr.trim()}; pass --dir`);
}

/** Resolves the level of the project at `root`: { level, source, file, overrides, knobs }. */
export function resolve(root) {
  const file = join(root, FILE);
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return { level: DEFAULT_LEVEL, source: 'default', file, overrides: {}, knobs: { ...LEVELS[DEFAULT_LEVEL] } };
  }
  const { level, overrides } = parseFile(text, FILE);
  return { level, source: 'file', file, overrides, knobs: { ...LEVELS[level], ...overrides } };
}

/** What `set` would write: the new file text, plus the old text (null when absent). */
export function planSet(root, level, overrides) {
  checkLevel(level);
  const clean = {};
  for (const [knob, raw] of Object.entries(overrides)) clean[knob] = checkValue(knob, raw);
  const body = { level };
  if (Object.keys(clean).length) body.overrides = clean;
  const file = join(root, FILE);
  let previous = null;
  try {
    previous = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  return { file, previous, content: `${JSON.stringify(body, null, 2)}\n` };
}

export function writePlan(plan) {
  mkdirSync(dirname(plan.file), { recursive: true });
  writeFileSync(plan.file, plan.content);
}

export function formatResolved(res) {
  const where = res.source === 'file' ? `from ${FILE}` : `default, no ${FILE}`;
  const lines = [`QA level: ${res.level} (${where})`];
  for (const [knob, spec] of Object.entries(KNOBS)) {
    const tag = Object.hasOwn(res.overrides, knob) ? '  (override)' : '';
    lines.push(`  ${spec.flag.padEnd(14)} ${String(res.knobs[knob]).padEnd(9)}${tag}`);
  }
  lines.push('Hold at every level:', ...INVARIANTS.map((s) => `  - ${s}`));
  return lines.join('\n');
}

/** Splits argv into { level, overrides, write, json, dir }. Throws a QaError on any bad input. */
export function parseArgs(argv) {
  const out = { level: null, overrides: {}, write: false, json: false, dir: null };
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    if (!arg.startsWith('--')) {
      if (out.level !== null) throw new QaError(`unexpected argument ${JSON.stringify(arg)}: only one level is allowed`);
      out.level = arg;
      continue;
    }
    let inline;
    const eq = arg.indexOf('=');
    if (eq !== -1) [arg, inline] = [arg.slice(0, eq), arg.slice(eq + 1)];
    const name = arg.slice(2);
    if (name === 'write' || name === 'json') {
      if (inline !== undefined) throw new QaError(`${arg} takes no value`);
      out[name] = true;
      continue;
    }
    const takesValue = name === 'dir' || Object.hasOwn(FLAG_TO_KNOB, name);
    if (!takesValue) throw new QaError(`unknown flag ${arg}. Knob flags: ${Object.keys(FLAG_TO_KNOB).map((f) => `--${f}`).join(', ')}`);
    const value = inline ?? argv[++i];
    if (value === undefined || value.startsWith('--')) throw new QaError(`${arg} needs a value`);
    if (name === 'dir') out.dir = value;
    else out.overrides[FLAG_TO_KNOB[name]] = checkValue(FLAG_TO_KNOB[name], value);
  }
  if (out.level === null && Object.keys(out.overrides).length) throw new QaError('knob flags need a level: /khubaib:qa <level> --reviews 2');
  if (out.level === null && out.write) throw new QaError('--write needs a level');
  if (out.level !== null) checkLevel(out.level);
  return out;
}

export function main(argv, io = { out: (s) => console.log(s), cwd: process.cwd() }) {
  const args = parseArgs(argv);
  const root = args.dir ?? projectRoot(io.cwd);
  if (args.level === null) {
    const res = resolve(root);
    io.out(args.json ? JSON.stringify({ level: res.level, source: res.source, overrides: res.overrides, knobs: res.knobs }, null, 2) : formatResolved(res));
    return;
  }
  const plan = planSet(root, args.level, args.overrides);
  io.out(`${plan.file}\n${plan.previous === null ? 'new file' : 'replaces:\n' + plan.previous.trimEnd()}\nwrites:\n${plan.content.trimEnd()}`);
  if (!args.write) {
    io.out('Not written. Run again with --write to apply.');
    return;
  }
  writePlan(plan);
  io.out(`Written. ${FILE} is a tracked file: commit it.`);
}

const invokedDirectly = process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
if (invokedDirectly) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    if (!(e instanceof QaError)) throw e;
    console.error(`qa: ${e.message}`);
    process.exit(1);
  }
}
