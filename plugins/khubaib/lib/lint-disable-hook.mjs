#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { scan } from '../skills/backend-quality-bar/scripts/backend-quality-bar.mjs';
import { analyze as findSuppressions } from '../skills/no-workarounds/scripts/no-workarounds.mjs';
import { emit, read, reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';
import { lineOf, newViolations } from './quality-guard.mjs';

const NAME = 'outerkit no-lint-disables';
const RULE = 'lint-disable';
const SCRIPT = /\.([cm]?[jt]sx?|jsonc?|json5)$/i;
const VUE = /\.vue$/i;
const MARKDOWN = /\.md$/i;
const CONFIGURES = /^\s*(eslint|eslint-enable|eslint-env|globals?|exported)(\s|$)/;
const ENABLES = /^\s*eslint-enable(\s|$)/;
const SKIPS_A_BLOCK = /^\s*eslint-skip(\s|$)/;
const DISABLES = /^\s*(eslint-disable(?:-next-line|-line)?)(?:\s+|$)/;
const HTML_COMMENT = /<!--([\s\S]*?)(?:-->|$)/g;
const VUE_SCRIPT = /(<script\b[^>]*>)([\s\S]*?)<\/script>/gi;
const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})[ \t]*([^\s`{]*)([^\n]*)/;
const INDENTED = /^(?: {4}| {0,3}\t)/;
const LIST_ITEM = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:\s|$)/;
const BLOCK_END = /\n(?=[ \t\r]*\n|[ \t]{0,3}<!--)/g;
const FENCE_MARK = '\u0000';
const SCRIPT_BLOCK = /^([cm]?[jt]sx?|javascript|typescript|jsonc?|json5)$/i;

const squeeze = (text) => text.replace(/\s+/g, ' ').trim();
const blank = (text) => text.replace(/[^\n]/g, ' ');

function scriptComments(text, at) {
  return scan(text).comments.map(([from, to]) => {
    const raw = text.slice(from, to);
    const block = raw.startsWith('/*');
    return { index: at + from, raw, block, body: raw.slice(2, block && raw.endsWith('*/') ? -2 : raw.length) };
  });
}

const htmlComment = (index, raw, body) => ({ index, raw, block: true, html: true, body });

function vueComments(text, at) {
  const scripts = [...text.matchAll(VUE_SCRIPT)].flatMap((m) => scriptComments(m[2], at + m.index + m[1].length));
  const template = [...text.replace(VUE_SCRIPT, blank).matchAll(HTML_COMMENT)].map((m) => htmlComment(at + m.index, m[0], m[1]));
  return [...template, ...scripts];
}

function markdownBlocks(text) {
  const prose = [];
  const fences = [];
  let fence = null;
  let inList = false;
  let afterBlank = true;
  let at = 0;
  for (const line of text.split('\n')) {
    const empty = line.trim() === '';
    const open = FENCE_OPEN.exec(line);
    let shown = '';
    if (fence) {
      if (fence.closes.test(line)) {
        fences.push({ ...fence, code: text.slice(fence.from, at) });
        fence = null;
        afterBlank = true;
      }
    } else if (inList || !afterBlank || !INDENTED.test(line)) {
      if (open && !(open[2].startsWith('`') && open[4].includes('`'))) {
        shown = `${open[1]}${FENCE_MARK}`;
        fence = { language: open[3], from: at + line.length + 1, closes: new RegExp(`^[ \\t]*${open[2]}[\`~]*\\s*$`) };
      } else {
        shown = line;
        if (LIST_ITEM.test(line)) inList = true;
        else if (afterBlank && /^\S/.test(line)) inList = false;
        afterBlank = empty;
      }
    }
    prose.push(shown + blank(line.slice(shown.length)));
    at += line.length + 1;
  }
  if (fence) fences.push({ ...fence, code: text.slice(fence.from) });
  return { prose: prose.join('\n'), fences };
}

function proseComments(prose) {
  const runs = [...prose.matchAll(/`+/g)];
  const closers = new Map();
  const latest = new Map();
  for (const run of runs.reverse()) {
    closers.set(run.index, latest.get(run[0].length));
    latest.set(run[0].length, run.index);
  }
  const ends = [...prose.matchAll(BLOCK_END)].map((m) => m.index);
  const comments = [];
  let next = 0;
  let done = 0;
  for (const { 0: token, index } of prose.matchAll(/`+|<!--/g)) {
    if (index < done) continue;
    while (ends[next] < index) next += 1;
    if (token === '<!--') {
      const close = prose.indexOf('-->', index + 4);
      done = close === -1 ? prose.length : close + 3;
      comments.push(htmlComment(index, prose.slice(index, done), prose.slice(index + 4, close === -1 ? done : close)));
    } else if (prose[index - 1] !== '\\') {
      const closer = closers.get(index);
      if (closer !== undefined && !(ends[next] < closer)) done = closer + token.length;
    }
  }
  return comments;
}

