# React clean-up: take an existing codebase to zero, and keep agents from adding new violations

> **Status: built on 2026-12-02, Tasks 1 to 6.** Task 7 (a live run) is open. Khubaib made every design decision below (the "Decisions" table).

**Goal:** `react-practices` already says what the three rules are. It should also say how to clean up a codebase that breaks them, and a guardrail should stop an agent from committing a new violation, so a full scan is only ever needed for old code.

**Why:** On 2026-11-30 a Caseflow session took that repo's structure baseline from 200 recorded exceptions towards zero: 67 bracket Tailwind values, 43 extra components in a file and 90 hook calls in component files. The method worked and none of it is written down in the skill. The same session also showed the gap in today's guard: it runs after `Edit` and `Write` only, so a change made through the shell (a script, `sed`, a formatter) is never checked.

## Decisions (Khubaib, 2026-11-30)

| # | Question | Ruling |
|---|---|---|
| 1 | Where it lives | **All in the existing `react-practices` skill.** No separate skill. |
| 2 | Guardrail | **A gate at commit.** Not also at the end of a turn. |
| 3 | Who it stops | **Agents only**, through a plugin hook that runs before an agent's `git commit`. Not a git pre-commit hook. |
| 4 | What it blocks | **Only new violations:** what the commit adds, compared with the last commit. Old files stay editable. |
| 5 | Full scan and clean-up | **A slash command**, and the script gets an `--all` flag. |
| 6 | Override | **None.** When the gate blocks, the agent fixes it, or stops and asks. Khubaib can commit from his own terminal. |
| 7 | When | **Plan now, build after the usage reset.** |
| 8 | Slash command name (2026-12-02) | **`/khubaib:react-cleanup`.** |
| 9 | When the gate itself fails (2026-12-02) | **Fail closed:** the commit is blocked. The hook entry sets `"onFailure": "block"` and the script exits 2 on its own errors. |

A consequence of ruling 4, confirmed when building: no baseline file is needed, because the gate compares with the last commit.

## What exists today (checked on main at `60043df`)

- `plugins/khubaib/skills/react-practices/SKILL.md`: the three rules, and a guard that blocks only what an edit adds. Nothing on cleaning up existing violations.
- `plugins/khubaib/hooks/hooks.json`: the guard is a `PostToolUse` hook that matches `Edit|Write`.
- `plugins/khubaib/skills/react-practices/scripts/react-practices.mjs`: `--hook` and `--files <paths>`. No whole-repo scan, no staged mode.
- Known miss: a bracket value with quotes in it, such as `before:content-['·']`, is not reported.
- `agent-guard/guard.mjs` is the separate command guard (secrets files, installs). Nothing gates commits.

## Design

### 1. The skill: a new section, "Cleaning up an existing codebase"

New rule lines, beside the three rules:

