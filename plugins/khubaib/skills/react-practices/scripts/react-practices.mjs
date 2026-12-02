#!/usr/bin/env node
// Guard for Khubaib's React and Next practices (see ../SKILL.md). No dependencies.
//
// It runs only where the rules apply: in a project whose package.json depends on react or next,
// or on a target file that is React (.tsx or .jsx, or a file that imports react or next).
// Anywhere else it stays silent.
//
// Modes:
//   --hook           Claude Code PostToolUse hook for Edit and Write. Reads the tool call on stdin.
//                    Exits 2 with feedback for Claude when the call adds a violation. Violations the
//                    file already had pass, so older files stay editable.
//   --files <paths>  Check named files and print every violation. Exits 1 if there are any.
//   --all            Scan every React file git knows in this repo (tracked and untracked, not
//                    ignored), print each violation and a summary by kind and folder. Exits 1 if any.
//   --commit-hook    Claude Code PreToolUse hook for Bash. When the command runs `git commit`, it
//                    denies the call if the commit would add a violation, compared with the last
//                    commit. It fails closed: when the gate itself fails it exits 2, which blocks.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const SIMPLE_HOOKS = new Set(['useState', 'useId', 'useContext', 'useRef']);
// A component this small may call a couple of logic hooks itself (ruled by Khubaib, 2026-11-27).
const SMALL_COMPONENT_LINES = 40;
const SMALL_COMPONENT_HOOKS = 2;
// A class-like token: runs of non-separator characters, where a bracket group stays whole, so
// `[&>svg]:text-[11px]` is one token even though `>` separates JSX tags.
// Quotes may sit inside a bracket group, as in `before:content-['·']`.
const CLASS_TOKEN = /(?:\[[^\]\s]*\]|[^\s'"`{};<>[])+/g;
const tokensOf = (text) => text.match(CLASS_TOKEN) ?? [];
// One capital, or PascalCase with a lower-case letter, so constants such as MAX or API_URL are not components.
const PASCAL = '[A-Z](?:[A-Za-z0-9]*[a-z][A-Za-z0-9]*)?';
const COMPONENT_DECL = new RegExp(
  `^(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function\\s+(${PASCAL})\\s*[<(]|const\\s+(${PASCAL})\\s*(?::[^=\\n]+)?=\\s*(?:memo\\s*(?:<[^>\\n]*>)?\\(|forwardRef\\s*(?:<[^>\\n]*>)?\\(|<[^>\\n]*>\\s*\\(|\\(|function\\b|async\\s*\\(|[a-z_$][\\w$]*\\s*=>))`,
  'gm',
);
// A hook call: useX(...), React.useX(...) or useX<T>(...). A `function useX(` declaration is not a call.
const HOOK_CALL = /(?<![\w.$])(?<!function\s+)(?:React\.)?(use[A-Z]\w*)\s*(?:<[^>()\n]*>)?\s*\(/g;

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * Blank out comments with spaces, so offsets and line numbers still match the original text.
 * Quotes are tracked so `//` and `/*` inside strings stay. A ' or " string ends at the line break,
 * so an apostrophe in JSX text can't swallow the rest of the file.
 */
function stripComments(text) {
  let out = '';
  let quote = null;
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const next = text[i + 1];
    if (quote) {
      if (c === '\\') {
        out += text.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === quote || (c === '\n' && quote !== '`')) quote = null;
      out += c;
      i += 1;
    } else if (c === '/' && (next === '/' || next === '*')) {
      const close = next === '/' ? text.indexOf('\n', i) : text.indexOf('*/', i + 2);
      const stop = close === -1 ? text.length : next === '/' ? close : close + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else {
      if (c === '"' || c === "'" || c === '`') quote = c;
      out += c;
      i += 1;
    }
  }
  return out;
}

/** Split a class on the colons that separate variants, ignoring colons inside brackets. */
function segments(token) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < token.length; i += 1) {
    if (token[i] === '[') depth += 1;
    else if (token[i] === ']') depth -= 1;
    else if (token[i] === ':' && depth === 0) {
      out.push(token.slice(start, i));
      start = i + 1;
    }
  }
  out.push(token.slice(start));
  return out;
}

/**
 * Arbitrary value (`text-[11px]`) or arbitrary property (`[content-visibility:auto]`) in the utility,
 * the part after the last variant. Arbitrary variants such as `data-[state=open]:` pass.
 */
function isArbitrary(token) {
  const utility = segments(token).pop() ?? '';
  return /^!?-?[a-z][a-z0-9-]*-\[[^\]]+\]/.test(utility) || /^!?\[[^\]]*:[^\]]*\]!?$/.test(utility);
}

