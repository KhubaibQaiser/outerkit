import { realpathSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';
import { commitHolds, commitsOf, git } from './quality-guard.mjs';
import { answerFor } from './switches.mjs';

const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const DECISIONS = /^docs\/plans\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/decisions\/(.+)$/u;
const NOTE_NAME = /^\d{2}-[^/]+\.md$/u;
const UNREAD =
  /(^|\/)(deno\.jsonc?|Cargo\.toml|go\.(mod|work)|pyproject\.toml|requirements[^/]*\.txt|constraints\.txt|setup\.py|Pipfile|Gemfile|composer\.json|Brewfile|Podfile|Package\.swift|build\.gradle(\.kts)?|pom\.xml|pubspec\.yaml|[^/]*\.csproj|pnpm-workspace\.yaml)$|(^|\/)requirements\/[^/]*\.txt$/u;
const MARKUP = /<[\p{L}!?/]|```|~~~/u;
const CHOSEN = /^Chosen: ((?:@[^\s@/:]+\/)?[^\s@/:]+)@(\S+?)[ \t]*$/u;
const EXACT =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(\.(0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(\+[0-9a-zA-Z-]+(\.[0-9a-zA-Z-]+)*)?$/u;
const BLANK = /^[ \t]*$/u;
const LIST_ITEM = /^\s*(?:[-*+]|\d+\.) +\S/u;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function specsOf(manifest, file) {
  const specs = new Map();
  if (manifest === null) return specs;
  if (!isObject(manifest)) throw new Error(`${file}: must be an object`);
  for (const list of LISTS) {
    if (manifest[list] === undefined) continue;
    if (!isObject(manifest[list])) throw new Error(`${file}: ${list}: must be an object`);
    for (const [name, version] of Object.entries(manifest[list])) {
      if (typeof version !== 'string') throw new Error(`${file}: ${list}.${name}: must be text`);
      if (!specs.has(name)) specs.set(name, new Set());
      specs.get(name).add(version);
    }
  }
  return specs;
}

export function newDependencies(basePackageJson, headPackageJson, file = 'package.json') {
  const before = specsOf(basePackageJson, file);
  return [...specsOf(headPackageJson, file)].flatMap(([name, versions]) =>
    [...versions].filter((version) => !before.get(name)?.has(version)).map((version) => ({ name, version })),
  );
}

const linesOf = (text) => text.split(/\r\n|\r|\n/u);

function chosenOf(text) {
  const all = linesOf(text);
  const lines = all.slice(0, all.findLastIndex((line) => !BLANK.test(line)) + 1);
  const chosen = lines.filter((line) => line.startsWith('Chosen:'));
  const separated = lines.length === 1 || BLANK.test(lines.at(-2) ?? '');
  if (chosen.length !== 1 || !lines.at(-1).startsWith('Chosen:') || !separated) return null;
  const [, name, version] = CHOSEN.exec(chosen[0]) ?? [];
  return name && EXACT.test(version) ? { name, version } : null;
}

function sectionsAt(lines, heading) {
  const starts = lines.flatMap((line, index) => (heading.test(line) ? [index] : []));
  return starts.map((start) => {
    const level = lines[start].indexOf(' ');
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => /^#+ /u.test(line) && line.indexOf(' ') <= level);
    return { heading: lines[start].trim(), body: end < 0 ? rest : rest.slice(0, end) };
  });
}

function hasTradeOffs({ body }) {
  const start = body.findIndex((line) => line.trimEnd() === 'Trade-offs:');
  return start >= 0 && LIST_ITEM.test(body.slice(start + 1).find((line) => !BLANK.test(line)) ?? '');
}

function noteProblems({ file, text }) {
  const problems = [];
  if (MARKUP.test(text)) problems.push(`${file}: markup: a note holds no HTML, angle-bracket link or code fence`);
  const sections = sectionsAt(linesOf(text), /^## Options[ \t]*$/u);
  if (sections.length !== 1) problems.push(`${file}: Options: needs exactly one "## Options" section`);
  else {
    const options = sectionsAt(sections[0].body, /^### Option\b/u);
    if (options.length < 2 || options.length > 3) {
      problems.push(`${file}: Options: needs 2 or 3 "### Option" headings, found ${options.length}`);
    }
    for (const option of options.filter((each) => !hasTradeOffs(each))) {
      problems.push(`${file}: "${option.heading}": needs a "Trade-offs:" line followed by a list`);
    }
  }
  if (!chosenOf(text)) {
    problems.push(`${file}: Chosen: the note ends with a blank line and its only line "Chosen: name@exact-version"`);
  }
  return problems;
}

function latestFor(notes, name) {
  return notes
    .filter((note) => chosenOf(note.text)?.name === name)
    .sort((a, b) => (a.file < b.file ? -1 : 1))
    .at(-1);
}

export function checkNotes({ added, notes }) {
  const problems = notes.flatMap(noteProblems);
  for (const { name, version, file = 'package.json' } of added) {
    const note = latestFor(notes, name);
    if (!note) problems.push(`${file}: ${name}@${version}: no decision note chooses ${name}`);
    else if (chosenOf(note.text).version !== version) {
      problems.push(`${note.file}: Chosen: names ${name}@${chosenOf(note.text).version}, ${file} has ${version}`);
    }
  }
  return { ok: problems.length === 0, problems };
}

function manifestIn(text, file) {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file}: is not valid JSON`, { cause: error });
  }
}

