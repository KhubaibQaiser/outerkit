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
const SKIPS_A_BLOCK = /^\s*eslint-skip(\s|$)/;
const HTML_COMMENT = /<!--([\s\S]*?)(?:-->|$)/g;
const VUE_SCRIPT = /(<script\b[^>]*>)([\s\S]*?)<\/script>/gi;
const FENCE = /^([ \t]*(`{3,}|~{3,})[ \t]*([^\s`{]*)[^\n]*\n)([\s\S]*?)(?:^[ \t]*\2[`~]*[ \t]*$|(?![\s\S]))/gm;
const INLINE_CODE = /`[^`\n]*`/g;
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

function htmlComments(text, at) {
  return [...text.matchAll(HTML_COMMENT)].map((m) => ({ index: at + m.index, raw: m[0], block: true, html: true, body: m[1] }));
}

function vueComments(text, at) {
  const scripts = [...text.matchAll(VUE_SCRIPT)].flatMap((m) => scriptComments(m[2], at + m.index + m[1].length));
  return [...htmlComments(text.replace(VUE_SCRIPT, blank), at), ...scripts];
}

function markdownComments(text) {
  const blocks = [...text.matchAll(FENCE)].flatMap(([, opening, , language, code], i, all) => {
    const at = all[i].index + opening.length;
    if (language.toLowerCase() === 'vue') return vueComments(code, at);
    return SCRIPT_BLOCK.test(language) ? scriptComments(code, at) : [];
  });
  return [...htmlComments(text.replace(FENCE, blank).replace(INLINE_CODE, blank), 0), ...blocks];
}

function commentsOf(text, path) {
  if (SCRIPT.test(path)) return scriptComments(text, 0);
  if (VUE.test(path)) return vueComments(text, 0);
  return MARKDOWN.test(path) ? markdownComments(text) : [];
}

function disables({ raw, block, html, body }) {
  if (block && (CONFIGURES.test(body) || (html && SKIPS_A_BLOCK.test(body)))) return true;
  return findSuppressions(html ? `/*${body}*/` : raw).some((hit) => hit.key.startsWith('eslint-disable:'));
}

export function analyze(text, path) {
  return commentsOf(text, path)
    .filter(disables)
    .sort((a, b) => a.index - b.index)
    .map(({ index, raw, block, body }) => ({ rule: RULE, key: `${block}:${squeeze(body)}`, line: lineOf(text, index), detail: squeeze(raw).slice(0, 80) }));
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
  const found = added.map((v) => `${v.file}:${v.line} ${v.detail}`).join('\n');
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
