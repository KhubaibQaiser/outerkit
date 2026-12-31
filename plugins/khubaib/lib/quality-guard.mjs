// Shared plumbing for the quality-bar guards: each quality-bar skill's script passes its checks to run().
// No dependencies. It follows the khubaib:react-practices guard: the same two hooks, the same
// "block only what the change adds" rule, and that guard's own reader for `git commit` commands.
//
// A guard is { name, files(basename, path), analyze(text, abs), guidance, rules }.
//   rules     every rule id analyze can report: the fixed set the decision log takes.
//   files     says whether a file is one the guard reads.
//   analyze   returns every violation in one file's text: { rule, key, line, detail }. For a renamed file's old
//             text its third argument reads the commit before, not the disk.
//             `key` is what makes two violations "the same one" before and after a change.
//
// Modes (the script that calls run()):
//   --hook           PostToolUse hook for Edit and Write. Exits 2 with feedback when the call adds a violation.
//   --commit-hook    PreToolUse hook for Bash. Denies a `git commit` that would add a violation,
//                    compared with the last commit. Fails closed: if the gate itself fails, exit 2.
//   --files <paths>  Print every violation in the named files. Exits 1 if there are any.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { committed, findCommits, repositoryOf } from '../skills/react-practices/scripts/react-practices.mjs';
import { GUARDRAILS } from './guardrail-registry.mjs';
import { emit, fields, read, reply, toolFromArgs, withoutTool } from './host.mjs';
import { hookName, record } from './log.mjs';
import { answerFor, guardrailOn, switchedOff } from './switches.mjs';

export const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const COMMENT_LINE = /^\s*(--|\/\/|\/\*|\*)/;

/**
 * A violation is waived by a comment that names its rule and gives a reason: `allow <rule>: <why>`.
 * The comment sits on one of the violation's own lines, or in the comment lines right above it.
 * `needs` (a RegExp) makes the waiver count only when the same line also holds a match after the colon.
 */
export function isWaived(text, rule, fromLine, toLine = fromLine, needs = null) {
  return waiverLine(text, rule, fromLine, toLine, needs) > 0;
}

/** The line number of the comment that waives the violation, or 0. A guard uses it to let one comment waive one hit. */
export function waiverLine(text, rule, fromLine, toLine = fromLine, needs = null) {
  const lines = text.split('\n');
  let start = fromLine;
  while (start > 1 && COMMENT_LINE.test(lines[start - 2])) start -= 1;
  const waiver = new RegExp(`allow\\s+${rule}\\s*:(?=\\s*\\S)${needs ? `[^\\n]*?${needs.source}` : ''}`);
  for (let n = start; n <= toLine; n += 1) if (waiver.test(lines[n - 1])) return n;
  return 0;
}

/** Violations in `after` that `before` did not already have. `before` null means a new file. */
export function newViolations(guard, shownPath, before, after, abs, fromAbs = abs, was = undefined) {
  const counts = new Map();
  if (before !== null) for (const v of guard.analyze(before, fromAbs, was)) counts.set(v.key, (counts.get(v.key) ?? 0) + 1);
  const added = [];
  for (const v of guard.analyze(after, abs)) {
    const left = counts.get(v.key) ?? 0;
    if (left > 0) counts.set(v.key, left - 1);
    else added.push({ ...v, file: shownPath });
  }
  return added;
}

/** The path as the session sees it: relative to its folder when inside it, absolute otherwise. */
function shown(abs, cwd) {
  const rel = relative(cwd, abs);
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? abs : rel;
}

/** Check an Edit or Write call, as read by the host edge. Returns the violations the call added. */
export function checkHookInput(guard, input) {
  if (typeof input.raw !== 'object' || input.raw === null) throw new Error('the hook input is not a JSON object');
  if (input.toolName !== 'Edit' && input.toolName !== 'Write') return [];
  const path = input.toolInput?.file_path;
  if (typeof path !== 'string' || path === '') throw new Error(`${input.toolName} call has no file_path`);
  const cwd = input.cwd ?? process.cwd();
  const abs = isAbsolute(path) ? path : resolve(cwd, path);
  if (!guard.files(basename(abs), abs)) return [];
  const after = readFileSync(abs, 'utf8');
  // Claude Code sends the file as it was before the call: a string, or null for a new file.
  const response = input.toolResponse;
  if (typeof response !== 'object' || response === null || !('originalFile' in response)) {
    throw new Error(`${input.toolName} result has no ${fields[input.tool].toolResponse}.originalFile, so old and new violations cannot be told apart. Update Claude Code.`);
  }
  const before = response.originalFile;
  if (before !== null && typeof before !== 'string') throw new Error(`${fields[input.tool].toolResponse}.originalFile is neither text nor null`);
  return newViolations(guard, shown(abs, cwd), before, after, abs);
}

