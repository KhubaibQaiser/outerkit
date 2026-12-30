#!/usr/bin/env node
// Guard for Khubaib's Postgres quality bar (see ../SKILL.md). No dependencies.
// It reads .sql files and blocks what a change adds:
//   index-not-concurrent           CREATE INDEX without CONCURRENTLY on a table the file did not create
//   constraint-without-not-valid   a foreign key or CHECK added to such a table without NOT VALID
//   volatile-default               a column added to such a table with a volatile DEFAULT
//   timestamp-without-time-zone, serial-column, money-type   column types
//   table-without-row-security     a new table with no ENABLE ROW LEVEL SECURITY, where the repo uses row security
// Modes and hook behaviour: ../../../lib/quality-guard.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isWaived, lineOf, run } from '../../../lib/quality-guard.mjs';

/**
 * Blank comments, string contents and dollar-quoted bodies to spaces, so offsets and lines still
 * match and a `;` inside a function body does not end a statement. Quoted identifiers are kept.
 */
export function mask(text) {
  const out = text.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    if (c === '-' && text[i + 1] === '-') {
      const eol = text.indexOf('\n', i);
      const stop = eol === -1 ? text.length : eol;
      blank(i, stop);
      i = stop;
    } else if (c === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const stop = close === -1 ? text.length : close + 2;
      blank(i, stop);
      i = stop;
    } else if (c === "'") {
      let j = i + 1;
      while (j < text.length && !(text[j] === "'" && text[j + 1] !== "'")) j += text[j] === "'" ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
    } else if (c === '"') {
      const close = text.indexOf('"', i + 1);
      i = close === -1 ? text.length : close + 1;
    } else if (c === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(text.slice(i, i + 64))?.[0];
      const close = tag ? text.indexOf(tag, i + tag.length) : -1;
      if (close === -1) i += 1;
      else {
        blank(i + tag.length, close);
        i = close + tag.length;
      }
    } else i += 1;
  }
  return out.join('');
}

/** The masked text split on `;`, each statement with the offset of its first word. */
function statements(masked) {
  const list = [];
  let start = 0;
  for (let i = 0; i <= masked.length; i += 1) {
    if (i < masked.length && masked[i] !== ';') continue;
    const raw = masked.slice(start, i);
    const lead = raw.length - raw.trimStart().length;
    if (raw.trim()) list.push({ sql: raw.trim().replace(/\s+/g, ' '), index: start + lead, end: i });
    start = i + 1;
  }
  return list;
}

