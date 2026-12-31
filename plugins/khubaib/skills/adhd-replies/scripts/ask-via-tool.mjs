#!/usr/bin/env node
// Stop hook: sends back a reply that asks Khubaib for input in plain text, so the ask goes through
// the AskUserQuestion tool instead (khubaib:adhd-replies rule 5; his calls on 2026-12-04).
// - It warns instead of sending back when the turn already asked through AskUserQuestion, or the run
//   is headless (no question tool there).
// - Every match shows Khubaib a warning naming the rule and sentence, so false positives can be tuned
//   in RULES below. If the hook itself fails, it warns and lets the reply stand.
// Input and output go through lib/host.mjs.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { attended, emit, fields, read, reply, toolFromArgs } from '../../../lib/host.mjs';
import { record } from '../../../lib/log.mjs';
import { answerFor, guardrailOn, switchedOff } from '../../../lib/switches.mjs';
import { sendbackGate, unkept } from './sendback-cap.mjs';
import { outsideWorkflow } from './workflow-marker.mjs';

const SELF = fileURLToPath(import.meta.url);

// Verbs that open a yes/no proposal when a sentence starts with one and ends with "?": "Close #18?"
const ACTION_VERBS =
  'close|merge|ship|deploy|delete|remove|push|post|open|run|start|keep|drop|fix|apply|proceed|continue|go|try|trial|file|create|add|use|switch|move|rename|revert|retry|rerun|publish|install|update|upgrade|commit|park|resume|skip|accept|approve|name|split|wait|want';

// Question rules apply to a sentence that ends with "?" and isn't answered by the next sentence.
// `start` rules match the sentence after a list marker and a "Label:" prefix are removed.
const QUESTION_RULES = [
  { id: 'modal-i-we', re: /\b(should|shall|can|may|could) (i|we)\b/i },
  { id: 'should-start', re: /^(should|shall)\b/i, start: true },
  { id: 'do-you', re: /\b(do|would|will|did|are) you\b/i },
  { id: 'want-me-to', re: /\bwant me to\b/i },
  { id: 'is-that-ok', re: /\b(is|are|does) (that|this|it|these|those|the \w+) (ok|okay|fine|alright|acceptable|right|correct|work|sound|look)\b/i },
  { id: 'what-you-want', re: /\bwhat you (want|wanted|meant|expected|had in mind)\b/i },
  { id: 'what-should', re: /^(what|how|where|when)\b.*\b(should|would)\b/i, start: true },
  { id: 'your-thoughts', re: /\byour (thoughts|preference|preferences|view|take|opinion|input)\b/i, strong: true },
  { id: 'for-you', re: /\b(for|with|to) you$/i },
  { id: 'sounds-good', re: /^(sounds?|looks?) (good|ok|okay|right|fine)\b/i, start: true },
  { id: 'short-ask', re: /^(thoughts|ok|okay|ready|good to go|any (preferences?|objections?|thoughts?|questions?|concerns?)|anything (else|you))\b/i, start: true, strong: true },
  { id: 'which', re: /^which\b/i, start: true },
  { id: 'action-verb-question', re: new RegExp(`^(${ACTION_VERBS})\\b`, 'i'), start: true },
  { id: 'short-choice', re: /^\S+(?: \S+){0,3} or \S+(?: \S+){0,3}$/i, start: true },
  { id: 'or-not', re: /\bor (not|skip it|leave it|later)$/i },
];

