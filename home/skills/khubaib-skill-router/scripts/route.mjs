#!/usr/bin/env node
// UserPromptSubmit and SubagentStart hook: adds a short note naming the skills to load first.
// It only ever adds context. It never blocks and never changes the prompt.
// Input fields (Claude Code hooks reference): hook_event_name on both events, prompt on UserPromptSubmit.
// SubagentStart carries agent_id and agent_type but not the subagent's brief, so a subagent gets the map itself.
// Output on both: hookSpecificOutput.additionalContext.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MAX_SKILLS = 5; // a prompt that matches many rules still gets a short note
const WORD = '[\\p{L}\\p{N}_]';
// Also keeps a skill name from pointing outside the skills folder.
const SKILL_NAME = /^[a-z0-9][a-z0-9-]*(:[a-z0-9][a-z0-9-]*)?$/;
const TRIGGER = /^[^*]*[^*\s]\*?$/; // a `*` is allowed only at the end: "component*" also matches "components"

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Throws on the first problem, naming it. Returns the map. */
export function validateMap(map) {
  if (!isObject(map)) throw new Error('skill map must be an object');
  if (!Number.isInteger(map.fallbackMinWords) || map.fallbackMinWords < 1) throw new Error('skill map: fallbackMinWords must be a positive integer');
  if (!Array.isArray(map.rules) || map.rules.length === 0) throw new Error('skill map: rules must be a non-empty array');
  const seen = new Set();
  map.rules.forEach((rule, i) => {
    const at = `skill map rule ${i + 1}`;
    if (!isObject(rule)) throw new Error(`${at} must be an object`);
    if (typeof rule.type !== 'string' || !rule.type.trim()) throw new Error(`${at}: type must be a non-empty string`);
    if (seen.has(rule.type)) throw new Error(`${at}: type "${rule.type}" is used twice`);
    seen.add(rule.type);
    for (const key of ['triggers', 'skills']) {
      if (!Array.isArray(rule[key]) || rule[key].length === 0) throw new Error(`${at} (${rule.type}): ${key} must be a non-empty array`);
    }
    for (const t of rule.triggers) {
      if (typeof t !== 'string' || t !== t.trim() || !TRIGGER.test(t)) throw new Error(`${at} (${rule.type}): bad trigger ${JSON.stringify(t)}`);
    }
    for (const s of rule.skills) {
      if (typeof s !== 'string' || !SKILL_NAME.test(s)) throw new Error(`${at} (${rule.type}): bad skill name ${JSON.stringify(s)}`);
    }
  });
  return map;
}

/** A trigger matches as a whole word or phrase, in any letter case. A trailing `*` matches any word ending. */
export function triggerRegex(trigger) {
  const prefix = trigger.endsWith('*');
  const body = (prefix ? trigger.slice(0, -1) : trigger).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<!${WORD})${body}${prefix ? `${WORD}*` : `(?!${WORD})`}`, 'iu');
}

/** Names of the plugins switched on in the user's settings.json (enabledPlugins: "name@marketplace": true). */
export function enabledPlugins(home) {
  const file = join(home, '.claude', 'settings.json');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return new Set(); // no settings file is a normal state: no plugin is switched on
    throw err;
  }
  let settings;
  try {
    settings = JSON.parse(text);
  } catch (err) {
    throw new Error(`cannot read enabledPlugins, settings.json is not valid JSON: ${err.message}`, { cause: err });
  }
  const plugins = isObject(settings) && isObject(settings.enabledPlugins) ? settings.enabledPlugins : {};
  return new Set(Object.keys(plugins).filter((k) => plugins[k] === true).map((k) => k.split('@')[0]));
}

/**
 * "name" is installed when ~/.claude/skills/name/SKILL.md is a file. "plugin:skill" is installed when
 * the plugin is switched on in settings.json.
 * ponytail: this checks the plugin, not the skill inside it, and does not see project-level skills or
 * plugins the desktop app syncs. Upgrade if Claude Code documents a way to list the skills a session has.
 */
export function isInstalled(skill, home, plugins) {
  if (skill.includes(':')) return plugins.has(skill.split(':')[0]);
  try {
    return statSync(join(home, '.claude', 'skills', skill, 'SKILL.md')).isFile();
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false; // not there: that is the answer
    throw err;
  }
}

const FIRST_LINE = 'First line: name the skills in use, or say in one line why you skipped one.';

/** Returns the note to add, or null when there is nothing useful to say. */
export function route(input, map, home) {
  if (!isObject(input)) throw new Error('hook input is not an object');
  const plugins = enabledPlugins(home);
  // A rule left with no installed skill is treated as no rule.
  const rules = map.rules
    .map((r) => ({ ...r, skills: r.skills.filter((s) => isInstalled(s, home, plugins)) }))
    .filter((r) => r.skills.length > 0);

  if (input.hook_event_name === 'SubagentStart') {
    if (rules.length === 0) return 'Skill router: before starting, pick the installed skills that fit your task, if any, and name them in your first line.';
    const list = rules.map((r) => `${r.type}: ${r.skills.join(', ')}`).join('; ');
    return `Skill router: before starting, load the skills listed for your kind of task, in order. On a clash the earlier one wins; say which rule won. ${FIRST_LINE} ${list}. If no kind fits, pick from your installed skills and say which.`;
  }
  if (input.hook_event_name !== 'UserPromptSubmit') throw new Error(`unsupported hook event ${JSON.stringify(input.hook_event_name)}`);
  if (typeof input.prompt !== 'string') throw new Error('UserPromptSubmit input has no prompt string');

  const prompt = input.prompt.trim();
  if (prompt.startsWith('/')) return null; // a slash command already names what to run
  const hits = rules.filter((r) => r.triggers.some((t) => triggerRegex(t).test(prompt)));
  if (hits.length > 0) {
    const skills = [...new Set(hits.flatMap((r) => r.skills))].slice(0, MAX_SKILLS);
    return `Skill router (${hits.map((r) => r.type).join(', ')}): before starting, load these skills in this order: ${skills.join(', ')}. On a clash the earlier one wins; say which rule won. ${FIRST_LINE}`;
  }
  // "Looks like a task": at least fallbackMinWords words. A bare "yes" or "continue" gets nothing.
  if (prompt.split(/\s+/).filter(Boolean).length < map.fallbackMinWords) return null;
  return 'Skill router: no rule matched this prompt. Before starting, pick the installed skills that fit, if any, and name them in your first line.';
}

export function loadMap(file) {
  const text = readFileSync(file, 'utf8');
  let map;
  try {
    map = JSON.parse(text);
  } catch (err) {
    throw new Error(`skill-map.json is not valid JSON: ${err.message}`, { cause: err });
  }
  return validateMap(map);
}

function main() {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    // import.meta.url is already the real path, so the map is found when the script runs through a link.
    const map = loadMap(join(dirname(fileURLToPath(import.meta.url)), '..', 'skill-map.json'));
    const note = route(input, map, homedir());
    if (note) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: note } }));
  } catch (err) {
    // Exit 1 shows the error and lets the prompt or subagent go ahead. Exit 2 would block a prompt, so it is never used.
    process.stderr.write(`skill-router hook failed: ${err.message}\n`);
    process.exit(1);
  }
}

// Compare real paths: setup links the skill folder into ~/.claude, and Node resolves the symlink in
// import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
