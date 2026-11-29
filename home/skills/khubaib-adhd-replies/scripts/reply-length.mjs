#!/usr/bin/env node
// Stop hook: blocks a reply with more prose lines than the cap (default 8).
// Input fields (Claude Code hooks reference, Stop): stop_hook_active, last_assistant_message.
import { statSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_CAP = 8;

const onlyLink = /^(!?\[[^\]]*\]\([^)]*\)|<?https?:\/\/\S+>?)$/;
const LINE_WIDTH = 100;
// A markdown link (not an image); group 1 is the target.
const linkRe = /(?<!!)\[[^\]]*\]\(([^)\s]+)\)/g;
const codeSpan = /(`+)[^`]*?\1/g;
const LONG_SKIPPED = 200;

function weight(line) {
  return Math.ceil(line.length / LINE_WIDTH);
}

/**
 * Count prose lines. A line over 100 characters counts as ceil(length / 100).
 * Skipped: blank lines, headings (# to ######, then a space), table rows (start and end with |),
 * link-only or image-only lines, and fenced code. A skipped line over 200 characters still counts
 * as ceil(length / 100). A fence closes only on the same character, at least as long, with no info
 * string; a backtick fence's info string cannot hold a backtick. A fence that never closes counts
 * its lines as prose. Also returns the link targets found outside code spans.
 */
export function analyze(text) {
  let open = null; // { ch, len, lines: [] }
  let n = 0;
  const targets = [];
  const scan = (line) => {
    for (const m of line.replace(codeSpan, '').matchAll(linkRe)) targets.push(m[1]);
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const m = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (open) {
      if (m && m[1][0] === open.ch && m[1].length >= open.len && m[2].trim() === '') open = null;
      else open.lines.push(line);
      continue;
    }
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
      open = { ch: m[1][0], len: m[1].length, lines: [] };
      continue;
    }
    if (!line) continue;
    scan(line);
    const skipped = /^#{1,6}\s/.test(line) || (line.length > 1 && line.startsWith('|') && line.endsWith('|')) || onlyLink.test(line);
    if (!skipped) n += weight(line);
    else if (line.length > LONG_SKIPPED) n += weight(line);
  }
  if (open) {
    for (const l of open.lines) {
      if (!l) continue;
      scan(l);
      n += weight(l);
    }
  }
  return { lines: n, targets };
}

/** True if a link target names an existing file. Missing file: false. Any other fs error throws. */
export function linksExistingFile(target, cwd) {
  if (target.startsWith('//')) return false;
  let path = target;
  const scheme = path.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(?!\d+([:#]|$))/); // not 'name.md:12'
  if (scheme) {
    if (scheme[1].toLowerCase() !== 'file') return false;
    path = path.replace(/^file:(\/\/)?/i, '');
  }
  path = path.replace(/#.*$/, '').replace(/:\d+(:\d+)?$/, '');
  if (!path) return false;
  if (!isAbsolute(path)) {
    if (typeof cwd !== 'string' || !isAbsolute(cwd)) return false;
    path = resolve(cwd, path);
  }
  try {
    return statSync(path).isFile();
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false;
    throw err;
  }
}

export function countProseLines(text) {
  return analyze(text).lines;
}

export function capFromEnv(env) {
  const raw = env.KHUBAIB_REPLY_CAP;
  if (raw === undefined || raw === '') return DEFAULT_CAP;
  const cap = Number(raw);
  if (!Number.isInteger(cap) || cap < 1) throw new Error(`KHUBAIB_REPLY_CAP must be a positive integer, got "${raw}"`);
  return cap;
}

/** Returns the block reason, or null to allow the stop. */
export function check(input, cap) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('Stop input is not an object');
  if (input.stop_hook_active === true) return null; // already continuing because of a stop hook: one retry only, never loop
  if (input.stop_hook_active !== undefined && input.stop_hook_active !== false) {
    throw new Error(`stop_hook_active must be a boolean, got ${JSON.stringify(input.stop_hook_active)}`);
  }
  if (typeof input.last_assistant_message !== 'string') throw new Error('Stop input has no last_assistant_message string');
  const { lines, targets } = analyze(input.last_assistant_message);
  if (lines <= cap) return null;
  if (targets.some((t) => linksExistingFile(t, input.cwd))) return null; // a reply that links a detail file already follows "summary first, detail in a file"
  return `Reply has ${lines} prose lines, the cap is ${cap}. Cut it to ${cap} lines or fewer: answer first, a visual if one fits, and move the detail to a file the reply links to. Keep any failed test, skipped step, risk or security finding in the summary.`;
}

function main() {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const reason = check(input, capFromEnv(process.env));
    if (reason) process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  } catch (err) {
    // Exit 1 shows the error without blocking the stop: a broken check must not trap the agent.
    process.stderr.write(`reply-length hook failed: ${err.message}\n`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