// Statement rules apply to any sentence, so they are narrow: each excludes the reporting forms the review found.
const STATEMENT_RULES = [
  { id: 'your-call', re: /(?<!\b(?:per|recorded|recording|following|from|with|as|by|on|made|gave|took)\s+)\byour (call|decision|choice|pick)\b(?!\s+(?:of|to|on|in|was|were|stands|is|has|had|from)\b)/i },
  { id: 'let-me-know', re: /\b(let me know(?! if (anything|something)\b)|up to you|say the word|say so)\b/i },
  { id: 'waiting-for-you', re: /\bwait(?:ing)? (?:for|on) (?:you\b|your (?:pick|answer|call|go|decision|reply|word|ok|okay)\b)/i },
  { id: 'when-you-are', re: /\bwhen you(?:'re| are)(?: (?:ready|back|done|free|available|happy|set))?[.!]?$/i },
  { id: 'tell-me', re: /\btell me (which|what|if|whether|how|when)\b(?![^:]*:\s*\S)/i },
  { id: 'once-you', re: /\b(once|until|after) you (pick|decide|choose|confirm|approve|say|reply|answer)\b/i },
  { id: 'offer-if-you-want', re: /\b(i can|i'll|i could|i will|happy to)\b.*\bif you(?:'d)? (want|like|prefer|agree)\b|\bif you(?:'d)? (want|like|prefer|agree)\b.*\b(i can|i'll|i could|i will)\b/i },
  { id: 'imperative-ask', re: /^(please )?((pick|choose) (one|an option|between|which)\b|(confirm|approve|decide)\b.*\b(before i|before we|so i|whether|which|if|by)\b)/i },
  { id: 'needs-your', re: /^((this|that|it) needs|need) your (input|ok|okay|approval|decision|call|yes|word|answer|go-ahead)\b|\bi need your\b/i, start: true },
  { id: 'for-you-statement', re: /\b(decision|decisions|question|questions) for you\b(?!\s+(?:is|are|was|were) (?:recorded|listed|open|in)\b)/i },
];

// The rule ids this hook logs: every question and statement rule, and the label rule.
export const RULES = [...QUESTION_RULES, ...STATEMENT_RULES].map((r) => r.id).concat('ask-label');

// A label that introduces someone else's words: "The reviewer wrote:", "Error:", "Q:".
const REPORTED_LABEL = /\b(wrote|said|says|asks|asked|reads|prints|printed|shows|error|warning|output|message|q)$/i;
// A label that marks an ask: "**Question:** merge or hold".
const ASK_LABEL = /^(question|questions|decision|decisions|choice|your call|ask)$/i;
// A sentence about an ask already made through the tool.
const ASK_ALREADY_MADE = /\b(askuserquestion|question tool|the dialog|asked (?:above|you|through|via|in))\b/i;
// The next sentence keeps a question open when it gives my recommendation or asks again.
const RECOMMENDATION = /^(i(?:'d| (?:recommend|suggest|lean|would))|my (pick|recommendation|vote)|recommended|recommendation)\b/i;

/** The reply's own prose, as paragraphs of lines: no fenced code, blockquotes or table rows. */
function paragraphs(text) {
  const out = [];
  let current = [];
  let fence = null;
  const flush = () => {
    if (current.length) out.push(current);
    current = [];
  };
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
    if (!line) flush();
    else if (!line.startsWith('>') && !(line.startsWith('|') && line.endsWith('|'))) current.push(line);
  }
  flush();
  return out;
}

/** Drop what isn't the reply's own words (code spans, links, quoted text) and markdown markers. */
function clean(line) {
  return line
    .replace(/(`+)[^`\n]{0,500}?\1/g, ' ')
    .replace(/!?\[[^\]\n]{0,300}\]\([^)\n]{0,500}\)/g, ' ')
    .replace(/"[^"\n]*"|“[^”\n]*”/g, ' ')
    // Single quotes only around 3+ words, so "don't" and "spec's" stay. Bounded, so a stray ' is cheap.
    .replace(/(?<!\w)'([^'\n]{0,300})'(?!\w)/g, (m, inner) => (inner.trim().split(/\s+/).length >= 3 ? ' ' : m))
    .replace(/\*\*|__/g, '')
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A sentence without wrapping emphasis or brackets, so "(Should I merge it?)" ends in "?". */
const unwrap = (s) => s.replace(/^[(*_[]+/, '').replace(/[)*_\]]+$/, '').trim();

/** The first sentence that asks for input, with the rule that matched it, or null. */
export function findPlainAsk(text) {
  const paras = paragraphs(text);
  for (let p = 0; p < paras.length; p += 1) {
    const sentences = paras[p].flatMap((line) => clean(line).split(/(?<=[.?!][)*_\]]*)\s+(?=\S)/)).map(unwrap).filter(Boolean);
    for (let i = 0; i < sentences.length; i += 1) {
      const s = sentences[i];
      const label = s.match(/^([^:?]{1,40}):\s+/);
      if ((label && REPORTED_LABEL.test(label[1].trim())) || ASK_ALREADY_MADE.test(s)) continue;
      const question = s.endsWith('?');
      // Rules see the sentence without its "?", so `$` anchors mean the end of the words.
      const full = question ? s.slice(0, -1) : s;
      const body = label ? full.slice(label[0].length) : full;
      // A label marks an ask only when what follows is open: a question, a choice or a bare proposal.
      const next = sentences[i + 1];
      const answered = question && next !== undefined && !next.endsWith('?') && !RECOMMENDATION.test(next);
      const openAfterLabel = (question && !answered) || /\bor\b/i.test(body) || new RegExp(`^(${ACTION_VERBS}|hold)\\b`, 'i').test(body);
      if (label && ASK_LABEL.test(label[1].trim()) && openAfterLabel) return { rule: 'ask-label', sentence: s };
      const test = (rule) => (rule.start ? rule.re.test(body) : rule.re.test(full));
      if (question) {
        // A strong ask ("Thoughts?", "Your preference?") is never read as rhetorical.
        const rule = (answered ? QUESTION_RULES.filter((r) => r.strong) : [...QUESTION_RULES, ...STATEMENT_RULES]).find(test);
        if (rule) return { rule: rule.id, sentence: s };
      } else {
        const rule = STATEMENT_RULES.find(test);
        if (rule) return { rule: rule.id, sentence: s };
      }
    }
  }
  return null;
}

