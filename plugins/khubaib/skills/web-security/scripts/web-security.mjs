#!/usr/bin/env node
import { lineOf, run } from '../../../lib/quality-guard.mjs';
import { scan } from '../../backend-quality-bar/scripts/backend-quality-bar.mjs';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const SKIP_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$|\.min\.js$/;
const SKIP_FOLDER = /(^|[\\/])(node_modules|dist|build|out|vendor|coverage|\.next)[\\/]/;

const REACT_HTML = /(?<![\w$])dangerouslySetInnerHTML\s*[=:]\s*/g;
const REACT_HTML_VALUE = /^(?:\{\s*)?\{\s*__html\s*:\s*/;
const REACT_HTML_NONE = /^\{?\s*undefined\b|^\{\s*__html\s*:\s*string\s*;?\s*\}/;
const HTML_PROPERTY = /\.(?:innerHTML|outerHTML|srcdoc)\s*(?:\+|\|\||&&|\?\?)?=(?![=>])\s*/g;
const FRAME_HTML = /(?<![\w$.])srcDoc=\{(?!\s*undefined\b)\s*/g;
const HTML_CALL = /(?:\.(?:setHTMLUnsafe|createContextualFragment)|(?<![\w$])document\.write(?:ln)?)\s*\(\s*/g;
const HTML_INSERT = /\.insertAdjacentHTML\s*\(\s*/g;
const STORAGE_CALL = /(?<![\w$])(?:local|session)Storage\s*\??\.\s*setItem\s*\(\s*/g;
const STORAGE_PROPERTY = /(?<![\w$])(?:local|session)Storage\s*(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*=(?![=>])/g;
const CODE_FROM_TEXT = /(?<![\w$.])(?:(?:window|globalThis|self)\s*\.\s*)?eval\s*(?:\?\.\s*)?\(|(?<![\w$])new\s+Function\s*\(/g;

const SECRET_WORD = /(?:token|jwt|password|passwd|secret)$/;
const TOKEN_LIST = /^tokens$|\b(?:auth|access|refresh|session) tokens\b/;
const VALUE_ENDS = /^(?:\s*(?:[;,)}\]]|$)|[^\S\n]*\n(?!\s*[-+.?&|([`*/%<>=]))/;
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();

const namesSecret = (key) => {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((word) => SECRET_WORD.test(word)) || TOKEN_LIST.test(words.join(' '));
};

function hitsOf(text) {
  const { code, literals } = scan(text);
  const fixed = new Map(literals.filter((l) => !l.hasExpr && !l.tagged).map((l) => [l.start, l.end]));
  const isFixed = (at) => fixed.has(at) && VALUE_ENDS.test(code.slice(fixed.get(at)));
  const hits = [];
  const add = (rule, index) => hits.push({ rule, index });

  for (const m of code.matchAll(REACT_HTML)) {
    const from = m.index + m[0].length;
    if (REACT_HTML_NONE.test(code.slice(from))) continue;
    const value = REACT_HTML_VALUE.exec(code.slice(from));
    if (!value || !isFixed(from + value[0].length)) add('html-from-data', m.index);
  }
  for (const pattern of [HTML_PROPERTY, HTML_CALL, FRAME_HTML]) {
    for (const m of code.matchAll(pattern)) if (!isFixed(m.index + m[0].length)) add('html-from-data', m.index);
  }
  for (const m of code.matchAll(HTML_INSERT)) {
    const place = fixed.get(m.index + m[0].length);
    const comma = place === undefined ? null : /^\s*,\s*/.exec(code.slice(place));
    if (!comma || !isFixed(place + comma[0].length)) add('html-from-data', m.index);
  }
  for (const m of code.matchAll(STORAGE_CALL)) {
    const from = m.index + m[0].length;
    const comma = code.indexOf(',', from);
    if (namesSecret(text.slice(from, comma === -1 ? undefined : comma))) add('token-in-storage', m.index);
  }
  for (const m of code.matchAll(STORAGE_PROPERTY)) {
    if (namesSecret(text.slice(m.index, m.index + m[0].length).replace(/^\w+/, ''))) add('token-in-storage', m.index);
  }
  for (const m of code.matchAll(CODE_FROM_TEXT)) add('code-from-text', m.index);
  return hits;
}

export function analyze(text) {
  const lines = text.split('\n');
  return hitsOf(text)
    .sort((a, b) => a.index - b.index)
    .map(({ rule, index }) => {
      const line = lineOf(text, index);
      const source = squeeze(lines[line - 1]);
      return { rule, key: `${rule}:${source}`, line, detail: source.slice(0, 80) };
    });
}

export const guard = {
  name: 'khubaib:web-security',
  rules: ['html-from-data', 'token-in-storage', 'code-from-text'],
  files: (name, path) => SOURCE_FILE.test(name) && !SKIP_FILE.test(name) && !SKIP_FOLDER.test(path),
  analyze,
  guidance: [
    '- html-from-data: do not build HTML from a value. Render it as text through the framework, or set textContent.',
    '- token-in-storage: any script on the page can read browser storage. Keep a session token in an HttpOnly, Secure, SameSite cookie that the server sets, and never store a password.',
    '- code-from-text: do not run text as code. Call a function, or parse data with JSON.parse.',
    '- There is no waiver. If the line is truly needed, stop and ask the project owner, who can commit it.',
  ].join('\n'),
};

await run(guard, import.meta.url);
