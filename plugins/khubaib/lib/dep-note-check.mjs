import { realpathSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';
import { commitHolds, commitsOf, git, rawDiff } from './quality-guard.mjs';
import { answerFor } from './switches.mjs';

const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const DECISIONS = /^docs\/plans\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\/decisions\/(.+)$/u;
const NOTE_NAME = /^\d{2}-[^/]+\.md$/u;
const REGULAR_FILE = /^100(644|755)$/u;
const UNREAD =
  /(^|\/)(deno\.jsonc?|Cargo\.toml|go\.(mod|work)|pyproject\.toml|requirements[^/]*\.txt|constraints\.txt|setup\.py|Pipfile|Gemfile|composer\.json|Brewfile|Podfile|package\.(yaml|json5)|Package\.swift|build\.gradle(\.kts)?|pom\.xml|pubspec\.yaml|[^/]*\.csproj)$|(^|\/)requirements\/[^/]*\.txt$/iu;
const SKIPPED = /(^|\/)(pnpm-workspace\.yaml|\.yarnrc\.yml)$/iu;
const SKIPPED_NAMES = ['pnpm-workspace.yaml', '.yarnrc.yml'];
const WORKSPACE = /^workspace:[^@/]*$/u;
const MARKUP = /<[\p{L}!?/]|```|~~~/u;
const CHOSEN = /^Chosen: ((?:@[^\s@/:]+\/)?[^\s@/:]+)@(\S+?)[ \t]*$/u;
const EXACT =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(\.(0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(\+[0-9a-zA-Z-]+(\.[0-9a-zA-Z-]+)*)?$/u;
const BLANK = /^[ \t]*$/u;
const LIST_ITEM = /^\s*(?:[-*+]|\d+\.) +\S/u;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const ALIAS = /^npm:((?:@[^\s@/]+\/)?[^\s@/]+)@(.+)$/u;
const UNFOLLOWED = [
  [/^catalog:/u, (spec) => `"${spec}" points to a catalog that no package.json holds`],
  [/^\$/u, (spec) => `"${spec}" names no direct dependency`],
  [/^bundled$/u, () => 'is bundled and is not a dependency'],
  [/^workspace:/u, (spec) => `"${spec}" names no package of this repository`],
];

function entriesOf(value, file, field) {
  if (value === undefined) return [];
  if (!isObject(value)) throw new Error(`${file}: ${field}: must be an object`);
  return Object.entries(value);
}

function textOf(value, file, field) {
  if (typeof value !== 'string') throw new Error(`${file}: ${field}: must be text`);
  return value;
}

const textsOf = (value, file, field) => entriesOf(value, file, field).map(([key, spec]) => [key, textOf(spec, file, `${field}.${key}`)]);

const nameOf = (selector) => {
  const at = selector.indexOf('@', 1);
  return at < 0 ? selector : selector.slice(0, at);
};
const pnpmTarget = (key) => nameOf(key.split(/(?<=[^ |@])>/u).at(-1).replace(/:(prod|optional|peer)$/u, ''));
const yarnTarget = (key) => nameOf(key.match(/(?:@[^/]+\/)?[^/]+/gu)?.at(-1) ?? key);

function npmOverrides(value, file, field, parent) {
  return entriesOf(value, file, field).flatMap(([key, spec]) => {
    const name = key === '.' && parent ? parent : nameOf(key);
    const at = `${field}.${key}`;
    return isObject(spec) ? npmOverrides(spec, file, at, name) : [[name, textOf(spec, file, at)]];
  });
}

function catalogsIn(manifest, file) {
  const found = new Map();
  const places = [['', manifest], ['workspaces.', isObject(manifest?.workspaces) ? manifest.workspaces : {}]];
  for (const [prefix, place] of places) {
    const named = entriesOf(place?.catalogs, file, `${prefix}catalogs`).map(([name, map]) => [name, map, `${prefix}catalogs.${name}`]);
    const unnamed = place?.catalog === undefined ? [] : [['default', place.catalog, `${prefix}catalog`]];
    for (const [name, map, field] of [...unnamed, ...named]) {
      found.set(name, [...(found.get(name) ?? []), ...textsOf(map, file, field)]);
    }
  }
  return found;
}

function bundledNames(manifest, file) {
  return ['bundleDependencies', 'bundledDependencies'].flatMap((field) => {
    const value = manifest[field] ?? false;
    if (typeof value === 'boolean') return [];
    if (!Array.isArray(value) || value.some((name) => typeof name !== 'string')) {
      throw new Error(`${file}: ${field}: must be a list of names or true or false`);
    }
    return value;
  });
}

function specsOf(manifest, file, outerCatalogs = () => new Map()) {
  const specs = new Map();
  if (manifest === null) return specs;
  if (!isObject(manifest)) throw new Error(`${file}: must be an object`);
  const direct = LISTS.flatMap((list) => textsOf(manifest[list], file, list));
  const directSpecs = new Map(direct);
  const own = catalogsIn(manifest, file);
  const catalogs = () => (own.size > 0 ? own : outerCatalogs());
  const overrides = [
    ...npmOverrides(manifest.overrides, file, 'overrides'),
    ...textsOf(manifest.pnpm?.overrides, file, 'pnpm.overrides').map(([key, spec]) => [pnpmTarget(key), spec]),
    ...textsOf(manifest.resolutions, file, 'resolutions').map(([key, spec]) => [yarnTarget(key), spec]),
  ].map(([name, spec]) => [name, spec.startsWith('$') ? (directSpecs.get(spec.slice(1)) ?? spec) : spec]);
  const bundled = bundledNames(manifest, file)
    .filter((name) => !directSpecs.has(name))
    .map((name) => [name, 'bundled']);
  for (const [name, spec] of [...direct, ...overrides, ...[...own.values()].flat(), ...bundled]) {
    if (spec === '-') continue;
    const held = spec.startsWith('catalog:') ? new Map(catalogs().get(spec.slice('catalog:'.length) || 'default')).get(name) : spec;
    const version = held ?? spec;
    const [, realName, realVersion] = ALIAS.exec(version) ?? [null, name, version];
    if (!specs.has(realName)) specs.set(realName, new Set());
    specs.get(realName).add(realVersion);
  }
  return specs;
}

export function newDependencies(basePackageJson, headPackageJson, file = 'package.json', outerCatalogs = {}) {
  const before = specsOf(basePackageJson, file, outerCatalogs.before);
  return [...specsOf(headPackageJson, file, outerCatalogs.after)].flatMap(([name, versions]) =>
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
  for (const { name, version, file = 'package.json', elsewhere = false } of added) {
    const unfollowed = elsewhere ? undefined : UNFOLLOWED.find(([pattern]) => pattern.test(version));
    const note = latestFor(notes, name);
    if (unfollowed) problems.push(`${file}: ${name}: ${unfollowed[1](version)}`);
    else if (!note) problems.push(`${file}: ${name}@${version}: no decision note chooses ${name}`);
    else if (!elsewhere && chosenOf(note.text).version !== version) {
      problems.push(`${note.file}: Chosen: names ${name}@${chosenOf(note.text).version}, ${file} has ${version}`);
    }
  }
  return { ok: problems.length === 0, problems };
}

function manifestIn(text, file) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file}: is not valid JSON`, { cause: error });
  }
}