/** Whether the current turn (after the last prompt Khubaib typed) already called AskUserQuestion. */
function askedThisTurn(transcriptPath) {
  const entries = readFileSync(transcriptPath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const { type, message, isMeta, isSidechain } = entries[i];
    const content = message?.content;
    const firstText = typeof content === 'string' ? content : Array.isArray(content) ? content.find((c) => c.type === 'text')?.text : undefined;
    if (isSidechain || firstText?.startsWith('[Request interrupted')) continue;
    if (type === 'assistant' && Array.isArray(content) && content.some((c) => c.type === 'tool_use' && c.name === 'AskUserQuestion')) return true;
    const typedPrompt = type === 'user' && !isMeta && (typeof content === 'string' || (Array.isArray(content) && !content.some((c) => c.type === 'tool_result')));
    if (typedPrompt) return false;
  }
  return false;
}

/** The decision for a Stop input read by the host edge. `rule` and `attended` ride along for the log. */
export function check(input, env = process.env) {
  if (input.raw === null || typeof input.raw !== 'object' || Array.isArray(input.raw)) throw new Error('Stop input is not an object');
  if (typeof input.lastMessage !== 'string') throw new Error(`Stop input has no ${fields[input.tool].lastMessage} string`);
  return outsideWorkflow(input.cwd, () => judge(input, env));
}

function judge(input, env) {
  const hit = findPlainAsk(input.lastMessage);
  if (!hit) return { kind: 'allow' };
  const matched = `rule "${hit.rule}" matched "${hit.sentence}"`;
  const tune = `If that is not a request for your input, it is a false positive: tune the rules in ${SELF}.`;
  const seen = attended(input.tool, env);
  if (seen.state === 'unattended') {
    return { kind: 'stand', rule: hit.rule, attended: seen, notice: `ask-via-tool guard: ${matched}, but this is a headless run with no question tool, so the reply stands. ${tune}` };
  }
  let transcriptNote = '';
  if (typeof input.transcriptPath === 'string' && input.transcriptPath) {
    try {
      if (askedThisTurn(input.transcriptPath)) {
        return { kind: 'stand', rule: hit.rule, attended: seen, notice: `ask-via-tool guard: ${matched}, but this turn already asked through AskUserQuestion, so the reply stands. ${tune}` };
      }
    } catch (err) {
      transcriptNote = ` It could not read the transcript to see whether this turn already asked (${err.message}).`;
    }
  }
  const gate = sendbackGate('ask-via-tool', input, env, new Date());
  if (!gate.allowed) {
    return { kind: 'stand', capped: true, rule: hit.rule, attended: seen, notice: `ask-via-tool guard already sent a reply back in this turn, so this one stands: ${matched}.${transcriptNote}${unkept(gate)}` };
  }
  return {
    kind: 'sendback',
    rule: hit.rule,
    attended: seen,
    text: `Khubaib's rule: every request for his input goes through the AskUserQuestion tool, one question per decision, with the recommendation first and marked "(Recommended)" and two to four options, and the tool adds a free-text field. This reply asked in plain text: "${hit.sentence}". A reply that follows the rule asks that through the tool and doesn't repeat it in prose.`,
    notice: `ask-via-tool guard sent back a reply: ${matched}.${transcriptNote} ${tune}${unkept(gate)}`,
  };
}

function main() {
  let tool = 'claude'; // until --tool is read, so a bad flag still gets the fault notice
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    decision = guardrailOn('ask-via-tool', input) ? check(input) : switchedOff('ask-via-tool');
  } catch (err) {
    // A broken check must not trap the agent, but the gap must be visible: warn and let the reply stand.
    decision = { kind: 'fault', how: 'notice', text: `ask-via-tool guard failed, so this reply was not checked: ${err.message}` };
  }
  const out = reply(tool, 'Stop', answerFor(decision));
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: 'Stop', decision, input });
  emit(out);
}

// Compare real paths: the plugin may be reached through a symlink (a dev checkout) or a cache copy,
// and Node resolves the symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
