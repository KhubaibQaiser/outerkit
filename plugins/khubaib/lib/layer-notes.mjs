import { createHash, randomUUID } from 'node:crypto';
import { linkSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import { isObject } from './layers.mjs';
import { append } from './log.mjs';
import { repoKey, readJson, setAside, StateError, stateDir, statePath, writeJsonAtomic } from './state.mjs';
import { gitFolderOf } from './workflow-ask.mjs';

const CONTROL = {
  personal: ['guardrails.json', 'skills.json', 'lessons.md'],
  project: ['guardrails.json', 'skills.json', 'profile.json', 'outerkit.lock', 'config.json', 'lessons.md'],
};
const MAX_SHOWN = 160;
const MAX_LISTED = 10;
const ID_FILE = 'outerkit-copy-id';
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const UNWRITABLE = ['EACCES', 'EPERM', 'EROFS', 'ENOTSUP', 'ENOSPC'];
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const QUOTED = /"(?:[^"\\]|\\.)*"/g;
const SAFE_QUOTED = /^"(?:[a-z0-9][a-z0-9:.-]{0,63}|…)"$/;
const FIRST_RUN = 'no earlier record of the control files: changes are not shown this time';
const DAMAGED = 'the record of the control files was damaged and set aside: changes are not shown this time';

const printable = (text) => {
  const escaped = text.replace(UNSEEN, (char) => `\\u{${char.codePointAt(0).toString(16)}}`);
  return escaped.length > MAX_SHOWN ? `${escaped.slice(0, MAX_SHOWN)}…` : escaped;
};

function shownFile(file, layer) {
  const inside = file.match(/(?:^|\/)(\.outerkit(?:\/.*)?)$/s) ?? file.match(/\/(rules(?:\/[^/]*)?)$/s);
  if (inside) return printable(inside[1]);
  return CONTROL.project.includes(basename(file)) ? basename(file) : `the ${layer} layer`;
}

export function shortReason({ message, layer, file }) {
  const text = message
    .replace(`${layer} layer file ${file}: `, () => '')
    .replace(/^(not JSON|cannot be read|cannot read)\b.*$/s, (all, head) => [head, all.match(/\bE[A-Z]{2,}\b/)?.[0]].filter(Boolean).join(' '))
    .replace(/, to \/.*$/s, '')
    .replace(/(^|[\s'"(])\/.*$/s, '$1…')
    .replace(/got "(?:[^"\\]|\\.)*"/g, 'got "…"')
    .replace(QUOTED, (quoted) => (SAFE_QUOTED.test(quoted) ? quoted : '"…"'));
  return printable(text);
}

function listed(files) {
  const shown = files.slice(0, MAX_LISTED).map(printable).join(', ');
  return files.length > MAX_LISTED ? `${shown} and ${files.length - MAX_LISTED} more` : shown;
}

function findings({ resolved, rules, digests, versions }) {
  const { guardrails, skills } = resolved;
  return [
    ...guardrails.switchedOff.map(({ id, layer }) => ({ note: `guardrail ${id} is off (${layer} layer)`, decision: 'switch-off', rule: id, layer })),
    ...guardrails.refused.map(({ id, layer, file }) => ({ note: `switch refused: ${id} is held (${shownFile(file, layer)})`, decision: 'switch-refused', rule: id, layer })),
    ...[...guardrails.errors, ...skills.errors, ...rules.errors].map((error) => ({
      note: `layer file invalid: ${shownFile(error.file, error.layer)}: ${shortReason(error)}`,
      decision: 'layer-invalid',
      layer: error.layer,
    })),
    ...skills.switchedOff.filter(({ id }) => skills.state[id].always).map(({ id, layer }) => ({ note: `skill ${id} is off (${layer} layer)` })),
    ...rules.conflicts.map(({ name, winner, loser }) => ({ note: `rule ${printable(name)} from ${winner} replaces ${loser}`, decision: 'layer-conflict', rule: name, layer: winner })),
    ...(versions.locked !== undefined && versions.locked !== versions.installed ? [{ note: `baseline ${versions.installed} differs from the project lock (${versions.locked})` }] : []),
    ...(digests.record === 'none' && digests.brought?.length !== 0 ? [{ note: FIRST_RUN }] : []),
    ...(digests.brought?.length > 0 ? [{ note: `this project has control files: ${listed(digests.brought)}` }] : []),
    ...(digests.record === 'damaged' ? [{ note: DAMAGED, decision: 'error', rule: 'digest-record' }] : []),
    ...digests.unseen.map((folder) => ({ note: `no earlier record of ${folder === 'personal' ? 'the personal folder' : printable(folder)}: changes there are not shown this time` })),
    ...digests.changes.map(({ name, layer, change }, i) => ({ ...(i < MAX_LISTED && { note: `control file ${change}: ${printable(name)} (${layer})` }), decision: 'control-changed', rule: change, layer })),
    ...(digests.changes.length > MAX_LISTED ? [{ note: `and ${digests.changes.length - MAX_LISTED} more control files changed` }] : []),
  ];
}

export function layerNotes(args) {
  return findings(args).flatMap(({ note }) => note ?? []);
}

export function logLayers(args, { env = process.env, sessionId, now = new Date() }) {
  for (const { decision, rule, layer } of findings(args)) {
    append({ ts: now.toISOString(), hook: 'layers', decision, rule, layer, sessionId }, env);
  }
}

const sha = (...parts) => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part).update('\0');
  return hash.digest('hex');
};

