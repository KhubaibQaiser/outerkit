#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { GUARDRAILS, isHeld } from './guardrail-registry.mjs';
import { layerNotes } from './layer-notes.mjs';
import { LayerError, personalDir, projectDir, resolveSwitches } from './layers.mjs';
import { findProjectRoot, loadProjectLayer, projectDirs } from './project-layer.mjs';
import { parseLock } from './project-lock.mjs';
import { loadRules, ruleKey } from './rules-loader.mjs';
import { readLayers } from './switches.mjs';
import { versions } from './versions.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'usage: setup show [--json|--check]';
const IDS = GUARDRAILS.map(({ id }) => id);

const exists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const tilde = (path) => path.replaceAll(homedir(), '~');
const printable = (text) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '?');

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

function attempt(errors, layer, file, load) {
  try {
    return load();
  } catch (error) {
    if (error instanceof TypeError || error instanceof ReferenceError) throw error;
    errors.push({ layer, file: error.file ?? file, message: error.message });
    return undefined;
  }
}

function readOptional(file) {
  try {
    return exists(file) ? readFileSync(file, 'utf8') : undefined;
  } catch (error) {
    throw new LayerError(`cannot be read: ${error.message}`, { file, layer: 'personal' }, { cause: error });
  }
}

function projectFile(errors, folder, name) {
  const file = join(folder, name);
  const text = attempt(errors, 'project', file, () => loadProjectLayer(folder, [name]).files[name]);
  return text === undefined ? undefined : { text, file };
}

function readLock(errors, root) {
  const found = root === null ? undefined : projectFile(errors, projectDir(root), 'outerkit.lock');
  return found === undefined ? null : (attempt(errors, 'project', found.file, () => parseLock(found.text, found.file)) ?? null);
}

function inventory() {
  return JSON.parse(readFileSync(join(PLUGIN_ROOT, 'skill-inventory.json'), 'utf8')).skills;
}

function skillSwitches(errors, files, lock, extra = []) {
  const known = inventory();
  const resolved = resolveSwitches({
    kind: 'skills',
    registryIds: [...new Set([...known.map(({ name }) => name), ...(lock?.skills ?? []).map(({ id }) => id), ...extra])].filter((id) => !isHeld(id)),
    alwaysIds: known.filter(({ always }) => always).map(({ name }) => name),
    files,
  });
  errors.push(...resolved.errors);
  return resolved;
}

