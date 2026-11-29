---
name: khubaib-skill-router
description: Suggests which installed skills to load before work starts. A hook on every prompt and every subagent start matches against skill-map.json and adds a short note. Read this when a "Skill router" note appears, or to edit the map.
---

# khubaib-skill-router

A hook adds a note that starts with `Skill router`. The note names skills to load before starting.

## When you see the note

1. Load the named skills before you start, in the order given.
2. First line of your reply: name the skills you are using.
3. If you skip one, say why in one line. "Not in my skills list" is a valid reason.
4. On a clash between two skills, the one named earlier wins. Say which rule won.
5. "No rule matched": pick the installed skills that fit, if any, and name them in your first line.

A subagent gets the map instead of a match, because its hook can't see the brief. It picks its own
kind of task from the list and follows the same rules.

## The map

`skill-map.json` in this folder. Khubaib edits it by hand.

```json
{
  "fallbackMinWords": 5,
  "rules": [{ "type": "ui", "triggers": ["ui", "component*", "dark mode"], "skills": ["fe-quality-bar"] }]
}
```

- `rules` are in priority order. So are the `skills` of each rule.
- A trigger is a word or phrase. It matches whole words, in any letter case. A `*` at the end also
  matches longer words: `component*` matches `components`.
- A skill is `name` (a folder in `~/.claude/skills`) or `plugin:skill`.
- `fallbackMinWords`: a prompt with no match gets the "no rule matched" line only when it has at
  least this many words. A bare "yes" or "continue" gets nothing.
- A broken map is an error shown on every prompt, never a silent "no match".

## What the hook does

- Every matching rule applies, in map order. A skill named twice appears once. At most 5 skills are named.
- A skill that is not installed is left out. `name` needs `~/.claude/skills/name/SKILL.md`.
  `plugin:skill` needs the plugin switched on under `enabledPlugins` in `~/.claude/settings.json`.
- A rule left with no installed skill counts as no match.
- A prompt that starts with `/` gets no note.
- The hook only adds context. It never blocks and never changes the prompt. If it fails it exits 1,
  which shows the error and lets the prompt go ahead.

## Known limits

- The plugin check sees the plugin, not the single skill inside it.
- Plugins the desktop app syncs from the account, and project-level skills, are not seen. Rules
  that name only those stay silent and the prompt gets the fallback line.
- Claude Code also fires the prompt hook for a scheduled task, a background subagent reporting
  back and a message from another session. The hook can't tell these from a typed prompt.
- Nothing checks that the agent obeyed the note.