export function findArbitraryClasses(text) {
  return tokensOf(stripComments(text)).filter(isArbitrary);
}

function arbitraryHits(text) {
  const hits = [];
  stripComments(text)
    .split('\n')
    .forEach((line, i) => {
      for (const token of tokensOf(line)) if (isArbitrary(token)) hits.push({ token, line: i + 1 });
    });
  return hits;
}

function componentHits(text) {
  return [...stripComments(text).matchAll(COMPONENT_DECL)].map((m) => ({ name: m[1] ?? m[2], line: lineOf(text, m.index) }));
}

export function findMultipleComponents(text) {
  return componentHits(text).map((c) => c.name);
}

/** Local names of hooks imported from a module whose file name starts with use-: named, aliased or default. */
function importedUseNames(text) {
  const names = new Set();
  for (const m of text.matchAll(/import\s+(?:type\s+)?([^'"]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
    if (!(m[2].split('/').pop() ?? '').startsWith('use-')) continue;
    const clause = m[1];
    const named = clause.match(/\{([^}]*)\}/);
    const defaultName = clause.replace(/\{[^}]*\}/, '').replace(/,/g, ' ').trim();
    if (/^[A-Za-z_$][\w$]*$/.test(defaultName)) names.add(defaultName);
    for (const spec of named ? named[1].split(',') : []) {
      const local = spec.trim().split(/\s+as\s+/).pop()?.trim();
      if (local) names.add(local);
    }
  }
  return names;
}

function hookHits(text) {
  const allowed = importedUseNames(text);
  const hits = [];
  for (const m of stripComments(text).matchAll(HOOK_CALL)) {
    const name = m[1];
    if (SIMPLE_HOOKS.has(name) || allowed.has(name)) continue;
    hits.push({ name, line: lineOf(text, m.index) });
  }
  return hits;
}

export function findComponentHookViolations(text) {
  return hookHits(text).map((h) => h.name);
}

/** Every violation in one file's text, with its line. A .ts file can't hold JSX, so it has no components. */
export function analyze(text, file = '') {
  const violations = [];
  for (const h of arbitraryHits(text)) {
    violations.push({ rule: 'tailwind-arbitrary', key: `tailwind:${h.token}`, token: h.token, line: h.line });
  }
  const components = /\.ts$/.test(file) ? [] : componentHits(text);
  if (components.length > 1) {
    for (const c of components) violations.push({ rule: 'one-component-per-file', key: `component:${c.name}`, name: c.name, line: c.line });
  }
  const hooks = components.length > 0 ? hookHits(text) : [];
  const nonBlankLines = text.split('\n').filter((line) => line.trim() !== '').length;
  const small = nonBlankLines <= SMALL_COMPONENT_LINES && hooks.length <= SMALL_COMPONENT_HOOKS;
  if (!small) {
    for (const h of hooks) violations.push({ rule: 'logic-hook-in-component', key: `hook:${h.name}`, name: h.name, line: h.line });
  }
  return violations.sort((a, b) => a.line - b.line);
}

/** Violations in `after` that `before` did not already have. `before` null means a new file. */
export function newViolations(file, before, after) {
  const counts = new Map();
  if (before !== null) for (const v of analyze(before, file)) counts.set(v.key, (counts.get(v.key) ?? 0) + 1);
  const added = [];
  for (const v of analyze(after, file)) {
    const left = counts.get(v.key) ?? 0;
    if (left > 0) counts.set(v.key, left - 1);
    else added.push({ ...v, file });
  }
  return added;
}

export function isReactRepo(root) {
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    } catch (error) {
      throw new Error(`${pkgPath} is not valid JSON (${error.message})`, { cause: error });
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    if (deps.react || deps.next) return true;
  }
  return ['js', 'mjs', 'cjs', 'ts'].some((ext) => existsSync(join(root, `next.config.${ext}`)));
}

/** Any package.json from the file's folder up to the git root says React or Next, so monorepo roots count. */
function inReactProject(file, cache = new Map()) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (!cache.has(dir)) cache.set(dir, isReactRepo(dir));
    if (cache.get(dir)) return true;
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return false;
  }
}

const SKIP_FILE = /\.(test|spec)\.[jt]sx?$|\.d\.ts$|\.config\.[cm]?[jt]s$/;
const SOURCE_FILE = /\.[jt]sx?$/;

