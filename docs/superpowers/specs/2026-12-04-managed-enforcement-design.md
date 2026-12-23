# Outerkit as the main source: managed enforcement over every repo

Status: for Khubaib's approval, 2026-12-04. Written in the brainstorm of that day; builder check done.

## Intent

Outerkit is Khubaib's outer harness: the rules, guards and workflow around every coding agent he
runs. Today a repo can weaken it without anyone noticing:

- A project `.claude/settings.json` with `disableAllHooks: true` turns off every user-level hook,
  including outerkit's plugin hooks.
- A project can set `enabledPlugins["khubaib@outerkit"]` to `false`. A project value beats a user value.
- A project `CLAUDE.md` that contradicts outerkit's leaves Claude free to follow either. Anthropic's
  memory docs: "Neither set overrides the other".
- Machines drift. The plugin cache on the M3 was one release behind main on 2026-12-04, and repos
  such as fitness-app carry their own older copies of the same guards.

He wants outerkit to carry more weight than any repo, and to be the main source.

- **Direction:** a team setting, where anyone working in his repos gets the same rules with no setup.
- **Plan reality:** he is on Claude Pro. Server-managed settings (pushed from the claude.ai admin
  console to every device and cloud session) need a Team or Enterprise organization.
- **So, now:** enforce on every machine he owns, and make shared repos opt teammates in. Keep the
  design ready to move to server-managed settings with no rework.

## Sources

Anthropic's Claude Code docs, read 2026-12-04:

- `settings.md`, Settings precedence: "managed settings, command line, project local, shared project,
  user". "Nothing in your own settings files or `--settings` overrides a managed key." Lists merge
  instead of overriding.
- `settings-reference.md`:
  - `disableAllHooks`: "Only managed settings can disable managed hooks."
  - `allowManagedHooksOnly`: only managed hooks run, plus hooks from plugins the managed
    `enabledPlugins` force-enables, matched on the full `plugin@marketplace` id.
  - `claudeMd` (Managed scope): loaded "as a managed memory entry ahead of user and project CLAUDE.md files".
  - `strictKnownMarketplaces`: an allowlist taken whole from the highest managed source.
- `managed-settings.md`:
  - On macOS, `managed-settings.json` and the `managed-settings.d/` drop-in folder live in
    `/Library/Application Support/ClaudeCode/`.
  - Server-managed settings are the only kind that reach cloud sessions.
- `memory.md`: use the managed CLAUDE.md for guidance, and "enforce rules with managed settings such
  as `permissions.deny`".

Not researched yet: OpenAI Codex and Cursor equivalents. That is a non-goal for this step (below).

## Goals

1. On every machine where outerkit is installed, no repo can turn off or override outerkit's guards,
   its plugin or its rules.
2. Every machine runs the same pinned outerkit release, and an update reaches each one through one
   command or automatically.
3. A shared repo that opts in makes Claude Code offer outerkit to anyone who opens it, with no
   other setup.
4. When he moves to a Team plan, the same policy content moves to server-managed settings unchanged.

## Non-goals

- Codex, Cursor or other agents. Cursor keeps only agent-guard through its `hooks.json`, as today.
- Enforcing on machines he doesn't own. Without a Team plan, nothing can force a teammate's machine.
- Replacing a repo's own project-specific checks, such as fitness-app's stop-check that runs its
  tests. See the open decision on `allowManagedHooksOnly`.

## Anti-goals

These would make it a failure even if it technically works:

- An outerkit bug locks him out of a repo with no way back. A broken managed file makes Claude Code
  refuse to start, per `managed-settings.md`.
- Updating outerkit needs `sudo` every time.
- Two copies of a guard (managed and repo) disagree, or both block the same call twice.

## Constraints

- macOS only for the managed layer, as `managed-install` is today. Linux (`/etc/claude-code`) and
  the containers come later with the dev container step.
- The managed folder is root-owned: writing it needs `sudo` once per change to the managed file
  itself.
- Cloud sessions don't read local managed settings. They keep layer 3 (per-repo settings) until a Team plan.
- CLAUDE.md content is still guidance, even when managed. Hard rules have to be hooks or
  `permissions.deny`.

## Approaches

| | A. Managed drop-in per machine | B. Repo-level opt-in | C. Both |
|---|---|---|---|
| How | `setup` writes outerkit's policy into `managed-settings.d/` | Each shared repo commits `extraKnownMarketplaces` and `enabledPlugins` for outerkit | A on his machines, B in shared repos |
| A repo can weaken it | No | Yes | Not on his machines |
| Teammates | Only after they run `setup` | Prompted on clone, but not enforced | Prompted, and enforced on his machines |