/** A table name as written, down to its last part: public."Users" and users are both `users`. */
const bare = (name) => name.split('.').pop().replace(/"/g, '').toLowerCase();

const CREATE_TABLE = /^create\s+(?:(?:global\s+|local\s+)?(temp|temporary)\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i;
const CREATE_INDEX = /^create\s+(?:unique\s+)?index\s+(concurrently\s+)?(?:if\s+not\s+exists\s+)?(?:([\w"]+)\s+)?on\s+(?:only\s+)?([\w."]+)/i;
const ALTER_TABLE = /^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)/i;
const ADDS_CHECKED = /\badd\s+(?:constraint\s+[\w"]+\s+)?(?:foreign\s+key|check)\b/gi;
// Functions the manual or common use marks volatile: each call gives a new value, so every row must be written.
const VOLATILE_DEFAULT = /\badd\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?[\w"]+\s[^,]*?\bdefault\s+(gen_random_uuid|uuid_generate_v\w+|uuidv[47]|random|clock_timestamp|timeofday|nextval)\s*\(/i;
// What may follow a column's type: the end of the column, or a column constraint.
const AFTER_TYPE = String.raw`(?=\s*(?:,|\)|$|(?:not|null|default|primary|references|check|unique|generated|collate|constraint|using)\b))`;
const TYPES = [
  ['timestamp-without-time-zone', new RegExp(String.raw`[\w"]\s+(timestamp(?:\s*\(\d+\))?(?:\s+without\s+time\s+zone)?)${AFTER_TYPE}`, 'gi'), 'use timestamptz'],
  ['serial-column', new RegExp(String.raw`[\w"]\s+((?:small|big)?serial[248]?)${AFTER_TYPE}`, 'gi'), 'use an identity column'],
  ['money-type', new RegExp(String.raw`[\w"]\s+(money)${AFTER_TYPE}`, 'gi'), 'use numeric'],
];
const ENABLES_RLS = /\benable\s+row\s+level\s+security\b/i;

/** Every violation in one file's text. `usesRowSecurity` says whether the repo's other migrations enable it. */
export function analyze(text, usesRowSecurity = false) {
  const masked = mask(text);
  const all = statements(masked);
  const created = new Map(); // table -> its CREATE TABLE statement
  const secured = new Set();
  for (const s of all) {
    const table = CREATE_TABLE.exec(s.sql);
    if (table && !/\bpartition\s+of\b/i.test(s.sql)) created.set(bare(table[2]), { ...s, temp: Boolean(table[1]) });
    const alter = ALTER_TABLE.exec(s.sql);
    if (alter && ENABLES_RLS.test(s.sql)) secured.add(bare(alter[1]));
  }
  const hits = [];
  const hit = (s, rule, key, detail) => hits.push({ s, rule, key: `${rule}:${key}`, detail });
  for (const s of all) {
    const index = CREATE_INDEX.exec(s.sql);
    if (index && !index[1] && !created.has(bare(index[3]))) {
      hit(s, 'index-not-concurrent', bare(index[2] ?? index[3]), `index on ${bare(index[3])}, a table this file did not create: use CREATE INDEX CONCURRENTLY`);
    }
    const alter = ALTER_TABLE.exec(s.sql);
    if (alter && !created.has(bare(alter[1]))) {
      const table = bare(alter[1]);
      const adds = s.sql.match(ADDS_CHECKED)?.length ?? 0;
      if (adds > (s.sql.match(/\bnot\s+valid\b/gi)?.length ?? 0)) {
        hit(s, 'constraint-without-not-valid', `${table}:${s.sql.slice(0, 120)}`, `constraint on ${table}: add it NOT VALID, then VALIDATE CONSTRAINT in a later statement`);
      }
      const volatile = VOLATILE_DEFAULT.exec(s.sql);
      if (volatile) hit(s, 'volatile-default', `${table}:${volatile[1]}`, `${volatile[1]}() as a default on ${table} rewrites the whole table: add the column, then backfill in batches`);
    }
    if (CREATE_TABLE.test(s.sql) || alter) {
      const plain = s.sql.replace(/"[^"]*"/g, '"q"');
      for (const [rule, pattern, fix] of TYPES) for (const m of plain.matchAll(pattern)) hit(s, rule, m[1].toLowerCase(), `${m[1]}: ${fix}`);
    }
  }
  if (usesRowSecurity || secured.size > 0) {
    for (const [table, s] of created) {
      if (!s.temp && !secured.has(table)) hit(s, 'table-without-row-security', table, `${table} has no ALTER TABLE ... ENABLE ROW LEVEL SECURITY in this file, and this repo uses row security`);
    }
  }
  return hits
    .map(({ s, ...v }) => ({ ...v, line: lineOf(text, s.index), to: lineOf(text, s.end) }))
    .filter((v) => !isWaived(text, v.rule, v.line, v.to))
    .map(({ to, ...v }) => v)
    .sort((a, b) => a.line - b.line);
}

/**
 * Whether another .sql file near this one enables row security: in its folder, or, inside a git
 * repository, in a folder beside it (for layouts with one folder per migration).
 */
export function repoUsesRowSecurity(abs, files = { read: (path) => readFileSync(path, 'utf8'), list: (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) }) {
  const here = dirname(abs);
  const folders = [here];
  const up = dirname(here);
  // Never look above the repository: outside one, or at its top folder, only this folder is read.
  const inRepo = (dir) => existsSync(join(dir, '.git')) || (dirname(dir) !== dir && inRepo(dirname(dir)));
  if (!existsSync(join(here, '.git')) && inRepo(up)) {
    for (const e of files.list(up)) if (e.isDirectory() && join(up, e.name) !== here) folders.push(join(up, e.name));
  }
  for (const folder of folders) {
    for (const e of files.list(folder)) {
      const file = join(folder, e.name);
      if (e.isFile() && e.name.endsWith('.sql') && file !== abs && ENABLES_RLS.test(mask(files.read(file)))) return true;
    }
  }
  return false;
}

export const guard = {
  name: 'khubaib:postgres-quality-bar',
  rules: ['constraint-without-not-valid', 'index-not-concurrent', 'table-without-row-security', 'volatile-default', ...TYPES.map(([rule]) => rule)],
  files: (name) => name.endsWith('.sql'),
  analyze: (text, abs, was) => analyze(text, repoUsesRowSecurity(abs, was)),
  guidance: [
    '- index-not-concurrent, constraint-without-not-valid, volatile-default: on a table that already holds rows these block writes or rewrite the table. Use the form named on each line.',
    '- timestamp-without-time-zone, serial-column, money-type: use timestamptz, an identity column and numeric.',
    '- table-without-row-security: enable row security on the new table in the same file and add its policies.',
    'A statement that is safe as it stands passes with a comment in it or right above it: allow <rule>: <why>.',
    'In SQL the waiver comment starts with --, for example when the table is new and empty or the migration tool must run in one transaction.',
  ].join('\n'),
};

await run(guard, import.meta.url);
