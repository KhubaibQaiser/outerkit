#!/usr/bin/env node
// Stop hook: sends back a long reply that doesn't end with an "At a glance" block, a short summary
// with a visual where one fits (khubaib:adhd-replies rule 3; his call, 2026-12-06). It replaces the
// reply-length cap: a reply may now be as long as the work needs.
// - A reply over THRESHOLD prose lines needs the block, and the block must come last and stay short:
//   no heading after the label and at most MAX_AFTER_LABEL prose lines under it (his call, 2026-12-06).
//   Shorter replies and headless runs are left alone.
// - Each send-back shows Khubaib a warning naming what was missing, so the rule can be tuned here.
//   If the hook itself fails, it warns and lets the reply stand.
// Input and output go through lib/host.mjs: the reply's text, whether a send-back is already active.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { attended, emit, fields, read, reply, toolFromArgs } from '../../../lib/host.mjs';
import { record } from '../../../lib/log.mjs';
import { answerFor, guardrailOn, switchedOff } from '../../../lib/switches.mjs';
import { sendbackGate, unkept } from './sendback-cap.mjs';
import { outsideWorkflow } from './workflow-marker.mjs';

const SELF = fileURLToPath(import.meta.url);

// The rule ids this hook logs.
export const RULES = ['no-block', 'empty-block', 'heading-after-label', 'block-too-long'];
export const THRESHOLD = 6;
export const MAX_AFTER_LABEL = 5;
const LINE_WIDTH = 100;
const LONG_LINK_ONLY = 200; // link-only lines are free up to this; headings and table rows up to LINE_WIDTH
const onlyLink = /^(!?\[[^\]]*\]\([^)]*\)|<?https?:\/\/\S+>?)$/;
// The block's label. A blockquote mark, list marker, heading mark and emphasis are stripped first, so
// "### **At a glance**", "> *At a glance*" and "- At a glance: text" all read. The label is the words
// alone on their line, or followed by a colon and the summary. "At a glance, the tests pass." is a sentence.
// A run of emphasis marks. `[*_]*` cannot backtrack: `(?:\\*\\*|\\*)*` splits a run of marks in exponentially many ways.
const EMPHASIS = '[*_]*';
const LABEL_PREFIX = new RegExp(`^[>\\s]*(?:(?:[-*+]|\\d+[.)])\\s+)?(?:#{1,6}\\s+)?${EMPHASIS}`);
const LABEL = new RegExp(`^at\\s+a\\s+glance${EMPHASIS}([:.!]?)${EMPHASIS}\\s*([\\s\\S]*)$`, 'i'); // [\\s\\S], not ".": a bare CR must not fail the match
const JUNK = /^(?:[-*_]\s*){3,}$|^>+$/; // a horizontal rule or a bare quote mark holds nothing

/** The label's same-line text ('' when it stands alone), or null when the line is not a label. */
function labelText(line) {
  const m = line.replace(LABEL_PREFIX, '').match(LABEL);
  if (!m) return null;
  if (m[2] === '') return '';
  return m[1] === ':' ? m[2] : null;
}

const weight = (line) => Math.ceil(line.length / LINE_WIDTH);

/**
 * Count prose lines, and read the closing block. A line over 100 characters counts as ceil(length / 100).
 * Skipped: blank lines, the block's label, headings (# to ######, then a space), table rows (start and
 * end with |), link-only or image-only lines, and fenced code. A heading or table row over 100
 * characters, or a link-only line over 200, still counts as ceil(length / 100). A fence closes only on
 * the same character, at least as long, with no info string; a backtick fence's info string cannot hold
 * a backtick. A fence that never closes counts its lines as prose.
 * `block` is null when there is no label outside a fence. Otherwise it describes what follows the last
 * label: `empty` (nothing but rules and bare quote marks, a diagram's lines in a fence included),
 * `heading` (a heading follows) and `prose` (prose lines under the label, same-line text included, table
 * rows not).
 */
