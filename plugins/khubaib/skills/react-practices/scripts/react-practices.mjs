#!/usr/bin/env node
// Guard for Khubaib's React and Next practices (see ../SKILL.md). No dependencies.
//
// It runs only where the rules apply: in a project whose package.json depends on react or next,
// or on a target file that is React (.tsx or .jsx, or a file that imports react or next).
// Anywhere else it stays silent. One check is narrower: Reanimated imported by a file the web can load
// (rule 14) is checked only where a package.json up the tree depends on react-native-web.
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
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, fields, read, reply, toolFromArgs, withoutTool } from '../../../lib/host.mjs';
import { record } from '../../../lib/log.mjs';
import { answerFor, guardrailOn, switchedOff } from '../../../lib/switches.mjs';

// Every rule id this check reports: the fixed set the decision log takes.
export const RULES = ['one-component-per-file', 'logic-hook-in-component', 'barrel-index', 'tailwind-arbitrary', 'reanimated-on-web'];
const ruleOf = (violations) => (RULES.includes(violations[0].rule) ? violations[0].rule : undefined);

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
  `^(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function\\s+(${PASCAL})\\s*[<(]|const\\s+(${PASCAL})\\s*(?::[^=\\n]+)?=\\s*(?:(?:React\\.)?(?:memo|forwardRef)\\s*[<(]|<[^>\\n]*>\\s*\\(|\\(|function\\b|async\\s*\\(|[a-z_$][\\w$]*\\s*=>))`,
  'gm',
);
// An index file that re-exports is a barrel (rule 9), unless a package.json names it as the
// package's entry. A route or app entry named index that re-exports nothing is not a barrel.
const INDEX_FILE = /^index\.[jt]sx?$/;
const RE_EXPORT = /^\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s*)?from\s*['"]/m;
// A hook call: useX(...), React.useX(...) or useX<T>(...). A `function useX(` declaration is not a call.
const HOOK_CALL = /(?<![\w.$])(?<!function\s+)(?:React\.)?(use[A-Z]\w*)\s*(?:<[^>()\n]*>)?\s*\(/g;

const STORY_FILE = /\.stories\.[^.]+$/;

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

const stripExt = (p) => p.replace(/(\.d)?\.[cm]?[jt]sx?$/, '');

/**
 * Whether a package.json entry names `abs`. An entry may point at the build output (`dist/index.js`
 * for `src/index.ts`), at a folder (its index), leave out the extension, or hold a `*` wildcard.
 */
function entryMatches(dir, entry, abs) {
  const target = stripExt(abs);
  let path = stripExt(resolve(dir, entry));
  const BUILD = ['dist', 'lib', 'build', 'out', 'esm', 'cjs'];
  let rel = relative(dir, path).split(sep);
  if (BUILD.includes(rel[0])) {
    rel = rel.slice(1);
    if (['esm', 'cjs', 'types'].includes(rel[0])) rel = rel.slice(1); // dist/esm/index.js, dist/cjs/index.js
    path = join(dir, 'src', ...rel);
  }
  const candidates = [path, join(path, 'index')];
  if (path.includes('*')) {
    const [head, ...tails] = path.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(`^${head}(.+)${tails.join('(?:\\1)')}$`);
    return pattern.test(target) || pattern.test(join(target, '..'));
  }
  return candidates.includes(target);
}

// Where the package.json and next.config files are read from: the disk, or an earlier commit.
const DISK = { has: existsSync, read: (path) => readFileSync(path, 'utf8'), list: (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) };

/** The same reads, answered by the files of `rev` in the repository at `top`. */
export function committed(top, rev) {
  let paths;
  const inRev = (path) => relative(top, path).split(sep).join('/');
  const all = () => (paths ??= new Set(git(top, ['ls-tree', '-r', '-z', '--name-only', rev]).split('\0').filter(Boolean)));
  const list = (dir) => {
    const prefix = inRev(dir) && `${inRev(dir)}/`;
    const entries = new Map();
    for (const path of all()) {
      if (!path.startsWith(prefix)) continue;
      const [name, ...rest] = path.slice(prefix.length).split('/');
      entries.set(name, { name, isDirectory: () => rest.length > 0, isFile: () => rest.length === 0 });
    }
    return [...entries.values()];
  };
  return { has: (path) => all().has(inRev(path)), read: (path) => git(top, ['cat-file', 'blob', `${rev}:${inRev(path)}`]), list };
}

/**
 * Whether `abs` is the public entry of its nearest package: the file its package.json names in
 * main, module, types, typings, browser or exports. Stops at the first package.json above the file.
 */
export function isPackageEntry(abs, files = DISK) {
  for (let dir = dirname(abs); ; dir = dirname(dir)) {
    const pkgPath = join(dir, 'package.json');
    if (files.has(pkgPath)) {
      let pkg;
      try {
        pkg = JSON.parse(files.read(pkgPath));
      } catch (error) {
        throw new Error(`${pkgPath} is not valid JSON (${error.message})`, { cause: error });
      }
      if (pkg === null) throw new Error(`${pkgPath} does not hold an object`);
      const entries = [];
      const collect = (v) => {
        if (typeof v === 'string') entries.push(v);
        else if (v && typeof v === 'object') Object.values(v).forEach(collect);
      };
      [pkg.main, pkg.module, pkg.types, pkg.typings, pkg.browser, pkg.exports].forEach(collect);
      return entries.some((e) => entryMatches(dir, e, abs));
    }
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return false;
  }
}

const NATIVE_FILE = /\.(native|ios|android)\.[cm]?[jt]sx?$/;
// A runtime import of Reanimated: `import`, `export … from`, `require()` or `import()`. `import type` has no runtime effect and passes.
const REANIMATED_IMPORT =
  /^[ \t]*(?:import\s+(?!type\b)(?:[^'";]*?\bfrom\s*)?|export\s+(?!type\b)[^'";]*?\bfrom\s*)['"]react-native-reanimated['"]|\b(?:require|import)\s*\(\s*['"]react-native-reanimated['"]/m;

function depsAt(dir, files) {
  const pkgPath = join(dir, 'package.json');
  if (!files.has(pkgPath)) return null;
  let pkg;
  try {
    pkg = JSON.parse(files.read(pkgPath));
  } catch (error) {
    throw new Error(`${pkgPath} is not valid JSON (${error.message})`, { cause: error });
  }
  return { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
}

/**
 * Whether the web can load `abs`: a package.json from its folder up to the git root depends on
 * react-native-web. The files of an Expo app itself (the nearest package.json depends on expo) are
 * native screens and are left alone.
 */
export function buildsForWeb(abs, files = DISK) {
  let nearest = true;
  for (let dir = dirname(abs); ; dir = dirname(dir)) {
    const deps = depsAt(dir, files);
    if (deps) {
      if (nearest && deps.expo) return false;
      nearest = false;
      if (deps['react-native-web']) return true;
    }
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return false;
  }
}

/** Every violation in one file's text, with its line. `abs`, when known, lets a package entry pass the barrel rule and turns on the Reanimated rule. */
export function analyze(text, file = '', abs = null, files = DISK) {
  const violations = [];
  for (const h of arbitraryHits(text)) {
    violations.push({ rule: 'tailwind-arbitrary', key: `tailwind:${h.token}`, token: h.token, line: h.line });
  }
  if (INDEX_FILE.test(basename(file)) && RE_EXPORT.test(stripComments(text)) && !(abs && isPackageEntry(abs, files))) {
    violations.push({ rule: 'barrel-index', key: 'barrel-index', line: 1 });
  }
  if (abs && !NATIVE_FILE.test(basename(file))) {
    const bare = stripComments(text);
    const hit = REANIMATED_IMPORT.exec(bare);
    if (hit && buildsForWeb(abs, files)) violations.push({ rule: 'reanimated-on-web', key: 'reanimated-on-web', line: lineOf(bare, hit.index + hit[0].search(/\S/)) });
  }
  const components = /\.ts$/.test(file) ? [] : componentHits(text);
  if (components.length > 1 && !STORY_FILE.test(file)) {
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
export function newViolations(file, before, after, abs = null, from = { file, abs }) {
  const counts = new Map();
  if (before !== null) for (const v of analyze(before, from.file, from.abs, from.files)) counts.set(v.key, (counts.get(v.key) ?? 0) + 1);
  const added = [];
  for (const v of analyze(after, file, abs)) {
    const left = counts.get(v.key) ?? 0;
    if (left > 0) counts.set(v.key, left - 1);
    else added.push({ ...v, file });
  }
  return added;
}

export function isReactRepo(root, files = DISK) {
  const pkgPath = join(root, 'package.json');
  if (files.has(pkgPath)) {
    let pkg;
    try {
      pkg = JSON.parse(files.read(pkgPath));
    } catch (error) {
      throw new Error(`${pkgPath} is not valid JSON (${error.message})`, { cause: error });
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    if (deps.react || deps.next) return true;
  }
  return ['js', 'mjs', 'cjs', 'ts'].some((ext) => files.has(join(root, `next.config.${ext}`)));
}

/** Any package.json from the file's folder up to the git root says React or Next, so monorepo roots count. */
function inReactProject(file, cache = new Map(), files = DISK) {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (!cache.has(dir)) cache.set(dir, isReactRepo(dir, files));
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

/** Check an Edit or Write call, as read by the host edge. Returns whether the rules apply and what the call added. */
export function checkHookInput(input) {
  if (typeof input.raw !== 'object' || input.raw === null) throw new Error('the hook input is not a JSON object');
  if (input.toolName !== 'Edit' && input.toolName !== 'Write') return { applies: false, violations: [] };
  const path = input.toolInput?.file_path;
  if (typeof path !== 'string' || path === '') throw new Error(`${input.toolName} call has no file_path`);
  const abs = isAbsolute(path) ? path : resolve(input.cwd ?? process.cwd(), path);
  const name = basename(abs);
  if (SKIP_FILE.test(name) || !SOURCE_FILE.test(name)) return { applies: false, violations: [] };
  const after = readFileSync(abs, 'utf8');
  if (!isReactTarget(abs, after, () => inReactProject(abs))) return { applies: false, violations: [] };
  // Claude Code sends the file as it was before the call: a string, or null for a new file.
  const response = input.toolResponse;
  if (typeof response !== 'object' || response === null || !('originalFile' in response)) {
    throw new Error(`${input.toolName} result has no ${fields[input.tool].toolResponse}.originalFile, so old and new violations cannot be told apart. Update Claude Code.`);
  }
  const before = response.originalFile;
  if (before !== null && typeof before !== 'string') throw new Error(`${fields[input.tool].toolResponse}.originalFile is neither text nor null`);
  const violations = newViolations(shown(abs, input.cwd ?? process.cwd()), before, after, abs);
  return { applies: true, violations };
}

// ---- git ----

/** Run git and return stdout. `allowFail` returns null on a non-zero exit instead of throwing. */
function git(cwd, args, { allowFail = false, env = process.env } = {}) {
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
function rawDiff(out) {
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

/** Read many blobs with one `git cat-file --batch`, so a large commit costs one process, not two per file. */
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
    // A submodule or a folder named like a source file is not a file to read.
    if (SKIP_FILE.test(basename(abs)) || !SOURCE_FILE.test(abs) || !existsSync(abs) || !statSync(abs).isFile()) continue;
    const text = readFileSync(abs, 'utf8');
    if (!isReactTarget(abs, text, () => inReactProject(abs, cache))) continue;
    reactFiles += 1;
    for (const v of analyze(text, abs, abs)) found.push({ ...v, file: shown(abs, cwd), folder: dirname(name) });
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

// Stands in for the unknown text a $(...) or backtick substitution produces, inside the outer word.
const SUBST = '\u0001';

// A variable is followed only when bash and zsh both must read it as the text written: a value with
// nothing to split, glob or expand, set by the command's first statements.
const ASSIGNMENT = String.raw`[A-Za-z_]\w*=(?:"\/[\w./@+,-]*"|'\/[\w./@+,-]*'|\/[\w./@+,-]*)`;
const ASSIGNING = new RegExp(String.raw`(${ASSIGNMENT}(?:[ \t]+${ASSIGNMENT})*)(?=[ \t]*(?:[;\n]|&&|$)|[ \t]+#)`, 'y');
const BEFORE_ASSIGNING = /(?:[ \t\n;]+|&&|#[^\n]*|set(?:[ \t]+(?:-[eux]*o[ \t]+pipefail|-[eux]+))+(?=[ \t]*(?:[;\n]|&&)))/y;
// Names the shell sets or guards itself, or reads as a number, where an assignment can do more than set text.
const SHELL_NAMES = /^(?:_|REPLY|RANDOM|SECONDS|LINENO|HISTCMD|PWD|OLDPWD|HOME|IFS|UID|EUID|GID|EGID|PPID|USERNAME|SHLVL|OPTIND|OPTARG|FUNCNAME|DIRSTACK|GROUPS|PIPESTATUS|SHELLOPTS|BASHOPTS|BASH\w*|EPOCH\w*|ZSH\w*|status|pipestatus|path|cdpath|fpath|manpath|module_path|argv|ARGC|MATCH|match|MBEGIN|MEND|LINES|COLUMNS|HISTSIZE|SAVEHIST|TMOUT|KEYTIMEOUT|FUNCNEST|LISTMAX|MAILCHECK|LOGCHECK|DIRSTACKSIZE|ERRNO|TTYIDLE|BAUD|options|commands|functions|aliases|galiases|saliases|builtins|reswords|parameters|signals|history|historywords|widgets|keymaps|modules|dirstack|usernames|userdirs|nameddirs|jobstates|jobtexts|jobdirs|errnos|sysparams|termcap|terminfo|patchars|langinfo|psvar|watch|mailpath|zsh_eval_context|funcstack|functrace)$/;
// `$NAME` or `${NAME}` used as is: in zsh `$R:h`, `$R[1]` and `$R(:h)` change the value, and a glob
// after it picks a folder the gate can't.
const REFERENCE = String.raw`\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))(?=$|["'\s;&|)>]|\/[\w./@+,-]*(?=$|["'\s;&|)>$]))`;

// The only commands a variable is followed beside: programs, which can't change the shell's variables,
// and the few builtins that don't. Anything else may, so it leaves every variable unknown.
const HARMLESS = new Set([
  ':', 'awk', 'basename', 'bash', 'caffeinate', 'cat', 'cd', 'chmod', 'cp', 'curl', 'cut', 'date', 'diff', 'dirname', 'du', 'df', 'echo', 'env', 'false',
  'find', 'gh', 'git', 'grep', 'gtimeout', 'head', 'jq', 'ln', 'ls', 'make', 'mkdir', 'mv', 'nice', 'node', 'nohup', 'npm', 'npx', 'pnpm', 'popd',
  'pushd', 'pwd', 'python', 'python3', 'realpath', 'rg', 'rm', 'rmdir', 'sed', 'sh', 'shasum', 'sleep', 'sort', 'tail', 'tee', 'timeout', 'touch', 'tr',
  'true', 'uniq', 'wc', 'xargs', 'yarn', 'zsh',
]);
const PROGRAM_PATH = /^[\w./-]*\/[\w.-]+$/; // a command named by its path is never a builtin
// Expansions that can assign while a harmless command's words are read.
const ASSIGNING_EXPANSION = /\(\(|\$\[|\$[=~^+#]*(?:\w+|[@*?$!#-])\[|\$\{(?!\w+\})|\{\w+\}[<>]/;
// Forms that leave variables unknown.
const DOLLARS_BEFORE_QUOTE = /\$\$['"]/;

/** Whether one parsed command leaves every variable in `values` as it is. */
function leavesAlone(words, values) {
  let i = 0;
  for (; i < words.length; i += 1) {
    const [, name, value] = /^([A-Za-z_]\w*)=(.*)$/s.exec(words[i]) ?? [];
    if (name === undefined) break;
    // A value holding =, ++ or -- is arithmetic to a numeric variable.
    if (values.has(name) || SHELL_NAMES.test(name) || /=|\+\+|--/.test(value)) return false;
  }
  const [command, ...args] = words.slice(i);
  if (command === undefined || command === '(' || command === ')') return true;
  if (command === 'set') return args.every((a) => /^(-[eux]+|-[eux]*o|pipefail)$/.test(a));
  if (command === 'exit') return args.every((a) => /^\d+$/.test(a));
  return HARMLESS.has(command) || PROGRAM_PATH.test(command);
}

/** The `NAME=/literal/path` assignments that are certain to hold for the whole of `command`. */
function literalPaths(command) {
  const values = new Map();
  const repeated = new Set();
  let at = 0;
  let chained = false;
  const take = (pattern) => {
    pattern.lastIndex = at;
    const match = pattern.exec(command);
    if (match) at = pattern.lastIndex;
    return match?.[0];
  };
  for (;;) {
    const skipped = take(BEFORE_ASSIGNING);
    if (skipped !== undefined) {
      chained ||= skipped === '&&';
      continue;
    }
    const statement = take(ASSIGNING);
    if (statement === undefined) break;
    for (const [assignment] of statement.matchAll(new RegExp(ASSIGNMENT, 'g'))) {
      const [name, value] = assignment.split(/=(.*)/s);
      if (values.has(name)) repeated.add(name);
      values.set(name, value.replace(/^["']|["']$/g, ''));
    }
  }
  if (values.has('IFS')) return new Map(); // it changes how an unquoted value is split
  for (const name of values.keys()) if (repeated.has(name) || SHELL_NAMES.test(name)) values.delete(name);
  if (values.size === 0) return values;
  const rest = command.slice(at);
  const joined = rest.replace(/\\\n/g, ''); // the shell joins continued lines before it reads them
  // A lone & puts the whole && list, assignment included, in a background subshell.
  const commands = splitCommand(rest);
  const unknown = ASSIGNING_EXPANSION.test(joined) || DOLLARS_BEFORE_QUOTE.test(joined) || commands.bracketAfterVariable || (chained && /(?<![&<>|])&(?![&>])/.test(joined)) || !commands.every((words) => leavesAlone(words, values));
  return unknown ? new Map() : values;
}

/**
 * Split a shell command into simple commands, each a list of words. Splits on unquoted ;, &, |
 * and line breaks. A subshell, `$(...)` (also inside double quotes) and backticks open with a `(`
 * command and close with a `)` command, so a caller can scope `cd` to them. A substitution leaves
 * SUBST in the outer word, and the outer command carries on after it. Redirection targets, heredoc
 * bodies, `#` comments and arithmetic are dropped. A variable in `values` is replaced by its path
 * where the shell would expand it. Throws on a quote, bracket or backtick that
 * never closes, because then the command can't be read.
 */
export function splitCommand(command, values = new Map()) {
  const len = command.length;
  const commands = [];
  const stack = []; // open contexts: { ctx: '"' | '$(' | '`' | '(', outer?: saved state of the outer command }
  const heredocs = [];
  let words = [];
  let word = null;
  let skipWord = false; // the next word is a redirection target
  let heredocWord = false; // the next word is a heredoc delimiter
  let stripTabs = false;
  const unclosed = (what) => new Error(`the command has a ${what} that never closes, so the gate cannot read it. Close it, or put the message in a file and use git commit -F <file>`);
  const add = (text) => {
    word = (word ?? '') + text;
  };
  const endWord = () => {
    if (word !== null) {
      if (heredocWord) heredocs.push({ delim: word, strip: stripTabs });
      else if (!skipWord) words.push(word);
      heredocWord = false;
      skipWord = false;
    }
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
  };
  const openGroup = () => {
    endCommand();
    stack.push({ ctx: '(' });
    commands.push(['(']);
  };
  // A substitution runs its own commands, then the outer command goes on with SUBST in its word.
  const openSubstitution = (ctx) => {
    stack.push({ ctx, outer: { words, word, skipWord, heredocWord } });
    words = [];
    word = null;
    skipWord = false;
    heredocWord = false;
    commands.push(['(']);
  };
  const close = () => {
    endCommand();
    const { outer } = stack.pop();
    commands.push([')']);
    if (outer) {
      ({ words, skipWord, heredocWord } = outer);
      word = (outer.word ?? '') + SUBST;
    }
  };
  /** From the first `(` of `((` or `$((`, the index of the `)` that ends the arithmetic. */
  const arithmeticEnd = (start) => {
    let depth = 0;
    for (let j = start; j < len; j += 1) {
      if (command[j] === '(') depth += 1;
      if (command[j] === ')') depth -= 1;
      if (depth === 0) return j;
    }
    throw unclosed('((');
  };
  const reference = new RegExp(REFERENCE, 'y');
  /** At `$((`, `$(`, a backtick or a known variable, read it and return the index to go on from. -1 when none starts here. */
  const expansion = (i) => {
    if (command[i] === '$' && command[i + 1] === '(' && command[i + 2] === '(') {
      add(SUBST);
      return arithmeticEnd(i + 1);
    }
    if (command[i] === '$' && command[i + 1] === '(') {
      openSubstitution('$(');
      return i + 1;
    }
    if (command[i] === '`') {
      openSubstitution('`');
      return i;
    }
    reference.lastIndex = i;
    const match = reference.exec(command);
    const value = values.get(match?.[1] ?? match?.[2]);
    if (value !== undefined) {
      add(value);
      return reference.lastIndex - 1;
    }
    return -1;
  };
  const lineEnd = (i) => {
    const end = command.indexOf('\n', i);
    return end === -1 ? len : end;
  };
  /** After a line break at `i`, skip the bodies of the heredocs that line opened. Returns the new index. */
  const skipHeredocs = (i) => {
    while (heredocs.length) {
      const { delim, strip } = heredocs.shift();
      while (i < len) {
        const end = lineEnd(i + 1);
        const line = command.slice(i + 1, end);
        i = end;
        if ((strip ? line.replace(/^\t+/, '') : line) === delim) break;
      }
    }
    return i;
  };
  for (let i = 0; i < len; i += 1) {
    const c = command[i];
    const next = command[i + 1];
    const ctx = stack[stack.length - 1]?.ctx;
    if (ctx === '"') {
      if (c === '"') {
        stack.pop();
      } else if (c === '\\' && next !== undefined) {
        add(next);
        i += 1;
      } else {
        const resume = expansion(i);
        if (resume === -1) add(c);
        else i = resume;
      }
      continue;
    }
    if ((c === '`' && ctx === '`') || (c === ')' && (ctx === '$(' || ctx === '('))) {
      close();
      continue;
    }
    if (c === "'") {
      const end = command.indexOf("'", i + 1);
      if (end === -1) throw unclosed('quote');
      add(command.slice(i + 1, end));
      i = end;
      continue;
    }
    if (c === '$' && next === "'") {
      // ANSI-C quoting, $'it\'s': a backslash keeps the next character.
      let value = '';
      let j = i + 2;
      while (j < len && command[j] !== "'") {
        if (command[j] === '\\' && j + 1 < len) j += 1;
        value += command[j];
        j += 1;
      }
      if (j >= len) throw unclosed('quote');
      add(value);
      i = j;
      continue;
    }
    if (c === '"') {
      stack.push({ ctx: '"' });
      word ??= '';
      continue;
    }
    if (c === '(' && next === '(' && word === null && words.every((w) => PREFIX.has(w) || w === 'for')) {
      i = arithmeticEnd(i); // (( x = 1 << 2 )), also after if, while or for: arithmetic, not a subshell with a heredoc
      continue;
    }
    const resume = expansion(i);
    if (resume !== -1) {
      i = resume;
      continue;
    }
    if (c === '(' && word?.includes('$')) {
      const end = arithmeticEnd(i); // keeps the brackets in their word, so the word stays unknown
      add(command.slice(i, end + 1));
      i = end;
      commands.bracketAfterVariable = true;
    } else if (c === '(') {
      openGroup();
    } else if (c === ')') {
      endCommand(); // a stray ), as in a case pattern
    } else if (c === '#' && word === null) {
      i = lineEnd(i) - 1; // a comment runs to the line break, which still ends the command
    } else if (c === '\\' && next !== undefined) {
      if (next !== '\n') add(next); // backslash-newline continues the line
      i += 1;
    } else if (c === '<' || c === '>') {
      if (next === '(') {
        // Process substitution, <(...) or >(...): like $(...), the outer command goes on after it.
        endWord();
        openSubstitution('(');
        i += 1;
        continue;
      }
      const fileDescriptor = word !== null && /^\d+$/.test(word); // the 2 in 2>&1
      if (fileDescriptor) word = null;
      else endWord();
      if (c === '<' && next === '<' && command[i + 2] !== '<') {
        i += 1;
        stripTabs = command[i + 1] === '-';
        if (stripTabs) i += 1;
        heredocWord = true;
        continue;
      }
      while ('<>|'.includes(command[i + 1] ?? 'x')) i += 1;
      if (command[i + 1] === '&') {
        i += 1;
        while (/[\d-]/.test(command[i + 1] ?? '')) i += 1; // >&2, >&-
        continue;
      }
      skipWord = true;
    } else if (c === '\n') {
      endCommand();
      i = skipHeredocs(i);
    } else if (c === ';' || c === '&' || c === '|') {
      endCommand();
    } else if (c === ' ' || c === '\t') {
      endWord();
    } else {
      add(c);
    }
  }
  if (stack.length) throw unclosed(stack[stack.length - 1].ctx === '"' ? 'quote' : stack[stack.length - 1].ctx);
  endCommand();
  return commands;
}

// Words that can stand before the real command: shell keywords and wrappers.
const PREFIX = new Set(['then', 'do', 'else', 'if', 'elif', 'while', 'until', '{', '!', 'time', 'env', 'command', 'builtin', 'exec', 'nohup', 'sudo', 'xargs', 'timeout', 'gtimeout', 'nice', 'gnice', 'ionice', 'caffeinate', 'stdbuf', 'chronic']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
// Wrapper flags that take the next word as their value, so it isn't read as the command.
const WRAPPER_VALUE_FLAGS = {
  env: ['-u', '-C', '-S', '--unset', '--chdir', '--split-string'],
  sudo: ['-u', '-g', '-h', '-C', '-p', '-U', '-r', '-t', '-D', '--user', '--group', '--host'],
  xargs: ['-I', '-n', '-L', '-P', '-d', '-E', '-s', '-a'],
  time: ['-f', '-o'],
  timeout: ['-s', '-k', '--signal', '--kill-after'],
  nice: ['-n', '--adjustment'],
  gtimeout: ['-s', '-k', '--signal', '--kill-after'],
  gnice: ['-n', '--adjustment'],
  ionice: ['-c', '-n', '-p', '--class', '--classdata'],
};
// Wrappers that take plain arguments before the command: timeout's duration.
const WRAPPER_ARGS = { timeout: 1, gtimeout: 1 };
// git options that take a separate value before the subcommand.
const GIT_VALUE_OPTS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);
// Long commit options that take the next word as their value when written without `=`.
const COMMIT_VALUE_OPTS = new Set(['--message', '--file', '--reuse-message', '--reedit-message', '--author', '--date', '--cleanup', '--template', '--fixup', '--squash', '--trailer', '--pathspec-from-file']);
// Long commit options whose content comes from the working tree, not only the index.
const COMMIT_WORKTREE_OPTS = new Set(['--all', '--include', '--only', '--patch', '--interactive', '--pathspec-from-file']);
const STAGING = new Set(['add', 'rm', 'mv', 'stage', 'restore', 'checkout', 'switch', 'apply', 'reset', 'stash', 'cherry-pick', 'revert', 'merge', 'pull', 'am']);

/** Drop leading assignments, keywords and wrappers (`FOO=1`, `then`, `env -u X`, `timeout 30`). */
function stripPrefix(words) {
  let wrapper = null;
  let args = 0;
  let i = 0;
  for (; i < words.length; i += 1) {
    const w = words[i];
    if (PREFIX.has(w)) {
      wrapper = w;
      args = WRAPPER_ARGS[w] ?? 0;
    } else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) {
      continue;
    } else if (wrapper && w.startsWith('-')) {
      if (WRAPPER_VALUE_FLAGS[wrapper]?.includes(w)) i += 1; // the flag's value
    } else if (args > 0) {
      args -= 1;
    } else {
      break;
    }
  }
  return words.slice(i);
}

/** A folder as the gate tracks it: a path, or null with the reason it can't be known. */
const known = (path) => ({ path, why: null });
const unknownFolder = (what) => ({
  path: null,
  why: `the gate cannot tell which folder \`${what.replaceAll(SUBST, '$(...)')}\` goes to. Use a literal path, as in git -C /path/to/repo commit`,
});

/** The folder `cd <target>` or `git -C <target>` reaches from `from`. */
function moveTo(from, target, what) {
  const home = process.env.HOME;
  if (target === '~' || target.startsWith('~/')) return home ? known(resolve(home, target.slice(2))) : unknownFolder(what);
  if (target === '' || target === '-' || /^~|[$`]/.test(target) || target.includes(SUBST)) return unknownFolder(what);
  if (isAbsolute(target)) return known(target);
  return from.path === null ? from : known(resolve(from.path, target));
}

/** The folder after `cd [-L|-P|-e|-@] [--] [dir]` or `pushd [dir]`. */
function changeFolder(folder, [name, ...args]) {
  let k = 0;
  while (args[k]?.startsWith('-') && args[k] !== '-') {
    k += 1;
    if (args[k - 1] === '--') break;
  }
  const target = args[k];
  if (target === undefined) return name === 'cd' ? moveTo(folder, '~', 'cd') : unknownFolder(name); // a bare pushd swaps the top two folders
  if (name === 'pushd' && /^[+-]\d/.test(target)) return unknownFolder(`pushd ${target}`);
  return moveTo(folder, target, `${name} ${target}`);
}

/** Read one simple command as git: its folder and subcommand, or null when it isn't git. */
function readGit(words, folder) {
  if (words.length === 0 || basename(words[0]) !== 'git') return null;
  let at = folder;
  let i = 1;
  let namesRepo = false;
  for (; i < words.length && words[i].startsWith('-'); i += 1) {
    const [name, value] = words[i].split(/=(.*)/s);
    namesRepo ||= name === '--git-dir';
    if (name === '-C' || name === '--work-tree') {
      const target = value ?? words[i + 1] ?? '.';
      at = moveTo(at, target, `git ${name} ${target}`);
    }
    if (GIT_VALUE_OPTS.has(name) && value === undefined) i += 1;
  }
  return { folder: at, sub: words[i] ?? '', args: words.slice(i + 1), namesRepo };
}

/** `git checkout -b x` and `git switch -c x` make a branch at HEAD and change neither the index nor the tree. */
const createsBranchAtHead = ({ sub, args }) =>
  args.length <= 2 && ((sub === 'checkout' && /^-[bB]$/.test(args[0] ?? '')) || (sub === 'switch' && /^(-[cC]|--create|--force-create)$/.test(args[0] ?? '')));

/** How a commit's arguments pick its content. */
function readCommitArgs(args) {
  let worktree = false;
  let amend = false;
  let dryRun = false;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--') {
      worktree ||= i + 1 < args.length;
      break;
    }
    if (a.startsWith('--')) {
      const [name, value] = a.split(/=(.*)/s);
      if (COMMIT_WORKTREE_OPTS.has(name)) worktree = true;
      if (name === '--amend') amend = true;
      if (name === '--dry-run') dryRun = true;
      if (COMMIT_VALUE_OPTS.has(name) && value === undefined) i += 1;
    } else if (a.startsWith('-') && a.length > 1) {
      // Bundled short flags, read left to right: a, i, o and p take content from the working tree;
      // m, F, C, c and t take a value, the rest of the word or the next one; u and S take only an
      // attached value. Either way the rest of the word is that value, not more flags.
      for (let j = 1; j < a.length; j += 1) {
        const f = a[j];
        if ('aiop'.includes(f)) worktree = true;
        if ('mFCct'.includes(f)) {
          if (j === a.length - 1) i += 1;
          break;
        }
        if ('uS'.includes(f)) break;
      }
    } else {
      worktree = true; // a pathspec commits those files from the working tree
    }
  }
  return { worktree, amend, dryRun };
}

/**
 * Find the `git commit` calls in a command, with the folder each runs in and how it picks its
 * content. Throws when a commit runs in a folder the gate can't know, as after `cd $DIR`.
 */
export function findCommits(command, cwd, start = known(cwd), follow = true) {
  const commits = [];
  const saved = [];
  let folder = start;
  let staged = false; // a command before the commit changed the index or the tree
  let mayMakeRepo = false;
  const nested = (inner) => {
    commits.push(...findCommits(inner, cwd, folder, false).map((c) => ({ ...c, worktree: c.worktree || staged, ...(staged && { staged }), ...(mayMakeRepo && { mayMakeRepo }) })));
    mayMakeRepo = true;
    if (/\bgit\b/.test(inner)) staged = true;
  };
  for (const raw of splitCommand(command, follow ? literalPaths(command) : new Map())) {
    if (raw.length === 1 && raw[0] === '(') {
      saved.push(folder);
      continue;
    }
    if (raw.length === 1 && raw[0] === ')') {
      folder = saved.pop() ?? folder;
      continue;
    }
    const words = stripPrefix(raw);
    if (words[0] === 'cd' || words[0] === 'pushd') {
      folder = changeFolder(folder, words);
      continue;
    }
    if (words[0] === 'popd') {
      folder = unknownFolder('popd');
      continue;
    }
    if (words[0] === 'eval') {
      nested(words.slice(1).join(' '));
      continue;
    }
    if (SHELLS.has(basename(words[0] ?? ''))) {
      const flag = words.findIndex((w, i) => i > 0 && /^-[a-z]*c[a-z]*$/.test(w));
      if (flag !== -1 && words[flag + 1] !== undefined) nested(words[flag + 1]);
      mayMakeRepo = true; // a script file, too
      continue;
    }
    const g = readGit(words, folder);
    if (!g) {
      mayMakeRepo ||= words.length > 0;
      continue;
    }
    if (g.sub === 'commit') {
      const { worktree, amend, dryRun } = readCommitArgs(g.args);
      if (!dryRun && g.folder.path === null) throw new Error(g.folder.why);
      const namesRepo = g.namesRepo || raw.slice(0, -words.length).some((w) => w.startsWith('GIT_DIR='));
      if (!dryRun) commits.push({ dir: g.folder.path, worktree: staged || worktree, amend, ...(staged && { staged }), ...(mayMakeRepo && { mayMakeRepo }), ...(namesRepo && { namesRepo }) });
    }
    if (['init', 'clone', 'worktree', 'submodule'].includes(g.sub)) mayMakeRepo = true;
    if (STAGING.has(g.sub) && !createsBranchAtHead(g)) staged = true;
  }
  return commits;
}

/**
 * The top folder of the repository a commit runs in, or null when git commit will report there is none.
 * Throws when the folder can't be checked yet but the commit could still work.
 */
export function repositoryOf({ dir, mayMakeRepo, namesRepo }) {
  const later = 'so the gate cannot check this commit. Create it first, then commit in a second command';
  if (!existsSync(dir)) throw new Error(`the folder ${dir} does not exist, ${later}`);
  const top = git(dir, ['rev-parse', '--show-toplevel'], { allowFail: true })?.trim();
  if (!top && mayMakeRepo && !namesRepo) throw new Error(`the folder ${dir} is not a Git repository, ${later}`);
  return top || null;
}

/** What one commit would add, as violations. Empty when it runs outside a repo or during a merge. */
function commitViolations(commit) {
  const { dir, worktree, amend } = commit;
  const top = repositoryOf(commit);
  if (!top) return [];
  for (const head of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    if (existsSync(resolve(top, git(top, ['rev-parse', '--git-path', head]).trim()))) return []; // the incoming side is not the agent's change
  }
  const head = git(top, ['rev-parse', '--verify', '-q', 'HEAD'], { allowFail: true })?.trim() || null;
  const parent = amend && head ? git(top, ['rev-parse', '--verify', '-q', 'HEAD^'], { allowFail: true })?.trim() || null : head;
  let env = process.env;
  let scratch = null;
  try {
    if (worktree) {
      // Stage everything into a throwaway copy of the index, so renames pair up the way they will
      // once the command stages them. The real index is never touched.
      scratch = mkdtempSync(join(tmpdir(), 'rp-index-'));
      const index = join(scratch, 'index');
      const real = resolve(top, git(top, ['rev-parse', '--git-path', 'index']).trim());
      if (existsSync(real)) copyFileSync(real, index);
      env = { ...process.env, GIT_INDEX_FILE: index };
      git(top, ['add', '-A'], { env });
    }
    const entries = rawDiff(git(top, ['diff', '--cached', '--raw', '-z', '-M', parent ?? EMPTY_TREE], { env })).filter(
      // Skip deletions, unmerged paths, submodules and symlinks: none of them is source to read.
      (e) => 'ACMRT'.includes(e.status) && REGULAR_FILE.test(e.newMode) && SOURCE_FILE.test(e.path) && !SKIP_FILE.test(basename(e.path)),
    );
    const before = (e) => (parent && e.status !== 'A' && e.status !== 'C' && REGULAR_FILE.test(e.oldMode) ? e.oldSha : null);
    const blobs = readBlobs(top, entries.flatMap((e) => [e.newSha, before(e)].filter(Boolean)));
    const cache = new Map();
    const was = parent && committed(top, parent);
    const wasCache = new Map();
    const added = [];
    for (const e of entries) {
      const abs = join(top, e.path);
      const after = blobs.get(e.newSha);
      if (!isReactTarget(abs, after, () => inReactProject(abs, cache))) continue;
      const old = before(e);
      const fromAbs = join(top, e.oldPath);
      const renamed = e.status === 'R';
      // A renamed file's old text counts only where the old path was checked too, by that path's rules as the commit before had them.
      const counted = old && (!renamed || isReactTarget(fromAbs, blobs.get(old), () => inReactProject(fromAbs, wasCache, was)));
      added.push(...newViolations(shown(abs, dir), counted ? blobs.get(old) : null, after, abs, { file: shown(fromAbs, dir), abs: fromAbs, files: renamed ? was : undefined }));
    }
    return added;
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}

/** Check a Bash call. Returns the violations its commits would add; empty when it commits nothing. */
export function checkCommitInput(input) {
  if (typeof input.raw !== 'object' || input.raw === null) throw new Error('the hook input is not a JSON object');
  if (input.toolName !== 'Bash') return [];
  const command = input.toolInput?.command;
  if (typeof command !== 'string') throw new Error('Bash call has no command');
  if (!/\bgit\b/.test(command) || !/\bcommit\b/.test(command)) return [];
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  return findCommits(command, cwd).flatMap(commitViolations);
}

const GUIDANCE = [
  'Fix these before you go on (khubaib:react-practices):',
  '- One React component per file, named after the component. Split the others out.',
  '- A component file holds UI only. Move logic and effects into a use-*.ts hook. Plain state (useState, useId, useContext, useRef) can stay, and a component of 40 non-blank lines or fewer may call up to two logic hooks itself.',
  '- No barrel index files: import each name from the file that defines it, and delete the index. A package\'s public entry (named in its package.json) is the exception.',
  '- Tailwind: native classes and the theme scale only. No arbitrary values such as text-[11px]. Use a scale step or a token. Arbitrary variants such as data-[state=open]: are fine.',
  '- Motion: Reanimated is for native. In a project that also builds for the web, import it only in a .native file (use-x.native.ts beside use-x.ts), and give the web file CSS or the Web Animations API.',
].join('\n');

function describe(v) {
  if (v.rule === 'tailwind-arbitrary') return `${v.file}:${v.line} tailwind-arbitrary: ${v.token}`;
  if (v.rule === 'one-component-per-file') return `${v.file}:${v.line} one-component-per-file: ${v.name}`;
  if (v.rule === 'barrel-index') return `${v.file}:${v.line} barrel-index`;
  if (v.rule === 'reanimated-on-web') return `${v.file}:${v.line} reanimated-on-web`;
  return `${v.file}:${v.line} logic-hook-in-component: ${v.name}`;
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

/** The decision of a hook mode (--hook or --commit-hook) for its input. `seen.input` keeps the input for the log. */
async function hookDecision(mode, tool, seen) {
  let input;
  try {
    input = read(tool, await readStdin());
    seen.input = input;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`could not read the tool call on stdin (${error.message})`, { cause: error });
  }
  const id = mode === '--hook' ? 'react-practices-edit' : 'react-practices-commit';
  if (!guardrailOn(id, input)) return switchedOff(id);
  if (mode === '--hook') {
    const result = checkHookInput(input);
    if (result.violations.length === 0) return { kind: 'allow' };
    return { kind: 'feedback', rule: ruleOf(result.violations), text: `${GUIDANCE}\n${result.violations.map(describe).join('\n')}` };
  }
  const violations = checkCommitInput(input);
  if (violations.length === 0) return { kind: 'allow' };
  const reason = `This commit adds React practice violations, so it is blocked. Fix them and commit again, or stop and ask Khubaib.\n${GUIDANCE}\n${violations.map(describe).join('\n')}`;
  return { kind: 'deny', rule: ruleOf(violations), text: reason, newline: true };
}

/** The command-line modes, which are not hooks. Returns the exit code. */
async function main(argv) {
  if (argv[0] === '--all') return scanAll(process.cwd());
  if (argv[0] === '--files') {
    let found = 0;
    for (const f of argv.slice(1)) {
      const abs = resolve(f);
      const text = readFileSync(abs, 'utf8');
      if (!isReactTarget(abs, text, () => inReactProject(abs))) continue;
      for (const v of analyze(text, abs, abs)) {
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
  const argv = process.argv.slice(2);
  let tool = 'claude'; // until --tool is read, so a bad flag still fails the way its mode fails
  let rest = argv;
  const seen = {};
  // Only a hook run is logged; --files and --all are command-line runs.
  const hookRun = ['--hook', '--commit-hook'].includes(withoutTool(argv).args[0]);
  const answer = (event, decision) => {
    const out = reply(tool, event, answerFor(decision));
    if (hookRun) record({ metaUrl: import.meta.url, argv, event, decision, input: seen.input });
    emit(out);
  };
  try {
    ({ tool, rest } = toolFromArgs(argv));
    if (rest[0] === '--hook' || rest[0] === '--commit-hook') {
      answer(rest[0] === '--hook' ? 'PostToolUse' : 'PreToolUse', await hookDecision(rest[0], tool, seen));
    } else {
      process.exitCode = await main(rest);
    }
  } catch (error) {
    // The mode is the first argument after --tool; if --tool itself was bad, any --commit-hook counts.
    const gate = rest === argv ? argv.includes('--commit-hook') : rest[0] === '--commit-hook';
    if (gate) {
      // Fail closed (Khubaib's call, 2026-12-02): exit 2 blocks the commit and hands the reason to Claude.
      answer('PreToolUse', { kind: 'fault', how: 'block', text: `khubaib:react-practices commit gate failed, so the commit is blocked: ${error.message}. Fix the cause, or stop and ask Khubaib to commit from his own terminal.` });
    } else {
      // Exit 1, not 2: Claude Code shows exit 1 to the user without blocking the edit, while exit 2
      // would hand a guard failure to Claude as if it were a rule violation.
      answer('PostToolUse', { kind: 'fault', how: 'warn', text: `khubaib:react-practices: ${error.message}` });
    }
  }
}