function look(read, path) {
  try {
    return { value: read(path) };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return {};
    if (typeof error.code !== 'string') throw error;
    return { failed: error.code };
  }
}

function describeEntry(path) {
  const link = lstatSync(path).isSymbolicLink() ? readlinkSync(path) : '';
  const target = statSync(path, { throwIfNoEntry: false });
  if (target === undefined) return sha(link, 'missing');
  if (target.isFile()) return sha(link, 'file', readFileSync(path));
  return sha(link, target.isDirectory() ? 'folder' : 'other');
}

function fileDigest(path, isRecorded) {
  const entry = look(lstatSync, path);
  if (entry.failed !== undefined) return isRecorded ? sha('unreadable', entry.failed) : undefined;
  if (entry.value === undefined) return undefined;
  const { value, failed } = look(describeEntry, path);
  return failed === undefined ? value : sha('unreadable', failed);
}

const isShown = (name) => !name.startsWith('.') || name.endsWith('.md');
const UNLISTED = ' (cannot be listed)';

function recordedUnder(path, name, recorded) {
  return [...recorded]
    .filter((known) => known.startsWith(`${name}/`) && !known.endsWith(UNLISTED))
    .map((known) => [known, join(path, known.slice(name.length + 1))])
    .filter(([, file]) => !look(lstatSync, file).value?.isDirectory())
    .map(([known, file]) => [known, fileDigest(file, true)]);
}

function ruleEntries(path, name, top, recorded) {
  const entry = look(top ? statSync : lstatSync, path);
  const listed = entry.value?.isDirectory() ? look(readdirSync, path) : undefined;
  const failed = entry.failed ?? listed?.failed;
  if (failed !== undefined && (top || listed)) return [[`${name}${UNLISTED}`, sha('unreadable', failed)], ...recordedUnder(path, name, recorded)];
  if (listed === undefined) return [[name, fileDigest(path, recorded.has(name))]];
  const own = top && look(lstatSync, path).value?.isSymbolicLink() ? [[name, fileDigest(path, true)]] : [];
  return [...own, ...(listed.value ?? []).filter(isShown).flatMap((child) => ruleEntries(join(path, child), `${name}/${child}`, false, recorded))];
}

function folderEntries(layer, dir, prefix, recorded) {
  const names = new Set(Object.keys(recorded).filter((key) => key.startsWith(`${layer}:`)).map((key) => key.slice(layer.length + 1)));
  const files = CONTROL[layer].map((name) => [`${prefix}${name}`, fileDigest(join(dir, name), names.has(`${prefix}${name}`))]);
  return [...files, ...ruleEntries(join(dir, 'rules'), `${prefix}rules`, true, names)]
    .filter(([, digest]) => digest !== undefined)
    .map(([name, digest]) => [`${layer}:${name}`, digest]);
}

export function controlDigests({ personalDir, root, projectDirs, recorded = {} }) {
  const personal = personalDir === null ? [] : folderEntries('personal', personalDir, '', recorded);
  const project = projectDirs.flatMap((dir) => folderEntries('project', dir, `${relative(root, dir)}/`, recorded));
  return Object.fromEntries([...personal, ...project]);
}

