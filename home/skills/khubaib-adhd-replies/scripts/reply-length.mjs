#!/usr/bin/env node
// Stop hook: blocks a reply with more prose lines than the cap (default 8).
// Input fields (Claude Code hooks reference, Stop): stop_hook_active, last_assistant_message.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_CAP = 8;

const onlyLink = /^(!?\[[^\]]*\]\([^)]*\)|<?https?:\/\/\S+>?)$/;

/** Count non-blank prose lines. Skips fenced code, headings, table rows and link-only or image-only lines. */
export function countProseLines(text) {
  let fence = null;
  let n = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const m = line.match(/^(`{3,}|~{3,})/);
    if (m) {
      if (!fence) fence = m[1][0];
      else if (m[1][0] === fence) fence = null;
      continue;
    }
    if (fence || !line) continue;
    if (line.startsWith('#') || line.startsWith('|') || onlyLink.test(line)) continue;
    n++;
  }
  return n;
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
  if (input.stop_hook_active === true) return null; // already continuing because of a stop hook: never loop
  if (typeof input.last_assistant_message !== 'string') throw new Error('Stop input has no last_assistant_message string');
  const n = countProseLines(input.last_assistant_message);
  if (n <= cap) return null;
  return `Reply has ${n} prose lines, the cap is ${cap}. Cut it to ${cap} lines or fewer: answer first, a visual if one fits, and move the detail to a file the reply links to. Keep any failed test, skipped step, risk or security finding in the summary.`;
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
