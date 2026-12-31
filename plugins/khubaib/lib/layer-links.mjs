#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { personalDir } from './layers.mjs';
import { nearestRules, printable } from './layers-cli.mjs';
import { projectDirs, worktreeTop } from './project-layer.mjs';
import { loadRules, ruleKey } from './rules-loader.mjs';
import { readJson, stateDir, statePath, writeJsonAtomic } from './state.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'usage: setup layers [--dry-run|--check|--remove]';
const RECORD = 'layer-links.json';
const LOCK = 'layer-links.lock';
const CHANGED = "changed since outerkit wrote it. If you didn't change it, a run was stopped: move it away and run again";
const UNRECORDED = "looks like outerkit's but is not in its record, so it stays. Delete it if you don't want it, then run again";
const RULE_HEADER = '---\ndescription: Copied by outerkit. Edit the source in its layer, not this copy.\nalwaysApply: true\n---\n';
const PERSONAL_PARTS = ['skills', 'rules', 'guardrails.json', 'skills.json', 'lessons.md'];

const statOf = (path) => lstatSync(path, { throwIfNoEntry: false });
const namesIn = (dir) => (statOf(dir) === undefined ? [] : readdirSync(dir).sort());
const visibleIn = (dir) => namesIn(dir).filter((name) => !name.startsWith('.'));

function places({ env, home, cwd }) {
  const personal = personalDir(env);
  const folders = [
    { provider: 'claude', type: 'skills', dir: join(home, '.claude', 'skills') },
    { provider: 'claude', type: 'rules', dir: join(home, '.claude', 'rules') },
    { provider: 'cursor', type: 'skills', dir: join(home, '.cursor', 'skills') },
    { provider: 'cursor', type: 'rules', dir: join(home, '.cursor', 'rules') },
  ].filter(({ provider }) => statOf(join(home, `.${provider}`)) !== undefined);
  const sources = [join(personal, 'skills'), join(personal, 'rules'), join(PLUGIN_ROOT, 'rules')];
  const targets = ['claude', 'cursor'].flatMap((provider) => ['skills', 'rules'].map((type) => join(home, `.${provider}`, type)));
  return { env, home, cwd, personal, folders, sources, targets };
}

const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');

function treeOf(root, dir = root) {
  return namesIn(dir)
    .filter((name) => name !== '.DS_Store')
    .flatMap((name) => {
      const path = join(dir, name);
      const stat = lstatSync(path);
      const entry = relative(root, path);
      if (stat.isDirectory()) return [[`${entry}/`, ''], ...treeOf(root, path)];
      if (!stat.isFile()) throw new Error(`${entry} is a link or not a regular file`);
      return [[entry, hashOf(readFileSync(path))]];
    });
}

function contentOf(path) {
  const stat = statOf(path);
  if (stat === undefined) return null;
  if (stat.isSymbolicLink()) return { kind: 'link', link: readlinkSync(path) };
  if (stat.isFile()) return { kind: 'file', hash: hashOf(readFileSync(path)) };
  if (!stat.isDirectory()) return { kind: 'other' };
  try {
    return { kind: 'tree', files: treeOf(path) };
  } catch {
    return { kind: 'other' };
  }
}

const same = (left, right) => left !== null && right !== null && ['kind', 'link', 'hash', 'files'].every((key) => JSON.stringify(left[key]) === JSON.stringify(right[key]));

function personalSkills({ personal }, problems) {
  return visibleIn(join(personal, 'skills')).flatMap((name) => {
    const source = join(personal, 'skills', name);
    try {
      if (!lstatSync(source).isDirectory()) throw new Error('not a folder');
      if (!statOf(join(source, 'SKILL.md'))) throw new Error('no SKILL.md');
      treeOf(source);
      return [{ name, source }];
    } catch (error) {
      problems.push(`${source}: ${error.message}`);
      return [];
    }
  });
}

function currentProject({ cwd, home, folders }) {
  const top = folders.some(({ provider }) => provider === 'claude') ? worktreeTop(cwd) : null;
  if (top === null || realpathSync(top) === realpathSync(home)) return { root: null, folders: [], files: [] };
  const root = realpathSync(top);
  const dirs = projectDirs(realpathSync(cwd), root);
  return { root, folders: dirs, files: nearestRules(dirs) };
}

