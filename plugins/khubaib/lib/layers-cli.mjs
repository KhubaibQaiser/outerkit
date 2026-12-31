#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { GUARDRAILS, isHeld } from './guardrail-registry.mjs';
import { controlChanges, layerNotes } from './layer-notes.mjs';
import { LayerError, parseSwitchFile, personalDir, projectDir, resolveSwitches } from './layers.mjs';
import { findProjectRoot, loadProjectLayer, projectDirs, worktreeTop } from './project-layer.mjs';
import { parseLock } from './project-lock.mjs';
import { loadRules, ruleKey } from './rules-loader.mjs';
import { readLayers, refuseOwnRepository } from './switches.mjs';
import { versions } from './versions.mjs';
import { queryRows, skillDir } from '../skills/skill-router/scripts/inventory.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'usage: setup show [--json|--check]';
const IDS = GUARDRAILS.map(({ id }) => id);

const exists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const tilde = (path) => path.replaceAll(homedir(), '~');
export const printable = (text) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '?');
const shown = (path) => printable(tilde(path));

const NOTHING = { state: {}, switchedOff: [], refused: [], errors: [] };

function note(layer, { refused = [], errors = [] }) {
  const [text] = layerNotes({
    resolved: { guardrails: { ...NOTHING, refused }, skills: NOTHING },
    rules: { conflicts: [], errors },
    digests: { record: 'read', changes: [], unseen: [] },
    versions: {},
  });
  return `${layer} layer: ${text}`;
}

const invalidNote = (error) => note(error.layer, { errors: [error] });
const refusedNote = (refusal) => note(refusal.layer, { refused: [refusal] });

function collector(errors, cwd) {
  return (what, run, fallback) => {
    try {
      return run();
    } catch (error) {
      if (error instanceof TypeError || error instanceof ReferenceError) throw error;
      errors.push({ layer: error.layer ?? 'project', file: error.file ?? cwd, message: error.message });
      return fallback;
    }
  };
}

function readOptional(file) {
  try {
    return exists(file) ? readFileSync(file, 'utf8') : undefined;
  } catch (error) {
    throw new LayerError(`cannot be read: ${error.message}`, { file, layer: 'personal' }, { cause: error });
  }
}

function projectFile(attempt, folder, name) {
  const file = join(folder, name);
  const text = attempt(`the project ${name}`, () => loadProjectLayer(folder, [name]).files[name], undefined);
  return text === undefined ? undefined : { text, file };
}

function readRootLock(attempt, root) {
  const errors = [];
  const lock = attempt('the project lock', () => {
    if (root === null || !lstatSync(projectDir(root), { throwIfNoEntry: false })?.isDirectory()) return null;
    const file = join(projectDir(root), 'outerkit.lock');
    const text = loadProjectLayer(projectDir(root), ['outerkit.lock']).files['outerkit.lock'];
    if (text === undefined) return null;
    try {
      return parseLock(text, file);
    } catch (error) {
      if (error.name !== 'LayerError') throw error;
      errors.push({ layer: 'project', file, message: error.message });
      return null;
    }
  }, null);
  return { lock, errors };
}

function inventory() {
  return JSON.parse(readFileSync(join(PLUGIN_ROOT, 'skill-inventory.json'), 'utf8')).skills;
}

const lockedIds = (lock) => (lock?.skills ?? []).map(({ id }) => id);

function skillSwitches(known, ids, files) {
  return resolveSwitches({
    kind: 'skills',
    registryIds: [...new Set([...known.map(({ name }) => name), ...ids])].filter((id) => !isHeld(id)),
    alwaysIds: known.filter(({ always }) => always).map(({ name }) => name),
    files,
  });
}

function switchNames({ text, file }, layer) {
  try {
    return Object.keys(parseSwitchFile(text, { file, layer, kind: 'skills' }).switches);
  } catch (error) {
    if (!(error instanceof LayerError)) throw error;
    return [];
  }
}

function pluginSkills(files, ids, { env, cwd }) {
  const asked = Object.entries(files).flatMap(([layer, found]) => switchNames(found, layer).map((name) => ({ name, layer, file: found.file })));
  const unknown = asked.filter(({ name }) => name.includes(':') && !ids.has(name));
  if (unknown.length === 0) return [];
  let rows;
  try {
    rows = queryRows(env, cwd);
  } catch (error) {
    const [{ layer, file }] = unknown;
    throw new LayerError(`installed plugins could not be listed: ${error.message}`, { file, layer }, { cause: error });
  }
  const plugins = Object.create(null);
  for (const row of rows) plugins[row.id.split('@')[0]] ??= row;
  return unknown.map(({ name }) => name).filter((name) => skillDir(name, homedir(), plugins) !== null);
}

function folderNames(dir) {
  const folder = join(dir, 'skills');
  return exists(folder) ? readdirSync(folder).filter((name) => !name.startsWith('.')) : [];
}

