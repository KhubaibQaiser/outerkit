import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';
import { findLint, runLint } from './project-lint.mjs';
import { commitHolds, commitsOf, git } from './quality-guard.mjs';
import { answerFor, guardrailOn, switchedOff } from './switches.mjs';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const OUTPUT_BUDGET = 8000;
const BATCH_BYTES = 100_000;
const NPM_ECHO = /^\n?(?:> .*\n)+\n/;

const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

const argumentBytes = (file) => Buffer.byteLength(quoted(file)) + 1;

const names = (top, ...args) => git(top, ['diff', '--name-only', '--no-renames', '-z', ...args]).split('\0').filter(Boolean);

function marksOf(top, paths) {
  const records = batches(paths).flatMap((batch) => git(top, ['--literal-pathspecs', 'ls-files', '-v', '-z', '--', ...batch]).split('\0').filter(Boolean));
  return new Map(
    records.map((record) => {
      const [tag, path] = [record[0], record.slice(2)];
      return [path, [tag !== tag.toUpperCase() && 'assume-unchanged', tag.toUpperCase() === 'S' && 'skip-worktree'].filter(Boolean)];
    }),
  );
}

function filesOf(commits) {
  return commits.flatMap((commit) => {
    const held = commitHolds(commit);
    if (!held) return [];
    const { top, base } = held;
    const staged = names(top, '--cached', '--diff-filter=AMT', base);
    const unstaged = new Set(names(top, '--ignore-submodules=all'));
    const differing = new Set(staged.filter((path) => unstaged.has(path)));
    const marks = marksOf(top, staged.filter((path) => SOURCE_FILE.test(path)));
    const paths = new Set([...held.entries.map((e) => e.path), ...differing]);
    return [...paths].map((path) => ({ top, path, file: join(top, path), differs: differing.has(path), marks: marks.get(path) ?? [] }));
  });
}

function lintRoot(file) {
  let dir = dirname(file);
  while (!existsSync(dir)) dir = dirname(dir);
  return findLint(dir)?.root;
}

function byPackage(files) {
  const groups = new Map();
  for (const entry of files) {
    const root = lintRoot(entry.file);
    if (!root) continue;
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(entry);
  }
  return [...groups]
    .map(([root, entries]) => ({
      root,
      sources: [...new Set(entries.filter((e) => SOURCE_FILE.test(e.path)).map((e) => e.file))],
      differing: entries.filter((e) => e.differs).map((e) => e.path),
      marked: entries.flatMap((e) => e.marks.map((mark) => `${e.path}: git -C ${quoted(e.top)} update-index --no-${mark} -- ${quoted(e.path)}`)),
    }))
    .filter((group) => group.sources.length > 0);
}

const differingIn = (groups) => [...new Set(groups.flatMap((group) => group.differing))];

const differsReason = (paths) =>
  `This commit is blocked: the lint reads files on disk, and these files differ on disk from what is staged:\n${cut(paths.join('\n'), OUTPUT_BUDGET)}\nFor each one, stage it with git add in a command of its own, or set the other change aside, then commit again.`;

function batches(files) {
  const all = [];
  let used = Infinity;
  for (const file of files) {
    const size = argumentBytes(file);
    if (used + size > BATCH_BYTES) {
      all.push([]);
      used = 0;
    }
    all.at(-1).push(file);
    used += size;
  }
  return all;
}

function lintPackage({ root, sources }) {
  const failures = batches(sources)
    .map((files) => runLint(root, files))
    .filter((result) => !result.ok);
  return { root, ok: failures.length === 0, output: failures.map((result) => result.output.replace(NPM_ECHO, '')).join('\n') };
}

const markedReason = (lines) =>
  `This commit is blocked: git was told to ignore changes to these staged files, so it cannot say whether the disk copy the lint reads is the staged one:\n${cut(lines.join('\n'), OUTPUT_BUDGET)}\nRun the command for each, then stage the file or set the other change aside, and commit again.`;

function cut(text, limit) {
  if (text.length <= limit) return text;
  const half = Math.floor(limit / 2);
  return `${text.slice(0, half)}\n[${text.length - 2 * half} characters cut; run the project's lint to see them all]\n${text.slice(-half)}`;
}

function violationReason(failed) {
  const each = Math.floor(OUTPUT_BUDGET / failed.length);
  const reports = failed.map(({ root, output }) => `Lint of ${root}:\n${cut(output, each)}`);
  return `This commit is blocked because the project's lint fails on the files it holds. Fix them and commit again, or stop and ask Khubaib.\n${reports.join('\n')}`;
}

const deny = (rule, text) => ({ kind: 'deny', rule, text });

function decide(input) {
  const commits = commitsOf(input);
  if (commits.length > 0 && !guardrailOn('lint-commit', input)) return switchedOff('lint-commit');
  const groups = byPackage(filesOf(commits));
  const marked = [...new Set(groups.flatMap((group) => group.marked))];
  if (marked.length > 0) return deny('ignored-change', markedReason(marked));
  const before = differingIn(groups);
  if (before.length > 0) return deny('unstaged-change', differsReason(before));
  const failed = groups.map(lintPackage).filter((result) => !result.ok);
  if (failed.length > 0) return deny('lint', violationReason(failed));
  const after = differingIn(byPackage(filesOf(commits)));
  if (after.length > 0) return deny('unstaged-change', differsReason(after));
  return { kind: 'allow' };
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main(argv) {
  let tool = 'claude';
  let input;
  const answer = (decision) => {
    const out = reply(tool, 'PreToolUse', answerFor(decision));
    record({ metaUrl: import.meta.url, argv, event: 'PreToolUse', decision, input });
    emit(out);
  };
  try {
    const parsed = toolFromArgs(argv);
    tool = parsed.tool;
    if (parsed.rest[0] !== '--commit-hook') {
      console.error('usage: lint-commit-hook.mjs --commit-hook');
      process.exitCode = 1;
      return;
    }
    input = read(tool, await readStdin());
    answer(decide(input));
  } catch (error) {
    answer({ kind: 'fault', how: 'block', text: `The lint commit gate failed, so the commit is blocked: ${cut(error.message, OUTPUT_BUDGET)}. Fix the cause, or stop and ask Khubaib to commit from his own terminal.` });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
