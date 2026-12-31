import { join, posix } from 'node:path';

import { isObject } from './layers.mjs';
import { MANIFESTS } from './scan-manifests.mjs';
import table from './scan-table.json' with { type: 'json' };
import { byPath, isBinary, MAX_FILE_BYTES, readText, redact, shownTitle, unreadableEntry, walk } from './scan-walk.mjs';

const MANAGER = /^(npm|pnpm|yarn|bun)@\d+(\.\d+)*/;
const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const topicOf = new Map(Object.entries(table.dependencies).flatMap(([topic, names]) => names.map((name) => [name, topic])));
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function headings(text, deepest) {
  const found = [];
  let fenced = false;
  text.split(/\r?\n/).forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const [, marks, rest] = (!fenced && line.match(/^(#{1,6})\s(.*)$/)) || [];
    if (!marks || marks.length > deepest) return;
    let end = rest.length;
    while (end > 0 && /[\s#]/.test(rest[end - 1])) end -= 1;
    const title = rest.slice(0, end).trim();
    if (title) found.push({ title: shownTitle(title), line: index + 1 });
  });
  return found;
}

function lineOf(lines, pattern, from = 0) {
  const index = lines.findIndex((line, at) => at >= from && pattern.test(line));
  return index === -1 ? null : index + 1;
}

function packageFacts(text, add, fail) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    fail('could not be read (not valid JSON)');
    return;
  }
  if (!isObject(manifest)) return fail('could not be read (not a JSON object)');
  const lines = text.split('\n');
  const keyLine = (key, within) => {
    const start = within ? (lineOf(lines, new RegExp(`"${within}"\\s*:`)) ?? 1) - 1 : 0;
    return lineOf(lines, new RegExp(`"${escaped(key)}"\\s*:`), start) ?? 1;
  };
  if (manifest.workspaces !== undefined) add('repo-shape', 'declares workspaces', keyLine('workspaces'));
  if (typeof manifest.packageManager === 'string') {
    const [manager] = manifest.packageManager.match(MANAGER) ?? [];
    add('conventions', manager ? `pins ${manager}` : 'pins a package manager', keyLine('packageManager'));
  }
  if (isObject(manifest.scripts) && manifest.scripts.test !== undefined) add('testing', 'has a test script', keyLine('test', 'scripts'));
  for (const section of SECTIONS) {
    for (const name of Object.keys(isObject(manifest[section]) ? manifest[section] : {})) {
      if (topicOf.has(name)) add(topicOf.get(name), `depends on ${name}`, keyLine(name, section));
    }
  }
}

function manifestFacts(read, text, add) {
  for (const { name, line } of read(text.split(/\r?\n/))) {
    const found = name.toLowerCase();
    if (topicOf.has(found)) add(topicOf.get(found), `depends on ${found}`, line);
  }
}

function documentFacts(path, text, add) {
  if (posix.basename(path).toLowerCase() === 'readme.md') {
    const direction = new RegExp(table.directionHeading, 'i');
    for (const { title, line } of headings(text, 2)) add(direction.test(title) ? 'direction' : 'intent-problem', `has the heading "${title}"`, line);
    return;
  }
  const [first] = headings(text, 1);
  if (!first) return;
  const adr = /(^|\/)(adr|decisions)\//i.test(path);
  const direction = new RegExp(table.directionHeading, 'i').test(`${path} ${first.title}`);
  add(adr ? 'conventions' : direction ? 'direction' : 'intent-problem', `is titled "${first.title}"`, first.line);
}

const isDocument = (path) => /(^|\/)readme\.md$/i.test(path) || /(^|\/)(docs|adr)\/.*\.mdx?$/i.test(path);

export function scanFacts(repoRoot) {
  const { root, files, skipped, unreadable } = walk(repoRoot);
  const facts = [];
  for (const { path, size } of files) {
    const add = (topic, says, line) => facts.push({ topic, statement: `${redact(path)} ${says}`, source: { file: path, line } });
    const rows = table.files.filter(({ pattern }) => new RegExp(pattern).test(path));
    const name = posix.basename(path);
    const needsText = name === 'package.json' || Object.hasOwn(MANIFESTS, name) || isDocument(path);
    for (const row of rows.filter((row) => !row.lineOf && size > 0)) add(row.topic, row.says, 1);
    if (size > MAX_FILE_BYTES) {
      skipped.push({ path, reason: 'over 1 MB (not opened)' });
      continue;
    }
    try {
      const file = join(root, path);
      if (isBinary(file)) {
        skipped.push({ path, reason: 'binary' });
        continue;
      }
      const byLine = rows.filter((row) => row.lineOf);
      if (!needsText && byLine.length === 0) continue;
      const text = readText(file);
      for (const row of byLine.filter(() => size > 0)) add(row.topic, row.says, lineOf(text.split('\n'), new RegExp(row.lineOf)) ?? 1);
      if (name === 'package.json') packageFacts(text, add, (reason) => unreadable.push({ path, reason }));
      else if (Object.hasOwn(MANIFESTS, name)) manifestFacts(MANIFESTS[name], text, add);
      else if (isDocument(path)) documentFacts(path, text, add);
    } catch (error) {
      unreadable.push(unreadableEntry(path, error));
    }
  }
  return { facts, skipped: skipped.sort(byPath), unreadable: unreadable.sort(byPath) };
}
