import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, sessionFolder, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';
import { findLint, runLint } from './project-lint.mjs';
import { answerFor, guardrailOn, switchedOff } from './switches.mjs';
import { GIT_TIMEOUT_MS } from './workflow-ask.mjs';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const DEPENDENCY = /[\\/]node_modules[\\/]/;
const NPM_ECHO = /^\n?(?:> .*\n)+\n/;
const MAX_LINES = 30;
const MAX_CHARS = 4000;
const MAX_FAULT = 600;

const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

function firstOf(output, rest) {
  const lines = output.split('\n');
  const shown = lines.slice(0, MAX_LINES).join('\n').slice(0, MAX_CHARS);
  if (shown === output) return output;
  const total = /✖ (\d+ problems?)/.exec(output)?.[1] ?? `${lines.length} lines of output`;
  return `${shown}\n[cut: ${total} in all. ${rest}]`;
}

function repositoryOf(folder) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_CEILING_DIRECTORIES, ...env } = process.env;
  const args = ['-C', folder, 'rev-parse', '--path-format=absolute', '--git-common-dir'];
  const result = spawnSync('git', args, { encoding: 'utf8', env: { ...env, LC_ALL: 'C' }, timeout: GIT_TIMEOUT_MS });
  if (result.status === 0) return realpathSync(result.stdout.replace(/\n$/, ''));
  if (result.stderr?.includes('not a git repository')) return null;
  throw new Error(`git rev-parse --git-common-dir failed in ${folder}: ${result.error?.message ?? result.stderr.trim()}`);
}

function inSessionRepository(tool, file) {
  const session = sessionFolder(tool);
  if (session === undefined) throw new Error('the session folder is not given, so the repository of this file cannot be checked');
  const repository = repositoryOf(session);
  return repository !== null && repositoryOf(dirname(file)) === repository;
}

function lintOf(tool, path) {
  if (!existsSync(path)) return { kind: 'allow' };
  const file = realpathSync(path);
  if (!SOURCE_FILE.test(file) || DEPENDENCY.test(file) || !inSessionRepository(tool, file)) return { kind: 'allow' };
  const root = findLint(dirname(file))?.root;
  if (root === undefined) return { kind: 'allow' };
  const inside = relative(root, file);
  const result = runLint(dirname(file), [file], { onlyNamedFiles: true });
  if (result === null || result.ok) return { kind: 'allow' };
  const report = firstOf(result.output.replace(NPM_ECHO, '').trim(), `Run npm run lint -- ${quoted(inside)} in ${root} to see the rest`);
  return { kind: 'feedback', rule: 'lint', text: `The project's lint fails on ${inside}, counting problems that were there before this edit. Fix them before you go on, or stop and ask Khubaib.\n${report}` };
}

function decide(input) {
  if (input.toolName !== 'Edit' && input.toolName !== 'Write') return { kind: 'allow' };
  const path = input.toolInput?.file_path;
  if (typeof path !== 'string' || path === '') throw new Error(`${input.toolName} call has no file_path`);
  if (!guardrailOn('lint-edit', input)) return switchedOff('lint-edit');
  return lintOf(input.tool, resolve(input.cwd ?? process.cwd(), path));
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
    const out = reply(tool, 'PostToolUse', answerFor(decision));
    record({ metaUrl: import.meta.url, argv, event: 'PostToolUse', decision, input });
    emit(out);
  };
  try {
    const parsed = toolFromArgs(argv);
    tool = parsed.tool;
    if (parsed.rest[0] !== '--hook') {
      console.error('usage: lint-edit-hook.mjs --hook');
      process.exitCode = 1;
      return;
    }
    input = read(tool, await readStdin());
    answer(decide(input));
  } catch (error) {
    answer({ kind: 'fault', how: 'warn', text: `lint-edit-hook: the lint after this edit could not run: ${error.message.replace(/\s+/g, ' ').slice(0, MAX_FAULT)}` });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
