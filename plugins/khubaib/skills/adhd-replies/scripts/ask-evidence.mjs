#!/usr/bin/env node
// PreToolUse guard on AskUserQuestion: sends back a question whose brief file is missing or incomplete
// (khubaib:adhd-replies rule 5; his ruling of 2026-12-13). It runs before he sees the dialog, which a
// Stop hook cannot. It checks the brief's shape only, never whether its content is true.
// - Each question must name a brief file (.md) that exists, with the five sections filled ("n/a" is not
//   allowed; "none found" is allowed for the standard fix when it gives a reason of a few words; otherwise that section needs an http(s) link), and its first option must end in
//   "(Recommended)".
// - A fault in the guard itself (unreadable input) prints one line and exits 1, so the question still
//   goes through: a guard bug must not stop him from being asked.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, fields, read, reply, toolFromArgs } from '../../../lib/host.mjs';
import { record } from '../../../lib/log.mjs';
import { answerFor, guardrailOn, switchedOff } from '../../../lib/switches.mjs';
import { inWorkflowThread } from '../../../lib/workflow-ask.mjs';

// The rule id this hook logs when it sends a question back.
export const RULES = ['question-brief'];
const SECTIONS = ['Problem and evidence', 'Cause in code', 'Standard fix and reference', 'Exact change', 'Question and recommendation'];
const KEYS = new Set(SECTIONS.map((x) => x.toLowerCase()));
// A filler word ("n/a", "none", "TBD", "todo", "-") standing alone or followed by a spaced separator and a
// reason: "N/A.", "n/a - because ...", "TBD: later". Glued text ("None-of-the-callers", "TBD.md") is content.
const FILLER = /^(n\/?a|none|tbd|todo|-+)[ \t]*(?:[.,:;][ \t]*|[ \t][-\u2013\u2014][ \t]+.*|[.,:;][ \t]+.*)?$/i;
const NONE_FOUND = /^none found\b/i;
// The standard fix needs a docs link, or "none found" and why no clean way exists (no-workarounds rule).
const DOCS_LINK = /https?:\/\/[^\s/)\]>]+/i;
const MIN_REASON_WORDS = 3;
// A .md path: in double quotes or backticks (may hold spaces), or bare, without the quotes, backticks,
// brackets or bold and italic marks around it. No single-quote form: an apostrophe ("Don't") would open it.
const PATHS = /"([^"\n]+\.md)"|`([^`\n]+\.md)`|([^\s`'"()[\]<>*]+\.md)(?![A-Za-z0-9])/g;
const MAX_BYTES = 200_000;

