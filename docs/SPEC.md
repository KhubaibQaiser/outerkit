# outerkit spec

One public repo that makes Claude Code behave the same on every machine I use. Clone it, run one
command, and the rules, skills, commands, hooks and plugins match the other machine. It also runs
the same workflow inside a Docker dev container or a Lima VM.

Status: plan approved by Khubaib on 2026-11-19 ("Approve, build it"). Moving memory rules into
skills still needs his approval per item.

## Goals

- Switching from the M3 Pro to the Intel Mac mid-project has no disconnect.
- A fresh machine is ready with one clone and one command.
- The same workflow runs in a tight sandbox for daily dev and unattended runs.
- Nothing secret ever lands in the repo or an image.

## Non-goals

- Syncing memories, chat history or sessions. Each machine keeps its own.
- Windows support.
- Desktop app preferences (auto-archive, notifications). `doctor` lists them to set by hand.

## Decisions

| Topic | Decision |
|---|---|
| Machines | M3 Pro (arm64, user `khubaib-work`), Intel i9 2019 (x86_64, fresh, different username), a Docker dev container and a Lima VM |
| Client | Desktop app and CLI. Catalog plugins (superpowers, engineering, design, figma, caveman, cowork-plugin-management) are not in `settings.json`. They sync from the claude.ai account, in the CLI too: `claude plugin list` shows them as "Synced from claude.ai" on the M3. |
| Repo | Public `KhubaibQaiser/outerkit`, cloned to `~/outerkit` on a new machine and symlinked into `~/.claude`. `setup` works from whatever folder it sits in, so the M3's clone can stay in `~/claude-setup`. |
| Name | Ruled on 2026-11-23: this repo is my kit, my own outer harness (the instructions, checks and limits around a coding agent), and its name is outerkit. It was `claude-setup` before, and the old address redirects for as long as no new repo takes that name. It was private until 2026-11-23, when I made it public so CI can run. GitHub Actions doesn't start jobs on my private repos. |
| Third-party skills | Reinstalled from their source repos at pinned commits. No vendored copies. |
| Versions | `skills.lock` pins third-party skills to a repo commit. Plugins from GitHub marketplaces are pinned in the same lock by version. Claude Code documents commit pins: `sha` on a `github`, `url` or `git-subdir` plugin source, and a marketplace source's `ref` set to a full commit SHA (Claude Code 2.1.324 or later), per its [marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference). Step 3 uses those where they fit. `doctor` reports any plugin whose version differs from the lock. `./setup update` bumps the lock and shows the diff. |
| Sync | Auto-pull at session start, fast-forward only. Pushing is manual. |
| Concurrency | One machine at a time. A pull that can't fast-forward is skipped with a warning. |
| Memories | Not synced. Durable rules move into skills, or into `CLAUDE.md` when they must apply every turn. Each move is approved one by one. |
| Secrets | macOS Keychain on the host. The launch scripts run on the Mac, read the Keychain and pass values as env vars when they start a container (`docker run -e`) or open a shell in the VM. Nothing is written to an image, a VM disk or the repo. |
| Guard | agent-guard globally (moved into this repo), harness guard per repo where `/harness:init` ran. Its dependency rule is on everywhere. `AGENT_GUARD_ALLOW_INSTALL=1` lifts it for one session. On macOS, `sudo /bin/bash ./setup managed-install` also installs it at the managed level (see Three layers). |
| Merge gate | CI on Linux and macOS. Until 2026-11-23 the repo was private and GitHub Actions didn't start jobs on it, so a PR merged on a local macOS run plus a Linux run in Docker. |
| Sandbox use | Daily dev sessions and unattended runs |
| Network in sandboxes | Strict allowlist: Anthropic, GitHub, npm, plus a per-project list |
| Projects that need Docker | Run in the Lima VM, which has its own Docker |
| Sandboxes | Multi-arch dev container (arm64 and amd64) and a Lima VM |

Confirmed assumptions:

1. A sandbox pushes with a fine-grained GitHub token scoped to one repo. The guard still blocks
   pushes to `main`.
2. My own claude.ai skills (for example `khubaibs-core-communication-standards`) are copied into
   the repo so containers have them. On the Macs they still come from the account.
3. Catalog plugins (superpowers, engineering, design, figma, caveman) come from the claude.ai
   account in both the app and the CLI. Any that a signed-in container can't load is flagged, not
   guessed.