const isManifest = (path) => posix.basename(path).toLowerCase() === 'package.json';
const blob = (top, object) => git(top, ['cat-file', 'blob', object]);
const listed = (out) => out.split('\0').filter(Boolean);

function problemsBetween(top, base, head) {
  const changes = rawDiff(git(top, ['diff', '--raw', '-z', '-M', base, head])).filter(({ status }) => status !== 'D');
  const unread = changes
    .filter(({ path }) => UNREAD.test(path))
    .map(({ path }) => `dependency file of a kind this check does not read: ${path}`);
  const manifests = changes.filter(({ path }) => isManifest(path));
  const linked = manifests
    .filter(({ newMode }) => !REGULAR_FILE.test(newMode))
    .map(({ path }) => `${path}: is not a plain file, so this check cannot read it`);
  const catalogsAt = (rev, path) => () => {
    for (let folder = posix.dirname(path); ; folder = posix.dirname(folder)) {
      const file = posix.join(folder, 'package.json');
      const text = git(top, ['cat-file', 'blob', `${rev}:${file}`], { allowFail: true });
      const found = text === null ? new Map() : catalogsIn(manifestIn(text, file), file);
      if (found.size > 0 || folder === '.') return found;
    }
  };
  const has = (folder, file) => git(top, ['cat-file', '-e', `${head}:${posix.join(folder, file)}`], { allowFail: true }) !== null;
  const heldElsewhere = (path) => {
    if (catalogsAt(head, path)().size > 0) return false;
    for (let folder = posix.dirname(path); ; folder = posix.dirname(folder)) {
      if (SKIPPED_NAMES.some((file) => has(folder, file))) return true;
      if (folder === '.') return false;
    }
  };
  const inRepository = (name) => {
    const found = git(top, ['grep', '-z', '-l', '-F', '-e', JSON.stringify(name), head, '--', ':(glob)**/package.json'], { allowFail: true });
    return listed(found ?? '').some((object) => manifestIn(blob(top, object), object.slice(head.length + 1))?.name === name);
  };
  const added = manifests
    .filter(({ newMode }) => REGULAR_FILE.test(newMode))
    .flatMap(({ path, oldPath, status, oldMode }) => {
      const existed = status !== 'A' && status !== 'C' && isManifest(oldPath) && REGULAR_FILE.test(oldMode);
      const before = existed ? manifestIn(blob(top, `${base}:${oldPath}`), oldPath) : null;
      const outer = { before: catalogsAt(base, oldPath), after: catalogsAt(head, path) };
      return newDependencies(before, manifestIn(blob(top, `${head}:${path}`), path), path, outer)
        .filter(({ name, version }) => !(WORKSPACE.test(version) && inRepository(name)))
        .map((each) => ({ ...each, file: path, ...(each.version.startsWith('catalog:') && heldElsewhere(path) && { elsewhere: true }) }));
    });
  const notices = changes
    .filter(({ path }) => SKIPPED.test(path))
    .map(({ path }) => `dependency-note: ${path} is not read, so packages added there have no checked note`);
  const changed = changes.filter(({ path }) => DECISIONS.test(path));
  const misnamed = changed
    .filter(({ path }) => !NOTE_NAME.test(DECISIONS.exec(path)[1]))
    .map(({ path }) => `${path}: name: must be NN-<package>.md`);
  const read = (file) => ({ file, text: blob(top, `${head}:${file}`) });
  const all = added.length === 0 ? [] : listed(git(top, ['ls-tree', '-r', '-z', '--name-only', head, '--', 'docs/plans']));
  const notes = all.filter((path) => path.endsWith('.md') && DECISIONS.test(path)).map(read);
  const used = added.map(({ name }) => latestFor(notes, name)).filter(Boolean);
  const fresh = changed.filter(({ path }) => path.endsWith('.md')).map(({ path }) => read(path));
  const judged = new Map([...used, ...fresh].map((note) => [note.file, note]));
  const { problems } = checkNotes({ added, notes: [...judged.values()] });
  return { problems: [...unread, ...linked, ...misnamed, ...problems], notices };
}

function commitProblems(commit) {
  const held = commitHolds(commit, { exact: true });
  return held ? problemsBetween(held.top, held.base, held.tree) : { problems: [], notices: [] };
}

function ciProblems(top, baseRef) {
  return problemsBetween(top, git(top, ['merge-base', baseRef, 'HEAD']).trim(), 'HEAD');
}

const advice = 'A new or upgraded package needs its decision note, docs/plans/<work>/decisions/NN-<package>.md.';

function decide(input) {
  const results = commitsOf(input).map(commitProblems);
  const problems = results.flatMap((result) => result.problems);
  const notices = [...new Set(results.flatMap((result) => result.notices))];
  if (problems.length === 0) return notices.length === 0 ? { kind: 'allow' } : { kind: 'stand', notice: notices.join('\n') };
  return { kind: 'deny', rule: 'dependency-note', text: `This commit is blocked. ${advice} Fix these, or stop and ask Khubaib.\n${[...problems, ...notices].join('\n')}` };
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
  const { problems, notices } = ciProblems(top, rest[2] ?? 'origin/main');
  for (const notice of notices) console.log(notice);
  if (problems.length === 0) return;
  console.error(`${advice}\n${problems.join('\n')}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
