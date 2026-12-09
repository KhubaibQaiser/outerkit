#!/usr/bin/env node
// UserPromptSubmit and SubagentStart hook: adds a short note naming the skills to load first.
// It only ever adds context. It never blocks and never changes the prompt.
// Input fields (Claude Code hooks reference): hook_event_name on both events, prompt on UserPromptSubmit.
// SubagentStart carries agent_id and agent_type but not the subagent's brief, so a subagent gets the tags and picks one.
// Output on both: hookSpecificOutput.additionalContext.
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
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

/**
 * Returns the note to add, or null when there is nothing useful to say.
 * isInstalled() is asked only once a note is likely, so a bare "yes" or a slash command costs nothing.
 */
export function route(input, inv, isInstalled, inventoryPath = INVENTORY) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('hook input is not an object');
  // The tags that still have a skill once the skills not installed here are dropped, in inventory order.
  // A built-in skill ships inside Claude Code and has no file to find, so it counts as installed.
  const usable = () => {
    const skills = inv.skills.filter((s) => s.builtin || isInstalled(s.name));
    return inv.tags.map((t) => ({ ...t, skills: skills.filter((s) => s.tags.includes(t.tag)).map((s) => s.name) })).filter((t) => t.skills.length > 0);
  };

  if (input.hook_event_name === 'SubagentStart') {
    const tags = usable();
    if (tags.length === 0) return null;
    // A subagent cannot ask the owner, so it says it is unsure and tells its parent.
    return `Skill router: first load the skills tagged for your task. ${CLASH} First line: ${VISIBLE} Unsure? Say so there and tell your parent; do not guess. Tags: ${tags.map((t) => `${t.tag}: ${t.skills.join(', ')}`).join('; ')}.`;
  }
  if (input.hook_event_name !== 'UserPromptSubmit') throw new Error(`unsupported hook event ${JSON.stringify(input.hook_event_name)}`);
  if (typeof input.prompt !== 'string') throw new Error('UserPromptSubmit input has no prompt string');

  const prompt = input.prompt.trim();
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
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const inv = loadInventory();
    let plugins;
    const lookUp = () => {
      // Which plugins are enabled depends on the folder, so the session's folder is passed on.
      const found = installedPlugins(process.env, Date.now(), typeof input?.cwd === 'string' ? input.cwd : process.cwd()).plugins;
      // Said once and not fatal: the other skills can still be suggested.
      if (!found.khubaib) process.stderr.write('skill-router: the khubaib plugin is not among the enabled plugins Claude Code lists, so its own skills are not suggested. Run /khubaib:skills-refresh.\n');
      return found;
    };
    const isInstalled = (name) => skillDir(name, homedir(), (plugins ??= lookUp())) !== null;
    const note = route(input, inv, isInstalled);
    if (note) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: note } }));
  } catch (err) {
    // Exit 1 shows the error and lets the prompt or subagent go ahead. Exit 2 would block a prompt, so it is never used.
    process.stderr.write(`skill-router hook failed: ${err.message}\n`);
    process.exit(1);
  }
}

// Compare real paths: Node resolves a symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
