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
const CONFIGURES = /^\s*(eslint|eslint-enable|eslint-env|globals?|exported)(\s|$)/;
const HTML_DIRECTIVE = /^\s*eslint-(?:disable(?:-next-line|-line)?|enable)(?:\s|$)/;
const VUE_PART = /<!--([\s\S]*?)(?:-->|$)|(<script(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*(?<!\/)>)([\s\S]*?)<\/[Ss][Cc][Rr][Ii][Pp][Tt]\s*>/g;

const squeeze = (text) => text.replace(/\s+/g, ' ').trim();

function scriptComments(text, at = 0) {
  return scan(text).comments.map(([from, to]) => {
    const raw = text.slice(from, to);
    const block = raw.startsWith('/*');
    return { index: at + from, raw, block, body: raw.slice(2, block && raw.endsWith('*/') ? -2 : raw.length) };
  });
}

function vueComments(text) {
  return [...text.matchAll(VUE_PART)].flatMap(({ 0: raw, 1: body, 2: tag, 3: script, index }) =>
    tag === undefined ? [{ index, raw, block: true, html: true, body }] : scriptComments(script, index + tag.length),
  );
}

function commentsOf(text, path) {
  if (SCRIPT.test(path)) return scriptComments(text);
  return VUE.test(path) ? vueComments(text) : [];
}

function disables({ raw, block, html, body }) {
  if (html) return HTML_DIRECTIVE.test(body);
  return (block && CONFIGURES.test(body)) || findSuppressions(raw).some((hit) => hit.key.startsWith('eslint-disable:'));
}

export function analyze(text, path) {
  return commentsOf(text, path)
    .filter(disables)
    .map(({ index, raw, block, body }) => ({ rule: RULE, line: lineOf(text, index), detail: squeeze(raw).slice(0, 80), key: `${block}:${squeeze(body)}` }));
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
  const write = toolName === 'Write';
  const from = write ? null : textOf(toolInput, 'old_string');
  const to = textOf(toolInput, write ? 'content' : 'new_string');
  if (!SCRIPT.test(path) && !VUE.test(path)) return null;
  const current = currentText(path);
  if (write) return { before: current, after: to };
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
  const edit = change(input.toolName, toolInput, path);
  if (edit === null) return { kind: 'allow' };
  const { before, after } = edit;
  const added = newViolations({ analyze }, shown(path, cwd), before, after, path);
  if (added.length === 0) return { kind: 'allow' };
  const found = added.map((v) => `${v.file}:${v.line} ${v.detail}`).join('\n');
  return { kind: 'deny', rule: RULE, text: `This edit adds a comment that disables or reconfigures lint, so it is blocked (${NAME}). Nobody may disable a lint rule: fix the code the rule reports, or stop and ask Khubaib. If the comment is a plain sentence, reword it so it does not start with "eslint", "global", "globals" or "exported".\n${found}` };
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
