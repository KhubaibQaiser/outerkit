import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { HELD } from './held.mjs';
import data from './modes.json' with { type: 'json' };

export const MODES = ['critical', 'standard', 'poc', 'yolo'];
export const PRESETS = data.presets;

export const KNOBS = {
  decisions: { flag: 'decisions', values: ['ask-each', 'batch'], note: 'Decisions' },
  plan: { flag: 'plan', values: ['design-doc', 'plan', 'short'], note: 'Plan' },
  mockup: { flag: 'mockup', values: ['first', 'build-then-show'], note: 'Mockup' },
  prSize: { flag: 'pr-size', values: ['task', 'slice'], note: 'PR size' },
  tests: { flag: 'tests', values: ['test-first-edges', 'test-first', 'breakable-logic', 'none'], note: 'Tests' },
  reviews: { flag: 'reviews', int: [1, 5], note: 'Code review rounds' },
  reviewAt: { flag: 'review-at', values: ['each-pr', 'end'], note: 'Review timing' },
  uiEvidence: { flag: 'ui-evidence', values: ['all', 'main', 'none', 'main-then-end-pass'], note: 'UI evidence' },
  docs: { flag: 'docs', values: ['per-pr-adr', 'per-pr', 'end'], note: 'Docs' },
  brief: { flag: 'brief', values: ['full', 'two-sizes', 'short'], note: 'Question brief' },
  findings: { flag: 'findings', values: ['ask-each', 'slice-end', 'end'], note: 'Findings outside the task' },
  localChecks: { flag: 'local-checks', values: ['full', 'touched'], note: 'Local checks before push' },
  effort: { flag: 'effort', values: ['low', 'medium', 'high'], note: 'Subagent effort' },
};

export const ADVICE = {
  critical: 'Strongest model, high effort',
  standard: 'Your usual',
  poc: 'A faster model or lower effort',
  yolo: 'Your usual. Raise it for the plan',
};

export class ModeError extends Error {}

const FLAG_TO_KNOB = Object.fromEntries(Object.entries(KNOBS).map(([knob, spec]) => [spec.flag, knob]));
const OPTIONS = { deadline: 'deadline', 'plan-file': 'planFile', session: 'session', cwd: 'cwd' };
const LENGTH = /^(\d+)([mhd])$/;
const END_TIME = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;
const TABLE_KEYS = ['presets', 'stages', 'agentsAtOnce'];
const STATE_KEYS = ['mode', 'overrides', 'deadlineEnd', 'planFile', 'setAt'];
const CONTROL = /[\p{Cc}\u2028\u2029]/u;
const MINUTE = 60_000;
const UNIT = { m: MINUTE, h: 60 * MINUTE, d: 24 * 60 * MINUTE };

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function checkValue(knob, raw) {
  if (!Object.hasOwn(KNOBS, knob)) throw new ModeError(`unknown knob "${knob}". Knobs: ${Object.keys(KNOBS).join(', ')}`);
  const spec = KNOBS[knob];
  if (spec.int) {
    const [low, high] = spec.int;
    const number = typeof raw === 'number' ? raw : /^\d+$/.test(String(raw)) ? Number(raw) : NaN;
    if (!Number.isInteger(number) || number < low || number > high) throw new ModeError(`bad value ${JSON.stringify(raw)} for ${spec.flag}: use a whole number from ${low} to ${high}`);
    return number;
  }
  if (!spec.values.includes(raw)) throw new ModeError(`bad value ${JSON.stringify(raw)} for ${spec.flag}: use one of ${spec.values.join(', ')}`);
  return raw;
}

function checkMode(mode) {
  if (!MODES.includes(mode)) throw new ModeError(`unknown mode ${JSON.stringify(mode)}. Modes: ${MODES.join(', ')}`);
}

const isSavedDeadline = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;

function checkYoloOptions({ mode, deadlineEnd, planFile }) {
  if ((deadlineEnd != null || planFile != null) && mode !== 'yolo') throw new ModeError('a deadline and a plan file are accepted only with yolo');
}

export function checkState(state) {
  if (!isObject(state)) throw new ModeError('a mode state must be an object with "mode" and optional "overrides"');
  checkMode(state.mode);
  for (const key of Object.keys(state)) if (!STATE_KEYS.includes(key)) throw new ModeError(`unknown key "${key}" in a mode state. Keys: ${STATE_KEYS.join(', ')}`);
  checkYoloOptions(state);
  if (state.deadlineEnd != null && !isSavedDeadline(state.deadlineEnd)) throw new ModeError(`cannot read the deadline ${JSON.stringify(state.deadlineEnd)}`);
  if (state.planFile != null && (typeof state.planFile !== 'string' || state.planFile === '' || CONTROL.test(state.planFile))) throw new ModeError('"planFile" must be a path');
  if (state.overrides === undefined) return;
  if (!isObject(state.overrides)) throw new ModeError('"overrides" must be an object');
  for (const [knob, raw] of Object.entries(state.overrides)) {
    checkValue(knob, raw);
    if (KNOBS[knob].int && typeof raw !== 'number') throw new ModeError(`bad value ${JSON.stringify(raw)} for ${KNOBS[knob].flag}: write a number, not a string`);
  }
}

