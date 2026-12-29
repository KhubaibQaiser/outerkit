---
name: skill-router
description: Suggests which trusted skills to load before work starts. A hook on every prompt and every subagent start matches the task against the tagged skill inventory and adds a short note. Read this when a "Skill router" note appears, or to see how the inventory works.
---

# skill-router

A hook adds a note that starts with `Skill router`. The note names skills to load before starting.
The skills come from the skill inventory: the list of skills Khubaib trusts, each with one or more tags.

## When you see the note

1. Load the named skills before you start, in the order given.
2. Open your reply, and each new arc of work, with one visible line: the tag, the skills in use, and a one-line reason for any
   skill you skipped. "Not in my skills list" is a valid reason. Write the same line again whenever
   you start a new arc of work or change which skills you use, so Khubaib can always see it.
3. On a clash between two skills, the one named earlier wins. Say which rule won.
4. Never guess. If you can't tell which tag applies, or two skills clash in a way the order does
   not settle, ask Khubaib which to use before you start, with your recommendation first.
5. "No tag matched": if a tag could fit, ask Khubaib which tag or skills to use before you start,
   recommendation first. The note names the tags and the inventory file that lists each tag's
   skills. Do not pick one silently. If clearly none fits, say so in your first line and go on.

A subagent gets every tag with its skills instead of a match, because its hook can't see the brief.
It follows the same rules, but it can't ask Khubaib: when unsure it says so in its first line and
tells its parent, and does not guess.

## The inventory

`skill-inventory.json` at the plugin root. It lives in the outerkit repo and changes only through a PR.

```json
{
  "fallbackMinWords": 5,
  "tags": [{ "tag": "ui", "about": "UI and design work", "triggers": ["ui", "component*", "dark mode"] }],
  "skills": [{ "name": "khubaib:fe-quality-bar", "tags": ["ui", "react"] }]
}
```

- `skills` is in priority order: the earlier skill wins a clash, under every tag.
- `tags` is the fixed tag list. Its order decides which tag is named first.
- A trigger is a word or phrase. It matches whole words, in any letter case. A `*` at the end also
  matches longer words: `component*` matches `components`.
- A skill is `name` (a folder in `~/.claude/skills`) or `plugin:skill`.
- A skill that ships inside Claude Code, such as `security-review`, has no file to find. Mark its entry
  `"builtin": true` and the installed check takes its word for it. Only a plain name can be built-in.
  `/khubaib:skill-add <skill> <tag> --builtin` adds one. The vet reads nothing for it and says so, and
  it doesn't check that the name is real: if Claude Code renames the skill, a subagent's Skill call
  fails once.
- `fallbackMinWords`: a prompt with no match gets the "no tag matched" note only when it has at
  least this many words. A bare "yes" or "continue" gets nothing.
- A broken inventory is an error shown on every prompt, never a silent "no match".

## Commands

- `/khubaib:skills` lists the inventory tag by tag and marks skills that are not installed here.
- `/khubaib:skill-add` vets a skill for security concerns, asks for a go-ahead, then changes the
  inventory in a fresh clone and opens a PR. `/khubaib:skill-remove` removes one the same way.
  A new tag is a hand edit in a PR.
- `/khubaib:skills-refresh` clears the one-day cache of the installed check.

## What the hook does

- Every matching tag applies. A skill under two matching tags appears once. At most 5 skills are named.
- A skill that is not installed and enabled is left out, except a built-in one, which always counts.
  `name` needs `~/.claude/skills/name/SKILL.md`.
  `plugin:skill` needs the plugin enabled in `claude plugin list --json` and the skill's `SKILL.md`
  in the plugin's `skills/` folder or a folder its manifest names.
- That list depends on the folder, so it is asked for in the session's folder, once, and kept for a
  day in the plugin's data folder, one file per folder. It is not asked for at all when there is no
  note to give. The lookup is cut at 5 seconds, and a failed one is remembered for 5 minutes: prompts
  in that time show the same error at once, and `/khubaib:skills-refresh` asks again.
- A tag left with no installed skill counts as no match.
- A message from an agent or a tool gets no note: task notifications, agent messages, messages from
  other sessions, side-session and CI events, and system reminders. Those at the start of a prompt
  are left out; everything from the first other words on is matched. Anything not recognised is
  matched as typed.
- A prompt that starts with `/` gets no note.
- The hook only adds context. It never blocks and never changes the prompt. If it fails it exits 1,
  which shows the error and lets the prompt go ahead.

## Known limits

- Project-level skills, and skills a plugin declares in some other way, are not seen.
- After a plugin is installed, enabled, disabled or removed, the hook is up to a day behind until
  `/khubaib:skills-refresh` runs.
- Claude Code also fires the prompt hook on turns it starts itself, and no input field says so. The
  hook knows agent and tool messages by their wrappers, so a new or renamed wrapper gets a note
  again. A scheduled task's prompt is treated as a typed one.
- The built-in `web-fetch` subagent runs managed hooks only, so it gets no note.
- Nothing checks that the agent obeyed the note.
- A built-in skill counts as installed even when nothing else is, so with only built-ins listed a prompt of
  `fallbackMinWords` words or more with no tag match still gets the "no tag matched" note.
- A skill name with capitals, underscores or dots can't be listed: the name pattern refuses it.