/** `repoIsReact` is a function, so package.json is read only for source files that need it. */
export function isReactTarget(file, content, repoIsReact) {
  const name = basename(file);
  if (SKIP_FILE.test(name) || !SOURCE_FILE.test(name)) return false;
  if (/\.[jt]sx$/.test(name)) return true;
  if (/from\s+['"](react|next(\/[^'"]*)?)['"]/.test(content)) return true;
  return repoIsReact();
}

/** The path as the session sees it: relative to its folder when inside it, absolute otherwise. */
function shown(abs, cwd) {
  const rel = relative(cwd, abs);
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? abs : rel;
}

/** Check an Edit or Write call. Returns whether the rules apply and what the call added. */
export function checkHookInput(input) {
  if (typeof input !== 'object' || input === null) throw new Error('the hook input is not a JSON object');
  if (input.tool_name !== 'Edit' && input.tool_name !== 'Write') return { applies: false, violations: [] };
  const path = input.tool_input?.file_path;
  if (typeof path !== 'string' || path === '') throw new Error(`${input.tool_name} call has no file_path`);
  const abs = isAbsolute(path) ? path : resolve(input.cwd ?? process.cwd(), path);
  const name = basename(abs);
  if (SKIP_FILE.test(name) || !SOURCE_FILE.test(name)) return { applies: false, violations: [] };
  const after = readFileSync(abs, 'utf8');
  if (!isReactTarget(abs, after, () => inReactProject(abs))) return { applies: false, violations: [] };
  // Claude Code sends the file as it was before the call: a string, or null for a new file.
  const response = input.tool_response;
  if (typeof response !== 'object' || response === null || !('originalFile' in response)) {
    throw new Error(`${input.tool_name} result has no tool_response.originalFile, so old and new violations cannot be told apart. Update Claude Code.`);
  }
  const before = response.originalFile;
  if (before !== null && typeof before !== 'string') throw new Error('tool_response.originalFile is neither text nor null');
  const violations = newViolations(shown(abs, input.cwd ?? process.cwd()), before, after);
  return { applies: true, violations };
}

// ---- git ----