export function checkTable(table, file) {
  if (!isObject(table) || !isObject(table.presets)) throw new ModeError(`${file}: "presets" must be an object`);
  for (const key of Object.keys(table)) if (!TABLE_KEYS.includes(key)) throw new ModeError(`${file}: unknown key "${key}"`);
  for (const mode of Object.keys(table.presets)) if (!MODES.includes(mode)) throw new ModeError(`${file}: unknown mode "${mode}"`);
  for (const mode of MODES) {
    const preset = table.presets[mode];
    if (!isObject(preset)) throw new ModeError(`${file}: mode ${mode} is missing`);
    for (const [knob, spec] of Object.entries(KNOBS)) if (!Object.hasOwn(preset, knob)) throw new ModeError(`${file}: mode ${mode}: flag ${spec.flag} is missing`);
    try {
      checkState({ mode, overrides: preset });
    } catch (error) {
      throw new ModeError(`${file}: mode ${mode}: ${error.message}`, { cause: error });
    }
  }
}

checkTable(data, fileURLToPath(new URL('./modes.json', import.meta.url)));

function endTime(text, now) {
  const length = LENGTH.exec(text);
  if (length) return now.getTime() + Number(length[1]) * UNIT[length[2]];
  const date = END_TIME.exec(text);
  if (!date) return NaN;
  const [year, month, day] = date.slice(1, 4).map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day ? Date.parse(text) : NaN;
}

export function parseDeadline(text, now) {
  const end = new Date(endTime(text, now));
  if (Number.isNaN(end.getTime())) throw new ModeError(`cannot read the deadline ${JSON.stringify(text)}: use a length such as 90m, 48h or 2d, or an end time with a zone such as 2026-01-31T17:00+05:00`);
  if (end <= now) throw new ModeError(`the deadline ${JSON.stringify(text)} is not in the future`);
  return end.toISOString();
}

export function parseArgs(argv, now) {
  const out = { mode: null, overrides: {}, deadlineEnd: null, planFile: null, session: null, cwd: null, json: false };
  const given = new Set();
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    if (!arg.startsWith('--')) {
      if (out.mode !== null) throw new ModeError(`unexpected argument ${JSON.stringify(arg)}: only one mode is allowed`);
      checkMode(arg);
      out.mode = arg;
      continue;
    }
    let inline;
    const equals = arg.indexOf('=');
    if (equals !== -1) [arg, inline] = [arg.slice(0, equals), arg.slice(equals + 1)];
    const name = arg.slice(2);
    if (given.has(name)) throw new ModeError(`${arg} is given twice`);
    given.add(name);
    if (name === 'json') {
      if (inline !== undefined) throw new ModeError(`${arg} takes no value`);
      out.json = true;
      continue;
    }
    if (!Object.hasOwn(OPTIONS, name) && !Object.hasOwn(FLAG_TO_KNOB, name)) {
      throw new ModeError(`unknown flag ${arg}. Knob flags: ${Object.keys(FLAG_TO_KNOB).map((flag) => `--${flag}`).join(', ')}`);
    }
    const value = inline ?? argv[++i];
    if (!value || value.startsWith('--')) throw new ModeError(`${arg} needs a value`);
    if (name === 'deadline') out.deadlineEnd = parseDeadline(value, now);
    else if (Object.hasOwn(OPTIONS, name)) out[OPTIONS[name]] = value;
    else out.overrides[FLAG_TO_KNOB[name]] = checkValue(FLAG_TO_KNOB[name], value);
  }
  checkYoloOptions(out);
  if (out.mode === null && Object.keys(out.overrides).length) throw new ModeError('knob flags need a mode, for example: poc --reviews 2');
  return out;
}

export function resolveMode(state) {
  checkState(state);
  const overrides = { ...state.overrides };
  return { mode: state.mode, overrides, knobs: { ...PRESETS[state.mode], ...overrides } };
}

export function overridesText(state) {
  const { overrides } = resolveMode(state);
  const parts = Object.entries(KNOBS).filter(([knob]) => Object.hasOwn(overrides, knob)).map(([knob, spec]) => `${spec.flag} ${overrides[knob]}`);
  return parts.length ? `(${parts.join(', ')})` : '';
}