function judge({ changes, notePaths, noteText }) {
  const unread = changes
    .filter(({ path }) => UNREAD.test(path))
    .map(({ path }) => `dependency file of a kind this check does not read: ${path}`);
  const added = changes
    .filter(({ path }) => posix.basename(path) === 'package.json')
    .flatMap(({ path, before, after }) =>
      newDependencies(manifestIn(before(), path), manifestIn(after(), path), path).map((each) => ({ ...each, file: path })),
    );
  const changed = changes.filter(({ path }) => DECISIONS.test(path));
  const misnamed = changed
    .filter(({ path }) => !NOTE_NAME.test(DECISIONS.exec(path)[1]))
    .map(({ path }) => `${path}: name: must be NN-<package>.md`);
  const fresh = new Map(changed.filter(({ path }) => path.endsWith('.md')).map(({ path, after }) => [path, after()]));
  const all = added.length === 0 ? [] : notePaths().filter((path) => path.endsWith('.md') && DECISIONS.test(path));
  const notes = all.map((file) => ({ file, text: fresh.get(file) ?? noteText(file) }));
  const used = added.map(({ name }) => latestFor(notes, name)).filter(Boolean);
  const judged = new Map([...used.map((note) => [note.file, note.text]), ...fresh]);
  const { problems } = checkNotes({ added, notes: [...judged].map(([file, text]) => ({ file, text })) });
  return [...unread, ...misnamed, ...problems];
}

const wasManifest = (status, from) => status !== 'A' && status !== 'C' && posix.basename(from) === 'package.json';

const blob = (top, object) => git(top, ['cat-file', 'blob', object]);
const listed = (out) => out.split('\0').filter(Boolean);

function commitProblems(commit) {
  const held = commitHolds(commit);
  if (!held) return [];
  const { top, parent, entries } = held;
  const changes = entries.map((entry) => ({
    path: entry.path,
    before: () => (parent && wasManifest(entry.status, entry.oldPath) ? blob(top, entry.oldSha) : null),
    after: () => blob(top, entry.newSha),
  }));
  return judge({
    changes,
    notePaths: () => [...new Set([...listed(git(top, ['ls-files', '-z', '--', 'docs/plans'])), ...changes.map(({ path }) => path)])],
    noteText: (path) => blob(top, `:${path}`),
  });
}

function ciProblems(top, baseRef) {
  const base = git(top, ['merge-base', baseRef, 'HEAD']).trim();
  const fields = listed(git(top, ['diff', '--name-status', '-z', '-M', base, 'HEAD']));
  const changes = [];
  for (let index = 0; index < fields.length; ) {
    const status = fields[index][0];
    const from = fields[index + 1];
    const path = status === 'R' || status === 'C' ? fields[index + 2] : from;
    index += path === from ? 2 : 3;
    if (status === 'D') continue;
    changes.push({
      path,
      before: () => (wasManifest(status, from) ? blob(top, `${base}:${from}`) : null),
      after: () => blob(top, `HEAD:${path}`),
    });
  }
  return judge({
    changes,
    notePaths: () => listed(git(top, ['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', 'docs/plans'])),
    noteText: (path) => blob(top, `HEAD:${path}`),
  });
}

const advice = 'A new or upgraded package needs its decision note, docs/plans/<work>/decisions/NN-<package>.md.';

function decide(input) {
  const problems = commitsOf(input).flatMap(commitProblems);
  if (problems.length === 0) return { kind: 'allow' };
  return { kind: 'deny', rule: 'dependency-note', text: `This commit is blocked. ${advice} Fix these, or stop and ask Khubaib.\n${problems.join('\n')}` };
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function commitHook(tool, argv) {
  let input;
  const answer = (decision) => {
    const out = reply(tool, 'PreToolUse', answerFor(decision));
    record({ metaUrl: import.meta.url, argv, event: 'PreToolUse', decision, input });
    emit(out);
  };
  try {
    input = read(tool, await readStdin());
    answer(decide(input));
  } catch (error) {
    answer({ kind: 'fault', how: 'block', text: `The dependency note check failed, so the commit is blocked: ${error.message}. Fix the cause, or stop and ask Khubaib.` });
  }
}

async function main(argv) {
  const { tool, rest } = toolFromArgs(argv);
  if (rest[0] === '--commit-hook') return commitHook(tool, argv);
  if (rest[0] !== '--ci' || !(rest.length === 1 || (rest.length === 3 && rest[1] === '--base'))) {
    console.error('usage: dep-note-check.mjs --commit-hook | --ci [--base <ref>]');
    process.exitCode = 1;
    return;
  }
  const top = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  const problems = ciProblems(top, rest[2] ?? 'origin/main');
  if (problems.length === 0) return;
  console.error(`${advice}\n${problems.join('\n')}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