**Picked: C** (Khubaib, 2026-12-04). It is the strongest option available on the Pro plan, and it
keeps the team direction open.

Considered and dropped:
- Server-managed settings: the right end state, but not available on Pro.
- Copying outerkit's guards into every repo: that is the drift this design removes.

## Design

### 1. Managed policy drop-in (his machines)

Extend `setup managed-install` (built for agent-guard) to write one drop-in,
`managed-settings.d/50-outerkit.json`. It replaces `50-outerkit-agent-guard.json`: install backs up
and removes the old file in the same run, so the guard hooks never appear twice, and
`managed-uninstall` removes either name (my call). The drop-in holds:

- `enabledPlugins: { "khubaib@outerkit": true }`: force-enables the plugin, so no project or user
  setting can turn it off.
- `extraKnownMarketplaces.outerkit`: the GitHub source, unpinned. The pin lives in the repo lock (section 3), so this file rarely changes.
- No `strictKnownMarketplaces`: marketplaces stay open (Khubaib, 2026-12-04). The plugin he relies on is force-enabled, so a repo can't remove it.
- The agent-guard `PreToolUse` hooks, as today.
- `claudeMd`: the text of `home/CLAUDE.md`, so the working agreement loads ahead of any project
  CLAUDE.md. The user-level link stays for machines without the managed layer.
- No `allowManagedHooksOnly` (Khubaib, 2026-12-04): repo hooks and his other plugins' hooks keep running beside outerkit's. They can add checks but can't turn outerkit off.

Because only managed settings can disable managed hooks, a project's `disableAllHooks` no longer
turns outerkit off.

### 2. Repo opt-in (shared repos)

A committed `.claude/settings.json` fragment for repos he shares:

- `extraKnownMarketplaces.outerkit` and `enabledPlugins["khubaib@outerkit"]: true`, so Claude Code
  offers to install outerkit to anyone who trusts the folder.
- `./setup repo-init <path>` writes or merges it, and `doctor` reports repos that drifted.
- On his own machines the managed layer already covers this, so the fragment is only for others.

### 3. One pinned release everywhere

- Khubaib picked the lock over a pin in the managed file (2026-12-04), so an update never needs `sudo`.
- A lock file in the repo holds the release commit. Tags are cut by hand; `./setup update` picks the
  latest tag, writes its commit to the lock and refreshes the plugin cache, with no `sudo`. (My call:
  the tags-by-hand part and tags over raw commits.)
- `doctor` compares the installed plugin commit with the lock and prints the fix. A machine can drift
  between updates, and doctor reports it.
- **README must say clearly how to use all of this:** the one-time `sudo ./setup managed-install`,
  `./setup update` after each release, what `doctor` reports and how to fix it, and `repo-init` for
  shared repos (Khubaib, 2026-12-04).
- The policy file changes only when the pin or the policy changes. Guard and skill code changes ship
  through the plugin release, with no `sudo`.

### 4. Retire repo copies of outerkit guards

- Repos that carry a copy of agent-guard (fitness-app's `scripts/agent-hooks/guard.mjs`) drop it
  once the managed layer is live on every machine that works in them.
- Repo-specific checks stay, such as tests in a Stop hook.
- Done per repo, through a PR in that repo, after Khubaib's go-ahead.

### 5. Safety

- `setup` validates the drop-in with `jq` before writing, keeps a backup, and `managed-uninstall`
  removes only what outerkit added (existing behaviour).
- `doctor` gains a check that the drop-in parses, so a broken file is caught before Claude Code
  refuses to start.

## Decisions taken

- C, both layers (Khubaib, 2026-12-04).
- Outerkit is the main source and may be re-engineered for it (Khubaib, 2026-12-04).

## Calls I made (check these)

- Clean cutover from the old drop-in name, with a backup.
- Tags cut by hand, and `update` picks the latest tag. Tags are used over raw commit pins. The SPEC's
  Versions row (commit pins) is updated to match.
- Delivery: one docs PR with a proposed ADR and SPEC updates first, then the build. Fitness-app's
  retirement (section 4) is documented only; it happens later, by PR in that repo.

## Left to the builder

- Whether hooks of a force-enabled plugin count as managed for `disableAllHooks` (the docs say
  managed hooks can't be disabled by projects; check live that a project `disableAllHooks` leaves the
  force-enabled plugin's hooks running).
- How `claudeMd` handles the size of `home/CLAUDE.md`, and whether to keep the user link once it is in.
- Tests: extend `tests/run.sh`'s managed-install cases to the new keys.
- Docs: a new ADR (proposed) for "outerkit as main source", plus updates to the SPEC's Three layers and
  Decisions sections.