export function diffDigests(previous, current) {
  const keys = [...new Set([...Object.keys(previous), ...Object.keys(current)])].sort();
  return keys
    .filter((key) => previous[key] !== current[key])
    .map((key) => {
      const at = key.indexOf(':');
      const change = previous[key] === undefined ? 'added' : current[key] === undefined ? 'removed' : 'changed';
      return { name: key.slice(at + 1), layer: key.slice(0, at), change };
    });
}

function readRecord(file) {
  let saved;
  try {
    saved = readJson(file);
  } catch (error) {
    if (!(error instanceof StateError)) throw error;
    return { record: 'damaged' };
  }
  if (saved === null) return { record: 'none' };
  if (!isObject(saved.files) || !Object.values(saved.files).every((digest) => typeof digest === 'string')) return { record: 'damaged' };
  if (!Array.isArray(saved.seen) || !saved.seen.every((scope) => typeof scope === 'string')) return { record: 'damaged' };
  return { record: 'read', files: saved.files, seen: saved.seen };
}

const folderOf = (key) => key.slice('project:'.length).match(/^(?:.*?\/)?\.outerkit(?=\/|$)/s)?.[0];
const scopeOf = (key) => (key.startsWith('personal:') ? 'personal' : folderOf(key));
function createOnce(file, text) {
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, text);
    linkSync(temporary, file);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
}

function readId(file) {
  if (look(lstatSync, file).value?.isFile() === false) return '';
  const { value, failed } = look((path) => readFileSync(path, 'utf8'), file);
  if (failed !== undefined) throw new Error(`the copy id ${file} cannot be read: ${failed}`);
  return value;
}

function copyId(root, now, readOnly) {
  const { folder, why } = gitFolderOf(root);
  if (why !== undefined) throw new Error(`git can't say where the git folder of ${root} is: ${why}`);
  const file = join(folder, ID_FILE);
  const found = readId(file);
  if (ID.test(found)) return found;
  if (readOnly) return null;
  try {
    if (found !== undefined) setAside(file, now);
    createOnce(file, randomUUID());
  } catch (error) {
    if (!UNWRITABLE.includes(error.code)) throw error;
    return null;
  }
  const made = readId(file);
  return ID.test(made) ? made : null;
}

function copyOf(root, now, readOnly) {
  if (root === null) return 'none';
  const at = sha(realpathSync(root)).slice(0, 16);
  const id = copyId(root, now, readOnly);
  return id === null ? at : `${at}-${id}`;
}
const pick = (files = {}, wanted) => Object.fromEntries(Object.entries(files).filter(([key]) => wanted(scopeOf(key))));

export function controlChanges({ env = process.env, cwd, personalDir, root, projectDirs, now = new Date(), readOnly = false }) {
  const file = join((readOnly ? statePath : stateDir)(env), 'layers', 'digests', `${repoKey(cwd) ?? 'no-repo'}-${copyOf(root, now, readOnly)}.json`);
  const previous = readRecord(file);
  if (previous.record === 'damaged' && !readOnly) setAside(file, now);
  const seen = new Set(previous.seen);
  const known = [...seen].filter((scope) => scope !== 'personal');
  const folders = root === null ? [] : [...new Set(['.outerkit', ...projectDirs.map((dir) => relative(root, dir)), ...known])];
  const looked = new Set([...(personalDir === null ? [] : ['personal']), ...folders]);
  const current = controlDigests({ personalDir, root, projectDirs: folders.map((folder) => join(root, folder)), recorded: previous.files });
  const comparable = (scope) => looked.has(scope) && seen.has(scope);
  return {
    record: previous.record,
    brought: previous.record === 'none' ? Object.keys(current).filter((key) => key.startsWith('project:')).map((key) => key.slice('project:'.length)).sort() : [],
    changes: diffDigests(pick(previous.files, comparable), pick(current, comparable)),
    unseen: previous.record === 'read' ? [...looked].filter((scope) => !seen.has(scope)) : [],
    save: readOnly ? undefined : () => {
      const latest = readRecord(file);
      const kept = pick(latest.files, (scope) => !looked.has(scope));
      writeJsonAtomic(file, { seen: [...new Set([...(latest.seen ?? []), ...looked])], files: { ...kept, ...current } });
    },
  };
}
