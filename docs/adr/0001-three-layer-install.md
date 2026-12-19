# ADR 0001: Install in three layers

Status: proposed (2026-11-29). Only Khubaib accepts an ADR. The drop-in name and content are
superseded in part by [ADR 0003](0003-outerkit-main-source.md).

## Context

`./setup install` links everything into `~/.claude`, which is Claude Code's user level. Claude Code
reads settings at several levels, highest first: managed, command line, project local, shared
project, user ([settings docs](https://code.claude.com/docs/en/settings)). Hooks merge across levels,
and a project's settings outrank the user file. Hooks declared in managed settings can only be
changed from managed settings ([hooks docs](https://code.claude.com/docs/en/hooks)).

Cloud sessions and CI runners don't read `~/.claude` at all. They read what the repo commits, the
plugins and skills on the claude.ai account, and, on Team or Enterprise, server-managed settings.

So one linked folder serves three jobs it fits unevenly: a guard that should stay on, a workflow of
skills and commands that should follow me, and per-project rules that must reach cloud and CI.

## Decision

Split what the repo installs into three layers:

1. **Guard: managed settings.** `sudo /bin/bash ./setup managed-install` copies agent-guard into a root-owned
   folder beside the managed settings file and adds its hook entries in a drop-in file,
   `managed-settings.d/50-outerkit-agent-guard.json`. The drop-in keeps the guard's entries apart
   from any other managed policy, and `managed-uninstall` can take them out without touching the
   rest. The user-level guard hooks stay, so machines without the managed install keep the guard.
   Only the guard moves; the other hooks don't, and no "managed hooks only" key is set, because
   that would switch off the user and plugin hooks.
2. **Workflow: one plugin with a marketplace in this repo.** Skills, commands and the non-guard
   hooks. A plugin is the unit the desktop app, the CLI, CI (through the GitHub Action's plugin
   inputs) and cloud sessions (through the claude.ai account) all accept.
3. **Per repo: committed `.claude/` settings and hook scripts**, for cloud sessions and CI.

This ADR's first step is layer 1. Layers 2 and 3 get their own PRs and may change this ADR.

## Alternatives

- **Keep the linked checkout only.** No work. The guard stays at the lowest level, and nothing
  reaches cloud or CI.
- **Plugin and marketplace only.** Good for the workflow on every surface. A plugin can't carry
  `CLAUDE.md` or permission rules, and a user plugin sits at the user level like today.
- **Managed settings for everything.** Strongest locally. Needs `sudo` on each Mac for every
  change, reaches cloud only through server-managed settings on a Team or Enterprise plan, and a
  "managed hooks only" setting would switch off plugin hooks.
- **Committed `.claude/` in every repo only.** The best available for cloud on a personal plan, but
  duplicated per repo, and a project's local file can still override it.
- **Write into `managed-settings.json` instead of a drop-in file.** Works the same. It means editing
  a file other tools or an administrator may own; the drop-in avoids that. A one-line change in
  `setup` (`DROPIN`) switches it.

## Consequences

- A guard update needs `sudo /bin/bash ./setup managed-install` again; `doctor` reports a stale copy.
- On a Mac with both installs the guard runs twice per call. Claude Code runs matching hooks in
  parallel, so the wait is about one run.
- A managed file that isn't valid JSON stops Claude Code from starting
  ([managed settings docs](https://code.claude.com/docs/en/managed-settings)). The install checks
  JSON before writing and writes through a temp file.
- Managed settings are a client-side control: anyone with admin rights on the Mac can change them.
  Branch protection and required CI stay the gates that run outside the machine.
- Only one managed source applies per machine by default. If server-managed settings or an MDM
  profile arrive later, the file is skipped unless `managedSourcesBehavior` is `"merge"`.
