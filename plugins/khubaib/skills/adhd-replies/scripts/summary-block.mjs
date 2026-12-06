#!/usr/bin/env node
// Stop hook: sends back a long reply that doesn't end with an "At a glance" block, a short summary
// with a visual where one fits (khubaib:adhd-replies rule 3; his call, 2026-12-06). It replaces the
// reply-length cap: a reply may now be as long as the work needs.
// - A reply over THRESHOLD prose lines needs the block. Shorter replies and headless runs are left alone.
// - It sends the reply back every time, as Stop hook feedback. Claude Code ends a turn after 8
//   stop-hook continuations in a row.
// - Each send-back shows Khubaib a warning naming what was missing, so the rule can be tuned here.
//   If the hook itself fails, it warns and lets the reply stand.
// Input fields (Claude Code hooks reference, Stop): stop_hook_active, last_assistant_message.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

export const THRESHOLD = 6;
const LINE_WIDTH = 100;
const LONG_LINK_ONLY = 200; // link-only lines are free up to this; headings and table rows up to LINE_WIDTH
const onlyLink = /^(!?\[[^\]]*\]\([^)]*\)|<?https?:\/\/\S+>?)$/;
// The block's label at the start of a line: a heading, bold text or a plain "At a glance:". Group 1 is
// whatever follows it on the same line. "At a glance, the tests pass." is a sentence, not a label.
const LABEL = /^(?:#{1,6}\s+at a glance\b[\s:*_]*|(?:\*\*|__)at a glance:?(?:\*\*|__):?|at a glance:)\s*(.*)$/i;

const weight = (line) => Math.ceil(line.length / LINE_WIDTH);

/**
 * Count prose lines, and find the closing block. A line over 100 characters counts as ceil(length / 100).
 * Skipped: blank lines, headings (# to ######, then a space), table rows (start and end with |),
 * link-only or image-only lines, and fenced code. A heading or table row over 100 characters, or a
 * link-only line over 200, still counts as ceil(length / 100). A fence closes only on the same character,
 * at least as long, with no info string; a backtick fence's info string cannot hold a backtick. A fence
 * that never closes counts its lines as prose.
 * `block` is null when there is no label outside a fence, else { empty }: the last label, and whether
 * nothing follows it. Anything counts as following it, a diagram's lines in a fence included.
 */
export function analyze(text) {
  let open = null; // { ch, len, lines: [] }
  let n = 0;
  let block = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const m = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (open) {
      if (block && line) block.empty = false;
      if (m && m[1][0] === open.ch && m[1].length >= open.len && m[2].trim() === '') open = null;
      else open.lines.push(line);
      continue;
    }
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
      open = { ch: m[1][0], len: m[1].length, lines: [] };
      if (block) block.empty = false;
      continue;
    }
    if (!line) continue;
    const label = line.match(LABEL);
    if (label) {
      block = { empty: label[1] === '' }; // the label is not content, so it is not counted
      continue;
    }
    if (block) block.empty = false;
    const heading = /^#{1,6}\s/.test(line) || (line.length > 1 && line.startsWith('|') && line.endsWith('|'));
    const free = heading ? line.length <= LINE_WIDTH : onlyLink.test(line) ? line.length <= LONG_LINK_ONLY : false;
    if (!free) n += weight(line);
  }
  if (open) for (const l of open.lines) if (l) n += weight(l);
  return { lines: n, block };
}

/** The hook's JSON output for a Stop input, or null to let the reply stand silently. */
export function check(input, env = process.env) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('Stop input is not an object');
  if (typeof input.last_assistant_message !== 'string') throw new Error('Stop input has no last_assistant_message string');
  if ((env.CLAUDE_CODE_ENTRYPOINT ?? '').startsWith('sdk')) return null; // headless: nobody reads a recap
  const { lines, block } = analyze(input.last_assistant_message);
  if (lines <= THRESHOLD || (block && !block.empty)) return null;
  const missing = block ? 'an empty block' : 'no block';
  const again = input.stop_hook_active === true ? ' again (a repeat in this turn)' : '';
  return {
    hookSpecificOutput: {
      hookEventName: 'Stop',
      additionalContext: `Khubaib's rule: a reply over ${THRESHOLD} prose lines ends with an "At a glance" block. It is the label, up to 3 short lines (what happened, what is risky or open, what comes next) and one visual when one fits: a table for comparisons or status, an ASCII flow or tree in a code fence, a progress bar or done/blocked marks, a Mermaid diagram in a code fence, or a chart for numbers. This reply has ${lines} prose lines and ${missing}. Send only the block now, and don't repeat the body.`,
    },
    systemMessage: `summary-block guard sent back${again} a reply: ${lines} prose lines and ${missing}. If that is wrong, tune the rule in ${SELF}.`,
  };
}

function main() {
  let out;
  try {
    out = check(JSON.parse(readFileSync(0, 'utf8')));
  } catch (err) {
    // A broken check must not trap the agent, but the gap must be visible: warn and let the reply stand.
    out = { systemMessage: `summary-block guard failed, so this reply was not checked: ${err.message}` };
  }
  if (out) process.stdout.write(JSON.stringify(out));
}

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy,
// and Node resolves the symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
