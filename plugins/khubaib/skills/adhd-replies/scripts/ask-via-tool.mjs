#!/usr/bin/env node
// Stop hook: blocks a reply that asks Khubaib for input in plain text, so the ask goes through the
// AskUserQuestion tool instead (khubaib:adhd-replies rule 5, his call on 2026-12-04).
// It blocks every time it matches. Claude Code's own cap ends a turn after 8 stop-hook blocks in a row.
// Each block also shows Khubaib a warning naming the rule and sentence that matched, so false
// positives can be tuned in RULES below. If the hook itself fails, it warns and doesn't block.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

// Verbs that open a yes/no proposal when a sentence starts with one and ends with "?": "Close #18?"
const ACTION_VERBS =
  'close|merge|ship|deploy|delete|remove|push|post|open|run|start|keep|drop|fix|apply|proceed|continue|go|try|trial|file|create|add|use|switch|move|rename|revert|retry|rerun|publish|install|update|upgrade|commit|park|resume|skip|accept|approve|name|split|wait';

// Each rule: an id, a pattern, whether the sentence must end with "?", and whether it must match at
// the start of the sentence (after a list marker and a "Label:" prefix are removed).
const RULES = [
  { id: 'modal-i-we', re: /\b(should|shall|can|may|could) (i|we)\b/i, question: true },
  { id: 'do-you', re: /\b(do|would|will|did|are) you\b/i, question: true },
  { id: 'want-me-to', re: /\bwant me to\b/i, question: false },
  { id: 'is-that-ok', re: /\b(is|are) (that|this|it|these|those) (ok|okay|fine|alright|acceptable)\b|\bwith you\?$/i, question: true },
  { id: 'sounds-good', re: /^(sounds?|looks?) (good|ok|okay|right|fine)\b/i, question: true, start: true },
  { id: 'which', re: /^which\b/i, question: true, start: true },
  { id: 'action-verb-question', re: new RegExp(`^(${ACTION_VERBS})\\b`, 'i'), question: true, start: true },
  { id: 'or-not', re: /\bor (not|skip it|leave it|later)\?$/i, question: true },
  {
    id: 'your-call',
    re: /(?<!\b(?:per|recorded|recording|following|from|with|as|by|on)\s+)\byour (call|decision|choice|pick)\b(?!\s+(?:was|were|is recorded))/i,
    question: false,
  },
  { id: 'let-me-know', re: /\b(let me know|up to you|say the word|waiting (for|on) your|wait for your|on your (word|yes|go|ok))\b/i, question: false },
  { id: 'tell-me', re: /\btell me (which|what|if|whether|how|when)\b/i, question: false },
  { id: 'once-you', re: /\bonce you (pick|decide|choose|confirm|approve|say|reply|answer)\b/i, question: false },
  { id: 'if-you-want', re: /\bif you(?:'d)? (want|like|prefer|agree|approve|say so)\b/i, question: false },
  { id: 'imperative-ask', re: /^(please )?(pick|choose|confirm|approve|decide)\b/i, question: false, start: true },
  // "This needs your approval before I push" asks; "which needs your approval per item" describes a process.
  { id: 'needs-your', re: /\b(i need|needs?) your (input|ok|okay|approval|decision|call|yes|word|answer|go-ahead)\b.*\b(before|to|so)\b|\bi need your\b/i, question: false },
  { id: 'should-start', re: /^(should|shall)\b/i, question: true, start: true },
  { id: 'for-you', re: /\b(decision|decisions|question|questions) for you\b/i, question: false },
];

/** The reply's own prose lines: no fenced code, blockquotes (quoted words) or table rows. */
function proseLines(text) {
  const lines = [];
  let fence = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const marker = line.match(/^(`{3,}|~{3,})/);
    if (fence) {
      if (marker && marker[1][0] === fence && line.replace(/^[`~]+/, '').trim() === '') fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1][0];
      continue;
    }
    if (!line || line.startsWith('>') || (line.startsWith('|') && line.endsWith('|'))) continue;
    lines.push(line);
  }
  return lines;
}

/** Drop what isn't the reply's own words (code spans, links, quoted text) and markdown markers. */
function clean(line) {
  return line
    .replace(/(`+)[^`]*?\1/g, ' ')
    .replace(/!?\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/"[^"\n]*"|“[^”\n]*”/g, ' ')
    .replace(/\*\*|__/g, '')
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first sentence that asks for input, with the rule that matched it, or null. */
export function findPlainAsk(text) {
  for (const line of proseLines(text)) {
    for (const sentence of clean(line).split(/(?<=[.?!])\s+(?=\S)/)) {
      const s = sentence.trim();
      if (!s) continue;
      const body = s.replace(/^[^:?]{1,40}:\s+/, ''); // "Decision: close #18?" starts at "close"
      for (const rule of RULES) {
        if (rule.question && !s.endsWith('?')) continue;
        if (rule.start ? rule.re.test(body) : rule.re.test(s)) return { rule: rule.id, sentence: s };
      }
    }
  }
  return null;
}

/** The hook's JSON output for a Stop input, or null to allow the stop silently. */
export function check(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('Stop input is not an object');
  if (typeof input.last_assistant_message !== 'string') throw new Error('Stop input has no last_assistant_message string');
  const again = input.stop_hook_active === true;
  const hit = findPlainAsk(input.last_assistant_message);
  if (!hit) return null;
  return {
    decision: 'block',
    reason: `This reply asks Khubaib for input in plain text: "${hit.sentence}". Ask through the AskUserQuestion tool instead: one question per decision, your recommendation first and marked "(Recommended)", two to four options. He gets a free-text field with it. Then end the reply without the plain-text question.`,
    systemMessage: `ask-via-tool guard ${again ? 'blocked again (a repeat block in this turn)' : 'blocked'} a reply: rule "${hit.rule}" matched "${hit.sentence}". If that is not a request for your input, it is a false positive: tune RULES in ${SELF}.`,
  };
}

function main() {
  let out;
  try {
    out = check(JSON.parse(readFileSync(0, 'utf8')));
  } catch (err) {
    // A broken check must not trap the agent, but the gap must be visible: warn and allow the stop.
    out = { systemMessage: `ask-via-tool guard failed, so this reply was not checked: ${err.message}` };
  }
  if (out) process.stdout.write(JSON.stringify(out));
}

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy,
// and Node resolves the symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