function nearestRules(folders) {
  const found = new Map();
  for (const folder of folders) {
    const rules = join(folder, 'rules');
    if (!lstatSync(rules, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const name of readdirSync(rules)) if (!found.has(ruleKey(name))) found.set(ruleKey(name), join(rules, name));
  }
  return [...found.values()];
}

function ruleSet(errors, personal, folders) {
  const loaded = attempt(errors, 'project', PLUGIN_ROOT, () => loadRules({ baselineDir: PLUGIN_ROOT, personalDir: personal, project: { files: nearestRules(folders) } }));
  errors.push(...(loaded?.errors ?? []));
  return (loaded?.rules ?? []).map(({ name, layer }) => ({ name: printable(name), layer })).sort((a, b) => a.name.localeCompare(b.name));
}

function personalSkills(errors, dir) {
  const folder = join(dir, 'skills');
  return attempt(errors, 'personal', folder, () => (exists(folder) ? readdirSync(folder).filter((name) => !name.startsWith('.')) : [])) ?? [];
}

const entries = (resolved, files, extra) =>
  Object.entries(resolved.state).map(([id, { state, layer, ...rest }]) => ({
    id: printable(id),
    state,
    layer,
    ...rest,
    ...extra(id),
    ...(layer !== 'baseline' && { file: tilde(files[layer].file) }),
  }));

export function show({ env = process.env, cwd = process.cwd() } = {}) {
  const errors = [];
  const personal = attempt(errors, 'personal', 'personal', () => personalDir(env));
  const root = attempt(errors, 'project', cwd, () => findProjectRoot(cwd)) ?? null;
  const folders = root === null ? [] : (attempt(errors, 'project', cwd, () => projectDirs(cwd, root)) ?? []);

  const read = readLayers(env, realpathSync(cwd));
  const guardrails = resolveSwitches({ kind: 'guardrails', registryIds: IDS, files: read.files });
  errors.push(...guardrails.errors, ...read.failed);

  const skillFiles = {};
  if (personal !== undefined) {
    const file = join(personal, 'skills.json');
    const text = attempt(errors, 'personal', file, () => readOptional(file));
    if (text !== undefined) skillFiles.personal = { text, file };
  }
  const projectSkills = folders.length === 0 ? undefined : projectFile(errors, folders[0], 'skills.json');
  if (projectSkills !== undefined) skillFiles.project = projectSkills;
  const lock = readLock(errors, root);
  const skills = skillSwitches(errors, skillFiles, lock, personal === undefined ? [] : personalSkills(errors, personal));
  const rules = personal === undefined ? [] : ruleSet(errors, personal, folders);

  const layer = (name, folder) => ({ layer: name, folder: folder === undefined ? null : tilde(folder), exists: folder !== undefined && exists(folder) });
  const installed = versions();
  return {
    versions: { ...installed, lock: lock && { outerkit: lock.outerkit, baseline: lock.baseline } },
    layers: [layer('baseline', PLUGIN_ROOT), layer('personal', personal), layer('project', folders[0] ?? (root === null ? undefined : projectDir(root)))],
    guardrails: entries(guardrails, read.files, (id) => ({ held: isHeld(id) })),
    skills: entries(skills, skillFiles, () => ({})),
    rules,
    refused: [...guardrails.refused, ...skills.refused].map(refusedNote),
    invalid: [...new Set(errors.map(invalidNote))],
  };
}

function table(rows) {
  const widths = rows.reduce((max, row) => row.map((cell, i) => Math.max(cell.length, max[i] ?? 0)), []);
  return rows.map((row) => `  ${row.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd()}`);
}

function text({ versions: { outerkit, baseline, lock }, layers, guardrails, skills, rules, refused, invalid }) {
  const section = (title, rows) => ['', title, ...(rows.length === 0 ? ['  none'] : rows)];
  return [
    `outerkit ${outerkit}, baseline ${baseline}`,
    lock === null ? 'project lock: none' : `project lock: outerkit ${lock.outerkit}, baseline ${lock.baseline}`,
    ...section('layers (the nearest wins)', table(layers.map(({ layer, folder, exists: there }) => [layer, folder ?? 'no project layer: not in a git repository', folder === null || there ? '' : 'missing']))),
    ...section('guardrails', table(guardrails.map(({ id, state, layer, held, file }) => [id, state, layer, held ? 'held' : (file ?? '')]))),
    ...section('skills', table(skills.map(({ id, state, layer, always, file }) => [id, state, layer, always ? 'always' : '', file ?? '']))),
    ...section('rules', table(rules.map(({ name, layer }) => [name, layer]))),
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

function checkFolder(folder) {
  if (!lstatSync(folder).isDirectory()) return { refused: [], errors: [{ layer: 'project', file: folder, message: new LayerError('must be a folder, not a file or a link', { file: folder, layer: 'project' }).message }] };
  const errors = [];
  const files = (name) => {
    const found = projectFile(errors, folder, name);
    return found === undefined ? {} : { project: found };
  };
  const guardrails = resolveSwitches({ kind: 'guardrails', registryIds: IDS, files: files('guardrails.json') });
  errors.push(...guardrails.errors);
  const lock = readLock(errors, dirname(folder));
  const skills = skillSwitches(errors, files('skills.json'), lock);
  // loadRules needs a personal folder; this one does not exist, so no personal rule is read.
  ruleSet(errors, join(folder, 'no-personal-layer'), [folder]);
  return { refused: [...guardrails.refused, ...skills.refused], errors };
}

export function check({ cwd = process.cwd() } = {}) {
  const root = findProjectRoot(cwd);
  if (root === null) throw new Error('not a git repository, so there is no project to check');
  const top = realpathSync(root);
  const folders = outerkitFolders(top, cwd);
  const problems = folders.flatMap((folder) => {
    const { refused, errors } = checkFolder(folder);
    const inside = relative(top, dirname(folder));
    const at = inside === '' ? '' : `${printable(inside)}: `;
    return [...new Set([...refused.map(refusedNote), ...errors.map(invalidNote)])].map((line) => `${at}${line}`);
  });
  return { folders: folders.length, problems };
}

function main([command, ...options]) {
  const [option] = options;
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