/** Run git and return stdout. `allowFail` returns null on a non-zero exit instead of throwing. */
function git(cwd, args, { allowFail = false } = {}) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new Error(`could not run git (${r.error.message})`, { cause: r.error });
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${r.stderr.trim()}`);
  }
  return r.stdout;
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** Parse `git diff --name-status -z -M` into { path, oldPath } for added, copied, modified and renamed files. */
function changedFiles(out) {
  const parts = out.split('\0');
  const files = [];
  for (let i = 0; i < parts.length - 1; ) {
    const status = parts[i];
    if (status.startsWith('R') || status.startsWith('C')) {
      files.push({ oldPath: status.startsWith('R') ? parts[i + 1] : null, path: parts[i + 2] });
      i += 3;
    } else {
      if (status !== 'D') files.push({ oldPath: status === 'A' ? null : parts[i + 1], path: parts[i + 1] });
      i += 2;
    }
  }
  return files;
}

// ---- --all ----

function scanAll(cwd) {
  const top = git(cwd, ['rev-parse', '--show-toplevel'], { allowFail: true })?.trim();
  if (!top) throw new Error(`--all needs a git repo, and ${cwd} is not in one`);
  const cache = new Map();
  const names = git(top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean);
  const found = [];
  let reactFiles = 0;
  for (const name of [...new Set(names)]) {
    const abs = join(top, name);
    if (SKIP_FILE.test(basename(abs)) || !SOURCE_FILE.test(abs) || !existsSync(abs)) continue;
    const text = readFileSync(abs, 'utf8');
    if (!isReactTarget(abs, text, () => inReactProject(abs, cache))) continue;
    reactFiles += 1;
    for (const v of analyze(text, abs)) found.push({ ...v, file: shown(abs, cwd), folder: dirname(name) });
  }
  const files = new Set(found.map((v) => v.file)).size;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (found.length === 0) {
    console.log(`No violations in ${plural(reactFiles, 'React file')}.`);
    return 0;
  }
  const tally = (key) => {
    const counts = new Map();
    for (const v of found) counts.set(v[key], (counts.get(v[key]) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const table = (rows) => rows.map(([k, n]) => `  ${k.padEnd(28)} ${n}`).join('\n');
  console.log(found.map(describe).join('\n'));
  console.log(`\n${plural(found.length, 'violation')} in ${files} of ${plural(reactFiles, 'React file')}.`);
  console.log(`By kind:\n${table(tally('rule'))}`);
  console.log(`By folder:\n${table(tally('folder'))}`);
  console.log(`\n${GUIDANCE}`);
  return 1;
}

// ---- --commit-hook ----

/** Split a shell command into simple commands on unquoted ;, &, |, && and ||, and line breaks. Each is a list of words. */
export function splitCommand(command) {
  const commands = [];
  let words = [];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
  };
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < command.length) word += command[(i += 1)];
      else word += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
    } else if (c === '\\' && i + 1 < command.length) {
      word = (word ?? '') + command[(i += 1)];
    } else if (c === ';' || c === '&' || c === '|' || c === '\n' || c === '(' || c === ')') {
      endCommand();
    } else if (c === ' ' || c === '\t') {
      endWord();
    } else {
      word = (word ?? '') + c;
    }
  }
  endCommand();
  return commands;
}

// git options that take a separate value, before the subcommand and after `commit`.
const GIT_VALUE_OPTS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);
const COMMIT_VALUE_OPTS = new Set(['-m', '--message', '-F', '--file', '-C', '--reuse-message', '-c', '--reedit-message', '--author', '--date', '--cleanup', '-t', '--template', '--fixup', '--squash', '--trailer', '--pathspec-from-file', '-u', '--untracked-files']);
const STAGING = new Set(['add', 'rm', 'mv', 'stage', 'restore', 'checkout', 'apply', 'reset', 'stash', 'cherry-pick', 'revert', 'merge', 'pull', 'am']);

/** Read one simple command as git: its working folder and subcommand, or null when it isn't git. */
function readGit(words, cwd) {
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i += 1; // FOO=bar git ...
  if (i >= words.length || basename(words[i]) !== 'git') return null;
  let dir = cwd;
  for (i += 1; i < words.length && words[i].startsWith('-'); i += 1) {
    if (words[i] === '-C') dir = resolve(dir, words[i + 1] ?? '.');
    if (GIT_VALUE_OPTS.has(words[i])) i += 1;
  }
  return { dir, sub: words[i] ?? '', args: words.slice(i + 1) };
}

/** Find the `git commit` calls in a command, with the folder each runs in and how it picks its content. */
export function findCommits(command, cwd) {
  const commits = [];
  let dir = cwd;
  let staged = false; // a command before the commit changed the index or the tree
  for (const words of splitCommand(command)) {
    if (words[0] === 'cd') {
      dir = resolve(dir, words[1] ?? process.env.HOME ?? '/');
      continue;
    }
    const g = readGit(words, dir);
    if (!g) continue;
    if (STAGING.has(g.sub)) staged = true;
    if (g.sub !== 'commit') continue;
    let all = false;
    let amend = false;
    let dryRun = false;
    let paths = false;
    for (let i = 0; i < g.args.length; i += 1) {
      const a = g.args[i];
      if (a === '--') {
        paths = paths || i + 1 < g.args.length;
        break;
      }
      if (a === '--all' || a === '--include' || a === '--only') all = true;
      else if (a === '--amend') amend = true;
      else if (a === '--dry-run') dryRun = true;
      else if (COMMIT_VALUE_OPTS.has(a)) i += 1;
      else if (/^-[A-Za-z]+$/.test(a)) {
        // Short flags may be bundled (-am msg): -a stages, and m, F, C, c, t take the next word.
        if (a.includes('a') || a.includes('i') || a.includes('o')) all = true;
        if (/[mFCct]/.test(a.slice(-1))) i += 1;
      } else if (!a.startsWith('-')) paths = true;
    }
    if (!dryRun) commits.push({ dir: g.dir, worktree: staged || all || paths, amend });
  }
  return commits;
}

/** What one commit would add, as violations. Empty when it runs outside a repo or during a merge. */
function commitViolations({ dir, worktree, amend }) {
  if (!existsSync(dir)) return [];
  const top = git(dir, ['rev-parse', '--show-toplevel'], { allowFail: true })?.trim();
  if (!top) return []; // not a repo: git commit reports that itself
  for (const head of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    const path = git(top, ['rev-parse', '--git-path', head]).trim();
    if (existsSync(resolve(top, path))) return []; // the incoming side is not the agent's change
  }
  const head = git(top, ['rev-parse', '--verify', '-q', 'HEAD'], { allowFail: true })?.trim() || null;
  const parent = amend && head ? git(top, ['rev-parse', '--verify', '-q', 'HEAD^'], { allowFail: true })?.trim() || null : head;
  const base = parent ?? EMPTY_TREE;
  let files;
  if (worktree) {
    files = changedFiles(git(top, ['diff', '--name-status', '-z', '-M', base]));
    const untracked = git(top, ['ls-files', '-z', '--others', '--exclude-standard']).split('\0').filter(Boolean);
    files.push(...untracked.map((path) => ({ path, oldPath: null })));
  } else {
    files = changedFiles(git(top, ['diff', '--cached', '--name-status', '-z', '-M', base]));
  }
  const cache = new Map();
  const added = [];
  for (const { path, oldPath } of files) {
    const abs = join(top, path);
    if (SKIP_FILE.test(basename(abs)) || !SOURCE_FILE.test(abs)) continue;
    let after;
    if (worktree) {
      if (!existsSync(abs)) continue;
      after = readFileSync(abs, 'utf8');
    } else {
      after = git(top, ['show', `:${path}`]);
    }
    if (!isReactTarget(abs, after, () => inReactProject(abs, cache))) continue;
    const before = parent && oldPath ? git(top, ['show', `${parent}:${oldPath}`]) : null;
    added.push(...newViolations(shown(abs, dir), before, after));
  }
  return added;
}

/** Check a Bash call. Returns the violations its commits would add; empty when it commits nothing. */
export function checkCommitInput(input) {
  if (typeof input !== 'object' || input === null) throw new Error('the hook input is not a JSON object');
  if (input.tool_name !== 'Bash') return [];
  const command = input.tool_input?.command;
  if (typeof command !== 'string') throw new Error('Bash call has no command');
  if (!/\bgit\b/.test(command) || !/\bcommit\b/.test(command)) return [];
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  return findCommits(command, cwd).flatMap(commitViolations);
}

const GUIDANCE = [
  'Fix these before you go on (khubaib:react-practices):',
  '- One React component per file, named after the component. Split the others out.',
  '- A component file holds UI only. Move logic and effects into a use-*.ts hook. Plain state (useState, useId, useContext, useRef) can stay, and a component of 40 non-blank lines or fewer may call up to two logic hooks itself.',
  '- Tailwind: native classes and the theme scale only. No arbitrary values such as text-[11px]. Use a scale step or a token. Arbitrary variants such as data-[state=open]: are fine.',
].join('\n');

function describe(v) {
  if (v.rule === 'tailwind-arbitrary') return `${v.file}:${v.line} tailwind-arbitrary: ${v.token}`;
  if (v.rule === 'one-component-per-file') return `${v.file}:${v.line} one-component-per-file: ${v.name}`;
  return `${v.file}:${v.line} logic-hook-in-component: ${v.name}`;
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main(argv) {
  if (argv[0] === '--hook') {
    let input;
    try {
      input = JSON.parse(await readStdin());
    } catch (error) {
      throw new Error(`could not read the tool call on stdin (${error.message})`, { cause: error });
    }
    const result = checkHookInput(input);
    if (result.violations.length === 0) return 0;
    console.error(`${GUIDANCE}\n${result.violations.map(describe).join('\n')}`);
    return 2;
  }
  if (argv[0] === '--commit-hook') {
    let input;
    try {
      input = JSON.parse(await readStdin());
    } catch (error) {
      throw new Error(`could not read the tool call on stdin (${error.message})`, { cause: error });
    }
    const violations = checkCommitInput(input);
    if (violations.length === 0) return 0;
    const reason = `This commit adds React practice violations, so it is blocked. Fix them and commit again, or stop and ask Khubaib.\n${GUIDANCE}\n${violations.map(describe).join('\n')}`;
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
    return 0;
  }
  if (argv[0] === '--all') return scanAll(process.cwd());
  if (argv[0] === '--files') {
    let found = 0;
    for (const f of argv.slice(1)) {
      const abs = resolve(f);
      const text = readFileSync(abs, 'utf8');
      if (!isReactTarget(abs, text, () => inReactProject(abs))) continue;
      for (const v of analyze(text, abs)) {
        found += 1;
        console.log(describe({ ...v, file: shown(abs, process.cwd()) }));
      }
    }
    if (found) console.log(GUIDANCE);
    return found ? 1 : 0;
  }
  console.error('usage: react-practices.mjs --hook | --commit-hook | --all | --files <paths...>');
  return 1;
}

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy,
// and Node resolves the symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    if (process.argv[2] === '--commit-hook') {
      // Fail closed (Khubaib's call, 2026-12-02): exit 2 blocks the commit and hands the reason to Claude.
      console.error(`khubaib:react-practices commit gate failed, so the commit is blocked: ${error.message}. Fix the cause, or stop and ask Khubaib to commit from his own terminal.`);
      process.exitCode = 2;
    } else {
      // Exit 1, not 2: Claude Code shows exit 1 to the user without blocking the edit, while exit 2
      // would hand a guard failure to Claude as if it were a rule violation.
      console.error(`khubaib:react-practices: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
