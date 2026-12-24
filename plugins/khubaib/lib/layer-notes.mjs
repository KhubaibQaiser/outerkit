import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

import { isObject } from './layers.mjs';
import { append } from './log.mjs';
import { repoKey, readJson, setAside, StateError, stateDir, writeJsonAtomic } from './state.mjs';

const CONTROL = {
  personal: ['guardrails.json', 'skills.json', 'lessons.md'],
  project: ['guardrails.json', 'skills.json', 'profile.json', 'outerkit.lock', 'config.json', 'lessons.md'],
};
const MAX_SHOWN = 160;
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
  const inside = file.match(/(?:^|\/)(\.outerkit(?:\/.*)?)$/s) ?? file.match(/\/outerkit\/personal\/(.+)$/s) ?? file.match(/\/(rules(?:\/[^/]*)?)$/s);
  if (inside) return printable(inside[1]);
  return CONTROL.project.includes(basename(file)) ? basename(file) : `the ${layer} layer`;
}

function reason({ message, layer, file }) {
  const text = message
    .replace(`${layer} layer file ${file}: `, () => '')
    .replace(/^(not JSON|cannot be read|cannot read)\b.*$/s, (all, head) => [head, all.match(/\bE[A-Z]{2,}\b/)?.[0]].filter(Boolean).join(' '))
    .replace(/, to \/.*$/s, '')
    .replace(/(^|[\s'"(])\/.*$/s, '$1…')
    .replace(/got "(?:[^"\\]|\\.)*"/g, 'got "…"')
    .replace(QUOTED, (quoted) => (SAFE_QUOTED.test(quoted) ? quoted : '"…"'));
  return printable(text);
}

function findings({ resolved, rules, digests, versions }) {
  const { guardrails, skills } = resolved;
  return [
    ...guardrails.switchedOff.map(({ id, layer }) => ({ note: `guardrail ${id} is off (${layer} layer)`, decision: 'switch-off', rule: id, layer })),
    ...guardrails.refused.map(({ id, layer, file }) => ({ note: `switch refused: ${id} is held (${shownFile(file, layer)})`, decision: 'switch-refused', rule: id, layer })),
    ...[...guardrails.errors, ...skills.errors, ...rules.errors].map((error) => ({
      note: `layer file invalid: ${shownFile(error.file, error.layer)}: ${reason(error)}`,
      decision: 'layer-invalid',
      layer: error.layer,
    })),
    ...skills.switchedOff.filter(({ id }) => skills.state[id].always).map(({ id, layer }) => ({ note: `skill ${id} is off (${layer} layer)` })),
    ...rules.conflicts.map(({ name, winner, loser }) => ({ note: `rule ${printable(name)} from ${winner} replaces ${loser}`, decision: 'layer-conflict', rule: name, layer: winner })),
    ...(versions.locked !== undefined && versions.locked !== versions.installed ? [{ note: `baseline ${versions.installed} differs from the project lock (${versions.locked})` }] : []),
    ...(digests.record === 'none' ? [{ note: FIRST_RUN }] : []),
    ...(digests.record === 'damaged' ? [{ note: DAMAGED, decision: 'error', rule: 'digest-record' }] : []),
    ...digests.changes.map(({ name, layer, change }) => ({ note: `control file ${change}: ${printable(name)} (${layer})`, decision: 'control-changed', rule: change, layer })),
  ];
}

export function layerNotes(args) {
  return findings(args).map(({ note }) => note);
}

export function logLayers(args, { env = process.env, sessionId, now = new Date() }) {
  for (const { decision, rule, layer } of findings(args)) {
    if (decision !== undefined) append({ ts: now.toISOString(), hook: 'layers', decision, rule, layer, sessionId }, env);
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

function digestOf(path) {
  const { value, failed } = look(describeEntry, path);
  return failed === undefined ? value : sha('unreadable', failed);
}

const isShown = (name) => !name.startsWith('.') || name.endsWith('.md');

function ruleEntries(path, name, top) {
  if (!look(top ? statSync : lstatSync, path).value?.isDirectory()) return [[name, digestOf(path)]];
  const listed = look(readdirSync, path);
  if (listed.failed !== undefined) return [[name, sha('unreadable', listed.failed)]];
  const own = top && look(lstatSync, path).value?.isSymbolicLink() ? [[name, digestOf(path)]] : [];
  return [...own, ...(listed.value ?? []).filter(isShown).flatMap((child) => ruleEntries(join(path, child), `${name}/${child}`, false))];
}

function folderEntries(layer, dir, label, prefix) {
  const { failed } = look(readdirSync, dir);
  if (failed !== undefined) return [[`${layer}:${label}`, sha('unreadable', failed)]];
  const entry = look(lstatSync, dir).value;
  const own = entry && !entry.isDirectory() ? [[label, digestOf(dir)]] : [];
  const files = CONTROL[layer].map((name) => [`${prefix}${name}`, digestOf(join(dir, name))]);
  return [...own, ...files, ...ruleEntries(join(dir, 'rules'), `${prefix}rules`, true)]
    .filter(([, digest]) => digest !== undefined)
    .map(([name, digest]) => [`${layer}:${name}`, digest]);
}

export function controlDigests({ personalDir, root, projectDirs }) {
  const personal = personalDir === null ? [] : folderEntries('personal', personalDir, 'personal folder', '');
  const project = projectDirs.flatMap((dir) => folderEntries('project', dir, relative(root, dir), `${relative(root, dir)}/`));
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
  return { record: 'read', files: saved.files };
}

const folderOf = (key) => key.slice('project:'.length).match(/^(?:.*?\/)?\.outerkit(?=\/|$)/s)?.[0];

export function controlChanges({ env = process.env, cwd, personalDir, root, projectDirs, now = new Date() }) {
  const file = join(stateDir(env), 'digests', `${repoKey(cwd) ?? 'no-repo'}.json`);
  const previous = readRecord(file);
  if (previous.record === 'damaged') setAside(file, now);
  const known = Object.keys(previous.files ?? {}).filter((key) => key.startsWith('project:')).map(folderOf);
  const folders = new Set(root === null ? [] : [...projectDirs.map((dir) => relative(root, dir)), ...known]);
  const isLooked = (key) => (key.startsWith('personal:') ? personalDir !== null : folders.has(folderOf(key)));
  const only = (files, keep) => Object.fromEntries(Object.entries(files).filter(([key]) => isLooked(key) === keep));
  const current = controlDigests({ personalDir, root, projectDirs: [...folders].map((folder) => join(root, folder)) });
  return {
    record: previous.record,
    changes: previous.record === 'read' ? diffDigests(only(previous.files, true), current) : [],
    save: () => writeJsonAtomic(file, { files: { ...only(readRecord(file).files ?? {}, false), ...current } }),
  };
}