const isLink = (path) => statOf(path)?.isSymbolicLink() === true;
const linkedBelow = (base) => [join(base, '.claude'), join(base, '.claude', 'rules')].find(isLink);
const reachedThroughLink = (target) => statOf(dirname(target)) !== undefined && realpathSync(dirname(target)) !== dirname(target);

function linkedFolders({ folders }, skipped) {
  const under = (dir) => [join(dirname(dir), '.claude'), join(dirname(dir), '.claude', 'rules')].filter(isLink);
  return {
    problems: folders.map((dir) => join(dir, 'rules')).filter(isLink).map((path) => `${path} is a link, so its rules are not linked`),
    notes: folders.flatMap(under).filter((path) => !skipped.includes(path)).map((path) => `${path} is a link, so outerkit does not look in it for old rule links`),
  };
}

function danglingLinks({ env }, { root }, record) {
  if (root === null) return [];
  const { GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...clean } = env;
  const listed = spawnSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ':(glob)**/.claude/rules/*'], { encoding: 'utf8', env: clean });
  if (listed.status !== 0) throw new Error(`could not list the rule links in ${root}: ${listed.error?.message ?? listed.stderr.trim()}`, { cause: listed.error });
  return listed.stdout
    .split('\0')
    .filter(Boolean)
    .map((path) => join(root, path))
    .filter((target) => {
      const name = basename(target);
      return record[target] === undefined && isLink(target) && !reachedThroughLink(target) && readlinkSync(target) === `../../.outerkit/rules/${name}` && statOf(resolve(dirname(target), readlinkSync(target))) === undefined;
    })
    .map((target) => ({ target, action: 'remove' }));
}

const SETTINGS = join('.claude', 'settings.local.json');

function gitIn({ env }, root, args) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...clean } = env;
  const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: clean });
  if (result.status !== 0 && !(args[0] === 'check-ignore' && result.status === 1)) throw new Error(`git ${args[0]} failed in ${root}: ${result.error?.message ?? result.stderr.trim()}`, { cause: result.error });
  return result;
}

function settingsRoot(at, root) {
  const [gitDir, common] = gitIn(at, root, ['rev-parse', '--absolute-git-dir', '--path-format=absolute', '--git-common-dir']).stdout.split('\n');
  if (gitDir === common) return root;
  const [first] = gitIn(at, root, ['worktree', 'list', '--porcelain', '-z']).stdout.split('\0\0');
  const [path, ...rest] = first.split('\0');
  return rest.includes('bare') ? root : realpathSync(path.slice('worktree '.length));
}

