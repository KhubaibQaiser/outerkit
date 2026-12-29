#!/usr/bin/env node
// UserPromptSubmit and SubagentStart hook: adds a short note naming the skills to load first.
// It only ever adds context. It never blocks and never changes the prompt.
// Input and output go through lib/host.mjs: the event on both, the prompt on UserPromptSubmit.
// SubagentStart carries the agent's id and type but not the subagent's brief, so a subagent gets the tags and picks one.
// Output on both: text added to the model's context.
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from '../../../lib/host.mjs';
import { record } from '../../../lib/log.mjs';
import { answerFor, guardrailOn, switchedOff } from '../../../lib/switches.mjs';
import { INVENTORY, installedPlugins, loadInventory, skillDir } from './inventory.mjs';

export const MAX_SKILLS = 5; // a prompt that matches many tags still gets a short note
const WORD = '[\\p{L}\\p{N}_]';
const CLASH = 'Earlier wins a clash; say which rule won.';
// The owner must see which skills are in use, and is asked when the choice is not clear.
const VISIBLE = 'tag, skills used, why any was skipped.';

/** A trigger matches as a whole word or phrase, in any letter case. A trailing `*` matches any word ending. */
export function triggerRegex(trigger) {
  const prefix = trigger.endsWith('*');
  const body = (prefix ? trigger.slice(0, -1) : trigger).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<!${WORD})${body}${prefix ? `${WORD}*` : `(?!${WORD})`}`, 'iu');
}

// Claude Code also runs the prompt hook on turns it starts itself, and no input field says which
// (https://code.claude.com/docs/en/hooks), so their text is matched. These are the wrappers it writes.
const MACHINE_TAGS = 'task-notification|agent-message|cross-session-message|relay|project_claude_message|side-sessions-event|ci-monitor-event|system-reminder';
// A wrapper never opens again on a line of its own before it closes, and nothing follows it on its
// closing line but another tag. Without both, a tag the owner only mentions would swallow their words.
const MACHINE_BLOCK = new RegExp(`^(?:Another Claude session sent a message[^\\n]*:\\s*)?<(${MACHINE_TAGS})(?=[\\s>])[^>]*>(?:(?!\\n<\\1[\\s>])[\\s\\S])*?</\\1>(?=[^\\S\\n]*(?:\\n|<|$))|^<artifact-content-authored-by-others/>`);
// The fixed paragraph that follows another session's message.
const PEER_NOTE = /^(?:That "other Claude session" is|This came from another Claude session)[^\n]*/;

/** The prompt without the agent and tool messages it starts with. Anything not recognised is kept. */
export function ownerText(prompt) {
  let rest = prompt.trim();
  let peer = false;
  for (;;) {
    const found = MACHINE_BLOCK.exec(rest) ?? (peer ? PEER_NOTE.exec(rest) : null);
    if (!found) return rest;
    peer = found[1] === 'agent-message' || found[1] === 'cross-session-message';
    rest = rest.slice(found[0].length).trimStart();
  }
}

/**
 * Returns the note to add, or null when there is nothing useful to say.
 * isInstalled() is asked only once a note is likely, so a bare "yes" or a slash command costs nothing.
 */
export function route(input, inv, isInstalled, inventoryPath = INVENTORY) {
  if (input.raw === null || typeof input.raw !== 'object' || Array.isArray(input.raw)) throw new Error('hook input is not an object');
  // The tags that still have a skill once the skills not installed here are dropped, in inventory order.
  // A built-in skill ships inside Claude Code and has no file to find, so it counts as installed.
  const usable = () => {
    const skills = inv.skills.filter((s) => s.builtin || isInstalled(s.name));
    return inv.tags.map((t) => ({ ...t, skills: skills.filter((s) => s.tags.includes(t.tag)).map((s) => s.name) })).filter((t) => t.skills.length > 0);
  };

  if (input.event === 'SubagentStart') {
    const tags = usable();
    if (tags.length === 0) return null;
    // A subagent cannot ask the owner, so it says it is unsure and tells its parent.
    return `Skill router: first load the skills tagged for your task. ${CLASH} First line: ${VISIBLE} Unsure? Say so there and tell your parent; do not guess. Tags: ${tags.map((t) => `${t.tag}: ${t.skills.join(', ')}`).join('; ')}.`;
  }
  if (input.event !== 'UserPromptSubmit') throw new Error(`unsupported hook event ${JSON.stringify(input.event)}`);
  if (typeof input.prompt !== 'string') throw new Error('UserPromptSubmit input has no prompt string');

  const prompt = ownerText(input.prompt);
  if (prompt.startsWith('/')) return null; // a slash command already names what to run
  const matched = inv.tags.filter((t) => t.triggers.some((g) => triggerRegex(g).test(prompt))).map((t) => t.tag);
  // "Looks like a task": at least fallbackMinWords words. A bare "yes" or "continue" gets nothing.
  const looksLikeTask = prompt.split(/\s+/).filter(Boolean).length >= inv.fallbackMinWords;
  if (matched.length === 0 && !looksLikeTask) return null;

  const tags = usable();
  const hits = tags.filter((t) => matched.includes(t.tag));
  if (hits.length > 0) {
    // Inventory order is the priority, across every tag that matched.
    const names = inv.skills.map((s) => s.name).filter((n) => hits.some((t) => t.skills.includes(n))).slice(0, MAX_SKILLS);
    return `Skill router (${hits.map((t) => t.tag).join(', ')}): load first, in order: ${names.join(', ')}. ${CLASH} Open each reply and new arc of work with one line: ${VISIBLE} Unsure? Ask the owner, do not guess.`;
  }
  // The script found no tag (or only tags with nothing installed). The agent asks rather than picks one silently.
  if (!looksLikeTask || tags.length === 0) return null;
  return `Skill router: no tag matched. If one could fit, ask the owner which before starting, recommendation first; do not guess. If clearly none fits, say so. Tags: ${tags.map((t) => t.tag).join(', ')}. Skills per tag: ${inventoryPath}. First line: tag and skills used.`;
}

function main() {
  let tool = 'claude'; // until --tool is read, so a bad flag still gets the fault line
  let event;
  let input;
  let notice; // said once and not fatal: the other skills can still be suggested
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    event = input.event;
    if (guardrailOn('skill-router', input)) {
      const inv = loadInventory();
      let plugins;
      const lookUp = () => {
        // Which plugins are enabled depends on the folder, so the session's folder is passed on.
        const found = installedPlugins(process.env, Date.now(), typeof input.cwd === 'string' ? input.cwd : process.cwd()).plugins;
        if (!found.khubaib) notice = 'skill-router: the khubaib plugin is not among the enabled plugins Claude Code lists, so its own skills are not suggested. Run /khubaib:skills-refresh.';
        return found;
      };
      const isInstalled = (name) => skillDir(name, homedir(), (plugins ??= lookUp())) !== null;
      const note = route(input, inv, isInstalled);
      decision = note ? { kind: 'context', text: note, notice } : { kind: 'allow', notice };
    } else {
      decision = switchedOff('skill-router');
    }
  } catch (err) {
    // Exit 1 shows the error and lets the prompt or subagent go ahead. Exit 2 would block a prompt, so it is never used.
    decision = { kind: 'fault', how: 'warn', text: `skill-router hook failed: ${err.message}`, notice };
  }
  const out = reply(tool, event, answerFor(decision));
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event, decision, input });
  emit(out);
}

// Compare real paths: Node resolves a symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