// Bodies of the five required sections. Only those headings start a section, so sub-headings and
// headings inside code blocks stay part of the section they sit in.
function sections(text) {
  const found = new Map();
  let current = null;
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const h = fenced ? null : /^#{1,4}\s+(.+)$/.exec(line);
    const key = h?.[1].replace(/[*_`]/g, '').replace(/^\d+[.)]\s*/, '').replace(/[\s:#]+$/, '').trim().toLowerCase();
    if (key && KEYS.has(key)) {
      current = key;
      found.set(current, []);
    } else if (current) found.get(current).push(line);
  }
  return found;
}

function briefFile(raw, cwd) {
  const path = raw.startsWith('~/') ? join(homedir(), raw.slice(2)) : isAbsolute(raw) ? raw : resolve(cwd, raw);
  return existsSync(path) && statSync(path).isFile() ? path : null;
}

function noneFoundWithReason(text) {
  if (!NONE_FOUND.test(text)) return false;
  return text.replace(NONE_FOUND, '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length >= MIN_REASON_WORDS;
}

function sectionProblems(path) {
  const body = sections(readFileSync(path, 'utf8').slice(0, MAX_BYTES));
  const problems = [];
  for (const name of SECTIONS) {
    const lines = body.get(name.toLowerCase());
    if (!lines) {
      problems.push(`its brief is missing the section "${name}"`);
      continue;
    }
    const content = lines.join('\n').trim();
    // Judge filler on the text without bullet marks, and only when the section is one line.
    const plain = content.split('\n').map((l) => l.replace(/^\s*[-*+]\s+/, '').trim()).filter(Boolean);
    // "None found" is a real answer for the standard fix only.
    const fix = name === 'Standard fix and reference';
    const one = plain.length === 1 ? plain[0] : null;
    const filler = one !== null && (fix && NONE_FOUND.test(one) ? false : FILLER.test(one) || NONE_FOUND.test(one));
    if (!content || filler) problems.push(`the section "${name}" is empty or says n/a`);
    else if (fix && !DOCS_LINK.test(content) && !noneFoundWithReason(plain.join(' '))) {
      problems.push(`the section "${name}" needs an http(s) link to the library official docs, or "none found, <reason>" with at least ${MIN_REASON_WORDS} words saying why no clean way exists. A repo file path alone is not enough`);
    }
  }
  return problems;
}

export function briefProblems(question, cwd) {
  const problems = [];
  const raws = [...String(question.question ?? '').matchAll(PATHS)].map((m) => m[1] ?? m[2] ?? m[3]);
  // A question may name other .md files ("Put it in SKILL.md?"): any one valid brief is enough.
  // Try each path as written and without leading underscores (italics: _ok.md_).
  const files = raws.map((r) => briefFile(r, cwd) ?? briefFile(r.replace(/^_+/, ''), cwd)).filter(Boolean);
  if (raws.length === 0) problems.push('names no brief file (.md)');
  else if (files.length === 0) problems.push(`no brief file found among: ${raws.join(', ')}`);
  else {
    const results = files.map(sectionProblems);
    const best = results.find((r) => r.length === 0) ?? results[results.length - 1];
    problems.push(...best);
  }
  if (!/\(Recommended\)\s*$/.test(question.options?.[0]?.label ?? '')) problems.push('first option does not end in "(Recommended)"');
  return problems;
}

/** The decision for an input read by the host edge, or null to let the question through. */
export function check(input) {
  // Before the host edge, a null input failed reading the event field, with V8's TypeError text. Kept word for word.
  if (input.raw === null) throw new TypeError(`Cannot read properties of null (reading '${fields[input.tool].event}')`);
  if (input.event !== 'PreToolUse' || input.toolName !== 'AskUserQuestion') return null;
  if (inWorkflowThread(input.cwd)) return null;
  const questions = input.toolInput?.questions;
  if (!Array.isArray(questions) || questions.length === 0) throw new Error('AskUserQuestion input has no questions array');
  const lines = questions.flatMap((q) => briefProblems(q, input.cwd ?? process.cwd()).map((p) => `- "${q.header ?? q.question}": ${p}`));
  if (lines.length === 0) return null;
  return {
    kind: 'deny',
    rule: 'question-brief',
    text: [
        "Khubaib's rule (khubaib:adhd-replies rule 5): before asking, write a brief file with five filled sections",
        `(${SECTIONS.map((s) => `## ${s}`).join(', ')}), send it to him with SendUserFile (or print its path), name its path in each`,
        'question, and put the recommended option first, ending in "(Recommended)". "n/a" is not allowed. Not asked:',
      ...lines,
    ].join('\n'),
  };
}

function main() {
  let tool = 'claude'; // until --tool is read, so a bad flag still gets the fault line
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    decision = guardrailOn('ask-evidence', input) ? (check(input) ?? { kind: 'allow' }) : switchedOff('ask-evidence');
  } catch (err) {
    decision = { kind: 'fault', how: 'warn', text: `ask-evidence: guard could not check this question, so it goes through unchecked: ${err.message}` };
  }
  const out = reply(tool, 'PreToolUse', answerFor(decision));
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: 'PreToolUse', decision, input });
  emit(out);
}

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