function readSettings(file) {
  if (isLink(file)) throw new Error(`${file} is a link, so nothing is written`);
  if (statOf(file) === undefined) return null;
  let settings;
  try {
    settings = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} is not valid JSON, so nothing is written: ${error.message}`, { cause: error });
  }
  const excludes = settings?.claudeMdExcludes ?? [];
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings) || !Array.isArray(excludes) || !excludes.every((entry) => typeof entry === 'string')) throw new Error(`${file} is not a settings object with a list in claudeMdExcludes, so nothing is written`);
  return settings;
}

function settingsChange(file, wantedExcludes, recorded) {
  const settings = readSettings(file);
  const found = settings?.claudeMdExcludes ?? [];
  const ours = recorded?.excludes ?? [];
  const removed = ours.filter((entry) => !wantedExcludes.includes(entry));
  const added = wantedExcludes.filter((entry) => !found.includes(entry));
  const kept = [...ours.filter((entry) => wantedExcludes.includes(entry) && found.includes(entry)), ...added];
  const gone = removed.filter((entry) => found.includes(entry));
  const desired = { kind: 'excludes', excludes: kept, backup: null };
  if (added.length === 0 && gone.length === 0) return removed.length === 0 ? null : { kind: 'settings', action: 'forget', target: file, desired };
  const excludes = [...found.filter((entry) => !gone.includes(entry)), ...added];
  const { claudeMdExcludes, ...others } = settings ?? {};
  const next = excludes.length === 0 ? others : { ...settings, claudeMdExcludes: excludes };
  return { kind: 'settings', action: added.length > 0 ? 'exclude' : 'include', target: file, added, removed: gone, content: `${JSON.stringify(next, null, 2)}\n`, desired };
}

function settingsChanges(at, project, record) {
  if (project === null) {
    return Object.entries(record)
      .filter(([, entry]) => entry.kind === 'excludes')
      .map(([file, entry]) => settingsChange(file, [], entry));
  }
  if (project.root === null) return [];
  const file = join(settingsRoot(at, project.root), SETTINGS);
  if (project.excludes.length === 0 && record[file] === undefined) return [];
  if (linkedBelow(dirname(dirname(file))) !== undefined) return [];
  const change = settingsChange(file, project.excludes, record[file]);
  return change === null ? [] : [change];
}

function projectRules(at, { root, files }) {
  const { rules, conflicts, errors } = loadRules({ baselineDir: PLUGIN_ROOT, personalDir: at.personal, project: { files } });
  const skipped = new Set();
  const items = rules
    .filter(({ layer }) => layer === 'project')
    .flatMap(({ name }) => {
      const source = files.find((file) => basename(file) === name);
      const base = dirname(dirname(dirname(source)));
      const linked = linkedBelow(base);
      if (linked !== undefined) {
        skipped.add(linked);
        return [];
      }
      const target = join(base, '.claude', 'rules', name);
      return [{ kind: 'link', source: relative(dirname(target), source), target, ownFile: true }];
    });
  const hidden = conflicts.filter(({ winner }) => winner === 'project');
  const atRoot = root === null ? [] : loadRules({ baselineDir: PLUGIN_ROOT, personalDir: at.personal, project: { files: nearestRules([join(root, '.outerkit')]) } }).conflicts;
  const replaced = new Set(atRoot.filter(({ winner, loser }) => winner === 'project' && loser === 'personal').map(({ name }) => ruleKey(name)));
  const excludes = visibleIn(join(at.personal, 'rules'))
    .filter((name) => replaced.has(ruleKey(name)))
    .map((name) => join(at.home, '.claude', 'rules', name));
  return {
    items,
    excludes,
    skipped: [...skipped],
    problems: [...errors.filter(({ layer }) => layer === 'project').map(({ file, message }) => `${file}: ${message}`), ...[...skipped].map((path) => `${path} is a link, so nothing is written there`)],
    notes: hidden.filter(({ name }) => !replaced.has(ruleKey(name))).map(({ name, loser }) => `${name}: the ${loser} rule of this name also loads here, so Claude Code gets both`),
  };
}

function wanted(at, project) {
  const problems = [];
  const skills = personalSkills(at, problems);
  const { rules, errors } = loadRules({ baselineDir: PLUGIN_ROOT, personalDir: at.personal, project: { files: [] } });
  problems.push(...errors.map(({ file, message }) => `${file}: ${message}`));
  const roots = { baseline: PLUGIN_ROOT, personal: at.personal };
  const items = at.folders.flatMap(({ provider, type, dir }) => {
    if (type === 'skills') return skills.map(({ name, source }) => ({ kind: provider === 'claude' ? 'link' : 'tree', source, target: join(dir, name) }));
    return rules.flatMap(({ name, layer, text }) => {
      const source = join(roots[layer], 'rules', name);
      if (provider === 'claude') return [{ kind: 'link', source, target: join(dir, name) }];
      if (text.startsWith('---')) {
        problems.push(`${source}: has its own frontmatter, so it is not copied to Grok Build`);
        return [];
      }
      return [{ kind: 'file', source, target: join(dir, `outerkit-${name.slice(0, -3)}.mdc`), content: `${RULE_HEADER}${text}` }];
    });
  });
  const own = projectRules(at, project);
  const linked = linkedFolders(project, own.skipped);
  return { items: [...items, ...own.items], excludes: own.excludes, problems: [...problems, ...own.problems, ...linked.problems], notes: [...own.notes, ...linked.notes] };
}

function wantedContent({ kind, source, content }) {
  if (kind === 'link') return { kind, link: source };
  if (kind === 'file') return { kind, hash: hashOf(content) };
  return { kind, files: treeOf(source) };
}

const recordFile = ({ env }) => join(statePath(env), RECORD);
const backupRoot = ({ home }) => join(home, '.claude-setup-backup');

function readRecord(at) {
  const stored = readJson(recordFile(at));
  if (stored === null) return {};
  const inside = (path, folder) => typeof path === 'string' && resolve(path) === path && path.startsWith(`${folder}${sep}`);
  const inUserFolder = (target, entry) => at.targets.includes(dirname(target)) && ['link', 'file', 'tree'].includes(entry?.kind) && (entry.backup === null || inside(entry.backup, backupRoot(at)));
  const inProject = (target, entry) => target.endsWith(join(sep, '.claude', 'rules', basename(target))) && entry?.kind === 'link' && entry.link === `../../.outerkit/rules/${basename(target)}` && entry.backup === null;
  const inSettings = (target, entry) => target.endsWith(join(sep, SETTINGS)) && entry?.kind === 'excludes' && entry.backup === null && Array.isArray(entry.excludes) && entry.excludes.every((path) => inside(path, join(at.home, '.claude', 'rules')));
  const valid = ([target, entry]) => resolve(target) === target && (inUserFolder(target, entry) || inProject(target, entry) || inSettings(target, entry));
  if (typeof stored.entries !== 'object' || stored.entries === null || !Object.entries(stored.entries).every(valid)) throw new Error(`${recordFile(at)} is not a record this command wrote`);
  return stored.entries;
}

function writeRecord(at, entries) {
  stateDir(at.env);
  writeJsonAtomic(recordFile(at), { entries });
}

function refuseTargetsInsideSources({ folders, sources }) {
  for (const { dir } of folders) {
    if (statOf(dir) === undefined) continue;
    const real = `${realpathSync(dir)}${sep}`;
    if (sources.some((root) => statOf(root) !== undefined && real.startsWith(`${realpathSync(root)}${sep}`))) throw new Error(`${dir} is inside a layer folder, so nothing is written`);
  }
}

function changeFor(item, recorded, renamed) {
  const found = contentOf(item.target);
  const desired = wantedContent(item);
  if (found === null) return { ...item, desired, action: 'add' };
  if (!renamed && same(found, desired)) return null;
  if (recorded === undefined) return { ...item, desired, action: item.ownFile ? 'in the way' : 'back up and replace' };
  return { ...item, desired, action: same(found, recorded) ? 'rewrite' : 'left alone' };
}

function removalFor(target, recorded) {
  const found = contentOf(target);
  if (found === null) return { target, action: recorded.backup === null ? 'forget' : 'restore' };
  return { target, action: same(found, recorded) ? 'remove' : 'left alone' };
}

const sameEntry = (left, right) => {
  const [a, b] = [statOf(left), statOf(right)];
  return a !== undefined && b !== undefined && a.ino === b.ino && a.dev === b.dev;
};

function followRenames(record, items) {
  const followed = { ...record };
  const renamed = new Set();
  for (const { target } of items) {
    if (followed[target] !== undefined) continue;
    const before = Object.keys(followed).find((key) => key.toLowerCase() === target.toLowerCase() && sameEntry(key, target));
    if (before === undefined) continue;
    followed[target] = followed[before];
    delete followed[before];
    renamed.add(target);
  }
  return { record: followed, renamed };
}

function looksOurs({ personal, sources }, type, path) {
  const found = contentOf(path);
  const name = basename(path);
  if (found?.kind === 'link') return basename(found.link) === name && sources.some((root) => found.link.startsWith(`${root}${sep}`));
  if (type === 'rules') return found?.kind === 'file' && name.startsWith('outerkit-') && name.endsWith('.mdc') && readFileSync(path, 'utf8').startsWith(RULE_HEADER);
  const source = join(personal, 'skills', name);
  return found?.kind === 'tree' && statOf(source)?.isDirectory() === true && same(found, contentOf(source));
}

const unrecorded = (at, record) =>
  at.folders.flatMap(({ type, dir }) => namesIn(dir).map((name) => join(dir, name)).filter((path) => !Object.keys(record).some((key) => key.toLowerCase() === path.toLowerCase() && sameEntry(key, path)) && looksOurs(at, type, path)));

function inScope(at, { root, folders }, [target, recorded]) {
  if (at.targets.includes(dirname(target))) return true;
  if (root === null || !target.startsWith(`${root}${sep}`) || reachedThroughLink(target)) return false;
  const source = resolve(dirname(target), recorded.link);
  return statOf(source) === undefined || dirname(dirname(source)) === folders[0];
}

function plan(at, { items, excludes, problems, notes }, scope) {
  refuseTargetsInsideSources(at);
  const { record, renamed } = followRenames(readRecord(at), items);
  const targets = new Set(items.map(({ target }) => target));
  const changes = items.map((item) => changeFor(item, record[item.target], renamed.has(item.target))).filter(Boolean);
  const stale = Object.entries(record)
    .filter(([target, recorded]) => recorded.kind !== 'excludes' && !targets.has(target) && (scope === null || inScope(at, scope, [target, recorded])))
    .map(([target, recorded]) => removalFor(target, recorded));
  const dangling = scope === null ? [] : danglingLinks(at, scope, record);
  const settings = settingsChanges(at, scope === null ? null : { root: scope.root, excludes }, record);
  const strangers = unrecorded(at, record).map((target) => ({ target, action: 'unrecorded' }));
  const named = new Set(strangers.map(({ target }) => target));
  return { items, problems, notes, record, changes: [...changes.filter(({ target }) => !named.has(target)), ...stale, ...dangling, ...settings, ...strangers] };
}

function backUp(at, target, stamp) {
  const to = join(backupRoot(at), stamp, relative(at.home, target));
  mkdirSync(dirname(to), { recursive: true });
  renameSync(target, to);
}

function copyTree(source, target) {
  mkdirSync(target);
  for (const [entry] of treeOf(source)) {
    if (entry.endsWith('/')) mkdirSync(join(target, entry));
    else copyFileSync(join(source, entry), join(target, entry), constants.COPYFILE_EXCL);
  }
}

function writeItem({ kind, source, target, content }) {
  mkdirSync(dirname(target), { recursive: true });
  if (kind === 'link') symlinkSync(source, target);
  else if (kind === 'file') writeFileSync(target, content, { flag: 'wx' });
  else copyTree(source, target);
}

function writeSettings({ target, content }) {
  mkdirSync(dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(draft, content, { flag: 'wx', mode: statOf(target)?.mode });
  renameSync(draft, target);
}

function apply(at, { record, changes }, { now, say }) {
  const stamp = `${now.toISOString().replaceAll(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${process.pid}`;
  const entries = { ...record };
  for (const change of changes) {
    const { action, kind, target, desired } = change;
    if (KEPT.includes(action)) continue;
    if (kind === 'settings') {
      if (action !== 'forget') writeSettings(change);
      if (desired.excludes.length === 0) delete entries[target];
      else entries[target] = desired;
      writeRecord(at, entries);
      if (action !== 'forget') say(`wrote ${target}`);
      continue;
    }
    const kept = entries[target]?.backup ?? null;
    if (action === 'remove') rmSync(target, { recursive: true });
    if (action === 'remove' || action === 'restore' || action === 'forget') {
      const back = kept !== null && statOf(kept) !== undefined;
      if (back) {
        mkdirSync(dirname(target), { recursive: true });
        renameSync(kept, target);
      }
      delete entries[target];
      writeRecord(at, entries);
      if (action !== 'forget') say(`removed ${target}${back ? ' and restored what was there before' : ''}`);
      continue;
    }
    const backup = action === 'back up and replace' ? join(backupRoot(at), stamp, relative(at.home, target)) : kept;
    entries[target] = { ...desired, backup };
    writeRecord(at, entries);
    if (action === 'back up and replace') {
      backUp(at, target, stamp);
      say(`backed up ${target}`);
    }
    if (action === 'rewrite') rmSync(target, { recursive: true });
    writeItem(change);
    say(`${kind === 'link' ? 'linked' : 'copied'} ${target}`);
  }
}

const KEPT = ['left alone', 'unrecorded', 'in the way'];

const describe = ({ action, kind, target, added, removed }) => {
  if (kind === 'settings' && action !== 'forget') return [...added.map((path) => `leave out ${path} in ${target}: the project's rule replaces it there, in every worktree of the project`), ...removed.map((path) => `load ${path} again in ${target}`)].join('\n');
  if (action === 'left alone') return `left alone: ${target} was ${CHANGED}`;
  if (action === 'in the way') return `${target} is the project's own file, so it is not replaced`;
  if (action === 'unrecorded') return `left alone: ${target} ${UNRECORDED}`;
  if (action === 'forget') return `forget ${target}, which is gone`;
  return `${action}${kind === undefined ? '' : ` (${kind === 'link' ? 'link' : 'copy'})`} ${target}`;
};

const writes = ({ changes }) => changes.filter(({ action }) => !KEPT.includes(action));

function ignoreNote(at, planned) {
  return writes(planned)
    .filter(({ action }) => action === 'exclude')
    .map(({ target }) => [target, dirname(dirname(target))])
    .filter(([target, root]) => gitIn(at, root, ['check-ignore', '-q', target]).status === 1)
    .map(([target]) => `git does not ignore ${target}. It holds paths of this computer: add it to .gitignore or .git/info/exclude.`);
}

function projectNote(at, planned, removing) {
  if (writes(planned).every(({ kind, target }) => kind === 'settings' || at.targets.includes(dirname(target)))) return [];
  if (removing) return ["This takes outerkit's links out of every project it linked on this computer, not only this one. Commit the removal in each."];
  return ["Commit the changes in the project's .claude/rules/ folders, so a teammate and a fresh clone get the same links."];
}

function locked(at, run) {
  const lock = join(stateDir(at.env), LOCK);
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`another run may be writing (process ${readFileSync(lock, 'utf8')}). If none is, delete ${lock} and run this again`, { cause: error });
  }
  try {
    return run();
  } finally {
    rmSync(lock);
  }
}