export function timeLeft(deadlineEnd, now) {
  const left = Date.parse(deadlineEnd) - now.getTime();
  if (Number.isNaN(left)) throw new ModeError(`cannot read the deadline ${JSON.stringify(deadlineEnd)}`);
  if (left <= 0) return 'deadline passed';
  return left < UNIT.h ? `${Math.floor(left / UNIT.m)}m left` : `${Math.floor(left / UNIT.h)}h left`;
}

export function prBodyLine(state) {
  return [`Delivery mode: ${state.mode}`, overridesText(state)].filter(Boolean).join(' ');
}

export function formatMode(state, source, now) {
  const { mode, overrides, knobs } = resolveMode(state);
  const lines = [`Delivery mode: ${mode} (${source})`];
  for (const [knob, spec] of Object.entries(KNOBS)) {
    const mark = Object.hasOwn(overrides, knob) ? '  (override)' : '';
    lines.push(`  ${spec.flag.padEnd(13)} ${String(knobs[knob]).padEnd(19)} ${spec.note}${mark}`);
  }
  if (state.deadlineEnd) lines.push(`Deadline: ${state.deadlineEnd} (${timeLeft(state.deadlineEnd, now)})`);
  if (state.planFile) lines.push(`Plan file: ${state.planFile}`);
  lines.push(`Main session: ${ADVICE[mode]}`, 'Held in every mode:', ...HELD.map(({ text }) => `  - ${text}`));
  return lines.join('\n');
}

function planPath(given, cwd, home) {
  if (/\s/.test(given)) throw new ModeError(`--plan-file takes a path with no spaces, got ${JSON.stringify(given)}`);
  const path = resolve(cwd, given.startsWith('~/') ? join(home, given.slice(2)) : given);
  let found;
  try {
    found = statSync(path, { throwIfNoEntry: false });
  } catch (error) {
    throw new ModeError(`--plan-file names no file: ${path} (${error.message})`, { cause: error });
  }
  if (!found?.isFile()) throw new ModeError(`--plan-file names no file: ${path}`);
  return path;
}

function report(state, now) {
  const [, ...table] = formatMode(state, 'this session', now).split('\n');
  return [`${prBodyLine(state)} (this session)`, ...table].join('\n');
}

async function run(argv, { env, cwd, now, stdout }) {
  const { getSession, lastForRepo, setSession } = await import('./mode-store.mjs');
  const { checkSessionId, stateDir } = await import('./state.mjs');
  const args = parseArgs(argv, now);
  if (args.session === null) throw new ModeError('--session is needed');
  try {
    checkSessionId(args.session);
  } catch (error) {
    throw new ModeError(error.message, { cause: error });
  }
  const here = resolve(cwd, args.cwd ?? '.');
  const print = (facts, lines) => stdout.write(`${args.json ? JSON.stringify(facts) : lines.join('\n')}\n`);
  if (args.mode !== null) {
    const state = { mode: args.mode, overrides: args.overrides, setAt: now.toISOString() };
    if (args.deadlineEnd !== null) state.deadlineEnd = args.deadlineEnd;
    if (args.planFile !== null) state.planFile = planPath(args.planFile, here, env.HOME ?? homedir());
    setSession(stateDir(env), args.session, state, here, now);
    print({ state }, [report(state, now)]);
    return;
  }
  const dir = stateDir(env);
  const { append } = await import('./log.mjs');
  const logged = (found) => {
    if (found.moved) append({ ts: now.toISOString(), hook: 'mode', decision: 'store-set-aside', rule: found.code, sessionId: args.session }, env);
    return found;
  };
  const { state, reason } = logged(getSession(dir, args.session, now));
  const { state: used, reason: lastReason } = logged(lastForRepo(dir, here, now));
  const last = used?.mode;
  const lines = [state === null ? 'Delivery mode: not set' : report(state, now)];
  if (reason) lines.push(`The saved mode could not be used: ${reason}`);
  if (lastReason) lines.push(`The last mode of this repo could not be used: ${lastReason}`);
  if (last) lines.push(`Last used in this repo: ${last}`);
  print({ state, reason, last, lastReason }, lines);
}

export async function main(argv, io) {
  try {
    await run(argv, io);
    return 0;
  } catch (error) {
    if (!(error instanceof ModeError)) throw error;
    io.stderr.write(`${error.message}\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2), { env: process.env, cwd: process.cwd(), now: new Date(), stdout: process.stdout, stderr: process.stderr }).then((code) => {
    process.exitCode = code;
  });
}