function markBeforeFences(comments, prose) {
  const marked = new Map();
  const gap = /\s*/y;
  for (const comment of comments.toReversed()) {
    gap.lastIndex = comment.index + comment.raw.length;
    gap.exec(prose);
    const beforeFence = prose[gap.lastIndex] === FENCE_MARK || marked.get(gap.lastIndex) === true;
    marked.set(comment.index, beforeFence);
  }
  return comments.map((comment) => ({ ...comment, beforeFence: marked.get(comment.index) }));
}

function markdownComments(text) {
  const { prose, fences } = markdownBlocks(text);
  const code = fences.flatMap(({ language, code, from }) => {
    if (language.toLowerCase() === 'vue') return vueComments(code, from);
    return SCRIPT_BLOCK.test(language) ? scriptComments(code, from) : [];
  });
  return [...markBeforeFences(proseComments(prose), prose), ...code];
}

function commentsOf(text, path) {
  if (SCRIPT.test(path)) return scriptComments(text, 0);
  if (VUE.test(path)) return vueComments(text, 0);
  return MARKDOWN.test(path) ? markdownComments(text) : [];
}

function disables({ raw, block, html, body, beforeFence }) {
  const suppresses = () => findSuppressions(html ? `/*${body}*/` : raw).some((hit) => hit.key.startsWith('eslint-disable:'));
  if (!html) return (block && CONFIGURES.test(body)) || suppresses();
  if (ENABLES.test(body) || suppresses()) return true;
  return beforeFence === true && (CONFIGURES.test(body) || SKIPS_A_BLOCK.test(body));
}

function keysOf({ block, body }) {
  const found = DISABLES.exec(body);
  if (!found) return [`${block}:${squeeze(body)}`];
  const rules = body.slice(found[0].length).split(/(?:^|\s)-{2,}\s/)[0].split(',').map((rule) => rule.trim()).filter(Boolean);
  return (rules.length ? rules : ['*']).map((rule) => `${block}:${found[1]} ${rule}`);
}

export function analyze(text, path) {
  return commentsOf(text, path)
    .filter(disables)
    .sort((a, b) => a.index - b.index)
    .flatMap((comment) => {
      const found = { rule: RULE, line: lineOf(text, comment.index), detail: squeeze(comment.raw).slice(0, 80) };
      return keysOf(comment).map((key) => ({ ...found, key }));
    });
}

function currentText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`cannot read ${path} (${error.message})`, { cause: error });
  }
}

const textOf = (input, name) => {
  if (typeof input[name] !== 'string') throw new Error(`the call has no ${name}`);
  return input[name];
};

function change(toolName, toolInput, path) {
  const current = currentText(path);
  if (toolName === 'Write') return { before: current, after: textOf(toolInput, 'content') };
  const from = textOf(toolInput, 'old_string');
  const to = textOf(toolInput, 'new_string');
  if (!current?.includes(from)) return { before: from, after: to };
  return { before: current, after: toolInput.replace_all ? current.split(from).join(to) : current.replace(from, () => to) };
}

function shown(path, cwd) {
  const rel = relative(cwd, path);
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? path : rel;
}

function decide(input) {
  if (typeof input.raw !== 'object' || input.raw === null || Array.isArray(input.raw)) throw new Error('the hook input is not a JSON object');
  if (input.toolName !== 'Edit' && input.toolName !== 'Write') return { kind: 'allow' };
  const toolInput = input.toolInput ?? {};
  const cwd = input.cwd ?? process.cwd();
  const path = resolve(cwd, textOf(toolInput, 'file_path'));
  const { before, after } = change(input.toolName, toolInput, path);
  const added = newViolations({ analyze }, shown(path, cwd), before, after, path);
  if (added.length === 0) return { kind: 'allow' };
  const found = [...new Set(added.map((v) => `${v.file}:${v.line} ${v.detail}`))].join('\n');
  return { kind: 'deny', rule: RULE, text: `This edit adds a comment that disables or reconfigures lint, so it is blocked (${NAME}). Nobody may disable a lint rule: fix the code the rule reports, or stop and ask Khubaib.\n${found}` };
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main(argv) {
  let tool = 'claude';
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(argv));
    input = read(tool, await readStdin());
    decision = decide(input);
  } catch (error) {
    decision = { kind: 'fault', how: 'block', text: `${NAME} failed, so the edit is blocked: ${error.message}. Fix the cause, or stop and ask Khubaib.` };
  }
  const out = reply(tool, 'PreToolUse', decision);
  record({ metaUrl: import.meta.url, argv, event: 'PreToolUse', decision, input });
  emit(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