export async function runLayers({ args, env = process.env, home = homedir(), cwd = process.cwd(), terminal, ask, write, now = new Date() }) {
  const say = (line) => write(printableLine(line, home));
  const [option, ...rest] = args;
  if (rest.length > 0 || ![undefined, '--dry-run', '--check', '--remove'].includes(option)) {
    write(USAGE);
    return 2;
  }
  try {
    const at = places({ env, home, cwd });
    const removing = option === '--remove';
    const look = () => {
      if (removing) return plan(at, { items: [], excludes: [], problems: [], notes: [] }, null);
      const project = currentProject(at);
      return plan(at, wanted(at, project), project);
    };
    const planned = look();
    const { items, problems, notes, changes } = planned;
    if (option === '--check') {
      const behind = new Set(changes.map(({ target }) => target));
      for (const { target } of items.filter((item) => !behind.has(item.target))) write(`ok\t${printableLine(target, home)}`);
      for (const change of changes) write(`fail\t${printableLine(KEPT.includes(change.action) ? describe(change) : `${change.target} is out of date (${change.action})`, home)}`);
      for (const problem of problems) write(`fail\t${printableLine(problem, home)}`);
      for (const note of notes) write(`note\t${printableLine(note, home)}`);
      return changes.length + problems.length === 0 ? 0 : 1;
    }
    if (!removing) say(`${at.personal} holds: ${PERSONAL_PARTS.flatMap((name) => (['skills', 'rules'].includes(name) ? visibleIn(join(at.personal, name)).map((file) => `${name}/${file}`) : [name].filter(() => statOf(join(at.personal, name))))).join(', ') || 'nothing'}`);
    for (const problem of problems) say(`skipped: ${problem}`);
    for (const note of notes) say(`note: ${note}`);
    for (const change of changes) for (const line of describe(change).split('\n').filter(Boolean)) say(line);
    for (const line of [...projectNote(at, planned, removing), ...ignoreNote(at, planned)]) say(line);
    if (writes(planned).length === 0) say('nothing to change');
    else if (option !== '--dry-run') {
      if (!terminal || env.CLAUDECODE || env.OUTERKIT_UNATTENDED === '1') {
        say('These changes are written only at a terminal, by you: not from a script or an agent.');
        return 1;
      }
      if ((await ask('Make these changes? Type yes: ')) !== 'yes') {
        say('nothing was changed');
        return 1;
      }
      const written = locked(at, () => {
        if (JSON.stringify(look()) !== JSON.stringify(planned)) return false;
        apply(at, planned, { now, say });
        return true;
      });
      if (!written) {
        say('Something changed while you were asked, so nothing was written. Run it again.');
        return 1;
      }
    }
    const heldBack = changes.some(({ action }) => ['unrecorded', 'in the way'].includes(action) || (action === 'left alone' && !removing));
    return problems.length === 0 && !heldBack ? 0 : 1;
  } catch (error) {
    say(`setup layers: ${error.message}`);
    return 1;
  }
}

const printableLine = (line, home) => printable(line.replaceAll(home, '~'));

async function ask(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  runLayers({ args: process.argv.slice(2), terminal, ask, write: (line) => process.stdout.write(`${line}\n`) }).then((code) => {
    process.exitCode = code;
  });
}