export function analyze(text) {
  let open = null; // { ch, len, lines: [] }
  let n = 0;
  let block = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const m = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (open) {
      if (m && m[1][0] === open.ch && m[1].length >= open.len && m[2].trim() === '') {
        open = null;
      } else {
        open.lines.push(line);
        if (block && line) block.empty = false; // a line inside the fence is content, the closing fence is not
      }
      continue;
    }
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
      open = { ch: m[1][0], len: m[1].length, lines: [] }; // an empty fence holds nothing, so it isn't content
      continue;
    }
    if (!line) continue;
    const same = labelText(line);
    if (same !== null) {
      block = { empty: same === '', heading: false, prose: same === '' ? 0 : weight(same) };
      continue; // the label is not content, so it is not counted
    }
    const isHeading = /^#{1,6}\s/.test(line);
    const tableRow = line.length > 1 && line.startsWith('|') && line.endsWith('|');
    const heading = isHeading || tableRow;
    const free = heading ? line.length <= LINE_WIDTH : onlyLink.test(line) ? line.length <= LONG_LINK_ONLY : false;
    const w = free ? 0 : weight(line);
    if (block && !JUNK.test(line)) {
      block.empty = false;
      block.prose += tableRow ? 0 : w; // under the label a table row is free at any width
      if (isHeading) block.heading = true;
    }
    n += w;
  }
  if (open) {
    for (const l of open.lines) {
      if (!l) continue;
      n += weight(l);
      if (block) block.prose += weight(l);
    }
  }
  return { lines: n, block };
}

/** The decision for a Stop input read by the host edge. `attended` rides along for the log. */
export function check(input, env = process.env) {
  if (input.raw === null || typeof input.raw !== 'object' || Array.isArray(input.raw)) throw new Error('Stop input is not an object');
  if (typeof input.lastMessage !== 'string') throw new Error(`Stop input has no ${fields[input.tool].lastMessage} string`);
  return outsideWorkflow(input.cwd, () => judge(input, env));
}

function judge(input, env) {
  const seen = attended(input.tool, env);
  const allow = { kind: 'allow', attended: seen };
  if (seen.state === 'unattended') return allow; // headless: nobody reads a recap
  const { lines, block } = analyze(input.lastMessage);
  if (lines <= THRESHOLD) return allow;
  const [rule, missing] = !block
    ? ['no-block', 'no block']
    : block.empty
      ? ['empty-block', 'an empty block']
      : block.heading
        ? ['heading-after-label', 'a heading after the label']
        : block.prose > MAX_AFTER_LABEL
          ? ['block-too-long', `a block that is too long (${block.prose} prose lines after the label, the most is ${MAX_AFTER_LABEL})`]
          : [undefined, null];
  if (!missing) return allow;
  const gate = sendbackGate('summary-block', input, env, new Date());
  if (!gate.allowed) {
    return { kind: 'stand', capped: true, rule, attended: seen, notice: `summary-block guard already sent a reply back in this turn, so this one stands: ${lines} prose lines and ${missing}.${unkept(gate)}` };
  }
  return {
    kind: 'sendback',
    rule,
    attended: seen,
    text: `Khubaib's rule: a reply over ${THRESHOLD} prose lines ends with an "At a glance" block, and the block comes last. It is the label (**At a glance**, ### At a glance or "At a glance:" on its own line), up to 3 short lines (what happened, what is risky or open, what comes next, each a statement, because questions go through AskUserQuestion) and one visual when one fits: a table for comparisons or status, an ASCII flow or tree in a code fence, a progress bar or done/blocked marks, a Mermaid diagram in a code fence, or a chart for numbers. This reply has ${lines} prose lines and ${missing}. Send only the block now, and don't repeat the body.`,
    notice: `summary-block guard sent back a reply: ${lines} prose lines and ${missing}. If that is wrong, tune the rule in ${SELF}.${unkept(gate)}`,
  };
}

function main() {
  let tool = 'claude'; // until --tool is read, so a bad flag still gets the fault notice
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    decision = guardrailOn('summary-block', input) ? check(input) : switchedOff('summary-block');
  } catch (err) {
    // A broken check must not trap the agent, but the gap must be visible: warn and let the reply stand.
    decision = { kind: 'fault', how: 'notice', text: `summary-block guard failed, so this reply was not checked: ${err.message}` };
  }
  const out = reply(tool, 'Stop', answerFor(decision));
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: 'Stop', decision, input });
  emit(out);
}

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy,
// and Node resolves the symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
