# ADR 0003: Outerkit is the main source, enforced through managed settings

Status: proposed (2026-12-04). Only Khubaib accepts an ADR.

## Context

A project's `.claude/settings.json` can turn outerkit off:
- `disableAllHooks: true` stops every user-level hook.
- `enabledPlugins["khubaib@outerkit"]: false` beats the user value.

A project `CLAUDE.md` can contradict outerkit's, and Claude may then follow either one
([memory docs](https://code.claude.com/docs/en/memory)). Only managed settings outrank a project
([settings docs](https://code.claude.com/docs/en/settings)). Server-managed settings, which reach
every device and cloud session, need a Team or Enterprise plan; Khubaib is on Pro.

## Decision

Both layers (Khubaib, 2026-12-04). Design:
[2026-12-04-managed-enforcement-design.md](../superpowers/specs/2026-12-04-managed-enforcement-design.md).

- **Managed drop-in on each Mac.** `managed-install` writes `managed-settings.d/50-outerkit.json`
  with:
  - `enabledPlugins["khubaib@outerkit"]: true`, which force-enables the plugin
  - the outerkit marketplace, unpinned
  - the agent-guard hooks
  - `claudeMd`, the text of `home/CLAUDE.md`

  Only managed settings can disable managed hooks
  ([settings reference](https://code.claude.com/docs/en/settings-reference)).
- **No `allowManagedHooksOnly` and no `strictKnownMarketplaces`.** Repo hooks and other plugins keep
  running beside outerkit's.
- **One release everywhere, without sudo.** `outerkit.lock` holds the release tag and commit.
  `./setup update` moves it and refreshes the plugin, and `doctor` reports drift.
- **Repo opt-in.** `./setup repo-init <path>` commits the marketplace and plugin into a shared repo,
  so teammates are offered outerkit.

## Rejected

- **Server-managed settings:** not available on Pro. The same content can move there later.
- **Copying outerkit's guards into each repo:** the copies drift.
- **Pinning the release inside the managed file:** every release would need sudo on each Mac.

## Consequences

- Each Mac needs `sudo` once, and again only when the managed policy itself changes.
- A broken managed file stops Claude Code from starting, so install validates the file and `doctor` checks it.
- Cloud sessions don't read local managed settings. They rely on repo opt-in until a Team plan.
