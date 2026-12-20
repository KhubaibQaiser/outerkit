#!/usr/bin/env node
// Guard for Khubaib's backend quality bar (see ../SKILL.md). No dependencies.
// It reads JavaScript and TypeScript source and blocks two things a change adds:
//   sql-built-from-strings   a query put together by interpolation or concatenation
//   swallowed-error          a catch that is empty or only returns a default, with no reason given
// Modes and hook behaviour: ../../../lib/quality-guard.mjs.
import { isWaived, lineOf, run } from '../../../lib/quality-guard.mjs';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const SKIP_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$|\.config\.[cm]?[jt]s$|\.min\.js$/;
const SKIP_FOLDER = /(^|[\\/])(node_modules|dist|build|out|vendor|\.next)[\\/]/;

/**
 * Walk the text once. `code` is the text with comments and the insides of strings and templates
 * blanked to spaces, so offsets and line numbers still match. Template `${...}` code is kept.
 * It reads text with patterns, not a parser: a quote or backtick inside a regex literal can mislead it.
 */
export function scan(text) {
  const out = text.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  const comments = [];
  const literals = []; // strings and templates: { start, end, tagged, hasExpr }
  const open = []; // templates not closed yet: { start, seg, depth, hasExpr, tagged }
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const top = open[open.length - 1];
    if (top && top.depth === 0) {
      // Inside a template's text.
      if (c === '\\') i += 2;
      else if (c === '`') {
        blank(top.seg, i);
        literals.push({ start: top.start, end: i + 1, tagged: top.tagged, hasExpr: top.hasExpr });
        open.pop();
        i += 1;
      } else if (c === '$' && text[i + 1] === '{') {
        blank(top.seg, i);
        top.depth = 1;
        top.hasExpr = true;
        i += 2;
      } else i += 1;
      continue;
    }
    if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const close = text[i + 1] === '/' ? text.indexOf('\n', i) : text.indexOf('*/', i + 2);
      const stop = close === -1 ? text.length : text[i + 1] === '/' ? close : close + 2;
      comments.push([i, stop]);
      blank(i, stop);
      i = stop;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      blank(i + 1, j);
      literals.push({ start: i, end: j + 1, tagged: false, hasExpr: false });
      i = j + 1;
    } else if (c === '`') {
      // A tag sits right against the backtick: sql`...`, db.sql`...`, sql<Row>`...`.
      open.push({ start: i, seg: i + 1, depth: 0, hasExpr: false, tagged: i > 0 && /[\w$>)\]]/.test(text[i - 1]) });
      i += 1;
    } else {
      if (top && c === '{') top.depth += 1;
      else if (top && c === '}') {
        top.depth -= 1;
        if (top.depth === 0) top.seg = i + 1;
      }
      i += 1;
    }
  }
  return { code: out.join(''), comments, literals };
}

// The text reads as a SQL statement. Lower case counts, so a sentence such as "select a plan from ${x}" can hit.
const SQL_TEXT = /^\s*(?:select\b[\s\S]*?\bfrom\b|insert\s+into\b|update\s+[\w."]+\s+set\b|delete\s+from\b|with\s+[\w"]+\s+as\s*\()/i;
// The start of one, for a string that is joined to more text with +.
const SQL_START = /^\s*(?:SELECT|INSERT INTO|UPDATE|DELETE FROM)\s/;
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();

function sqlHits(text, { code, literals }) {
  const hits = [];
  for (const l of literals) {
    const inner = text.slice(l.start + 1, l.end - 1);
    const interpolated = l.hasExpr && !l.tagged && SQL_TEXT.test(inner);
    const joined = !l.hasExpr && !l.tagged && (SQL_TEXT.test(inner) || SQL_START.test(inner)) && /^\s*\+/.test(code.slice(l.end));
    if (interpolated || joined) hits.push({ rule: 'sql-built-from-strings', key: `sql:${squeeze(inner).slice(0, 80)}`, index: l.start, detail: squeeze(inner).slice(0, 60) });
  }
  return hits;
}

function closingBrace(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}' && (depth -= 1) === 0) return i;
  }
  return -1;
}

const DEFAULT_VALUE = String.raw`(?:null|undefined|void 0|\[\s*\]|\{\s*\}|false|''|""|0)`;
const ONLY_RETURNS_DEFAULT = new RegExp(String.raw`^return(?:\s+${DEFAULT_VALUE})?\s*;?$`);
const TRY_CATCH = /(?<![.\w$])catch\s*(?:\([^)]*\))?\s*\{/g;
const PROMISE_CATCH = new RegExp(String.raw`\.catch\(\s*(?:async\s*)?(?:\(\s*[\w$]*\s*\)|[\w$]+)\s*=>\s*(?:\{\s*\}|${DEFAULT_VALUE})\s*\)`, 'g');

function swallowHits({ code, comments }) {
  const commented = (from, to) => comments.some(([a]) => a >= from && a < to);
  const hits = [];
  for (const m of code.matchAll(TRY_CATCH)) {
    const open = m.index + m[0].length - 1;
    const close = closingBrace(code, open);
    if (close === -1) continue;
    const body = code.slice(open + 1, close).trim();
    if (body !== '' && !ONLY_RETURNS_DEFAULT.test(body)) continue;
    // His fail-fast rule: a failure that is safe to ignore says why in a comment at that spot.
    if (commented(open, close)) continue;
    hits.push({ rule: 'swallowed-error', key: `swallow:catch:${body}`, index: m.index, detail: body === '' ? 'empty catch' : `catch only does "${body}"` });
  }
  for (const m of code.matchAll(PROMISE_CATCH)) {
    const lineEnd = code.indexOf('\n', m.index + m[0].length);
    if (commented(m.index, lineEnd === -1 ? code.length : lineEnd)) continue;
    hits.push({ rule: 'swallowed-error', key: `swallow:promise:${squeeze(m[0])}`, index: m.index, detail: squeeze(m[0]) });
  }
  return hits;
}

/** Every violation in one file's text, with its line. */
export function analyze(text) {
  const scanned = scan(text);
  return [...sqlHits(text, scanned), ...swallowHits(scanned)]
    .map(({ index, ...v }) => ({ ...v, line: lineOf(text, index) }))
    .filter((v) => !isWaived(text, v.rule, v.line))
    .sort((a, b) => a.line - b.line);
}

export const guard = {
  name: 'khubaib:backend-quality-bar',
  rules: ['sql-built-from-strings', 'swallowed-error'],
  files: (name, path) => SOURCE_FILE.test(name) && !SKIP_FILE.test(name) && !SKIP_FOLDER.test(path),
  analyze,
  guidance: [
    '- sql-built-from-strings: never put a value into SQL text. Pass it as a parameter, through the query builder or a tagged template that binds values.',
    '- swallowed-error: handle the error on purpose or rethrow it with context. If it really is safe to ignore, say why in a comment inside the catch.',
  ].join('\n'),
};

await run(guard, import.meta.url);