// ---- git (the same steps as the khubaib:react-practices commit gate) ----

export function git(cwd, args, { allowFail = false, env = process.env } = {}) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new Error(`could not run git (${r.error.message})`, { cause: r.error });
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${r.stderr.trim()}`);
  }
  return r.stdout;
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const REGULAR_FILE = /^100(644|755)$/;

/** Parse `git diff --raw -z -M`: one entry per change, with modes, blob ids, status and paths. */
export function rawDiff(out) {
  const parts = out.split('\0');
  const entries = [];
  for (let i = 0; i < parts.length - 1; ) {
    const [oldMode, newMode, oldSha, newSha, status] = parts[i].slice(1).split(' ');
    const two = status.startsWith('R') || status.startsWith('C');
    entries.push({ oldMode, newMode, oldSha, newSha, status: status[0], oldPath: parts[i + 1], path: two ? parts[i + 2] : parts[i + 1] });
    i += two ? 3 : 2;
  }
  return entries;
}

/** Read many blobs with one `git cat-file --batch`. */
function readBlobs(top, shas) {
  const unique = [...new Set(shas)];
  if (unique.length === 0) return new Map();
  const r = spawnSync('git', ['-C', top, 'cat-file', '--batch'], { input: `${unique.join('\n')}\n`, maxBuffer: 1024 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`git cat-file --batch failed in ${top}: ${r.error?.message ?? r.stderr.toString().trim()}`);
  const out = r.stdout;
  const blobs = new Map();
  let pos = 0;
  for (const sha of unique) {
    const eol = out.indexOf(10, pos);
    const header = out.toString('utf8', pos, eol).split(' ');
    if (header[1] === 'missing' || eol === -1) throw new Error(`git cat-file could not find ${sha} in ${top}`);
    const size = Number(header[2]);
    blobs.set(sha, out.toString('utf8', eol + 1, eol + 1 + size));
    pos = eol + 1 + size + 1;
  }
  return blobs;
}

export function commitHolds(commit, { exact = false } = {}) {
  const { worktree, staged, amend } = commit;
  const top = repositoryOf(commit);
  if (!top) return null;
  for (const head of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    if (existsSync(resolve(top, git(top, ['rev-parse', '--git-path', head]).trim()))) return null; // the incoming side is not the agent's change
  }
  const head = git(top, ['rev-parse', '--verify', '-q', 'HEAD'], { allowFail: true })?.trim() || null;
  const parent = amend && head ? git(top, ['rev-parse', '--verify', '-q', 'HEAD^'], { allowFail: true })?.trim() || null : head;
  let env = process.env;
  let scratch = null;
  try {
    if (worktree) {
      // Stage everything into a throwaway copy of the index. The real index is never touched.
      scratch = mkdtempSync(join(tmpdir(), 'qg-index-'));
      const index = join(scratch, 'index');
      const real = resolve(top, git(top, ['rev-parse', '--git-path', 'index']).trim());
      if (existsSync(real)) copyFileSync(real, index);
      env = { ...process.env, GIT_INDEX_FILE: index };
      git(top, ['add', exact && !staged ? '-u' : '-A'], { env });
    }
    const base = parent ?? EMPTY_TREE;
    const entries = rawDiff(git(top, ['diff', '--cached', '--raw', '-z', '-M', base], { env })).filter(
      // Skip deletions, unmerged paths, submodules and symlinks: none of them is source to read.
      (e) => 'ACMRT'.includes(e.status) && REGULAR_FILE.test(e.newMode),
    );
    return { top, base, parent, entries, ...(exact && { tree: git(top, ['write-tree'], { env }).trim() }) };
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}

function commitViolations(guard, commit) {
  const held = commitHolds(commit);
  if (!held) return [];
  const { top, parent } = held;
  const entries = held.entries.filter((e) => guard.files(basename(e.path), join(top, e.path)));
  const before = (e) => (parent && e.status !== 'A' && e.status !== 'C' && REGULAR_FILE.test(e.oldMode) ? e.oldSha : null);
  const blobs = readBlobs(top, entries.flatMap((e) => [e.newSha, before(e)].filter(Boolean)));
  const was = parent ? committed(top, parent) : undefined;
  return entries.flatMap((e) => {
    const abs = join(top, e.path);
    const old = before(e);
    const fromAbs = join(top, e.oldPath);
    // A renamed file's old text counts only where the old path was checked too, by that path's rules.
    const counted = old && (e.status !== 'R' || guard.files(basename(fromAbs), fromAbs));
    return newViolations(guard, shown(abs, commit.dir), counted ? blobs.get(old) : null, blobs.get(e.newSha), abs, fromAbs, e.status === 'R' ? was : undefined);
  });
}

/** The commits a Bash call would make, as findCommits reads them; empty when it commits nothing. */
export function commitsOf(input) {
  if (typeof input.raw !== 'object' || input.raw === null) throw new Error('the hook input is not a JSON object');
  if (input.toolName !== 'Bash') return [];
  const command = input.toolInput?.command;
  if (typeof command !== 'string') throw new Error('Bash call has no command');
  if (!/\bgit\b/.test(command) || !/\bcommit\b/.test(command)) return [];
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  return findCommits(command, cwd);
}

/** Check a Bash call, as read by the host edge. Returns the violations its commits would add; empty when it commits nothing. */
export function checkCommitInput(guard, input) {
  return commitsOf(input).flatMap((c) => commitViolations(guard, c));
}

const describe = (v) => `${v.file}:${v.line} ${v.rule}: ${v.detail}`;

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

// The log takes a rule only from the guard's fixed set.
const ruleOf = (guard, violations) => (guard.rules.includes(violations[0].rule) ? violations[0].rule : undefined);

/** The decision of a hook mode (--hook or --commit-hook) for its input. `seen.input` keeps the input for the log. */
async function hookDecision(guard, mode, tool, id, seen) {
  let input;
  try {
    input = read(tool, await readStdin());
    seen.input = input;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`could not read the tool call on stdin (${error.message})`, { cause: error });
  }
  if (id !== undefined && !guardrailOn(id, input)) return switchedOff(id);
  if (mode === '--hook') {
    const violations = checkHookInput(guard, input);
    if (violations.length === 0) return { kind: 'allow' };
    return { kind: 'feedback', rule: ruleOf(guard, violations), text: `Fix these before you go on (${guard.name}):\n${guard.guidance}\n${violations.map(describe).join('\n')}` };
  }
  const violations = checkCommitInput(guard, input);
  if (violations.length === 0) return { kind: 'allow' };
  const reason = `This commit adds ${guard.name} violations, so it is blocked. Fix them and commit again, or stop and ask Khubaib.\n${guard.guidance}\n${violations.map(describe).join('\n')}`;
  return { kind: 'deny', rule: ruleOf(guard, violations), text: reason, newline: true };
}

/** The command-line modes, which are not hooks. Returns the exit code. */
function cli(guard, argv) {
  if (argv[0] === '--files') {
    let found = 0;
    for (const f of argv.slice(1)) {
      const abs = resolve(f);
      if (!guard.files(basename(abs), abs)) continue;
      for (const v of guard.analyze(readFileSync(abs, 'utf8'), abs)) {
        found += 1;
        console.log(describe({ ...v, file: shown(abs, process.cwd()) }));
      }
    }
    if (found) console.log(guard.guidance);
    return found ? 1 : 0;
  }
  console.error('usage: --hook | --commit-hook | --files <paths...>');
  return 1;
}

/**
 * Run the guard when `metaUrl` is the script Node was started with. Real paths are compared: the
 * plugin may be reached through a symlink, which Node resolves in import.meta.url but not in argv[1].
 */
export async function run(guard, metaUrl) {
  if (!process.argv[1] || metaUrl !== pathToFileURL(realpathSync(process.argv[1])).href) return;
  const argv = process.argv.slice(2);
  let tool = 'claude'; // until --tool is read, so a bad flag still fails the way its mode fails
  let rest = argv;
  const seen = {};
  // Only a hook run is logged; --files is a command-line run.
  const hookRun = ['--hook', '--commit-hook'].includes(withoutTool(argv).args[0]);
  const answer = (event, decision) => {
    const out = reply(tool, event, answerFor(decision));
    if (hookRun) record({ metaUrl, argv, event, decision, input: seen.input });
    emit(out);
  };
  try {
    ({ tool, rest } = toolFromArgs(argv));
    if (rest[0] !== '--hook' && rest[0] !== '--commit-hook') {
      process.exitCode = cli(guard, rest);
      return;
    }
    answer(rest[0] === '--hook' ? 'PostToolUse' : 'PreToolUse', await hookDecision(guard, rest[0], tool, GUARDRAILS.find(({ hook }) => hook === hookName(metaUrl, rest))?.id, seen));
  } catch (error) {
    // The mode is the first argument after --tool; if --tool itself was bad, any --commit-hook counts.
    const gate = rest === argv ? argv.includes('--commit-hook') : rest[0] === '--commit-hook';
    if (gate) {
      // Fail closed, as the React commit gate does: exit 2 blocks the commit and hands the reason to Claude.
      answer('PreToolUse', { kind: 'fault', how: 'block', text: `${guard.name} commit gate failed, so the commit is blocked: ${error.message}. Fix the cause, or stop and ask Khubaib to commit from his own terminal.` });
    } else {
      // Exit 1, not 2: Claude Code shows exit 1 to the user without blocking the edit.
      answer('PostToolUse', { kind: 'fault', how: 'warn', text: `${guard.name}: ${error.message}` });
    }
  }
}