export function skillsInForce({ env, cwd, personal, root, folders, attempt }) {
  const files = {};
  attempt('the personal skill switches', () => {
    if (personal === null) return;
    const file = join(personal, 'skills.json');
    const text = readOptional(file);
    if (text !== undefined) files.personal = { text, file };
  });
  attempt('the project skill switches', () => {
    if (folders.length === 0) return;
    const file = join(folders[0], 'skills.json');
    const text = loadProjectLayer(folders[0], ['skills.json']).files['skills.json'];
    if (text !== undefined) files.project = { text, file };
  });
  const { lock, errors: lockErrors } = readRootLock(attempt, root);
  const known = attempt('the skill list', inventory, []);
  const ids = new Set([
    ...known.map(({ name }) => name),
    ...lockedIds(lock),
    ...attempt('the personal skills folder', () => (personal === null ? [] : folderNames(personal)), []),
  ]);
  for (const name of attempt('the installed plugins', () => pluginSkills(files, ids, { env, cwd }), [])) ids.add(name);
  const resolved = skillSwitches(known, ids, files);
  return { skills: { ...resolved, errors: [...resolved.errors, ...lockErrors] }, files, lock };
}

export function nearestRules(folders) {
  const found = new Map();
  for (const folder of folders) {
    const rules = join(folder, 'rules');
    if (!lstatSync(rules, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const name of readdirSync(rules)) if (!found.has(ruleKey(name))) found.set(ruleKey(name), join(rules, name));
  }
  return [...found.values()];
}

function ruleSet(errors, personal, folders) {
  const collect = collector(errors, PLUGIN_ROOT);
  const loaded = collect('the rules', () => loadRules({ baselineDir: PLUGIN_ROOT, personalDir: personal, project: { files: nearestRules(folders) } }), undefined);
  errors.push(...(loaded?.errors ?? []));
  return (loaded?.rules ?? []).map(({ name, layer }) => ({ name: printable(name), layer })).sort((a, b) => a.name.localeCompare(b.name));
}

const entries = (resolved, files, extra) =>
  Object.entries(resolved.state).map(([id, { state, layer, ...rest }]) => ({
    id: printable(id),
    state,
    layer,
    ...rest,
    ...extra(id),
    ...(layer !== 'baseline' && { file: shown(files[layer].file) }),
  }));

export function show({ env = process.env, cwd = process.cwd() } = {}) {
  const errors = [];
  const collect = collector(errors, cwd);
  const personal = collect('the personal folder', () => personalDir(env), undefined);
  const root = collect('the project folder', () => findProjectRoot(cwd), null);
  const folders = root === null ? [] : collect('the project folder', () => projectDirs(cwd, root), []);

  const read = readLayers(env, realpathSync(cwd));
  const guardrails = resolveSwitches({ kind: 'guardrails', registryIds: IDS, files: read.files });
  errors.push(...guardrails.errors, ...read.failed);

  const { skills, files: skillFiles, lock } = skillsInForce({ env, cwd, personal: personal ?? null, root, folders, attempt: collect });
  errors.push(...skills.errors);
  const digests = collect('the control files', () => controlChanges({ env, cwd, personalDir: personal ?? null, root, projectDirs: folders, readOnly: true }), undefined);
  const rules = personal === undefined ? [] : ruleSet(errors, personal, folders);

  const layer = (name, folder) => ({ layer: name, folder: folder === undefined ? null : shown(folder), exists: folder !== undefined && exists(folder) });
  const installed = versions();
  return {
    versions: { ...installed, lock: lock && { outerkit: lock.outerkit, baseline: lock.baseline } },
    layers: [layer('baseline', PLUGIN_ROOT), layer('personal', personal), layer('project', folders[0] ?? (root === null ? undefined : projectDir(root)))],
    guardrails: entries(guardrails, read.files, (id) => ({ held: isHeld(id) })),
    skills: entries(skills, skillFiles, () => ({})),
    rules,
    changed: digests === undefined ? null : { record: digests.record, changes: digests.changes.map(({ name, ...change }) => ({ name: printable(name), ...change })) },
    refused: [...guardrails.refused, ...skills.refused].map(refusedNote),
    invalid: [...new Set(errors.map(invalidNote))],
  };
}

function table(rows) {
  const widths = rows.reduce((max, row) => row.map((cell, i) => Math.max(cell.length, max[i] ?? 0)), []);
  return rows.map((row) => `  ${row.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd()}`);
}

const UNCOMPARED = {
  none: ['  no earlier record in this working copy'],
  damaged: ['  the record is damaged: the next session sets it aside'],
};

function changeRows(changed) {
  if (changed === null) return ['  could not be checked'];
  return UNCOMPARED[changed.record] ?? table(changed.changes.map(({ change, name, layer }) => [change, name, layer]));
}

function text({ versions: { outerkit, baseline, lock }, layers, guardrails, skills, rules, changed, refused, invalid }) {
  const section = (title, rows) => ['', title, ...(rows.length === 0 ? ['  none'] : rows)];
  return [
    `outerkit ${outerkit}, baseline ${baseline}`,
    lock === null ? 'project lock: none' : `project lock: outerkit ${lock.outerkit}, baseline ${lock.baseline}`,
    ...section('layers (the nearest wins)', table(layers.map(({ layer, folder, exists: there }) => [layer, folder ?? 'no project layer: not in a git repository', folder === null || there ? '' : 'missing']))),
    ...section('guardrails', table(guardrails.map(({ id, state, layer, held, file }) => [id, state, layer, held ? 'held' : (file ?? '')]))),
    ...section('skills', table(skills.map(({ id, state, layer, always, file }) => [id, state, layer, always ? 'always' : '', file ?? '']))),
    ...section('rules', table(rules.map(({ name, layer }) => [name, layer]))),
    ...section('control files changed since the last session', changeRows(changed)),
    ...section('refused switches', refused.map((line) => `  ${line}`)),
    ...section('invalid files', invalid.map((line) => `  ${line}`)),
    ...(invalid.length === 0 ? [] : ['', 'The state above leaves an invalid file out, as the hooks do.']),
  ].join('\n');
}

function outerkitFolders(root, cwd) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_CEILING_DIRECTORIES, ...env } = process.env;
  const listed = spawnSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ':(glob)**/.outerkit', ':(glob)**/.outerkit/**'], { encoding: 'utf8', env });
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.error?.message ?? listed.stderr.trim()}`);
  const found = listed.stdout.split('\0').filter(Boolean).map((path) => join(root, path.match(/^(?:.*?\/)??\.outerkit(?=\/|$)/s)[0]));
  const above = [];
  for (let folder = realpathSync(cwd); ; folder = dirname(folder)) {
    above.push(projectDir(folder));
    if (folder === root || folder === dirname(folder)) break;
  }
  return [...new Set([...found, ...above])].filter(exists).sort();
}

function checkFolder(folder, lock) {
  const errors = [];
  const collect = collector(errors, folder);
  const readable = collect('the folder', () => {
    if (!lstatSync(folder).isDirectory()) throw new LayerError('must be a folder, not a file or a link', { file: folder, layer: 'project' });
    refuseOwnRepository(folder, folder);
    return true;
  }, false);
  if (!readable) return { refused: [], errors };
  const files = (name) => {
    const found = projectFile(collect, folder, name);
    return found === undefined ? {} : { project: found };
  };
  const guardrails = resolveSwitches({ kind: 'guardrails', registryIds: IDS, files: files('guardrails.json') });
  const skills = skillSwitches(inventory(), lockedIds(lock), files('skills.json'));
  errors.push(...guardrails.errors, ...skills.errors);
  // loadRules needs a personal folder; this one does not exist, so no personal rule is read.
  ruleSet(errors, join(folder, 'no-personal-layer'), [folder]);
  return { refused: [...guardrails.refused, ...skills.refused], errors };
}

const notes = ({ refused, errors }) => [...new Set([...refused.map(refusedNote), ...errors.map(invalidNote)])];

export function check({ cwd = process.cwd() } = {}) {
  const top = worktreeTop(cwd);
  if (top === null) throw new Error('not a git repository, so there is no project to check');
  const root = realpathSync(top);
  const rootErrors = [];
  const { lock, errors: lockErrors } = readRootLock(collector(rootErrors, cwd), root);
  const folders = outerkitFolders(root, cwd);
  const problems = [
    ...notes({ refused: [], errors: [...rootErrors, ...lockErrors] }),
    ...folders.flatMap((folder) => {
      const inside = relative(root, dirname(folder));
      const at = inside === '' ? '' : `${printable(inside)}: `;
      return notes(checkFolder(folder, lock)).map((line) => `${at}${line}`);
    }),
  ];
  return { folders: folders.length, problems };
}

export function badPersonalRules({ env = process.env } = {}) {
  const errors = [];
  const personal = collector(errors, 'personal')('the personal folder', () => personalDir(env), undefined);
  if (personal !== undefined) ruleSet(errors, personal, []);
  return notes({ refused: [], errors: errors.filter(({ layer }) => layer === 'personal') });
}

function main([command, ...options]) {
  const [option] = options;
  if (command === 'rules' && options.length === 0) {
    const problems = badPersonalRules();
    process.stdout.write(problems.map((line) => `${line}\n`).join(''));
    return problems.length === 0 ? 0 : 1;
  }
  if (command !== 'show' || options.length > 1 || ![undefined, '--json', '--check'].includes(option)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    if (option === '--check') {
      const { folders, problems } = check();
      const summary = problems.length === 0 ? `setup show --check: ok, ${folders} .outerkit folder(s)` : `setup show --check: ${problems.length} problem(s)`;
      process.stdout.write(`${[...problems, summary].join('\n')}\n`);
      return problems.length === 0 ? 0 : 1;
    }
    const facts = show();
    process.stdout.write(`${option === '--json' ? JSON.stringify(facts, null, 2) : text(facts)}\n`);
    return facts.invalid.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`setup show: ${printable(tilde(error.message))}\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