4. The Claude Code CLI stays on auto-update and is not pinned.
5. Desktop app preferences are not synced.

## What the repo manages

| Repo path | Linked to | Notes |
|---|---|---|
| `home/CLAUDE.md` | `~/.claude/CLAUDE.md` | Global rules |
| `home/settings.json` | `~/.claude/settings.json` | Guard hooks, permissions, plugins, marketplaces, model. `$HOME` appears only in hook commands, which run in a shell. Other fields don't expand variables, so `doctor` fails on `$HOME` anywhere else. |
| `plugins/khubaib/` | | The `khubaib` plugin: skills, commands, the skill inventory (`skill-inventory.json`) and the summary-block, ask-via-tool, React and skill router hooks. Installed from this repo's marketplace (`.claude-plugin/marketplace.json`, named `outerkit`), not linked. |
| `agent-guard/` | `~/.agent-guard` | Also used by Cursor's hooks |
| `skills.lock` | | Third-party skills: repo, commit, path |
| `Brewfile` | | git, gh, jq, ripgrep, gitleaks, nvm, lima. Node 24 comes through nvm. pnpm comes through corepack, at the version each project pins in its `packageManager` field. Ruled on 2026-11-23: no kit-wide pnpm version. |

Never in the repo: `~/.claude.json` (tokens and account state), `projects/` (sessions and
memories), `sessions/`, `history.jsonl`, `cache/`, `plugins/` (installed copies), `skills/synced`
(managed by the app), `ssh/`, `session-env/`.

## Commands

| Command | What it does |
|---|---|
| `./setup install` | Removes the old skill and command links that point into this repo, backs up anything it would replace into `~/.claude-setup-backup/<timestamp>/`, links the managed files, installs locked skills and plugins, then runs `doctor` |
| `./setup adopt <path>` | Moves a file that replaced its link into the repo, then relinks it |
| `./setup doctor` | Checks every link, the lock against what's installed, the hooks, the tools and the guards. Prints a fix for each problem and exits non-zero if any. |
| `./setup update` | Moves the lock to the latest upstream commits and versions, shows the diff, installs. You commit and push. |
| `./setup pull` | Fast-forward pull, then a quick link check. Run by the SessionStart hook. |
| `./setup uninstall` | Removes the links and puts back each path from the earliest backup that has it, which is its state before setup. The backups stay on disk. |
| `sudo /bin/bash ./setup managed-install` | macOS. Copies agent-guard into a root-owned folder beside Claude Code's managed settings and adds its hooks in a drop-in file there, merging with what the file holds and backing it up first |
| `sudo /bin/bash ./setup managed-uninstall` | Removes only what `managed-install` added |

## Edge cases

- **Different username or folder.** Every path is `$HOME`-based. Memories aren't synced, so their
  path-keyed folders don't matter.
- **A link replaced by a real file.** An app or tool may rewrite `settings.json` in place of the
  link, for example when `/config` saves. `./setup pull` (every session start) and `doctor` detect
  it and show the diff against the repo. `./setup adopt <path>` moves the file into the repo and
  relinks it.
- **Existing files on install.** Backed up, never deleted. A second install backs up again.
- **The old name.** The backup folder is still `~/.claude-setup-backup`. `uninstall` restores from
  it, so renaming it would strand the backups made before the rename.
- **Third-party skills already installed by hand.** Replaced by the locked version, with a backup.
  The duplicate `ponytail` skill folder is removed because the plugin provides it.
- **Auto-pull.** Fast-forward only. It skips with a warning when offline, when there are local
  changes or unpushed commits, or when it can't fast-forward. It never merges. A pull failure never
  blocks the session.