- **A value with no scale step.** In this order: a native class that compiles to the same CSS, a named token in the theme, a named utility in the stylesheet when the value is a keyword, a function or several declarations that belong together. One stylesheet holds raw values. Name a token for what it is, not for its value.
- **Heights that are really line boxes** come from the type scale (one line height of the element's own text size), not a pixel number. A panel built from its parts gets no fixed height.
- **A hook must be a real unit:** what it does fits in its name. Do not squeeze a file under the small-component limit to keep a hook call in it.
- **Server components stay server components**, and lazily loaded code stays lazy: new files are imported only from inside the lazy chunk.

The procedure:

1. **Scan** the whole repo and count by kind and by folder. Show Khubaib the table and ask how far to go.
2. **Order of work.** Bracket values first, as a change to class names and the stylesheet only. Then small shared repeats. Then structure, one pull request per area.
3. **Areas** are sets of files that do not overlap, so several agents can work at once. A file outside an area that imports something that moved keeps working through a re-export, and the re-exports are listed and removed at the end.
4. **Every pull request is a pure refactor:** same DOM, same class names, same copy, existing tests unchanged. For a class change, compare the compiled CSS before and after, and check which rule wins where two classes set the same property.
5. **Proof:** a fresh review per pull request, and the project's CI as the judge. Bundle size is checked before and after.
6. **Run unit tests only through the project's unit-test command.** In Caseflow a bare test-runner command also ran integration tests against a local database and deleted its data.

### 2. The script

- `--all`: scan every React file under the repo and print violations plus a summary by kind and by folder. Exit 1 if there are any.
- `--commit-hook` (named `--staged` in this plan before it was built): for each React file the commit would change, compare the new content with the last committed content and report only the violations the change adds, the same rule `--hook` applies to one edit.
- Fix the quoted bracket value miss, with a test.

### 3. The commit gate

A `PreToolUse` hook on `Bash` in `plugins/khubaib/hooks/hooks.json`. When the command is a `git commit`, it runs the script and denies the call if the commit would add a violation, with each one as `file:line rule: token` and the fix.

Known hard part, to settle in Task 1: the hook runs **before** the command. A single command such as `git add -A && git commit -m "..."` stages its files after the hook has run, so the index is not yet what will be committed. Proposed answer: when the command also stages, compare the working-tree content of every changed React file (staged, unstaged and untracked) with the last commit. This can block on a file the commit would not include. The message names the file, and that is the safe direction.

Also to settle: skip the check for a merge in progress (the incoming side is not the agent's change), cover `git commit -a` and `--amend`, and decide what happens when the gate itself fails. Today's guard prints one line and does not block when it fails. A gate that fails open is weaker, so bring Khubaib that choice.

### 4. The slash command

`plugins/khubaib/commands/react-cleanup.md`: load the skill, run `--all`, show the counts, ask how far to go, then follow the procedure above.

## Task 1 findings (2026-12-02)

Source: the Claude Code hooks reference (https://code.claude.com/docs/en/hooks), plugins reference and
permission modes page, read through a summarising fetch, so quotes are not checked against the raw page.
Claude Code on the M3 is 2.1.311.

- **Input.** A `PreToolUse` hook on `Bash` gets `tool_input.command` plus the common fields: `cwd`,
  `session_id`, `transcript_path`, `permission_mode`, `hook_event_name`, and `agent_id` / `agent_type`
  when the call comes from a subagent.
- **Deny reaches the agent.** Either exit 2 with the reason on stderr, or exit 0 with
  `hookSpecificOutput.permissionDecision: "deny"` and `permissionDecisionReason`. Both are shown to the
  model, so it can fix and retry. Use the JSON form, like `react-practices.mjs --hook` does today.
- **Failure fails open by default.** Any other non-zero exit, a crash, bad JSON or a timeout lets the
  call go ahead. The docs say a policy hook should use exit 2. A hook entry can set
  `"onFailure": "block"` (Claude Code 2.1.295 or later) to fail closed. Default command timeout: 600 s.
- **Subagents.** "Hooks from settings files, managed policy settings, and plugins also run inside
  subagents", so the gate covers them.
- **Matching `git commit`.** `matcher` matches the tool name only. The handler's `if` field takes one
  permission rule and matches each subcommand of a compound command, so `Bash(git *)` fires for
  `git add -A && git commit -m x` and `FOO=1 git commit`. It is "best-effort", and a rule like
  `Bash(git commit *)` would likely miss `git -C dir commit`. Plan: `if: "Bash(git *)"` to keep the
  hook cheap, and the script parses the command itself to find `commit` (with `-C`, `-a`, `--amend`)
  and decides. The script must not rely on `if` for correctness.
- **Permission modes.** The hook runs before every tool call. Deny rules block in every mode,
  including `bypassPermissions`. The docs don't say in so many words that a hook's deny blocks in
  `bypassPermissions` or that `permissions.allow: ["Bash"]` leaves the hook running. Task 7 checks both
  live.
- Both open items were ruled on 2026-12-02: decisions 8 and 9 above.

## Tasks

- [x] **Task 1: Verify what the hook can see.** Done 2026-12-02, findings below. What a `PreToolUse` hook on `Bash` receives, whether a deny reason reaches the agent, and how `git commit` shows up inside compound commands and `git -C`. Confirm whether plugin hooks also run for subagents. Write the findings into this plan before building.
- [x] **Task 2: Script.** Failing tests first in `react-practices.test.mjs`: `--all`, the added-only comparison against the last commit, the quoted bracket value. Then the code.
- [x] **Task 3: Gate.** Failing tests first for: a plain commit, `git add` and `git commit` in one command, `commit -a`, `--amend`, a merge in progress, a repo that is not React, a commit that adds nothing new to an old file. Then the hook entry.
- [x] **Task 4: Skill text.** The rule lines and the procedure. Keep the skill short: the procedure can sit in a reference file the skill points to.
- [x] **Task 5: Slash command.** `/khubaib:react-cleanup` (decision 8).
- [x] **Task 6: Docs.** The plugin description, `docs/SPEC.md` if it lists hooks, and an ADR if the gate's fail-open or fail-closed choice needs one.
- [ ] **Task 7: Try it** on Caseflow: a commit that adds a bracket value through the shell must be blocked, and a commit that edits an old file without adding anything must pass.
  - 2026-12-02, script level, on a throwaway clone of `agency-landing` (no Caseflow checkout on this
    Mac): `--all` found 65 violations in 22 of 88 React files. A bracket value added with `perl -pi`
    and committed with `git add -A && git commit` was denied, naming `testimonial-card.tsx:<line>`.
    `git commit -am` on a file that already had a violation, adding none, passed.
  - Still open: a live Claude Code session with the plugin installed, including one with
    `permissions.allow: ["Bash"]` and one in `bypassPermissions`, to see the deny hold.

## Not in scope

- A git pre-commit hook for people (ruling 3).
- A check at the end of a turn (ruling 2).
- A baseline file (ruling 4).
- Any override switch (ruling 6).
