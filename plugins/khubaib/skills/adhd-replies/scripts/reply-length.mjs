#!/usr/bin/env node
// Stop hook: blocks a reply with more prose lines than the cap (default 8).
// Input fields (Claude Code hooks reference, Stop): stop_hook_active, last_assistant_message.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_CAP = 8;

const onlyLink = /^(!?\[[^\]]*\]\([^)]*\)|<?https?:\/\/\S+>?)$/;
const LINE_WIDTH = 100;
// A markdown link (not an image): the target is group 1 (angle-bracket form, may hold spaces) or group 2,
// optionally followed by a "title".
const linkRe = /(?<!!)\[[^\]]*\]\((?:<([^>]+)>|([^)\s]+))(?:\s+"[^"]*")?\)/g;
const codeSpan = /(`+)[^`]*?\1/g;
const LONG_LINK_ONLY = 200; // link-only lines are free up to this; headings and table rows up to LINE_WIDTH

function weight(line) {
  return Math.ceil(line.length / LINE_WIDTH);
}

/**
 * Count prose lines. A line over 100 characters counts as ceil(length / 100).
 * Skipped: blank lines, headings (# to ######, then a space), table rows (start and end with |),
 * link-only or image-only lines, and fenced code. A heading or table row over 100 characters, or a
 * link-only line over 200, still counts as ceil(length / 100). A fence closes only on the same character, at least as long, with no info
 * string; a backtick fence's info string cannot hold a backtick. A fence that never closes counts
 * its lines as prose. Also returns the link targets found outside code spans.
 */
export function analyze(text) {
  let open = null; // { ch, len, lines: [] }
  let n = 0;
  const targets = [];
  const scan = (line) => {
    for (const m of line.replace(codeSpan, '').matchAll(linkRe)) targets.push(m[1] ?? m[2]);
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
    const heading = /^#{1,6}\s/.test(line) || (line.length > 1 && line.startsWith('|') && line.endsWith('|'));
    const linkOnly = onlyLink.test(line);
    const free = heading ? line.length <= LINE_WIDTH : linkOnly ? line.length <= LONG_LINK_ONLY : false;
    if (!free) n += weight(line);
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

// ENOENT, ENOTDIR and ENAMETOOLONG all mean no such file can exist at that path; ERR_INVALID_ARG_VALUE is
// Node's code for a path it can't use (a NUL byte). None of them says anything about the other targets.
const NOT_A_FILE = new Set(['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE']);

/**
 * True if a link target names an existing file inside cwd (symlinks followed). Relative paths resolve
 * against cwd; with no absolute cwd nothing exempts. Not-a-file errors return false; others throw.
 */
export function linksExistingFile(target, cwd) {
  if (target.startsWith('//') || typeof cwd !== 'string' || !isAbsolute(cwd)) return false;
  let path = target;
  const scheme = path.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(?!\d+([:#]|$))/); // not 'name.md:12'
  if (scheme) {
    if (scheme[1].toLowerCase() !== 'file') return false;
    path = path.replace(/^file:(\/\/)?/i, '');
  }
  path = path.replace(/#.*$/, '').replace(/:\d+(:\d+)?$/, '');
  try {
    path = decodeURIComponent(path);
  } catch {
    return false; // malformed %-escape: not a usable path
  }
  if (!path) return false;
  path = resolve(cwd, path);
  try {
    const real = realpathSync(path);
    const rel = relative(realpathSync(cwd), real);
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return false;
    return statSync(real).isFile();
  } catch (err) {
    if (NOT_A_FILE.has(err.code)) return false;
    throw err;
  }
}

/** True if any target exempts. Every target is tried; the first unexpected error is thrown afterwards, naming its target. */
export function anyExemptingTarget(targets, cwd) {
  let failure = null;
  for (const t of targets) {
    try {
      if (linksExistingFile(t, cwd)) return true;
    } catch (err) {
      failure ??= new Error(`cannot check link target "${t.slice(0, 80)}": ${err.message}`, { cause: err });
    }
  }
  if (failure) throw failure;
  return false;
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
  if (anyExemptingTarget(targets, input.cwd)) return null; // a reply that links a detail file already follows "summary first, detail in a file"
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

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy,
// and Node resolves the symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