- **Hook changes.** Claude Code watches its settings files and applies most edits, hooks and
  permissions included, to the running session ([settings docs](https://code.claude.com/docs/en/settings)).
  Not yet checked: whether the watcher follows the symlinked `~/.claude/settings.json`.
- **Plugin hooks.** The workflow hooks live in `plugins/khubaib/hooks/hooks.json` and find their
  scripts through `${CLAUDE_PLUGIN_ROOT}`. Each script compares its real path with the module URL, so
  it runs from a copy in Claude Code's plugin cache and through a symlink.
- **Old links.** `install` removes `~/.claude/commands` and `~/.claude/skills/<name>` only when the
  link's target is exactly this repo's old `home/commands` or `home/skills/<name>`. Real files and
  folders and links that point elsewhere stay. `uninstall` handles them too.
- **React structure hook.** `khubaib:react-practices` runs after every Edit and Write. It acts
  only in a React or Next project (a monorepo root counts), or on a `.tsx`/`.jsx` file or one that
  imports React or Next, and skips tests, `.d.ts` and config files. It compares the file with
  Claude Code's `tool_response.originalFile` and blocks only the violations the call adds, so older
  files stay editable. If the guard itself fails it exits 1, which shows the error without blocking.
  The skill's two file-layout rules (a folder with no `index.ts` for a unit with more than one
  related file, shared hooks in the `hooks` folder) and its `tailwind-merge` rule are text only;
  the hook does not check them.
- **Barrel check.** The React structure hook and the commit gate also flag a new `index.ts`,
  `index.tsx`, `index.js` or `index.jsx` that re-exports, because rule 9 bans barrel files (Khubaib's
  call, 2026-12-04). A package's public entry passes: the file its `package.json` names in `main`,
  `module`, `types`, `typings`, `browser` or `exports`, with build-output entries (`dist/`, `lib/`, `build/`, `out/`, `esm/`, `cjs/`, and `dist/esm/` or `dist/cjs/`) mapped to `src/`.
- **Host edge.** Every plugin hook script reads its input and writes its reply through
  `plugins/khubaib/lib/host.mjs` (stage 1, task 1.2). It alone names a tool's hook field names,
  output shapes and variables (`CLAUDE_CODE_ENTRYPOINT`, `T3CODE_*`); a test greps the other
  scripts for them. Each command in `hooks.json` names its tool with `--tool claude` right after the
  script path; with no `--tool` a script reads as `claude`. A run counts as headless when
  `OUTERKIT_UNATTENDED=1` (outerkit's own signal, ruling O3) or, for Claude Code, when the
  entrypoint starts with `sdk`; the reply hooks leave headless runs alone.
- **Decision log.** Each plugin hook run appends one line to `events.jsonl` in the state folder
  through `plugins/khubaib/lib/log.mjs` (stage 1, task 1.3; ADR 0008): its decision, or `error` from
  a fault path, with ids, the rule id, the attended state where used, the launcher and the tool
  version. A failed write changes nothing the hook writes. Over 5 MB the file is rotated to
  `events.1.jsonl`. `setup doctor` prints when each hook last fired, and under T3 Code in the last 30
  days, and reports a log folder it can't write. The safety guard is not logged yet.
- **Backend quality bar guard.** `khubaib:backend-quality-bar` has its own script on the same two
  hooks (after `Edit` and `Write`, and before an agent's `git commit`). It reads JavaScript and
  TypeScript source files and blocks only what a change adds: SQL text built from strings, and a
  swallowed error. There is no waiver: no comment passes a hit (ruling of 2026-12-20). The hook plumbing
  is shared in `plugins/khubaib/lib/quality-guard.mjs`, which reuses the React gate's reader for
  `git commit` commands.
- **No-workarounds guard.** `khubaib:no-workarounds` (Khubaib's pick, 2026-12-19: "Guard + docs-link
  check") has its own script on the same two hooks and shared plumbing. It reads JavaScript and
  TypeScript source files and blocks only what a change adds: `unstable_` names, `as any`,
  `as unknown as`, `@ts-ignore`, `@ts-nocheck`, `eslint-disable` and `@ts-expect-error`, with
  or without a reason. There is no waiver: no comment passes a hit (ruling of 2026-12-20). Tests, generated files
  and config files are read for the ESLint disable check only; type declarations and minified files
  are skipped.
- **Web security guard and site check.** `khubaib:web-security` (Khubaib's picks, 2026-12-25: "New
  web-security skill" and "Always prefer deterministic enforcement when possible") has its own script
  on the same two hooks and shared plumbing. It reads JavaScript and TypeScript source files and blocks
  only what a change adds: HTML built from data, a token, password or secret written to browser storage,
  and text run as code. There is no waiver, and it is held: no project can switch it off. A second script, `check-site.mjs`, is not a hook: a project
  copies it and runs it in CI against a running site, for its security headers and its answer to a
  change from another site.
- **Postgres quality bar guard.** `khubaib:postgres-quality-bar` has its own script on the same two
  hooks and the same shared plumbing. It reads `.sql` files and blocks only what a change adds:
  unsafe migration statements on a table the file did not create, three discouraged column types,
  and a new table without row security where the repo uses it. A reason comment waives one
  statement (Khubaib's call, 2026-12-09).
- **React commit gate.** The same script runs as a `PreToolUse` hook on `Bash`, filtered with
  `if: "Bash(git *)"`. When the command runs `git commit`, it compares what the commit would hold
  with the last commit (the parent for `--amend`) and denies the call if it adds a violation. A
  plain commit is judged on the index; one that also stages, uses `-a` or names paths, on the
  working tree, staged into a throwaway index so renames pair up. A merge, cherry-pick or revert in progress passes. It fails closed: the script exits
  2 on its own errors and the entry sets `onFailure: "block"` (Claude Code 2.1.295 or later).
  Rulings and the clean-up procedure: `docs/plans/2026-11-30-react-cleanup.md`.
- **Summary block hook.** `khubaib:adhd-replies` registers a `Stop` hook (main session only, not
  `SubagentStop`). Ruled on 2026-12-06, it replaces the reply-length cap: a reply may be as long as
  the work needs, and one over 6 prose lines must end with an "At a glance" block, a label, up to 3
  short lines and a visual where one fits (a table, an ASCII flow or tree, progress marks, Mermaid in
  a code fence, or a chart). It counts the prose lines of `last_assistant_message`, skipping code
  blocks, headings, table rows and link-only lines (a line over 100 characters counts as several),
  and looks for the last label outside a code fence (a heading, bold, italic, a bare line or "At a
  glance:" all read) with something under it. The block must come last and stay short: a heading after
  the label, or more than 5 prose lines under it (fences and table rows are free), is wrong too, so a
  summary placed first is caught. A reply with no block, or a wrong one, is sent back as Stop hook
  feedback asking for the block alone, with next-step lines as statements. It
  sends a reply back once per turn (O4: one send-back per check per turn), and each send-back shows
  him a warning naming what was missing so the rule can be tuned. A second broken reply in the same
  turn stands, with a warning, and is logged as `sendback-capped`. Each check keeps a marker under
  `sendback/` in the state folder; when it can't use the marker it follows `stop_hook_active` and
  says why. It leaves threads of an outerkit workflow alone (ruled on 2026-12-31: the workflow reads
  their replies, not him), as the ask-via-tool hook does. It also leaves headless runs alone, and when the hook itself fails it warns and lets the
  reply stand. There is no `KHUBAIB_REPLY_CAP` any more.
- **Ask-via-tool hook.** A second `khubaib:adhd-replies` `Stop` hook, after the summary-block one.
  If the reply asks Khubaib for input in plain text (a question to him, "your call", "let me know",
  "if you want, I can…"), it sends the reply back as Stop hook feedback telling Claude to ask through
  `AskUserQuestion`. It skips code, quotes, tables, link text and self-answered questions. Ruled on
  2026-12-17 (O4), replacing the every-time rule of 2026-12-04: it sends a reply back once per turn,
  with its own marker, separate from the summary block hook's, and each match shows him a warning
  naming the rule and sentence so false positives can be tuned. A second match in the same turn
  stands and is logged as `sendback-capped`. It only warns when the turn already used `AskUserQuestion` or
  the run is headless, and when the hook itself fails.
- **Brief before every question.** Ruled on 2026-12-13 (`khubaib:adhd-replies` rule 5): before any
  `AskUserQuestion`, the agent sends a brief file with five filled sections (problem and evidence,
  cause in code, standard fix and reference, exact change, question and
  recommendation), and each question names its path. No "n/a". The brief is a file, not reply text,
  because a `PreToolUse` hook cannot see the same turn's reply text (3 of 3 runs of a local probe);
  a file it can read before he sees the dialog. A `PreToolUse` guard on `AskUserQuestion`
  (`ask-evidence.mjs`) sends back a question whose brief is missing or has an empty or one-line "n/a", "none" or "TBD" section,
  or whose first option isn't "(Recommended)". A fault in the guard lets the question through.
- **Trust.** Auto-pull runs code from this repo at every session start, so only I push to it.
  Sandboxes don't auto-pull. They get the setup when the image or VM is built, and a rebuild
  updates them. The repo-scoped token inside a sandbox never has access to this repo.
- **Leaks.** A gitleaks pre-commit hook and a CI scan. `.gitignore` covers the never-list above.
- **Two guards.** `doctor` checks agent-guard and the harness guard don't double-prompt or conflict.
- **Intel Mac.** Images are multi-arch. Lima works on Intel. Tart is out because it needs Apple
  Silicon.
- **Container.** Non-root user with UID mapping on the mounted repo. The firewall needs
  `NET_ADMIN`. It resolves the allowlist domains to IPs when the container starts, and takes
  GitHub's ranges from its meta API, so a restart refreshes them. A project adds hosts in an
  optional `sandbox-allowlist.txt` at its root. Playwright browsers are baked in. Projects mount at `/workspace/<name>`. The host's
  `~/.claude`, `~/.ssh` and Keychain are never mounted.
- **Unattended runs.** Permissions are skipped only inside a sandbox. Auth uses a
  `claude setup-token` token from the Keychain.
- **Claude's own sandbox (`srt`)** is off inside containers and the VM, which are the sandbox.
- **Lima VM.** Ubuntu LTS with `vmType: vz` on both Macs. Lima picks the native image (aarch64 on
  the M3, x86_64 on the Intel Mac). It runs its own Docker for projects like Caseflow's local
  Supabase, with the same firewall and per-project allowlist. Secrets arrive as env vars on each
  shell opened from the Mac. On the 2019 Intel Mac the VM plus Docker is heavy, so give it at most
  half the cores and memory.
- **macOS-only hooks.** agent-guard and the statusline get Linux-safe paths.

## Three layers

Proposed in [ADR 0001](adr/0001-three-layer-install.md). Each layer is where its job holds best:

1. **Guard in managed settings.** `managed-install` puts agent-guard at the managed level, which
   user, project and local settings can't override. A root-owned copy runs, so a guard update needs
   the `sudo` command again. The user-level hooks stay for machines without it. Step 1, built; each Mac runs the
   command once.
2. **Workflow as a plugin.** Skills, commands and the non-guard hooks move into one plugin with a
   marketplace in this repo. Step 2a, built: plugin `khubaib` in `plugins/khubaib/`, marketplace
   `outerkit`. Names carry the plugin prefix (`/khubaib:audit`). `CLAUDE.md` can't ship in a plugin
   and keeps its link. Step 2b, built: the skill inventory and router.
   `skill-inventory.json` lists the trusted skills, each with tags, in priority order, plus the tag
   table with trigger words. It changes only through a PR: `/khubaib:skill-add` and
   `/khubaib:skill-remove` edit a fresh temporary clone and open the PR, `/khubaib:skills` lists it.
   The router hook (`UserPromptSubmit`, `SubagentStart`) tags the prompt with a script and names the
   installed skills under the matched tags, at most 5. The reply opens with one visible line naming the tag and skills in
   use. The agent does not guess: with no match on a prompt of 5 words or more, or when unsure, it
   asks the owner first (a subagent tells its parent). The hook only adds context and exits 1 on error, which does not block.
   The installed check comes from `claude plugin list --json`, cached for a day in the plugin's data
   folder and cleared by `/khubaib:skills-refresh`. The command answers for the folder it runs in, so it runs in the
   session's folder and the cache has one file per folder. `/khubaib:skill-add` vets first:
   a scripted word search over the skill's files, its plugin's hook commands and the scripts they
   name, plus the agent's read of the `SKILL.md`, then a stop for a go-ahead. Claude Code has no
   content vet of its own; `claude plugin details` supplies the component list. The vet flags lines
   to read and proves nothing either way. A skill that ships inside Claude Code has no file, so an
   entry may be marked `"builtin": true` (ruled 2026-12-09, for `security-review` under the
   `api-auth` tag): the installed check counts it as installed, and the vet says nothing was read.
3. **Per-repo settings for cloud and CI.** Each project commits its own `.claude/` settings and
   hook scripts, since cloud sessions and CI runners don't read `~/.claude`. Not started.

## Build order

Each step is one small PR, reviewed by a fresh agent and merged with a merge commit.

1. This spec
2. `install`, links, Brewfile, `doctor`, `uninstall`
3. `skills.lock` and `update`
4. Auto-pull hook and gitleaks
5. Memory rules into skills, with per-item approval
6. Dev container
7. Lima VM

Separate from this list: how the skill router is proven to work is specified in
[skill-router-verification.md](skill-router-verification.md) (spec only, not built), with
[ADR 0002](adr/0002-skill-router-verification.md), proposed.
