# Outerkit implementation plan: roadmap milestones 6 (layers), 7 (setup), 8 (widen) and 9 (visibility and learning)

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` to
> run this plan task by task. Steps use checkbox (`- [ ]`) syntax. Read "How the build runs" and
> "Interfaces this plan uses" before any task.

**Status:** approved by Khubaib, 2026-12-20 (O-approve-plans). First proposed, 2026-12-19, for Khubaib's review. Rewritten on 2026-12-20 to agree with every
ruling in `docs/architecture/product-direction.md` (O-X-1). Not reviewed by anyone but its writer.
Nothing here is built. He approves each milestone's section before its first task starts; the
sections are written so that he can approve one at a time. Every Call and Open item of the first
draft now has a ruling, and so does every point the rewrite had left open (O-R1 to O-R22). Each ruling
is cited in brackets by its row id, and the rows are listed under "Ruled since the draft" at the end.
"Still open" at the end lists what no ruling covers yet; a task that depends on one says so and does
not pick an answer.

**Built from:** `docs/architecture/guided-flow-design.md` (accepted design, version 3, which wins
over anything else here), `docs/plans/roadmap.md` (milestones, acceptance criteria, lanes F6), his
words in `docs/architecture/intended-direction.md`, his rulings in
`docs/architecture/product-direction.md` (answers 1 to 14, W1 to W12, V1 to V8, P1 to P8, F1 to F6,
L1 to L3, and the O-rows of 2026-12-19 and 2026-12-20; where two rows differ, the later row wins),
`docs/delivery-mode.md`, and the plan for stages 1 and 2
(`docs/plans/2026-12-19-stages-1-2-plan.md`), whose header style and interfaces this plan copies.
The final review's rulings O-F1 to O-F8 are applied (status files, lane ownership of shared files,
the designer exception, personal guardrails, which checkout hooks read, and task 6.0).

**Reuses:** from `docs/plans/2026-12-17-implementation-plan.md`: the send-back cap (W1-3) and the
mode resolver (DM-1 to DM-4) are stage 5's, not this plan's. Stage 5 replaces DM-1 to DM-4. This
plan reuses from that file only: the log's rules (L1: a fixed list of decision values, a fixed
shape of fields, ids and rule names and never prompt text or paths), the host edge's `caps` (H1),
the state folder's helpers (F1), and the outlines for the Grok Build item (GB) and project setup
(M2c), which the design replaced with sections 2 and 4. M6 of that file (hooks per tool, the git and
CI backstop) is stage 3 and 4, not here.

**The plan for stages 6b, 3, 4 and 5** (`docs/plans/2026-12-19-milestones-6b-3-4-5-plan.md`) did not
exist when this plan was started. It was committed while this plan was being written, and this plan
was reconciled with it as committed (`3b78c81`, "read by nobody but its writer"). This plan does not
edit it. Every interface this plan takes from it is listed under "Interfaces this plan uses", marked
**Planned** (named in that plan, not built) or **Assumed** (this plan needs it and that plan does not
name it). Both marks stay until the review that follows O-X-1 checks them against that plan, which is
brought in line with the same rulings in the same docs change.

**Marks.** A ruling is cited in brackets by its row id in `product-direction.md`, for example
(O-call-C7-5). A line with no bracket follows from a ruling named nearby, or is this plan's own
construction. The first draft's Calls (`C<milestone>-<n>`) and Opens (`O<milestone>-<n>`) are all
ruled; their rows are listed at the end.

---

## Goal

- **Milestone 6, layers:** a version number for outerkit first; baseline, personal and project
  layers; nearest wins; guardrail and skill switches; held rules fixed in code; project settings
  read from the files on disk; the project lock `.outerkit/outerkit.lock`; control files guarded and
  tamper-evident; `setup show`; layers reaching each provider (links for Claude Code, copies for
  Grok Build); his personal parts moved to his personal folder.
- **Milestone 7, setup:** the interview on twelve topics, the scan of an existing repository with a
  file and line for each statement, the confirmed profile, one list of proposals with reasons,
  and `setup` installing the workflow into T3 Code with his yes.
- **Milestone 8, widen:** dependency decision notes and approved installs, the typed QA report per
  PR, the web search list gated by `skill-add`, and the local question page. The Design stage with
  two mock levels is built in stage 5 (O-5-2). Learned bypass rules are not built (O-8-3).
- **Milestone 9, visibility and learning:** the dashboard on localhost with its write rules and
  protections, `setup eval` scenarios read from the log, and lessons proposed and written on his yes.

## Global constraints

- Node 24 built-ins only in outerkit's own code. No new dependency without his choice from two or
  three options (design section 5).
- No existing expected value of any test changes unless he approved the change. Both suites pass at
  every merge: `env -u AGENT_GUARD_ALLOW_INSTALL bash tests/run.sh` and the `node --test` lines of
  `.github/workflows/ci.yml`. With that variable set, two safety guard tests fail (open issue #55),
  which would look like a red `main`.
- No model name outside the roles file and the per-provider levels file. No vendor name in a
  mode or tier table.
- No secrets, personal data or local paths in any committed file or fixture. The repository is
  public. A test scans each new fixture for home-folder prefixes, email-shaped strings and the
  field names the scrub lists name.
- Errors fail fast. No silent fallback, no empty `catch`, no default returned to keep going. A
  caught error is handled on purpose with a comment saying so, or rethrown with context. The
  repository's own quality guard blocks swallowed errors; if it blocks, stop and report its message.
- The log (stage 1, task 1.3) gets ids and rule names only. A new decision value is added to its
  fixed list by the task that first writes it, with a test that a line with any other value is
  dropped.
- Every task is test first where it has code. A live check runs only in a throwaway project and
  with his yes where it starts an agent thread (it costs usage).
- New Node code goes in `plugins/khubaib/lib/` as flat files (`name.mjs`, `name.test.mjs`), because
  CI already runs `plugins/khubaib/lib/*.test.mjs` and `ci.yml` then does not change (as in stage 1,
  task 1.1) (O-call-C6-0). A task that needs a folder of its own says so and edits `ci.yml`.
- Always-on text must not grow unnoticed: a PR that edits a skill's `description:` line or a
  baseline rules file states the byte count before and after.
- Anything a script writes into a user's repository or personal folder is written only on his
  confirmation, through one function that takes the confirmation as an argument and throws without
  it. No task writes a control file as a side effect.
- A workflow agent never asks him directly. Its open questions go in its returned result, and the
  workflow asks through its own `ask` step (O-workflow-ask). His approval is an `ask` answered in the
  app; a store key or a signal is never a gate (O-store-gate). The recorded answer is a check. It is
  not proof that no agent answered, because agents act on GitHub with his login (O-approval-identity).
- Project settings, the skill list, the profile, `rules/` and `lessons.md` are read from the files on
  disk, never from `main` (O-6-3/4, O-call-C6-11). Which disk: hooks and the workflow read the main
  checkout's `.outerkit/`, found through the marker file, committed or not, so a builder's worktree
  sees what he switched in his own checkout. CI reads the PR's own files (O-F7).

## How the build runs

- One task per pull request. A fresh reviewer from another vendor reviews each PR where one is
  available (delivery mode rulings 13 and 14; O-call-5-8 compares vendors); otherwise a fresh
  same-vendor reviewer and the PR says "not cross-reviewed" (F4). O-S2-16 says which PRs merge without
  asking him; he merges the rest. `yolo` is not how this plan is built.
- Lanes (F6). Milestone 6 is lane A, after stage 1 (state folder, host edge), stage 4 (lane A's order,
  1 then 4 then 6) and stage 5 (the config format), as the roadmap's table says. Milestones 7 to 9 follow when their inputs exist (roadmap
  table). At most five builders at once (O-S2-15). Lane A owns `plugins/khubaib/hooks/hooks.json`,
  `agent-guard/guard.mjs` and the hook wiring in `plugins/khubaib/lib/`; a task of another lane hands
  its script to lane A and does not edit those files (O-F4).
- **Order inside a milestone is sequential unless a task says otherwise or stands alone (O-S2-15),** since many tasks add to
  the same test or command file.

- **Pull requests that this plan's tasks make to `gate/`, `.github/workflows/` and `.outerkit/` are
  "outside the flow"** by the gate's deny list (stage 3, O-call-3-3, O-call-3-3b): once the gate is
  on, each needs his allowance, given as a workflow question in the app (task 3.7) and not as a
  GitHub approval, since GitHub cannot prove his approval of a PR that agents authored
  (O-approval-identity). The allowance is a one-question workflow that Outerkit starts for that PR;
  his answer in the app is the allowance (O-R1). Each says so in its body. Before stage 3 is merged, no gate exists
  and the usual review applies. A task that adds or removes a hook command also changes the pins at
  `tests/run.sh` lines 743 to 749; it states each old and new value and waits for his word.

### Which files each milestone touches, and where they overlap

| Path | Other work that edits it | This plan |
|---|---|---|
| `plugins/khubaib/lib/*.mjs` (new files) | Stage 1 creates `state`, `host`, `log`; stage 4 edits `host`; stage 5 adds mode and config files | All four milestones add new flat files. They edit `log.mjs` (new decision values and the `layer` and `repo` fields) and `host.mjs` (read only) |
| `plugins/khubaib/lib/log.mjs` | Stage 1 (L1), stage 3 (new values), stage 5 | M6 task 6.6 and M9 task 9.7 add values. **Overlap:** serial, in milestone order |
| `plugins/khubaib/hooks/hooks.json` and each hook script | Stage 1 (host edge), 6b (lint entries; the React entries stay until stage 7 has set the linter up in every project he uses, O-6b-3), 4 (the Grok Build hooks file, one in each project), 5 (the mode hook, `lib/mode-hook.mjs`) | M6 task 6.5 (a switch check in each script), M6 task 6.6 (edits `mode-hook.mjs`), M9 task 9.10 (one new entry). **Ownership (O-F4):** lane A owns `hooks.json` and the hook wiring in `lib/`; the lint, Grok Build and lessons scripts of other tasks are handed to lane A, which adds the entry. A PR that changes the count of hook commands, or the path or index checks of `tests/run.sh` lines 743 to 749, states each old and new value for his approval (the stage 6b-3-4-5 plan's rule) |
| `agent-guard/guard.mjs`, `guard.test.mjs` | Stage 2 task 2.7; stage 4 possibly; stage 5 task 5.3 (the `mode` path) | M6 task 6.8, M8 task 8.5. **Ownership (O-F4):** lane A owns `guard.mjs`; other lanes hand it their rules. Serial, after 5.3; the guard is installed apart from the plugin and cannot import `lib/` |
| `setup`, `tests/run.sh` | Stage 1 (uninstall, doctor), stage 4 (cursor hooks) | One subcommand per task: `show`, `layers` and `update` (M6), `install-workflow` and `suggest` (M7), `dashboard` and `eval` (M9). **Overlap:** serial, one `case` line each |
| `.github/workflows/ci.yml`, `gate/`, `.github/workflows/gate.yml` | Stage 2 and 5 (one `node --test` line each), stage 3 (creates `gate/` and `gate.yml`), stage 6b (`lint-plugin.yml`) | M6 task 6.9 adds one step to `ci.yml`; M8 tasks 8.4 and 8.10 edit `gate/` and `gate.yml`. **Overlap with lanes B and C:** after those are merged; each such edit is its own PR |
| `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/*`, `workflows/outerkit-allow.ts` | Lane B: stages 2, 3, 5 | M7 task 7.7 (the setup workflow, O-7-1), M8 tasks 8.4 and 8.9, M9 task 9.5. **Overlap with lane B:** these edits start only when stage 5 is merged, and no lane B task is open on those files |
| `plugins/khubaib/skills/react-practices/**`, `skills/pr-pipeline`, `skills/adhd-replies`, `home/CLAUDE.md` | Stage 6b adds the lint rules; the four React hook checks keep running until stage 7 has set the linter up in every project he uses (O-6b-3) | M6 task 6.12 moves `skills/pr-pipeline`, `skills/adhd-replies` and `home/CLAUDE.md`. The React skill and its hook checks stay in the plugin until task 7.15 removes the checks (O-F6). **Overlap with lane C:** 6.12 waits until 6b has merged |
| `plugins/khubaib/skill-inventory.json` and `skills/skill-router/scripts/inventory.mjs` | `skill-add` and `skill-remove` PRs | M6 task 6.3 adds an optional `always` key (O-6-2). **Overlap:** a PR from `/khubaib:skill-add` touches the same file; rebase |
| `docs/` | Each stage adds its own files | New files only: two ADRs and `docs/layers.md` (M6), `docs/setup.md` (M7), `docs/dashboard.md` (M9) |

## Interfaces this plan uses

Written down so a builder does not have to open another plan. **Produced** by stages 1 and 2 (in
`docs/plans/2026-12-19-stages-1-2-plan.md` and the plan of 2026-12-17 it reuses) and by this plan;
**Planned** or **Assumed**, from the plan for stages 6b, 3, 4 and 5, which is a draft brought in line
with the same rulings.

| Name | Where | State |
|---|---|---|
| `stateDir(env)`, `readJson`, `writeJsonAtomic`, `setAside`, `prune`, `repoKey(cwd)`, `StateError` | `lib/state.mjs` (stage 1, task 1.1) | Produced |
| `read(tool, text)`, `reply(tool, event, decision)`, `caps[tool]`, `launcher`, `attended` | `lib/host.mjs` (stage 1, task 1.2). `caps[tool].ask` says whether a provider has a question tool | Produced. The `cursor` entry is stage 4's |
| `append(entry, env)`, `lastSeen(env, filter)` | `lib/log.mjs` (stage 1, task 1.3). Fixed list of decisions, fixed fields, drops anything else | Produced |
| `roles.json`, `readRoles`, `reviewPlan(roles, consented)`, `readChunks`, `setChunkStatus`, the workflow steps | `workflows/outerkit-flow/*` (stage 2) | Produced |
| `.outerkit/config.json` as `{ version, modes: { <mode>: { agentsAtOnce, roles: { <role>: { level, instance } } } } }`; `readConfig(text)` and `resolveRoles(config, levels, mode)` in `workflows/outerkit-flow/config.ts`; `levels.json` (the only place a model name appears) and `config.default.json` beside it | stage 5, task 5.2 | **Planned** |
| One `modes.json` (the P2 stage table and the mode knobs as data), copied beside the installed workflow with a CI sameness test (O-5-1), and `stagePlan(mode)` in `workflows/outerkit-flow/stage-plan.ts`, including its `design` value. The Design stage is built here, in stage 5 (O-5-2) | stage 5, tasks 5.1, 5.4. The type of the `design` value is not named there | **Planned**, the `design` value **Assumed** |
| The `mode` file in the plan folder, JSON `{ "mode", "deadlineEnd"? }` (O-call-5-7), written by the workflow before the plan PR merges; any later PR that changes it fails CI (O-F2, rewording the CI half of O-R7). It is a protected control file (O-R7). On both providers a hook reads it to know that a thread belongs to a workflow run (O-5-4-result). The workflow step also writes the plan folder's path and the thread's role into a git-ignored marker file at the worktree root, so a hook finds the plan folder and knows the role; the marker is guarded so agents cannot edit it; no marker means the thread is not part of a workflow (O-R11, O-F5) | stage 5, task 5.3 | **Planned** |
| `weakens(approved, proposed): { weakened, reasons }` in `reviewer-approval.ts`; the last approved reviewer rows live in the workflow `store`, and a run asks him when the file's rows weaken them; his approval is the `ask` answered in the app, never a store key (O-store-gate). The store holds the value only (O-R4) | stage 5, task 5.6 | **Planned** |
| The session's line: `plugins/khubaib/lib/mode-hook.mjs`, the short line a hook adds to every prompt and subagent start (O-call-5-11); before layers it lists roles set to none and reviews that ran same-vendor (O-5-7) | stage 5, task 5.8 | **Planned** |
| `gate/paths.mjs` (`allowedPaths(stage, planFolder)`, stages `align`, `plan`, `tasks`, `build`; a deny list of `.outerkit/`, `.github/workflows/` and `gate/`), `gate/record.mjs` (`StageRecord`, `validateRecord`), `gate/gate.mjs` (`checkPr`), `gate/checks.mjs` (re-runs a chunk's `check:` lines, read from the base branch), `gate/allowance.mjs`, the workflow `outerkit-allow`, the log values `stage-refused` and `allowance` | stage 3, tasks 3.1 to 3.7 | **Planned**. The stage record is a plan-folder file plus a marked PR comment written by the workflow (O-3-1). In `yolo` the stage record carries no merge approval; the gate reads the mode (O-R3). Each feature has `docs/plans/status/<work>.md`, and a chunk PR updates only its own row; `docs/plans/STATUS.md` is generated from those files by CI or the dashboard (O-F1, refining O-R10) |
| A `cursor` entry in the host edge with its `caps`, and the Grok Build hooks file (one file with markers, installed in each project, reusing the Claude Code scripts: O-call-4-2, O-call-4-4) | stage 4, tasks 4.2, 4.3 | **Planned** |
| One shared ESLint config of existing rules plus a small outerkit plugin of five custom rules, published to npm (O-lint-shape, O-call-6b-7, O-6b-2), `plugins/khubaib/lib/project-lint.mjs`; the four React hook checks stay until stage 7 has set the linter up in every project he uses (O-6b-3) | stage 6b | **Planned** |
| The hook that replaces the ask rule in workflow threads (O-workflow-ask), and the per-feature status files `docs/plans/status/<work>.md` with the generated `docs/plans/STATUS.md` (O-F1) | milestone 2, with the first workflow (O-R9, O-R10) | **Ruled**: built in milestone 2, not in this plan; task 9.1 only reads the status files |
| A log line when a workflow starts a role, with its level and vendor (design section 9 lists "a role started"); a workflow step writes it before each agent step (O-9-4/5/6) | stage 5, task 5.5 (where roles are started per mode), with its log value and a test | **Planned** |
| `versions()`: the outerkit and baseline version strings (O-call-C6-10) | task 6.0, the first task of milestone 6 (O-F8) | Produced by this plan |
| `.outerkit/outerkit.lock`, `parseLock`, `writeLock` (written only by `setup` and `outerkit update`) | task 6.14 | Produced by this plan |
| `installedPlugins`, `loadInventory`, `skillDir` | `skills/skill-router/scripts/inventory.mjs` | Exists |
| `/khubaib:skill-add`: vets a skill and adds it to the tracked inventory through a PR to the outerkit repository; refuses a skill not installed here | `plugins/khubaib/commands/skill-add.md` | Exists |

## Review focus

Failure modes most likely to bite. Each has its test in the named task.

1. **A project file switches a guardrail off and nobody sees it.** The first line names every
   guardrail that is off and the layer (answer 4); the log gets a line. Test in 6.6.
2. **Switches read from a stale or a wrong place.** Every project setting is read from the files on
   disk and never from `main` (O-6-3/4). An agent's shell edit that the guard does not see takes
   effect at once, so protection rests on the guard over the whole `.outerkit/` folder (O-6-6), the
   commit hook and CI. Test in 6.4: an edited and uncommitted file counts, and no git command reads a
   setting.
3. **A held rule is switched through a side door:** named with `on`, in another letter case, with
   padding, by an alias, or in a file of the personal layer (V4). Test in 6.3.
4. **A control file is changed and no one is told.** Digests make a change visible in the next
   session's line (V4). Test in 6.6.
5. **The move of his personal parts changes a rule's meaning,** or the moved skills lose their
   `khubaib:` prefix and every reference to them breaks. Test in 6.12.
6. **The profile is written without his confirmation,** or a statement is shown without a file and
   line, or an application log's content is quoted. Tests in 7.2, 7.4, 7.5.
7. **The dashboard is reachable by a web page he did not open** (rebinding, cross-site request) or
   two writers overwrite each other. Tests in 9.2 and 9.4.
8. **An eval passes because of another session's log lines,** or a model judges it. The eval uses
   its own state folder per scenario and reads only the log. Test in 9.8.
9. **The local question page runs code or reaches the network,** or is written into the repo.
   Test in 8.12.
10. **An approved install lets through another package or another version** (P4). Test in 8.5.
11. **A presence check is labelled as a real check** on the dashboard. Test in 9.1.

---

# Milestone 6: Layers

**Lane A, after stage 1 and stage 5.** Answers 1 to 4 and 3b, W11, V4, F2 (the reviewer rows), O-6-1
to O-6-9, O-project-lock, O-call-C6-0 to O-call-C6-13, design section 2.

### Acceptance criteria (from `docs/plans/roadmap.md`, section 6, as brought in line with the rulings)

- [ ] Outerkit has a version number, and `.outerkit/outerkit.lock` records it with the baseline
      version and every skill, plugin and MCP server the project uses (O-call-C6-10, O-project-lock).
- [ ] Baseline, personal and project layers load; project beats personal beats baseline.
- [ ] A switch in `guardrails.json` or `skills.json` turns a guardrail or skill on or off; one
      naming a held rule is refused and reported.
- [ ] Project settings are read from the files on disk, never from `main` (O-6-3/4).
- [ ] Every guardrail switched off is named in the session's first line with its layer, and the line
      says when the installed baseline differs from the lock (O-6-1).
- [ ] The guard refuses agent writes it can see to the personal folder, the whole `.outerkit/`
      folder, the stage record and the work's `mode` file (O-6-6).
- [ ] `setup show` prints what is in force and where each line came from.
- [ ] A layer's skills reach Claude Code by links and Grok Build by copies; `outerkit update`
      rewrites the copies and the setup check flags a copy that drifted (O-6-7-result).
- [ ] His current personal parts have moved to his personal folder; nothing of his rules changed
      meaning.

### What is not in this milestone

Learned bypass rules (O-8-3). The roles table's file and its approval rule for reviewers are
stage 5's; layers only guard the file. Adopting a changed baseline is in this milestone (O-6-1): the
lock records the baseline version (task 6.14), the session's line says when it differs (task 6.6),
and he adopts it with `outerkit update` after reading the diff (task 6.11). Personal hook scripts
are not built: personal guardrails live as lint rules in his shared config, and
the React gate stays in the plugin until task 7.15 removes it (O-F6). Per-provider delivery of
rules and skills was decided by a live test (O-6-7-result): task 6.10 keeps the two rows that test
did not answer, and task 6.11 is built to the result.

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `versions.mjs`, `held.mjs`, `guardrail-registry.mjs`, `layers.mjs`,
`project-lock.mjs`, `project-layer.mjs`, `switches.mjs`, `layer-notes.mjs`, `rules-loader.mjs`,
`layers-cli.mjs`, `personal-move.mjs`, each with its test, and `lib/fixtures/layers/`. Edits:
`lib/log.mjs`, each plugin hook script (task 6.5), `lib/mode-hook.mjs` (stage 5's line),
`agent-guard/guard.mjs` and its test, `setup`, `tests/run.sh`, `.github/workflows/ci.yml` (task 6.9,
after stage 3 and 6b), `home/CLAUDE.md`, `skills/pr-pipeline` and `skills/adhd-replies` (task 6.12,
after 6b). New docs: `docs/layers.md`, one ADR for the layers,
one ADR note rewording ADR 0003 and PR #38. **Overlaps:** see the table above.

### Task 6.0: outerkit gets a version number

**Files:** create `plugins/khubaib/lib/versions.mjs`, `versions.test.mjs` and
`plugins/khubaib/version.json` (O-S2-19). `plugin.json` gets no `version`.

His rulings O-call-C6-10 (a version number before layers, not a hash) and O-F8: this task adds the
version number and `versions()` and nothing else. The release workflow stays the separate Release
item of the roadmap, which needs his approval; this task builds no release step and publishes
nothing.

**Interfaces, produced:**
- `versions(root?): { outerkit, baseline }`, each a version string read from tracked files, with no
  network and no git call. `outerkit` is the `version` field of `version.json`. The lock (task 6.14),
  `setup show` (task 6.9) and the session's note (task 6.6) read it, and nothing else reads a
  version. It throws, naming the file, when the file or the field is missing or is not a version
  string of the form `major.minor.patch`. The baseline version is outerkit's version (O-G5), so
  `baseline` returns the same string as `outerkit`.
- The first number is proposed by the builder in the PR and chosen by him (O-R20).

**Steps:**
- [ ] **Step 1: failing tests.** `versions()` on the repository returns two equal version strings (O-G5). On a
      fixture folder with no `version.json`, with no `version` and with `version: "latest"` it throws
      and the message names the file. A test fails if the module imports `node:child_process` or a
      network module. Two calls return equal values.
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test plugins/khubaib/lib/versions.test.mjs`.
      Expected: FAIL, module not found. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR. Tasks 6.6, 6.9 and 6.14 build on this one, so it merges
      before task 6.1 starts.

### Task 6.1: the layers' places and the switch file

**Files:** create `plugins/khubaib/lib/layers.mjs`, `layers.test.mjs`.

**Interfaces, produced:**
- `LAYERS = ['baseline', 'personal', 'project']`, far to near.
- `personalDir(env = process.env): string`. `$XDG_CONFIG_HOME/outerkit/personal` when
  `XDG_CONFIG_HOME` is absolute, else `~/.config/outerkit/personal`. An empty or relative
  `XDG_CONFIG_HOME` counts as not set, as in stage 1's `stateDir`. It does not create the folder.
- `projectDir(repoRoot): string` is `<repoRoot>/.outerkit`.
- `class LayerError extends Error`, with `file`, `layer` and `id` fields where they apply.
- `parseSwitchFile(text, { file, layer, kind }): { version: 1, switches: Record<string, 'on' | 'off'> }`
  where `kind` is `guardrails` or `skills`. It throws `LayerError`, naming the file, on: text that
  is not JSON, `version` other than 1, an unknown top-level key, a value other than `on` or `off`,
  an id that is not `^[a-z0-9][a-z0-9:.-]*$` (guardrail ids use `-`, skill ids may hold one `:`),
  and a duplicate id (JSON parse hides duplicates, so the function checks the raw text for one).
- The file shape is `{ "version": 1, "switches": { "<id>": "on" | "off" } }` (O-call-C6-1). His
  answer 4 fixed only "guardrail ids, each `on` or `off`" and "skills use the same file shape".
  The `version` key lets an error say "written for another outerkit version" (the design's Call).

**Steps:**
- [ ] **Step 1: failing tests.** `personalDir` returns each of its two forms, and treats a
      relative and an empty `XDG_CONFIG_HOME` as unset. `parseSwitchFile` accepts a valid file and
      throws `LayerError` (message contains the file name) for each case listed above, including a
      file with `"a": "on"` twice, and `{"version":2,...}` with a message that says "another
      outerkit version".
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test plugins/khubaib/lib/layers.test.mjs`.
      Expected: FAIL, module not found.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the test, then `env -u AGENT_GUARD_ALLOW_INSTALL bash tests/run.sh`. Expected:
      both PASS, `# fail 0`.
- [ ] **Step 5:** commit, push, open the PR.

### Task 6.2: the registry of guardrail ids, and the held rules in code

**Files:** create `held.mjs`, `held.test.mjs`, `guardrail-registry.mjs`, `guardrail-registry.test.mjs`.

His rulings: W11 and V4 (the held rules, "fixed in outerkit's code and change only by a reviewed
pull request"), answer 4 ("every guardrail has a fixed id"), O-6-9 (all six quality guards held; the
"stricter" rule leaves the held list) and O-yolo-merge ("merge needs his word", in every mode except
`yolo`).

**Interfaces, produced:**
- `HELD: ReadonlyArray<{ rule: number, text: string, ids: string[], enforcedBy: string }>`, frozen.
  This is the one list of held rules in code (V4). Stage 5's mode resolver keeps no list of its own:
  its `HELD` is replaced by an import of this one, and it drops the "stricter" line (O-6-9) if it
  still holds it. The entries are the lines of the delivery mode design's "Held in every mode", less
  the "stricter" rule (O-6-9), with the "enforced by" column of design section 2. Rule 1 (safety guard and secrets
  rules) lists two ids. The text of the merge rule reads "merge needs his word, in every mode except
  `yolo`" (O-yolo-merge).
- `GUARDRAILS: ReadonlyArray<{ id: string, held: boolean, kind: 'hook' | 'text' | 'ci' | 'branch', hook?: string, about: string }>`,
  frozen. `hook` is the hook name the log records. `held` is derived from `HELD`, not written twice.
- `isHeld(id): boolean`, `knownGuardrail(id): boolean`.
- The ids, named from today's hook entries: `safety-guard`, `secrets-rules` (two rule groups of
  `agent-guard`; its entries in `home/settings.json` split by tool matcher, not by these ids, and both
  ids are held), `react-practices-edit`, `react-practices-commit`, `backend-quality-edit`,
  `backend-quality-commit`, `postgres-quality-edit`, `postgres-quality-commit`, `ask-evidence`,
  `ask-via-tool`, `summary-block`, `skill-router`; the ids of the hooks that stages 6b and 5 add
  (`lint-commit`, `lint-after-edit`, `mode-line`, named when those PRs merge; the test below fails
  until each has one; the React ids stay, because the four React hook checks keep running until
  stage 7 has set the linter up in every project he uses, O-6b-3); and one id for each held rule that
  is not a hook: `security-findings-private`, `tests-and-ci-green-before-merge`,
  `merge-needs-his-word`, `no-claim-without-check`, `review-findings-shared` (O-call-C6-2, corrected
  to O-6-9: no `stricter-project-rules-win` id). A switch naming one of these is refused as held, not
  reported as unknown. The six quality ids (the three scripts, on edit and on commit) are held
  (O-6-9), and so are `no-workarounds-edit` and `no-workarounds-commit` (O-S2-41), and `workflow-ask`
  (O-S2-83).

**Steps:**
- [ ] **Step 1: failing tests.** `HELD` has one entry for each line of the design's held table, with
      distinct `rule` numbers, none of them the "stricter" rule, each with a non-empty `enforcedBy`. A
      test fails if any other `.mjs` file under `plugins/khubaib/lib/` defines a list of held rules.
      Every id in `HELD` is in `GUARDRAILS`. `GUARDRAILS` has no
      duplicate id and every id matches the id pattern of task 6.1. `isHeld('safety-guard')` is
      true and `isHeld('skill-router')` is false. A test reads `plugins/khubaib/hooks/hooks.json`
      and `home/settings.json` and fails if a hook command there has no registry entry (so a new
      hook cannot ship without an id). Both objects are frozen: an assignment throws in strict mode.
- [ ] **Step 2:** run. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The PR body lists each id with its hook.

### Task 6.3: the resolver, nearest wins

**Files:** modify `layers.mjs`, `layers.test.mjs`, `skill-inventory.json` and `inventory.mjs`
(O-6-2). Built after task 6.14, which it reads.

**Interfaces, produced:**
- `resolveSwitches({ kind, registryIds, files }): Resolved` where `files` is
  `{ baseline?: string, personal?: string, project?: string }` (file texts, with their display
  names) and
  `Resolved = { state: Record<id, { state: 'on'|'off', layer: 'baseline'|'personal'|'project' }>, refused: Array<{ id, layer, file, reason: 'held' }>, errors: Array<{ layer, file, message }>, switchedOff: Array<{ id, layer }> }`.
  - Every id in `registryIds` starts `on` from the baseline. The nearest layer that names an id
    decides it (answer 3, "nearest always wins"), for guardrails and for skills.
  - A switch naming a held id, with `on` or `off`, is not applied and goes to `refused` (W11). The
    comparison is exact, after no trimming or case folding: the file parser has already refused
    padded or upper-case ids, so there is no alias to match.
  - An id not in `registryIds` is an error naming the id and the file ("not a guardrail of this
    outerkit version"), treated like an invalid file (O-R13, O-call-C6-3). A file with an error is not
    applied at all (none of its switches), the error goes to `errors`, and the run goes on with the
    other layers (O-call-C6-3). This is visible and not silent: the session's first line shows it
    (task 6.6) and `setup show --check` exits non-zero, so checks fail until the file is fixed.
    The other layers still apply, so a personal `off` stays in force even when the ignored project
    file said `on`, and the error is shown.
- For skills, `registryIds` is the set of known skill ids. In CI the project's switch names are
  checked against the skills in `.outerkit/outerkit.lock` (task 6.14; O-call-C6-4, O-project-lock),
  since CI cannot see plugins installed on his machine. On his machine `setup show` also checks that
  what is installed matches the lock, and checks personal switch names against the tracked
  inventory, the personal folder's skills and the installed plugins' skills (`installedPlugins`).
- `always`: the five process skills named in P8 are marked `always` in the baseline, by an optional
  `always: true` on the skill's entry in `skill-inventory.json` (O-6-2; the validator's allowed keys
  grow by one). `resolveSwitches` for skills returns `always: boolean` per id from an `alwaysIds`
  argument, read from that key.

**Steps:**
- [ ] **Step 1: failing tests.**
  - Project beats personal beats baseline: a guardrail `on` in baseline, `off` in personal, `on` in
    project resolves `on` from `project`; the reverse resolves `off` from `project`.
  - A switch only in personal wins over baseline defaults, and `layer` is `personal`.
  - `{"safety-guard": "off"}` in project and in personal: both go to `refused` with reason `held`,
    state stays `on` from `baseline`. `{"safety-guard": "on"}` is refused too.
  - An unknown id gives an error naming the id and the file and applies none of that file's other
    switches. A skills file naming a guardrail id is an error too.
  - `switchedOff` lists each `off` result with the layer that decided it, in registry order.
  - A test table over every row of the design's held table, each held id refused.
- [ ] **Step 2:** run `node --test plugins/khubaib/lib/layers.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** implement. **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 6.4: the project layer, read from disk

**Files:** create `project-layer.mjs`, `project-layer.test.mjs`.

His ruling O-6-3/4 replaced P6: every project setting, the skill list, the profile, `rules/` and
`lessons.md` are read from the files on disk, never from `main`. The roles table is read from disk
too (stage 5). Protection rests on the guard over the whole `.outerkit/` folder (O-6-6, task 6.8),
the commit hook and CI. Stated to him before he chose: an agent's shell edit the guard does not see
takes effect at once.

**Which disk (O-F7).** Hooks and the workflow read the main checkout's `.outerkit/`, found through the
marker file in a workflow worktree's git folder (O-S2-61), committed or not. A builder's fresh worktree therefore sees
a switch he saved in his own checkout. With no marker the repository holding `cwd` is the project.
CI reads the PR's own files (`setup show --check`, task 6.9).

**Interfaces, produced:**
- `findProjectRoot(cwd, deps): string | null`. The repository's top folder, from `git rev-parse
  --show-toplevel` through the injected runner. It returns `null` outside a git repository. In a workflow worktree it returns the main checkout's
  top folder, found through the marker file (O-F7). The
  caller (`setup show`, the hook cache) then says "no project layer" in its output and goes on with
  the other layers (O-call-C6-5).
- `projectDirs(cwd, repoRoot): string[]` lists each `.outerkit/` folder from `cwd` up to `repoRoot`,
  nearest first. A package of a monorepo may hold its own `.outerkit/`, and the nearest one by path
  wins above the repository root's (O-7-2). The nearest `.outerkit/` wins for the whole folder: the
  repository root's folder is not read for a file the nearer one lacks (O-R15).
- `loadProjectLayer(dir, files): { files: Record<string, string> }`. Reads each named file from the
  given `.outerkit/` folder on disk. A file that does not exist is absent from the result. Any
  other read error throws with the path. The list of names is an argument, so one function serves
  the switch files, the profile, the lock, `config.json`, `rules/` and `lessons.md`. It runs no git
  command.

**Steps:**
- [ ] **Step 1: failing tests**, each with a throwaway repository built in a temp folder:
  - A `.outerkit/guardrails.json` in the working tree is read, including one edited and not
    committed, and one that exists only on a feature branch.
  - A file that does not exist is absent from the result. An unreadable file throws and names the
    path.
  - A folder with no `.outerkit/` gives no files and no error.
  - From a worktree whose marker file names the main checkout, an edited and uncommitted
    `guardrails.json` in the main checkout is read, and the worktree's own copy is not.
  - Outside a git repository `findProjectRoot` returns `null`.
  - `projectDirs` from a package folder lists the package's `.outerkit/` then the root's.
  - `loadProjectLayer` calls the git runner zero times.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 6.5: hooks honour the switches

**Files:** create `switches.mjs`, `switches.test.mjs`; modify each hook script that has a guardrail
id (`route.mjs`, `summary-block.mjs`, `ask-via-tool.mjs`, `ask-evidence.mjs`, `quality-guard.mjs`,
`react-practices.mjs`) and their tests.

**Interfaces, produced:**
- `guardrailOn(id, { env, cwd }): boolean`. Reads the session's resolved switches from a small cache
  file in the state folder, `<stateDir>/layers/<sessionId>.json`, written at session start by
  task 6.6, and computes and writes it when absent. The cache holds the resolved states and the
  mtimes of the layer files it was built from; a change to the project's `.outerkit/` files or the
  personal files on disk rebuilds it (O-call-C6-6). A held id always returns `true` and never reads
  a file.
- Each script calls `guardrailOn(<its id>)` right after reading its input. When it returns `false`
  the script returns the `allow` decision and calls `append` with `decision: 'switched-off'` and
  `rule: <id>`. It writes nothing else.
- One cache per session keeps a hook's added time to a file read (O-call-C6-6). A cache that is
  unreadable or from another version is rebuilt; a rebuild that fails throws and the hook's
  existing fault behaviour applies (an edit check prints one line and exits 1; a commit gate fails
  closed for agents; a reply hook shows a notice). Hooks do not run `git` themselves except on a
  rebuild.
- The log gains the decision value `switched-off` (task 6.6 adds the rest).

**Steps:**
- [ ] **Step 1: failing tests.** For each of the six scripts: with `off` resolved for its id, the
      script's output is the `allow` output of H1's table and the log has one `switched-off` line;
      with no layer files its output is byte for byte what it is today (every existing test
      passes, no expected value changed). A held id returns `true` even when a cache file says
      `off`. A cache from another session id is not read. Two hooks run at the same moment write
      one cache without a torn file (atomic write).
- [ ] **Step 2:** run the new tests. Expected: FAIL. **Step 3:** implement.
- [ ] **Step 4:** run both suites. Expected: PASS. Run each script 50 times on a fixture with and
      without the cache present and report the mean added time in the PR body. No target number is
      claimed: stage 1 set 5 ms for the host edge; this task reports its own figure for him.
- [ ] **Step 5:** commit, push, open the PR.

### Task 6.6: the session's first line, the log, and tamper evidence

**Files:** create `layer-notes.mjs`, `layer-notes.test.mjs`; modify `log.mjs` and its test, and
`plugins/khubaib/lib/mode-hook.mjs` and its test (stage 5, task 5.8: the one line added on every prompt
and subagent start, which O-call-5-11 reads as "the session's first line").

**Interfaces, produced:**
- `layerNotes({ resolved, rules, digests, versions }): string[]`. Each string is one note appended to
  the line that `mode-hook.mjs` builds (before layers that line lists roles set to none and reviews
  that ran same-vendor, O-5-7; these notes are added to it). A switched-off guardrail is named on
  every line, since it stays true; a `control file changed` note is added once, in the first line
  after the change: `guardrail <id> is off (<layer> layer)`, `switch refused: <id> is held (<file>)`,
  `layer file invalid: <file>: <message>`, `skill <id> is off (<layer> layer)` for an `always`
  skill, `rule <name> from <layer> replaces <other layer>` (only on a conflict),
  `baseline <installed> differs from the project lock (<locked>)` (O-6-1; `versions` holds the two
  strings, from `versions()` and the lock), and `control file changed: <name> (<layer>)`. The
  wording is drafted and adjusted in the PR (O-call-C6-7); the content is his (answer 4: every
  guardrail that is off, with the layer that turned it off).
- `controlDigests({ personalDir, projectFiles }): Record<string, string>`: sha256 per control file
  (the personal folder's `guardrails.json`, `skills.json`, `lessons.md`, `rules/**`; the project's
  `guardrails.json`, `skills.json`, `profile.json`, `outerkit.lock`, `config.json`, `rules/**` and
  `lessons.md`), all read from disk (O-6-3/4). A change made on the dashboard shows in the next
  session's line (V5).
- `diffDigests(previous, current): Array<{ name, layer, change: 'added'|'changed'|'removed' }>`, with
  the previous record kept in `<stateDir>/layers/digests-<repoKey>.json`. The record is rewritten
  after the first line was built, so each change is shown once, in the next session after it. A
  change by him is shown too (O-call-C6-8): V4 says "every change to a control file is shown", and
  the line cannot tell who changed it.
- The log gains decision values `switch-off` (one per switched-off guardrail at session start),
  `switch-refused`, `layer-invalid`, `layer-conflict` and `control-changed`, and the field `layer`
  (values `baseline`, `personal`, `project`, dropped otherwise). These are what the evals of
  milestone 9 read.

**Steps:**
- [ ] **Step 1: failing tests.** A resolved state with two guardrails off yields two notes naming
      their layers. A refused held switch yields a note and a `switch-refused` line. An invalid
      file yields a note and a `layer-invalid` line. A changed project `guardrails.json` between
      two calls yields `control file changed` in the second call only, and not in a third. A new
      personal rule file is `added`. A lock whose baseline version differs from the installed one
      yields the baseline note, and a matching lock yields none. No note or log line holds a file's contents, a path outside
      the layer's own folder, or a prompt. Log: a line with a `layer` outside the three is dropped;
      decision values outside the list are dropped.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement; wire `layerNotes` into `mode-hook.mjs`
      and write the log lines there.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** live check in a throwaway repository with a guardrail switched off in the project's
      `.outerkit/guardrails.json`: one headless prompt shows the first line naming it and the log has one `switch-off` line. The PR
      body shows both.
- [ ] **Step 6:** commit, push, open the PR.

### Task 6.7: the rules loader, nearest wins

**Files:** create `rules-loader.mjs`, `rules-loader.test.mjs`.

**Interfaces, produced:**
- `loadRules({ baselineDir, personalDir, project: { files } }): { rules: Array<{ name, layer, text }>, conflicts: Array<{ name, winner, loser }>, errors: Array<{ file, layer, message }> }`.
- A rule file in a nearer layer replaces the file of the same name in a farther layer (O-6-5). The
  matching is one function, `ruleKey(file)`, which is the file name without regard to capitals or
  Unicode form (O-S2-43).
- A project's `rules/` are read from disk (O-6-3/4). The function takes the file list as an argument:
  paths, not contents (O-S2-44).
- A rule file is a `.md` file directly inside `rules/` (O-S2-45).
- A bad file (unreadable, a link, over 16 KB (O-S2-49), or not a rule file) is skipped and
  named in `errors`, never truncated. The other rules load, and a farther rule of the same name
  applies (O-S2-42).
- A bad project `rules/` folder is one entry in `errors`, and only the project's rules are skipped
  (O-S2-48).
- A test loads outerkit's own baseline rules from `plugins/khubaib/rules/` (O-S2-46) and expects no
  errors, so CI stops a bad one (O-S2-42).

**Steps:**
- [ ] **Step 1: failing tests** for the option he picks: two layers with the same file name, one
      winner and one `conflicts` entry; two files of different names both load; the order is
      baseline, personal, project; a missing folder is an empty layer, and an unreadable personal
      or baseline folder throws.
- [ ] **Step 2 to 5:** as in task 6.1, with `rules-loader.test.mjs`.

### Task 6.8: the guard refuses agent writes to the control files

**Files:** modify `agent-guard/guard.mjs` and `guard.test.mjs`.

His rulings V4 and O-6-6: the safety guard refuses agent writes it can see to the whole personal
folder, to the whole `.outerkit/` folder, to the stage record and to the record of a work's mode. The
`.outerkit/` guard has one exception: the designer role may write under `.outerkit/design/` (O-R8,
O-F5). It
is a seatbelt: it matches command text and file tool paths, and an agent can get past it from a
script. The checks that hold are the required CI checks of branch protection (which cannot require an
approving review, O-approval-identity), the gate of stage 3, and the digests of task 6.6.

**Files protected.** The personal folder (every path under `personalDir`) and every path under any
`.outerkit/` folder (O-6-6). The mode record is `docs/plans/*/mode` (stage 5, task 5.3, which adds
that path to the guard itself; this task extends the same list). Plan-folder `mode` files join the
protected list; the workflow writes one before the plan PR merges, and any later PR that changes it
fails CI (O-R7, O-F2). The marker file joins the list too (O-F5). The stage record is a plan-folder
file plus a marked PR comment (O-3-1); the guard protects the plan-folder file's path. The saved
switch answers, `layers/` in the state folder, join the list as well (O-S2-84), and so does the id
file of the layer notes, `outerkit-copy-id` in the git folder (O-S2-107).

**How the guard knows the role (O-F5).** The workflow writes the plan folder and the thread's role
into the marker file in the worktree's git folder (O-R11, O-S2-61). The guard reads the role from that file, never
from the tool call. The marker is itself a protected path, so an agent cannot edit it. With no
marker, or any role but the designer, the exception does not apply.

**Interfaces, produced:**
- In `guard.mjs`, a `CONTROL_FILES` list of path patterns and one `controlWrite(toolName, input)`
  check for the file tools (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`) and for shell commands
  that write: redirections, `tee`, `cp`, `mv`, `sed -i`, `rm`, `ln` onto a protected path.
  A write under `.outerkit/design/` is not denied when the marker names the designer role; any other
  path under `.outerkit/` still is. The answer is `deny`, with a reason naming the file and saying the change is his, made through
  `setup` or a workflow question (O-call-C6-9). It is not `ask`: in a thread started by command
  nobody is there to answer (stage 1 and the plan of 2026-12-17 found this), and Grok Build does not
  honour `ask` (O-4-2).
- The guard cannot import `plugins/khubaib/lib/`. The personal folder's path is computed in the
  guard from `XDG_CONFIG_HOME` and `HOME` by the same rule as `personalDir`, and a test asserts
  that the two functions agree on 6 inputs. The state folder's path is computed and tested the same
  way against `stateDir`.
- Reading is not refused. Files of the guard's own configuration (`agent-guard/`) keep their
  existing rules.

**Steps:**
- [ ] **Step 1: failing tests** in `guard.test.mjs`: each file tool on a personal file and on any
      file under `.outerkit/` is denied; each shell form above is denied; a read, `ls` and
      `git diff` of the same paths are allowed; with a marker naming the designer, a write under
      `.outerkit/design/` is allowed and a write to any other `.outerkit/` path is denied; with no
      marker, or a marker naming another role, a write under `.outerkit/design/` is denied; a write to
      the marker file is denied; a write under `layers/` in the state folder is denied, and a write
      elsewhere in the state folder is not matched by this rule; a write to `outerkit-copy-id` in the git
      folder is denied; a role named in the tool call's own input is ignored; a write to `.outerkit/` in another repository path
      (not a folder named `.outerkit`) is allowed; `.outerkit-state` (the state folder's marker)
      is not matched; the agreement test with `personalDir`.
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test agent-guard/guard.test.mjs`.
      Expected: FAIL. **Step 3:** implement. **Step 4:** run it and `bash tests/run.sh`. Expected:
      PASS. `shellcheck agent-guard/run.sh` passes.
- [ ] **Step 5:** commit, push, open the PR. State in the body that the managed copy needs
      `sudo ./setup managed-install` again (ADR 0001), and that `doctor` reports a stale copy.

### Task 6.9: `setup show`, and a check for CI

**Files:** create `layers-cli.mjs`, `layers-cli.test.mjs`; modify `setup`, `tests/run.sh`,
`.github/workflows/ci.yml` (after stage 3 and 6b).

**Interfaces, produced:**
- `setup show [--json]` prints, with each line's origin: the outerkit and baseline versions in use and
  those in the project lock (O-call-C6-10); the three layer folders and whether each exists; each
  guardrail (id, `on`/`off`, deciding layer and file, `held` marked); each skill (`on`/`off`, layer,
  `always` marked); each rule (name, layer); refused switches; invalid files; control files changed
  since the last session. Lessons are added by milestone 9.
- `setup show --check` exits non-zero on any invalid file (a bad rule file included, O-S2-42), refused switch or unknown guardrail id,
  and checks the project's skill switch names against the lock's skills (O-call-C6-4). It reads no
  machine state, so it runs in CI. It reads the PR's own files in CI and the working files locally
  (O-call-C6-11). A PR that adds a switch naming a held rule fails its own check, which is how V4's
  "CI enforces the held rules that can be checked there" is met.
- `setup` (bash 3.2) adds one `case` line that runs `node "$REPO/plugins/khubaib/lib/layers-cli.mjs" show "$@"`.
- `setup doctor` reports a bad rule file in the personal layer (O-S2-42), which no CI can see.

**Steps:**
- [ ] **Step 1: failing tests.** In `layers-cli.test.mjs`: output for a fixture with all three
      layers names each line's layer; `--json` parses and has the same facts; `--check` exits 1 for
      a held switch and for an unknown id and exits 0 for a clean fixture; no output holds a
      path outside the layer folders (home folder shown as `~`). In `tests/run.sh`: with a throwaway
      `HOME`, `setup show` runs; `setup show --check` fails on a fixture project with a held switch.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS;
      `shellcheck setup tests/run.sh` passes.
- [ ] **Step 5:** add the `setup show --check` step to `ci.yml`, after the gate of stage 3 exists
      (it is read from `main`, so this edit is its own PR). Expected in CI: green on this
      repository, which has no `.outerkit/` yet.
- [ ] **Step 6:** commit, push, open the PR.

### Task 6.10: how layers reach each provider (research; mostly decided by the 2026-12-20 test)

No PR to code. This is the research the design calls gate G3 and the old plan called R-1. His ruling
O-6-7 asked for a test of the competing options first; the test of 2026-12-20 decided it
(O-6-7-result). What the test found: Claude Code loads a skill linked into its user folder. Grok Build
ignores linked files and loads plain copies in its user skills and rules folders, and it loaded
nothing from the project's own `.cursor` folders. A plugin that project settings offer is not
installed on its own. So `setup` links a layer's skills into Claude Code's user folder and copies
skills and rules into Grok Build's user folders, `outerkit update` rewrites the copies, and the setup
check flags a copy that drifted.

Two rows were not answered by that test. They run in a throwaway project with his yes, because they
start agent threads under T3 Code, and record a dated note in the project's `.agent-notes/` and a
table in `docs/layers.md` in task 6.13:

- [ ] A skill moved from the plugin to the personal folder takes a plain name, with every reference
      updated in the same PR (O-R16). The test confirms Claude Code lists the moved skill under that
      plain name (a plugin's skills are named `khubaib:<name>`; a user-level one has no prefix).
- [ ] A project's `.outerkit/rules/` reaches each provider the way layers do: links for Claude Code,
      copies for Grok Build (O-R16). The test confirms the agent sees a linked rule in Claude Code and
      a copied one in Grok Build.

**Result:** the note and, for each provider, a row saying `links`, `copies`, `hook` or `unsupported`
with the reason. If a ruled row does not hold in the test, stop and bring it to him before task 6.11.

### Task 6.11: personal discovery, linking and removal

**Files:** modify `layers-cli.mjs`, `layers-cli.test.mjs`, `setup`, `tests/run.sh`.

Built to O-6-7-result and the rows of task 6.10. What is fixed regardless: his answer 2 ("`setup`
discovers and links what is there into every provider"), and the design's own Call ("removing a file
from the personal folder and running `setup` removes it from every provider").

**Interfaces, produced:**
- `setup layers [--dry-run]` lists what the personal folder holds (`skills/`, `rules/`, the two switch
  files, `lessons.md`; no hook scripts, since personal guardrails live as lint rules in his shared
  config, O-F6), and for each provider what it would link
  (Claude Code) or copy (Grok Build user skills and rules folders). With no `--dry-run` it writes
  only after his yes at a terminal prompt, and refuses to run from a script or an agent
  (O-call-C6-12).
- `outerkit update` (a `case` line in `setup`; where it lives and what it prints are proposed by the
  builder in the PR and adjusted by him in review, O-R20) rewrites the Grok Build copies from the layers, and
  adopts a changed baseline (O-6-1): it shows the installed and the locked baseline version and, on
  his yes at a terminal, writes the new one into the project lock through task 6.14's `writeLock`.
  Any change to a rule reaches a project only through it (O-8-3).
- Every link target is backed up before it is replaced and removed by `setup uninstall`, as the
  existing `links()` do (`setup`'s `cmd_install`, `cmd_uninstall`). It only removes links it
  made (`is_ours`). A copy carries a marker so `setup uninstall` removes only copies `setup` made.
- A file removed from the personal folder: the next `setup layers` removes its link or copy and says
  so.
- `setup doctor` gets one row per provider and per linked or copied item, and flags a Grok Build copy
  whose bytes differ from its source (drift).

**Steps:**
- [ ] **Step 1: failing tests** in `tests/run.sh` with a throwaway `HOME`: a personal skill folder is
      linked for Claude Code and copied for Grok Build; a changed source and `outerkit update` rewrite
      the copy; a hand-edited copy is flagged by `setup doctor`; a second run changes nothing; removing the source and running again removes the link;
      a real file at a target is backed up, not overwritten; `setup uninstall` restores it; a
      non-interactive run refuses. In `layers-cli.test.mjs`: the dry-run output lists each item.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5: live check** in the throwaway project under T3 Code for each provider: a linked
      (Claude Code) or copied (Grok Build) personal skill is listed by the agent. Dated note.
- [ ] **Step 6:** commit, push, open the PR.

### Task 6.12: moving his personal parts to his personal folder

**Waits for** stage 6b's lint plugin to have merged (stage 6b also needs PR #42 merged or parked
first), and for tasks 6.10 and 6.11. The React gate stays in the plugin, with its skill, until task 7.15
removes it (O-F6); the four React hook checks keep running until stage 7 has set the linter up in
every project he uses (O-6b-3). So this task moves neither the `react-practices` skill nor any hook
script: there are no personal hook scripts for now, and personal guardrails live as lint rules in his
shared config (O-F6). A task after milestone 7 removes those checks, on his word (O-R12; task 7.15).

**Files:** create `personal-move.mjs`, `personal-move.test.mjs`; modify `layers-cli.mjs`; then,
after his confirmation, the moved sources in the repository (O-6-8).

His marking of 2026-12-17 (`docs/architecture/owner-decisions.md`, section 5) lists what is
personal: `pr-pipeline` sections 1, 6 and 7, `react-practices` and its gate, `adhd-replies` format
and `summary-block.mjs`, and the personal sections and settings of the working agreement. Under O-F6
this task moves the `adhd-replies` format text and the sections and settings, and leaves
`react-practices` and every hook script (`summary-block.mjs` included) in the plugin. The
working agreement's sections are split as the table there says; in the baseline copy "his name
becomes the user" (a ruled rewording).

**Interfaces, produced:**
- `setup layers move --dry-run` prints, per item, its source, its target in the personal folder and
  its sha256. `setup layers move` copies on his yes and writes `personal/.moved.json` (an
  outerkit-written record of each moved item and the digest of its bytes). It never deletes the
  source. `setup layers verify-move` compares each target's bytes with the recorded digest.
- **Nothing of his rules changed meaning:** the personal side of every moved item is
  byte-identical to the original section (digest equal). The baseline side of a split file is the
  text that remains, and the one ruled reword; its diff is shown in the PR for him to read. A test
  checks that every section of the old `home/CLAUDE.md` is present verbatim in exactly one of the
  two resulting files, except the named rewording.

**Steps:**
- [ ] **Step 1: failing tests.** A section-by-section check of the split of `home/CLAUDE.md` and of
      `pr-pipeline` against the old text; byte-identical copies; `verify-move` fails after one byte
      of a target is changed; the source is untouched after `move`; a second `move` changes nothing.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5: live check** on his machine with his yes: `--dry-run`, `move`, `verify-move`, then
      one headless prompt in a throwaway project showing that the personal rules still load and
      the moved skills still load under their plain names (O-R16, task 6.10). Dated note.
      A moved skill's references in the inventory, in other skills and in `home/CLAUDE.md` are
      updated in the same PR if its name changed; a test greps for the old names.
- [ ] **Step 6:** commit, push, open the PR. `~/.config/outerkit/personal/` is a private git
      repository of his, and his personal parts are removed from outerkit's public repository once
      it works (O-6-8). Removing them is a second PR, after he has used the moved files.

**Added later (O-S2-121):** the plugin is renamed to `outerkit` in the change that moves his personal parts out, before others install. Everybody with the old name installs again. The README gets two parts, "Use outerkit" and "My machines" (O-S2-120).

### Task 6.13: docs and ADRs

**Files:** create `docs/layers.md`, `docs/adr/<next number>-layers.md` (status `proposed`; ADR
numbers are fixed in the old plan's table, where 0003 is PR #38's and 0011 was reserved for the
replaced M2b; the builder takes the next free number and says it in the PR, O-call-C6-13), a
note for ADR 0003 and PR #38 (its wording narrowed by answer 3b: it protects outerkit against other
tools' project settings, not against outerkit's own project layer).

- [ ] Write: the three layers and where they live; the switch files; the held table with
      `enforcedBy`; that settings are read from disk and an agent's shell edit the guard does not see
      takes effect at once (O-6-3/4), and the roles table's reviewer rows (F2); the control files and
      what the guard can and cannot see; the project lock and how a changed baseline is adopted
      (O-6-1, O-project-lock); the per-provider table of task 6.10 (links for Claude Code, copies for
      Grok Build); the accepted consequence of answer 3b (a cloned repository can switch off a
      guardrail that is not held).
- [ ] State in the PR that only Khubaib accepts an ADR. Docs only; both suites unchanged.
- [ ] Commit, push, open the PR.

### Task 6.14: the project lock

Numbered last so that the earlier numbers hold. **Built right after task 6.1** and before task 6.3,
because the resolver and `--check` read it.

**Files:** create `project-lock.mjs`, `project-lock.test.mjs`.

His rulings O-project-lock (with O-call-C6-4), O-call-C7-6, O-call-C7-8, O-call-C6-10 and O-6-1.

**Interfaces, produced:**
- The committed file `.outerkit/outerkit.lock`: the outerkit and baseline versions, every skill,
  plugin and MCP server the project uses with its source and version, and a `declined` list. It
  replaces the separate baseline pin of O-6-1 and any `tools.json` (O-call-C7-6), and it takes over
  the parked `skills.lock` role (D10) for projects. The field names are drafted and adjusted in the
  PR.
- `parseLock(text, file)` throws `LayerError` naming the file on any shape fault.
- `writeLock(repoRoot, lock, confirmation, deps)` throws without a confirmation. Only `setup` and
  `outerkit update` call it (task 6.11, task 7.10). Agents cannot write the file: the guard covers
  the whole `.outerkit/` folder (task 6.8).
- `lockMatchesInstalled(lock, installed): { ok, problems }`: on his machine, every locked skill,
  plugin and MCP server is installed at its locked version, and nothing installed for the project
  is missing from the lock.

**Steps:**
- [ ] **Step 1: failing tests.** A valid lock round-trips. An unknown key, a missing version and a
      duplicate id each throw and name the file. `writeLock` without a confirmation throws and writes
      nothing. The write is atomic. A `declined` entry round-trips. `lockMatchesInstalled` flags an
      installed skill that is not locked, a locked plugin that is not installed, and a version that
      differs.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

**Added later (O-S2-119, O-S2-117):** an installed version older than the lock stops a run at the start; a newer one goes on and says so; a difference in the patch number only is silent. The lock is raised only by a merged update PR. Nothing a project's files name is installed, downloaded or run without a yes per item, and the first session lists what the project's `.outerkit/` changes (section 9 of `docs/architecture/project-setup-flow.md`).

### Milestone 6 exit

- [ ] Tasks 6.0 to 6.14 merged; both suites pass at `main` with no expected value changed.
- [ ] A live note shows, in a throwaway repository: a project switch in `.outerkit/guardrails.json`
      turns a guardrail off and the first line names it with the layer; a lock with another
      baseline version makes the line say so; a held switch is refused and shown; an agent write to
      a control file is denied; a layer's skill is linked for Claude Code and copied for Grok Build;
      his personal folder holds his moved parts and `verify-move` passes.
- [ ] He says whether the layers are usable as they are, and what he wants changed before stage 7.

**Count: 15 tasks** (6.0 to 6.14; 6.10 is research without a PR).

---

# Milestone 7: Setup

**Lane A or B, after stages 5, 6 and 6b.** Answers 10, 11, 13, 14, W8, W9, P4, P7, P8, L1, O-7-1 to
O-7-4, O-7-5/7, O-7-6, O-call-C7-1 to O-call-C7-8, O-lint-shape, O-8-1/4/5, design section 4. It writes the roles
table (stage 5), the layers and the lock (milestone 6) and the lint config (6b).

### Acceptance criteria (copied from `docs/plans/roadmap.md`, section 7)

- [ ] The interview runs in a plain session (a Claude Code skill and command) and in a T3 Code
      workflow, on one shared core (O-7-1). It covers all twelve topics and ends with each confirmed
      or marked by him.
- [ ] For an existing repository, every statement shown has a source (a file and line, a commit id,
      or a log file and line range, never quoted text; O-call-C7-3, O-7-5/7), or says "not found,
      asking you"; the git history and application logs are read, logs never quoted.
- [ ] The profile is written to `.outerkit/profile.json` only after his confirmation.
- [ ] One list of proposed skills, plugins, MCP servers, guardrails and lint rules, each with a
      reason citing the profile; written on his yes. Proposals name only skills already on the
      machine; for a new skill he installs it and `skill-add` then vets and records it (O-7-6). He
      installs plugins and MCP servers himself, and they are recorded in `.outerkit/outerkit.lock`
      (O-call-C7-6).
- [ ] `setup` installs the workflow into T3 Code with his yes.

### What is not in this milestone

The search list of skill candidates (milestone 8, task 8.11) and the local question page (8.12):
until they exist, setup asks through the provider's question tool or a T3 Code workflow question
(O-7-1) and proposes from the trusted pool only. The mode is never set at setup (V6). A monorepo may
hold an `.outerkit/` per package, and the nearest one by path wins above the repository root's
(O-7-2).

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `interview.mjs`, `interview-topics.json`, `profile.mjs`,
`scan-facts.mjs`, `scan-table.json`, `scan-check.mjs`, `scan-history.mjs`, `setup-questions.mjs`,
`pool.mjs`, `proposals.mjs`, `proposal-apply.mjs`, `profile-diff.mjs`, `stack-layouts.mjs`,
`workflow-install.mjs`, each with its test, and `lib/fixtures/scan/`. Edits: `setup`,
`tests/run.sh`, `log.mjs` (new values). Task 7.7 adds files for both channels (O-7-1): a skill and a
command under `plugins/khubaib/`, and `workflows/outerkit-setup.ts` with its helpers (**overlap with
lane B**, see the table above). New doc: `docs/setup.md`.

### Task 7.1: the interview core and its twelve topics

The tracker question of O-S2-9 (which project tracker, or none) is also asked in setup. It is one
question beside the twelve topics, not a thirteenth, and its answer goes in `.outerkit/tracker.json`, which the workflow reads (O-S2-14).
Setup also checks that the chosen tool's connector can be reached (O-S2-12).

**Files:** create `interview.mjs`, `interview-topics.json`, `interview.test.mjs`.

**Interfaces, produced:**
- `TOPICS`, from `interview-topics.json`: twelve entries `{ key, title, ask }` in the design's order,
  with these keys: `intent-problem`, `direction`, `scope`, `repo-shape`, `frontend`, `backend`,
  `data`, `ci-cd`, `hosting`, `auth-security`, `testing`, `conventions`. `scope` holds two answers,
  short-term and long-term, kept apart (W8). The `ask` wording is drafted, one plain question per topic, and adjusted in the PR (O-call-C7-1);
  the topic list and its order are W8's.
- State per topic: `{ status: 'open' | 'confirmed' | 'not-decided', answer, followUps: string[] }`.
- `nextStep(state): { topic, kind: 'ask' | 'follow-up' } | null`. Returns the first topic that is
  `open`, or that has an unanswered follow-up. `null` means every topic is `confirmed` or
  `not-decided`.
- `record(state, topic, { answer?, confirm?: boolean, notDecided?: boolean, followUp?: string })`,
  returning a new state. `notDecided` is set only by his own word: the function takes it from the
  answer a person gave, never from a model's text (the adapter passes the flag from the choice he
  picked). A topic cannot become `confirmed` with an empty answer.
- Each topic is followed up until he confirms an answer or says himself that it is not decided yet;
  a topic left `not-decided` is asked again at the next change to the profile (task 7.11;
  O-call-C7-2).

**Steps:**
- [ ] **Step 1: failing tests.** The file has exactly twelve topics in order with unique keys.
      `nextStep` on a new state is topic 1 `ask`. A recorded unconfirmed answer with a follow-up
      gives `follow-up` for that topic and does not advance. `confirm` advances. `notDecided` ends
      the topic and a later `reopen(state, topic)` makes it `open` again. A state where all twelve
      are `confirmed` or `not-decided` returns `null`. A `confirm` with an empty answer throws.
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test plugins/khubaib/lib/interview.test.mjs`.
      Expected: FAIL, module not found. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 7.2: the profile, written only on his confirmation

**Files:** create `profile.mjs`, `profile.test.mjs`.

**Interfaces, produced:**
- `PROFILE_VERSION = 1`. The profile is
  `{ version: 1, topics: Record<topicKey, { answer: string, status: 'confirmed' | 'not-decided', sources: Source[], confirmedAt: string }> }`,
  under the same twelve headings as the topics (W8). A `Source` is one of three kinds: a file and
  line `{ file, line }`, a commit id `{ commit }`, or a log file and line range `{ file, from, to }`;
  never quoted text (O-call-C7-3, O-7-5/7). `sources` is empty for an answer he typed and holds the
  cited sources for one that came from the scan.
- `parseProfile(text, file): Profile`, throwing `LayerError`-style errors that name the file and
  the topic.
- `writeProfile(repoRoot, profile, confirmation, deps): void`. Writes `.outerkit/profile.json`
  atomically. **It throws unless** `confirmation` is present and valid (`{ questionSetId, at, channel }`
  produced by the adapter of task 7.7), every topic is `confirmed` or `not-decided`, and every
  `confirmed` topic with a file or log source cites a file that exists. It never writes a topic with
  status `open`. A valid confirmation is an answer recorded from the T3 Code app (`channel: 'app'`)
  or an answer through the provider's question tool (`channel: 'question-tool'`); the second is not
  provable, and the profile keeps the channel so a reader can see which it was (O-7-1). The function
  takes a `verifyConfirmation` dependency, so the rule is one injected function.
- The file is written to the working tree and is read from disk, so it takes effect at once
  (O-6-3/4). Files setup writes, this one included, go through a PR that setup opens and he merges
  (O-R18).

**Steps:**
- [ ] **Step 1: failing tests.** A full valid profile round-trips. `writeProfile` throws, and writes
      no file, with no confirmation, with an `open` topic, with a missing topic, and with a source
      line outside the file. An existing file is replaced only through the same call. The folder is
      created if absent. The written file's keys are exactly the twelve and `version`.
- [ ] **Step 1b: the workflow refuses to start without a confirmed profile (O-R22).** The
      workflow's first step reads the profile's confirmed status and stops the run in a repository
      whose profile is not confirmed, writing the log line the builder proposes (O-R20). Test: a
      run in a repository with an unconfirmed profile stops at that step; scenario 1 of task 9.9
      checks it live.
- [ ] **Step 2 to 5:** as in task 7.1, with `profile.test.mjs`.

### Task 7.3: the scan, step one, with no model

**Files:** create `scan-facts.mjs`, `scan-table.json`, `scan-facts.test.mjs`,
`lib/fixtures/scan/` (small fake repositories as folders of tiny files).

His ruling (answer 10): a script reads manifests, lock files, framework configs, README headings,
`docs/` and ADR titles, each with its file position.

**Interfaces, produced:**
- `scanFacts(repoRoot): Array<{ topic: topicKey, statement: string, source: { file: string, line: number } }>`.
- `scan-table.json` is data: for each topic the file names or patterns that give a fact and what the
  fact says, so a change to what is detected is a reviewable edit (O-call-C7-4: a data table, starting
  with these rows). First rows:
  `package.json` (`workspaces` gives `repo-shape`; framework and server dependencies give `frontend`,
  `backend`, `data`, `auth-security`; test dependencies and the `test` script give `testing`;
  `packageManager` gives `conventions`), lock files (`conventions`), `next.config.*`, `vite.config.*`,
  `tailwind.config.*`, `tsconfig.json` and linter configs (`frontend`, `conventions`),
  `.github/workflows/*.yml`, `.gitlab-ci.yml` (`ci-cd`), `vercel.json`, `netlify.toml`, `fly.toml`,
  `render.yaml`, `Dockerfile` (`hosting`), `pyproject.toml`, `requirements.txt`, `go.mod`,
  `Cargo.toml` (dependency names by line), README headings (`intent-problem`, `direction`), and
  the titles of `docs/**` and ADR files.
- A line number is the first line of the cited key or heading, found in the file's text. No file is
  parsed with a dependency.
- The scan skips, and reports once in its output that it skipped: `.git`, `node_modules`, build
  folders, files over 1 MB, binary files, links, and any file whose name matches the secrets rules
  (`.env*`, key files). **It never opens those.** A test plants a token-like string in a skipped
  `.env` and asserts it is in no output.

**Steps:**
- [ ] **Step 1: failing tests**, against the fixture repositories: a pnpm workspace fixture gives a
      `repo-shape` fact citing `package.json` and the line of `workspaces`; a Next.js fixture gives
      `frontend` facts citing `package.json` and `next.config.mjs`; a fixture with a workflow file
      gives a `ci-cd` fact citing the file and the line of `on:`; an empty folder gives no facts and
      no error; a fixture with a `.env`, a 2 MB file and a binary file lists them as skipped; every
      fact's file exists and its line is within the file; two runs give the same output.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR. The PR body lists the detection table for his
      correction.

### Task 7.4: the scan, step two, and the check of its statements

**Files:** create `scan-check.mjs`, `scan-check.test.mjs`; the agent's brief is text in task 7.7's
adapters. The agent returns its statements as data and never asks him itself (O-workflow-ask).

His ruling: the agent reads code for what a script cannot see (the major flows of the product,
rendering per route, auth, the data layer) and gives a file and line for each statement, or marks it
"not found, asking you". A graph tool is used only when he names one.

**Interfaces, produced:**
- `Statement = { topic, text, source: { file, line } | null }`.
- `checkStatements(statements, repoRoot): Array<{ topic, text, source } | { topic, text: 'not found, asking you', source: null }>`.
  For each statement with a source it requires: a path relative to the repository, with no `..` and
  no absolute prefix; a real path that stays inside the repository (links are refused); a regular
  file that is not on the skip list of task 7.3; a line that is an integer within the file's line
  count. A failing statement is **not corrected silently**: `checkStatements` returns it with a
  `problem` string and the adapter puts it back to the agent to fix, up to two times, then shows it
  as "not found, asking you". A statement with no source is shown as "not found, asking you".
- **Limit, stated in the output and in `docs/setup.md`:** the check proves a cited line exists, not
  that it supports the claim. He sees the file and line and the line's text (not for application
  logs, task 7.5) to check it himself.
- This step runs on the model of the session setup runs in; no role of the roles table is used
  (O-7-4).

**Steps:**
- [ ] **Step 1: failing tests.** A statement citing a real line passes. A path with `..`, an
      absolute path, a link pointing outside, a missing file, line 0, a line past the end, and a
      cited `.env` each fail with a named problem. A statement with `source: null` comes back with
      the text "not found, asking you". A statement whose text contains the cited file's whole
      secrets-looking content is not special-cased (the skip list already refused the file).
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.5: the history and application logs, never quoted

**Files:** create `scan-history.mjs`, `scan-history.test.mjs`.

His rulings P7 and O-7-5/7: the git log and any changelog, and application log files found in the
repository; logs are read for structure only, never quoted, and skipped above a size limit. Git
history is cited by commit id and a log by file name and line range, never by quoted text.

**Interfaces, produced:**
- `readHistory(repoRoot, deps): Array<{ topic, statement, source }>`. From `git log`: the number of
  commits, the first and last commit dates, the share of commits touching each top-level folder,
  and the tags, each statement citing a commit id (`{ commit }`) it rests on. It never outputs a
  commit message, an author name or an email (personal data). From a changelog: its headings, with
  the file and line.
- `readLogs(repoRoot, { maxBytes }): Array<{ statement, source: { file, from, to } }>`. For each log file
  found (`*.log`, and files under `logs/`, inside the repository's working tree, not ignored files
  under `node_modules`): the line count, the date range if lines begin with a timestamp, and counts
  by level word (`error`, `warn`, `info`). **It outputs no substring of any line.** A log over the
  size limit is named as skipped with its size. The limit is 5 MB (O-call-C7-5). A log statement
  cites the file name and the line range it rests on (O-7-5/7).
- The statements go to him with the others in task 7.6, and application-log statements show no
  quoted text.

**Steps:**
- [ ] **Step 1: failing tests.** A fixture log holds a planted secret-looking string, an email and a
      sentence: none appears in `readLogs` output or in the log file of outerkit's own log
      (`events.jsonl`). A log over 5 MB is reported as skipped with its size (the test passes a small
      `maxBytes`, so no large fixture is committed). A repository with 12 commits by two
      authors gives the count and no names. A changelog's headings are cited with a line. A
      repository with no history gives an error naming "no commits", not an empty answer.
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.6: the questions to confirm and the questions for the gaps

**Files:** create `setup-questions.mjs`, `setup-questions.test.mjs`.

**Interfaces, produced:**
- `buildQuestionSet({ facts, statements, history, state }): QuestionSet`, where
  `QuestionSet = { id: string, questions: Question[] }`, `id` is the sha256 of the questions'
  content, and
  `Question = { id, topic, text, source: Source | null, choices: string[], suggested: number, freeText: true }`.
  One question per statement or fact, with the choices "Yes, that is right" (pre-selected as the
  suggestion, PD4), "Not right, my correction is below" and "Not decided yet"; one question per
  topic left with no fact and no statement ("not found, asking you"), with a suggested answer
  where one exists (the framework's documented default, or the personal layer's saved layout for
  that stack, task 7.13).
- `chunkQuestions(set, size = 4): QuestionSet[]`. The provider's question tool takes four entries a
  call (delivery mode, "Decisions in a batch mode").
- `applyAnswers(state, set, answers): state`. Rejects answers whose `setId` is not the set's `id`
  (so a pasted answer from another set cannot be applied), an answer to an unknown question, and a
  correction with empty text.
- Every question is its own entry, with a short brief (his standing rule for questions).

**Steps:**
- [ ] **Step 1: failing tests.** A set built from three facts and one gap has four questions, the
      first three with a source and the fourth with `source: null`. Each has `suggested` pointing to
      the "right" choice or, for a gap, to the suggestion. `chunkQuestions` of ten questions gives
      three sets of 4, 4, 2. `applyAnswers` with a wrong `setId` throws. Two builds from the same
      input have the same `id`.
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.7: the two channels that ask him (O-7-1)

The setup interview runs in both channels, on the one shared core of tasks 7.1 to 7.6 (O-7-1). He
chose this over the recommendation (the workflow only). In the workflow his confirmation is recorded
as given in the app. In a plain session it is not provable. In either channel the record is a check
and not proof that no agent answered (O-approval-identity).

| Channel | Files | What it gives | What it costs |
|---|---|---|---|
| A plain session: a skill and command in Claude Code, asking through the provider's question tool | `plugins/khubaib/commands/setup.md`, `plugins/khubaib/skills/project-setup/SKILL.md` | Works before the workflow is installed; asks like every other question he gets | The confirmation is an answer the agent reports; nothing proves he gave it |
| A T3 Code workflow | `workflows/outerkit-setup.ts`, `workflows/outerkit-flow/setup-steps.ts` | His confirmation is recorded as given in the app (`answeredBy`), the same record the flow uses (V2); a typed result per step | Needs the workflow installed first (task 7.12's install of `outerkit-setup`); T3 Code only |

**Interfaces, produced by both:** `runSetup({ mode: 'new' | 'existing', repoRoot })` calls, in
order: `scanFacts` and `readHistory` (existing repository only), the scan's step two with
`checkStatements`, `buildQuestionSet`, the questions, `applyAnswers`, `nextStep` until `null`, then
`writeProfile` with the adapter's confirmation, then task 7.9's proposals. The adapter owns
`verifyConfirmation` (task 7.2): the workflow adapter accepts only an answer recorded from the app
and returns `channel: 'app'`; the plain adapter returns `channel: 'question-tool'`. In the workflow,
an agent step never asks him: its open questions go in its returned result and the workflow asks
through its own `ask` step (O-workflow-ask).

**Steps (each channel):**
- [ ] **Step 1: failing tests.** The adapters' pure part (building questions, applying answers,
      refusing to write without a confirmation) is tested with a fake channel. For the workflow
      the helper tests follow stage 2's pattern (a stub of T3 Code's primitives that records
      each step name; names unique for the run; every file read inside a `step`; an `ask` that
      returns nothing stops the setup and is never read as a yes).
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5: live check** in a throwaway new repository: the interview runs to its end in each
      channel. Dated note.
- [ ] **Step 6:** commit, push, open the PR.

**Added later (O-S2-113 to O-S2-125):** the small `outerkit-setup` workflow exists first (stage 2, task 2.9). This task adds to it the interview, the profile, the skill list, the switches, the lock, `.outerkit/README.md`, and the two entries in the project's `.claude/settings.json` with the hook of section 7 of `docs/architecture/project-setup-flow.md`.

### Task 7.8: the trusted pool

**Files:** create `pool.mjs`, `pool.test.mjs`.

His ruling (answer 11): the trusted pool is skills in the three layers and the tracked inventory,
plugins installed on the machine, and MCP servers already configured, each with a one-line reason
that cites a profile line.

**Interfaces, produced:**
- `trustedPool({ env, repoRoot, deps }): { skills: PoolItem[], plugins: PoolItem[], mcp: PoolItem[] }`
  where `PoolItem = { id, source: 'inventory' | 'personal' | 'plugin' | 'configured' }`. Skills come
  from `loadInventory`, the personal folder's `skills/`, and the skills of installed plugins
  (`installedPlugins`, `skillDir`). Plugins come from `installedPlugins`. MCP servers come from the
  provider's own listing command.
- **First step, before any code:** find which command lists configured MCP servers for Claude Code
  here, and what it prints, in a throwaway folder (`claude mcp list`, if it exists). Record it in the
  PR. If there is no command, MCP servers are read from the provider's documented config file, which
  is a settings read and is asked of him before it is written. **Not verified here.**
- A listing command that fails throws with its stderr; the pool is not returned partial.

**Steps:**
- [ ] **Step 1: failing tests**, with injected `deps`: each source's items appear once with the
      right `source`; a failing listing throws and names the command; an item in two sources keeps
      the nearest layer's entry.
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.9: the proposals, with reasons

**Files:** create `proposals.mjs`, `proposals.test.mjs`.

His ruling W9: right after the profile is confirmed, one list: the skills and the guardrails
proposed for the project, each on or off with a one-line reason that cites a profile line. L1 adds
the project's linter and its rules to the same list.

**Interfaces, produced:**
- `Proposal = { kind: 'skill' | 'plugin' | 'mcp' | 'guardrail' | 'lint', id: string, state: 'on' | 'off', reason: string, cites: Array<{ topic: topicKey }> }`.
- `proposeAll({ profile, pool, registry, sources }): Proposal[]` runs each source in `sources`, then
  **validates every proposal** (the same validator for the table and the agent): the id exists (in the pool for skill, plugin and mcp; in the registry
  for guardrail; in the lint plugin's rule list for lint), `reason` is a single line of at most
  160 characters, `cites` is not empty and every cited topic exists in the profile with status
  `confirmed`, no held guardrail is proposed `off`, and no id is proposed twice. An invalid proposal
  is returned in `rejected` with its problem, not dropped.
- A data table maps profile facts to proposals with reasons for known stacks, and an agent proposes
  for gaps; one validator checks every line (O-7-3). `sources` has those two entries.
- Plugins and MCP servers are shown with what to install and why; outerkit installs neither (P4).
  Proposals name only skills already on the machine, so none needs installing here; for a new skill
  he installs it and `skill-add` then vets and records it (O-7-6).
- **Database checks (O-R17).** For a project whose profile shows a database, setup proposes the
  O-6b-4 database and backend checks in the same list, as proposals he accepts or declines. A
  declined one goes in the lock's `declined` list (task 7.10).
- **Frozen installs in CI (O-S2-37).** For a project with a lock file, setup proposes that its CI
  installs with `npm ci` or the equivalent of its package manager, since the merge gate does not
  compare a lock file with the approved version.
- **Lint proposals (L1, L2).** For a TypeScript and React project the proposed linter is ESLint (the
  design's Call), with the shared config of existing rules and the five custom rules of outerkit's
  lint plugin (O-lint-shape, O-call-6b-7). For another stack the linter is proposed per stack, with
  the reason; there is no list in advance. The proposed lint config lines are shown to him and
  applied through the flow as a normal reviewed change (O-7-5/7). **Planned** by stage 6b: its rule
  names (O-call-6b-5), its shared config (task 6b.10) and its runner
  `plugins/khubaib/lib/project-lint.mjs` (task 6b.11).

**Steps:**
- [ ] **Step 1: failing tests.** A proposal citing an unconfirmed topic is rejected; one with a
      two-line reason is rejected; one with an unknown id is rejected; a held guardrail proposed
      `off` is rejected; a duplicate is rejected; a valid fixture list of 6 proposals returns all 6
      with no rejection. Proposals are ordered by kind and id so two runs are equal.
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.10: writing the list on his yes

**Files:** create `proposal-apply.mjs`, `proposal-apply.test.mjs`.

**Interfaces, produced:**
- `applyProposals({ repoRoot, accepted, rejectedByHim, confirmation, deps }): { written: string[] }`.
  It throws without a valid confirmation (task 7.2's rule). It writes, for the accepted lines only:
  `.outerkit/skills.json` and `.outerkit/guardrails.json` in the file shape of task 6.1, checked by
  the milestone 6 resolver before writing (a held id throws); `.outerkit/outerkit.lock`, through task
  6.14's `writeLock`, for the plugins and MCP servers he has said he installed or will install, with
  source and version (P4 says outerkit "records it for the project"; O-call-C7-6 puts it only in the
  lock, and there is no `tools.json`); and the fixed layout that `setup` creates at init
  (O-8-1/4/5): `.outerkit/design/` for design tokens and mocks, and the plan folder root. The lint
  config lines are not written here: they are shown to him and applied through the flow as a
  reviewed change (O-7-5/7).
- The files this function writes reach the repository through a PR that setup opens and he merges
  (O-R18). That PR touches `.outerkit/`, which is on the gate's deny list, so it needs his allowance
  (task 3.7), and the PR says so. The command that runs this step is named by the builder in the PR
  and adjusted by him in review (O-R20); the roadmap's `outerkit init` means this step. The write to
  the working tree stays as above and takes effect at once from disk.
- Setting up the workflow at setup means writing the project's starting roles table to
  `.outerkit/config.json` for his confirmation, from stage 5's `config.default.json`, validated with
  its `readConfig` (O-call-C7-7). It sets no mode (V6).
- Lines he rejects, database checks included (O-R17), are recorded in the `declined` list of
  `.outerkit/outerkit.lock`, so the next
  profile change does not re-propose them unasked (O-call-C7-8).
- Nothing is switched without his yes: a test asserts that with an empty `accepted` list no file
  is written.

**Steps:**
- [ ] **Step 1: failing tests.** Without a confirmation, nothing is written. With an accepted list,
      the two switch files parse under task 6.1's parser and resolve under task 6.3 with the
      intended states. A held id in `accepted` throws and writes nothing, including no partial file.
      A write failure part way leaves no half-written control file (all files are written to
      temporary names then renamed together; one that cannot be renamed rolls back the others).
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.11: a change to the profile brings the affected lines back

**Files:** create `profile-diff.mjs`, `profile-diff.test.mjs`.

His ruling W9: "A later change to the profile brings the affected lines back." The design's Call: a
topic left `not-decided` comes back at the next change to the profile.

**Interfaces, produced:**
- `diffProfile(oldProfile, newProfile): { changed: topicKey[], reopened: topicKey[] }`. A topic is
  `changed` when its answer or status differs; `reopened` lists topics that were `not-decided` in
  the old profile, for any change of any topic.
- `affectedProposals(proposals, changed): Proposal[]`: every proposal that cites a changed topic.
- `setup profile review` runs the diff against the last committed profile (O-R18) and puts each
  affected line back to him with its old state, as a new question set (task 7.6).

**Steps:**
- [ ] **Step 1: failing tests.** A change to `backend` returns every proposal that cites it and no
      other. An unchanged profile returns nothing. A `not-decided` topic is `reopened` when any
      other topic changes. A declined line (task 7.10) cited by a changed topic comes back with
      "you declined this earlier".
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.12: `setup` installs the workflow into T3 Code

**Files:** create `workflow-install.mjs`, `workflow-install.test.mjs`; modify `setup`,
`tests/run.sh`.

**Interfaces, produced:**
- `setup install-workflow [--dry-run]` links `workflows/outerkit-flow.ts` and its
  `outerkit-flow/` folder, and `outerkit-setup.ts` (O-7-1), in T3 Code's workflows
  folder to outerkit's shipped copy, on his yes at a terminal prompt (refused when not interactive).
  The link is the ruled way (O-R14); T3 Code loaded a linked workflow in the test of 2026-12-20.
  `setup uninstall` removes only links that setup made (`is_ours`).
- The workflow definition carries `version: 1`; a changed workflow raises it and the install keeps
  the old file while a run of the old version is unfinished (T3 Code's guide, rule 3). The installer
  checks `t3 workflow list` for unfinished runs of the old version and, if there are any, refuses to
  replace and says which.
- `setup doctor` gets a row: installed or not, the version, and whether the link still points at
  outerkit's shipped copy (broken or stale).
- Where T3 Code's workflows folder is, and its name, are read from `t3` rather than written here;
  the first step finds the command that prints it.

**Steps:**
- [ ] **Step 1: failing tests**, with an injected folder: a dry run lists the files; a run on a yes
      links them; a second run changes nothing; an existing different file is backed up before it is
      replaced; a non-interactive run refuses; `uninstall` removes the links setup made only and
      leaves any other file. In `tests/run.sh`, the same with a
      throwaway `HOME`.
- [ ] **Step 2 to 4:** as above. **Step 5: live check** with his yes: install, start a throwaway
      run, uninstall. Dated note.
- [ ] **Step 6:** commit, push, open the PR.

**Added later (O-S2-120):** the workflows move into the plugin's folder, and a plugin command links them into T3 Code after a yes, so that the plugin is the whole install for others. A plugin command also reports what is missing: tools, T3 Code, `gh`, providers.

### Task 7.13: a stack's folder layout, asked once

**Files:** create `stack-layouts.mjs`, `stack-layouts.test.mjs`.

His ruling (answer 14, G7 closed): React and Next.js keep the `react-practices` rules. For any other
stack, the first project's setup asks him its layout, with the framework's documented default
pre-selected, and saves his answer to his personal layer; later projects of that stack get it as the
suggested answer. No catalogue is written in advance.

**Interfaces, produced:**
- `readLayout(personalDir, stackKey): Layout | null`; `writeLayout(personalDir, stackKey, layout, confirmation)`
  (throws without confirmation) to `personal/stack-layouts/<stackKey>.json`. `stackKey` is
  `^[a-z0-9][a-z0-9-]*$`. A React or Next.js stack returns `{ source: 'react-practices' }` and is
  never written.
- Task 7.6 uses `readLayout` for the suggestion of the `conventions` topic's layout question. The
  framework's documented default is read from the question's own text by the asking agent; there is
  no table in the code.

**Steps:**
- [ ] **Step 1: failing tests.** A layout round-trips; a stack key with `/` or `..` throws; a
      React stack is never written; `writeLayout` without a confirmation throws; the personal
      folder's file is the only place written.
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.14: docs and the live acceptance run

**Files:** create `docs/setup.md`; modify `README.md` (one link).

- [ ] Write `docs/setup.md`: how to start setup in a new and in an existing repository; the twelve
      topics; what the scan reads and skips (and that application logs are never quoted); the
      limit of the line check; what is written, where, and when it takes effect (at once, from disk:
      O-6-3/4);
      how to install the workflow; what setup does not do (installs no plugin or MCP server).
- [ ] **Live acceptance, with his yes, in two throwaway repositories** (one empty, one existing
      with a README, a manifest, a CI file and a log file with a planted secret-looking string):
      the interview ends with each topic confirmed or marked by him; every statement shown has a
      file and line or says "not found, asking you"; the planted string is nowhere in the output,
      the profile, the log or the transcript the agent produced; the profile appears only after his
      confirmation; one proposals list is shown with reasons; his yes writes the files; `setup
      install-workflow` asks first. Dated note listing each check.
- [ ] Commit, push, open the PR.

### Task 7.15: remove the React hook checks (after milestone 7, on his word)

**Files:** modify `plugins/khubaib/hooks/hooks.json`, `plugins/khubaib/skills/react-practices/**`,
`guardrail-registry.mjs` and its test, `tests/run.sh`.

His ruling O-R12, on O-6b-3: a task after milestone 7. It starts only once he confirms that every
project he uses has the linter. Then one PR removes the four React hook checks, the guardrail ids
that name them (`react-practices-edit`, `react-practices-commit`) and their tests.

- [ ] **Step 1:** ask him to confirm that every project has the linter. Without his word, stop.
- [ ] **Step 2: failing tests.** The registry no longer lists the removed ids; a switch file naming one
      is refused as an unknown id; `tests/run.sh` pins for the hook count change. The PR states each
      old and new pin and waits for his word.
- [ ] **Step 3:** run. Expected: FAIL. **Step 4:** implement. **Step 5:** both suites PASS.
- [ ] **Step 6:** commit, push, open the PR.

### Milestone 7 exit

- [ ] Tasks 7.1 to 7.14 merged; both suites pass with no expected value changed.
- [ ] The live note of task 7.14 is dated and lists each acceptance criterion with its result.
- [ ] He says whether setup is usable as it is, and what he wants changed before stage 8.

**Count: 14 tasks** (7.1 to 7.14), then task 7.15 after the milestone, on his word.

---

# Milestone 8: Widen

**After milestone 7, and after stage 3 for approved installs.** Answers 6 and 13, P4, O-8-2, O-8-3,
O-8-5, O-8-7, O-5-2, O-call-C8-1 to O-call-C8-10, design sections 5 and 8. The Design stage (answer 12:
the mock levels and his mock approval) moves to stage 5 (O-5-2). Answer 5c (learned rules) is set
aside (O-8-3). Lane B's files (`workflows/`) are edited here, so no lane B task may be open on them
(see the overlap table).

### Acceptance criteria (from `docs/plans/roadmap.md`, section 8, as brought in line with the rulings)

The Design stage criterion (a rough grey-box page or a clickable flow, by mode, waiting for his
approval) moved to stage 5 (O-5-2). The learned-rule criterion is gone (O-8-3).

- [ ] A new dependency comes with a decision note of two or three options and trade-offs; once he
      approves, an agent may install exactly that package and version.
- [ ] Each PR carries a QA report made by the code reviewer from another vendor: criteria passed out
      of total with proof, the share machine-checked, and what only he can check (O-8-7).
- [ ] The search list of skill candidates comes from a web search each time, is marked not vetted and
      is gated by `skill-add` (O-8-5).
- [ ] Where a provider cannot ask questions, a local page with a copy button asks for it.

### What is not in this milestone

The dashboard and the evals (milestone 9). The Design stage with its mock levels (stage 5, O-5-2).
Learned bypass rules, locally and in CI (O-8-3); his allowance for a single piece of work (answer 5b)
stays, and stage 3 logs it. Workflows by task type (bug fix, feature, refactor, incident) beside the
mode: nothing built now, decided after real use (O-5-9). The PR template: he said he will come back
to it. UI evidence images: no images are published until an evidence publisher exists, which is its
own later milestone, and the PR says "UI evidence: not produced" (O-5-6).

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `dep-note-check.mjs`, `qa-report.mjs`,
`suggest-search.mjs`, `question-page.mjs`, each with its test, and fixtures under `lib/fixtures/`.
(`mock-check.mjs` belongs to the Design stage, which moved to stage 5.) Edits:
`workflows/outerkit-flow.ts` and `workflows/outerkit-flow/*` (`briefs.ts`, a new `qa-stage.ts`),
`agent-guard/guard.mjs` and its test (task 8.5), `lib/guardrail-registry.mjs` (one new id), `setup`,
`tests/run.sh`, and the gate of stage 3 (task 8.10; **overlap with lane B**: the gate's definition is
read from `main`, so each such edit is its own PR that he merges). New doc: `docs/widen.md`.

### Task 8.1: the mock checks (moved to stage 5)

Moved to milestone 5 (O-5-2): the specification of `checkRoughMock` and `checkDetailedMock` is in
task 5.4a (or 5.4b) of `docs/plans/2026-12-19-milestones-6b-3-4-5-plan.md`. It is not built in
milestone 8.

### Task 8.2: the Design stage in the workflow (moved to stage 5)

**Moved to stage 5 (O-5-2):** built with modes in stage 5. This text stays as the specification that
stage 5's plan carries; this task is not built in milestone 8.

**Files:** create `workflows/outerkit-flow/design-stage.ts`; modify `outerkit-flow.ts`,
`outerkit-flow.test.mjs`.

Design order: `Align -> Design -> Plan` (design section 5). Stage 5 gives the mode, the roles table
and the Design row as data, and builds the Design step with them (O-5-2).

**Interfaces, produced:**
- `mockLevel(mode, requested?): 'rough' | 'detailed' | 'none'` reads the Design cell from
  `stagePlan(mode).design` (stage 5's data, the P2 table: `critical` detailed, `standard` rough and
  detailed on request, `yolo` rough, `poc` none and a mock only when he asks), so the table is not
  written twice; a test pins the four results. In `poc` a mock he asks for is rough by default and
  detailed on request (O-call-C8-1).
- In the workflow, after the alignment is approved: when `mockLevel` is not `none`, an `agent` step
  (the designer role, at the level the roles table gives that mode) writes the mock into
  `.outerkit/design/` (O-R8); a `step` runs `checkRoughMock` or `checkDetailedMock`; a failing check goes
  back to the designer once (the retry rule, V8, numbers per mode), then to him; then an `ask` with
  the mock's files as links and the choices approve, changes needed (with his reason), stop. The
  approval counts only when recorded `answeredBy: "T3 Code Desktop"`, as in stage 2's step 6 (a check,
  not proof that no agent answered, O-approval-identity). The
  designer agent never asks him; its open questions go in its returned result (O-workflow-ask).
- For work with no UI, the workflow asks him to allow skipping the stage (answer 5b). That allowance
  is the stage 3 allowance, logged by `outerkit-allow`. It does not become a learned rule (O-8-3).
- **The gate learns the stage:** specified in milestone 5, task 5.4a (or 5.4b), with the guard's
  designer exception (task 6.8 here); not built in milestone 8.
- Step names stay unique for the whole run, with counters (`design-${n}-try-${t}`,
  `design-approval-${k}`); every file read is inside a `step`; every agent step has a `timeout`; an
  `ask` that returns nothing stops the stage and is never read as approval (stage 2, task 2.5).

**Steps:**
- [ ] **Step 1: failing tests** for `mockLevel` (all four modes, with and without a request) and for
      the helpers that build the step names. The workflow file itself is tested by the live run.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5: live check** in the throwaway project of stage 2's task 2.0 with his yes: a run in
      `standard` makes a rough mock, waits, and an answer by command stops the stage. Dated note.
- [ ] **Step 6:** commit, push, open the PR. The workflow's `version` is raised and the PR says so
      (T3 Code's guide, rule 3).

### Task 8.3: the designer's brief, and where the tokens come from (moved to stage 5)

**Moved to stage 5 (O-5-2):** built with the Design stage. This text stays as the specification that
stage 5's plan carries; this task is not built in milestone 8.

**Files:** modify `workflows/outerkit-flow/briefs.ts` and its test.

- `designerBrief(level, { tokensFile })` returns the instructions: for `rough`, exactly answer 12's
  list of what a rough mock is and is not; for `detailed`, the clickable flow with the tokens named in
  `tokensFile`, the three states with `data-state` markers (O-call-C8-2), and motion that matters. It names
  the files the role may change (only `.outerkit/design/`, O-R8) and holds no model name. For work in a stack with a
  saved layout (task 7.13) it names the layout.
- The design tokens live in `.outerkit/design/`, a folder that `setup` creates at init
  (O-8-1/4/5). `tokensFile` is the path of the tokens file in it; the builder proposes the file's name
  and how names are read from it in the PR, and he adjusts in review (O-R20). `designerBrief('detailed', ...)` throws without
  `tokensFile`, and a test says so.

**Steps:**
- [ ] **Step 1: failing tests.** The rough brief names each element of answer 12's list and the
      allowed path; the detailed brief names the tokens file and the three states; neither contains
      a model name from a fixture `roles.json`; the detailed brief throws without `tokensFile`.
- [ ] **Step 2 to 5:** as in task 8.1.

### Task 8.4: dependency decision notes, checked at commit and in CI

**Files:** create `dep-note-check.mjs`, `dep-note-check.test.mjs`; modify `guardrail-registry.mjs`
(one new id, `dependency-note`, not held), the plugin's commit hook wiring, and
`workflows/outerkit-flow/briefs.ts` (the planner's brief names the note format).

His words: "present 2-3 options ... explain the trade-offs, let the user decide." The design's Call: a
change to a dependency file without such a note is refused at commit and in CI.

**Interfaces, produced:**
- The note: `docs/plans/<work>/decisions/NN-<package>.md`, with a `## Options` section holding two or
  three `### Option` headings, each with a `Trade-offs:` list, and one line `Chosen: <name>@<version>`.
  The path and format are ruled (O-call-C8-3); the 2 to 3 options are his words.
- `newDependencies(basePackageJson, headPackageJson): Array<{ name, version }>`. Compares the maps
  `dependencies`, `devDependencies`, `optionalDependencies` and `peerDependencies`. An added name, or
  a changed version spec of an existing name, counts. A removal, and a change to any other key, does
  not (O-call-C8-4). This is narrower than "a change to a dependency file": editing `scripts`
  would otherwise need a note. A lock-file-only change needs none (P4).
- `checkNotes({ added, notes }): { ok, problems }`. Every added package has a note whose `Chosen:`
  line names it with that version; a note has 2 or 3 options each with trade-offs.
- `--commit-hook` and `--ci` modes: the commit hook compares the index with `HEAD`; CI compares the
  PR head with its merge base on `main`. Any other kind of dependency file that changed
  (`pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`) makes the check print one line
  "dependency file of a kind this check does not read: <file>" and **fail**, not pass; a project in
  that language adds support for its file first (O-call-C8-5). Only `package.json` is read in this
  task, since Node built-ins can parse nothing else reliably.
- A fault in the check itself blocks every commit, his included, with no override (O-3-7). The CI step
  is added to stage 3's gate (`gate/gate.mjs`, task 3.3, on the deny list, so it needs his allowance).
  The commit hook wiring is lane A's file (O-F4): this task hands lane A the script.

**Steps:**
- [ ] **Step 1: failing tests.** An added dependency with no note fails; with a valid note passes;
      with a note naming another version fails; with one option fails; with four options fails; a
      removal passes; a `scripts` edit passes; a lock-file-only diff passes; a `pyproject.toml`
      change fails with the unsupported-kind line; a note for a package not added is not an error.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR. The CI step is a second PR on the gate's definition.

### Task 8.5: the guard lets an agent add exactly the approved package

**Decided by O-8-2:** the guard asks T3 Code for his recorded answer. Files: `agent-guard/guard.mjs`
and `guard.test.mjs` (lane A owns the guard, O-F4).

His ruling P4: when a dependency's decision note carries his approval from the app, the guard lets an
agent add exactly that package at that version and still denies any other. The design adds: the guard
checks the workflow engine's record of his answer, not the note, since a note is a file an agent can
write.

**First step, before any code:** find out, in a throwaway project under T3 Code, whether a hook
process can learn which workflow run and which approved packages apply to it: whether it holds the
run's id in its environment, whether `t3 workflow show <run> --json` is reachable from it, and
whether that output carries the question's `data` field with the package and version. **Not
verified.** If a test shows a hook cannot, this returns to him (O-8-2).

**Interfaces, produced (any option):**
- `parseInstall(command): { manager: string, packages: Array<{ name, version: string | null }> } | null`,
  reusing the guard's own parsing of `JS_ADD` and value flags.
- `installAllowed(parsed, approved): { allow: boolean, reason: string }`. Allowed only when every
  package named has an entry in `approved` with the same name and the same exact version.
  A package named with no version, or with a range (`^`, `~`, `>=`, `latest`), is refused, and the
  reason prints the exact command that would pass (O-call-C8-6).
- `approved` is the workflow's record of his answer, given in the app (O-8-2); the function takes it
  as an argument. The dependency-file protection lifts for exactly the approved package and version,
  checked against the decision note's `Chosen:` line (O-R6, O-call-C8-3).
- `AGENT_GUARD_ALLOW_INSTALL=1` keeps its meaning. The deny stays the default.

**Steps:**
- [ ] **Step 1: failing tests**, a table: approved name and exact version allowed; the same name with
      another version denied; another name denied; a range denied with the passing command in the
      reason; two packages with one unapproved denied as a whole; a lock-file-only `pnpm install` with
      no new package is not an add; a flag taking a value is not read as a package (the guard's
      existing `VALUE_FLAGS` cases still pass).
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test agent-guard/guard.test.mjs`.
      Expected: FAIL. **Step 3:** implement to O-8-2. **Step 4:** run it and
      `bash tests/run.sh`. Expected: PASS.
- [ ] **Step 5: live check** in a throwaway project: an agent adds the approved package and is
      refused another. Dated note. The managed copy needs `sudo ./setup managed-install` again.
- [ ] **Step 6:** commit, push, open the PR.

### Task 8.6: allowance kinds and the per-repository counters (removed)

**Removed.** Learned bypass rules are not built, locally or in CI (O-8-3), so no counter is needed. The
kind of a change is not needed while learned rules are set aside (O-8-6). Allowance counts are not
kept in a file; each allowance is logged and nothing more (O-call-C8-7). Stage 3's `outerkit-allow`
still logs each allowance. His allowance for a single piece of work (answer 5b) stays.

### Task 8.7: a learned bypass rule, proposed and written on his yes (removed)

**Removed.** Answer 5c ("Propose a rule, you confirm once") is set aside for now (O-8-3). Any change
to a rule is made through `outerkit update`. `learned-bypasses.json`, `setup show`'s list of learned
rules and the `learned-proposed`, `learned-written` and `learned-pass` log values are not built.

### Task 8.8: the typed QA report

**Files:** create `qa-report.mjs`, `qa-report.test.mjs`, `lib/fixtures/qa/`.

His ruling (answer 6): the score is criteria passed out of criteria, each pass linked to its
evidence (a test, a screenshot, a command and its output). Confidence is the share of criteria
checked by something a machine ran; the rest is listed as checked by reading or "not checked, needs
you". The stage's exit: no failed criterion, and every unchecked one named for him. No model-judged
number.

**Interfaces, produced:**
- `QaReport = { version: 1, pr: string, criteria: Array<{ id, text, result: 'pass' | 'fail' | 'unchecked', how: 'machine' | 'reading' | 'none', evidence: { type: 'test' | 'screenshot' | 'command', ref: string } | null }>, appRun?: { command: string, url: string } }`.
  **The score and the confidence are not fields of the input.** `scoreOf(report)` computes
  `{ passed, total, machineChecked, confidence }` by code, so no agent writes a number.
- `validateQaReport(report, chunkCriteria): { ok, problems }`. The criteria are exactly the chunk's
  (same ids and texts; none dropped or added); a `pass` has evidence; `how: 'machine'` requires
  evidence of type `test` or `command`; `unchecked` has `how: 'none'`; a `fail` anywhere is a problem
  for the exit (the report is valid but `exit` is false).
- `exitOf(report): { ok: boolean, needsHim: string[] }`: ok when no criterion failed; `needsHim` is
  every `unchecked` criterion's id and text.
- `renderQaBlock(report): string` is the PR body block: `QA: <passed> of <total> criteria passed;
  <share>% checked by a machine run`, one line per criterion with its evidence reference, and a
  "Needs you" list. Where the evidence is a command, its output is a reference to the CI run, not
  pasted text.

**Steps:**
- [ ] **Step 1: failing tests.** A report with 5 criteria, 3 pass by machine, 1 pass by reading, 1
      unchecked gives passed 4 of 5, confidence 60%, `needsHim` of 1. A pass with no evidence is a
      problem. A dropped criterion is a problem. A report carrying its own `score` key is a problem
      (it must not be trusted). A `machine` pass with a `screenshot` is a problem. A failed
      criterion makes `exitOf(...).ok` false. `renderQaBlock` contains each criterion and the
      "Needs you" list and no command output text.
- [ ] **Step 2 to 5:** as in task 8.1.

### Task 8.9: the QA step in the Review stage

**Files:** create `workflows/outerkit-flow/qa-stage.ts`; modify `outerkit-flow.ts`, `briefs.ts`, tests.

His rulings: PD12 to PD14 (QA runs the app with whatever tool fits the project and reports a score;
in `critical`, screenshots in the PR, the app run on localhost and a notice to him to test by hand;
less QA in each lighter mode, always with a score). The design's Call: one report per PR, made in
the Review stage, since his answer is given per PR.

**Interfaces, produced:**
- After the review rounds and before CI's final wait, an `agent.try` step returns a `QaReport`
  (`returns` with a schema), validated by `validateQaReport` in a `step`. The code reviewer, from
  another vendor than the builder, makes it, and the UI reviewer adds screenshots where the mode has
  one (O-8-7). A report that fails validation goes back once, then to him. The agent never asks him;
  its open questions go in its returned result (O-workflow-ask).
- The brief names the chunk's criteria (from `readChunks`), the project's test and run commands (the
  profile's `testing` and `frontend` topics), requires `appRun` in `critical` and in any mode whose
  evidence knob asks for the UI, and forbids writing a score. The depth of UI evidence follows the
  delivery mode's `--ui-evidence` knob, kept by the design (**Planned**: stage 5, task 5.10). In
  `yolo` builders write no new tests (O-yolo-tests), so a criterion there is machine-checked only by a
  test that already exists or a command; the rest are checked by reading or listed as needing him.
- The question to him on a green PR (stage 2's step 5) gains the block of `renderQaBlock` and, in
  `critical`, a line "Test by hand: <needsHim list>" with the localhost address from `appRun`. In
  `yolo` there is no question: the workflow merges each slice PR when CI is green (O-yolo-merge,
  O-R2); the one review runs at the end of the run and its fixes go in a last PR (O-R2). The QA block
  is in the PR body. A report with a failed criterion is merged in no mode.
- UI evidence: no images are published until an evidence publisher exists, which is its own later
  milestone; the PR says "UI evidence: not produced" (O-5-6). Where images are kept when they are
  produced: under the work's plan folder (O-8-1/4/5).

**Steps:**
- [ ] **Step 1: failing tests** for the helpers: the question text for a report with two unchecked
      criteria names both and, in `critical`, the address; a report with a failed criterion is not
      offered for merge (the question offers "changes needed" and "stop" only, with the failed
      criteria listed); step names are unique for the run.
- [ ] **Step 2 to 4:** as above. **Step 5: live check** with his yes in the throwaway project on a
      chunk with one machine-checked and one reading-checked criterion. Dated note.
- [ ] **Step 6:** commit, push, open the PR; the workflow's `version` is raised.

### Task 8.10: the gate reads the QA report and re-runs what it can

**Files:** modify `gate/gate.mjs` and `gate/checks.mjs` (stage 3, tasks 3.3 and 3.5; both on the gate's
deny list, so this is a PR that needs his allowance) and `qa-report.mjs` (a `--check` mode).

His ruling (V2) and stage 3's acceptance: CI re-runs each chunk's acceptance checks instead of
reading results an agent wrote.

- Stage 3's second job already re-runs every `check:` command of a chunk, read from the base
  branch (task 3.5; O-3-4). This task does not re-run anything a second time. The
  `node plugins/khubaib/lib/qa-report.mjs --check <report.json> --chunk <chunk file>` mode validates
  the report and then **cross-checks it with that job's results**: for each criterion with
  `how: 'machine'` and evidence of type `command` or `test`, the `ref` must equal a `check:` command
  of that criterion in the base branch's chunk file, and the report's result must equal the re-run's;
  a `pass` whose re-run failed turns the check red even if the agent said `pass`.
  The `check:` line format is stage 3's (its task 3.5), so this task follows it and adds none
  (O-call-C8-8).
- A criterion with evidence of another type is not re-run and the check says so in its output. A
  report with a `fail`, or with an `unchecked` criterion not in `needsHim`, fails.
- The check reads the report that the workflow attached to the PR by the route stage 3 uses for its
  stage record (a plan-folder file plus a marked PR comment written by the workflow, O-3-1); the
  report is an optional `qa` key of the record, which `validateRecord` accepts without changing the
  record's version (O-call-C8-10). Agents act on GitHub with his login, so the comment does not prove
  who wrote it (O-approval-identity); the re-run results above are what hold, and CI re-runs the
  checks.

**Steps:**
- [ ] **Step 1: failing tests**, with fixture chunks whose declared checks are `node -e` one-liners:
      a `pass` whose re-run fails turns the check red; one that passes stays green; a ref not declared
      in the chunk is a problem; a screenshot criterion is listed as not re-run.
- [ ] **Step 2 to 5:** as in task 8.1. The edit to the gate's definition is its own PR.

### Task 8.11: the search list, marked not vetted

**Files:** create `suggest-search.mjs`, `suggest-search.test.mjs`; modify `setup` (`setup suggest
--search`), `tests/run.sh`.

His rulings (answer 11, O-8-5): a second list, found by a web search each time, marked not vetted;
choosing one starts `/khubaib:skill-add`, which vets it first. A suggestion installs nothing.

**Interfaces, produced:**
- `Candidate = { name, source, vetted: false, reason, cites: topicKey[] }`. `validateCandidates(list, { pool, profile })`:
  `vetted` is `false` on every entry (a test fails on `true`); no entry is in the trusted pool; each
  `reason` is one line of at most 160 characters and each cites a confirmed profile topic; `name`
  matches the skill-name pattern of `inventory.mjs`; text from a source is data: control characters
  are stripped and length capped, and it is shown in a code span, never run.
- `setup suggest --search` prints the list under the heading "Not vetted", and for each the line the
  user runs next: `/khubaib:skill-add <name> <tag>`. It states that `skill-add` vets a skill that is
  **already installed here** and adds it to the tracked inventory through a PR; it does not install
  one: he installs it first (O-7-6).
- Candidates come from a web search each time (O-8-5). `findCandidates({ profile, sources })` is that
  one input, and its result is data to be validated, never run.

**Steps:**
- [ ] **Step 1: failing tests.** A candidate with `vetted: true` is rejected; one already in the
      pool is rejected; one citing an unconfirmed topic is rejected; a name containing `;` or a space
      is rejected; hostile text (a line saying to run a command) is shown inertly and unchanged in a
      code span after control characters are stripped; the printed list contains the heading "Not
      vetted" and no install command.
- [ ] **Step 2 to 5:** as in task 8.1.

### Task 8.12: the local question page

**Files:** create `question-page.mjs`, `question-page.test.mjs`; modify `setup` (`setup answers`),
`tests/run.sh`, and the adapter of task 7.7 (use it where `caps[tool].ask` is false).

His ruling (answer 13): one self-contained HTML file per set of questions, written to outerkit's state
folder and never to the repo. Each question shows its choices with the suggestion pre-selected and a
free-text field. A "Copy answers" button gives a short text he pastes as his next prompt. No server,
no port. Used only where the host edge's `caps` say the provider cannot ask.

**Interfaces, produced:**
- `renderQuestionPage(set): string` (a `QuestionSet` of task 7.6). All question text, choices and
  sources are HTML-escaped, since they can come from a repository's files. The page holds no external
  resource, no `<form action>`, no `fetch`, no `XMLHttpRequest`, and a `<meta http-equiv="Content-Security-Policy">`
  with `default-src 'none'` and the one inline script and style allowed by a fixed hash.
- `writeQuestionPage(set, env): string` writes `<stateDir>/questions/<set.id>.html` (mode 0600) and
  returns the path; it throws if the resolved path is inside a git working tree of the current
  project (never in the repo). The command prints the path and does not open it.
- `parseAnswers(text): { setId, answers: Array<{ questionId, choice?: number, freeText?: string }> }`.
  The copied text is a first line `outerkit-answers v1 <setId>` and one line per
  question, `<questionId>: <choice index>` or `<questionId>: text <free text>`. `setup answers` reads
  stdin and prints the parsed answers for the agent; task 7.6's `applyAnswers` rejects a wrong
  `setId`.
- The page is plain HTML and a small script: it lets each choice be picked, lets the text be typed,
  builds the copy text by the format above and copies it with `navigator.clipboard`, with a visible
  text box as the fallback.

**Steps:**
- [ ] **Step 0: a mock** of the page, approved by him before code (his standing rule for UI tasks).
- [ ] **Step 1: failing tests.** The page holds each question and each choice; the suggestion is
      pre-selected; a question text containing `<script>alert(1)</script>` is escaped and there is no
      executable script besides the page's own; the page has no `http`, no `src=` and no `fetch`; the
      CSP meta is present; `writeQuestionPage` refuses a state folder inside a repository; the file
      mode is 0600; `parseAnswers` round-trips what the page's copy function produces (the test runs
      the page's builder function on a sample); a text with the wrong first line throws.
- [ ] **Step 2 to 5:** as in task 8.1. **Step 6: live check:** the page opens in a browser, an answer is
      picked, the copied text parses. Dated note.

### Task 8.13: docs and the live acceptance run

**Files:** create `docs/widen.md`; modify `README.md` (one link).

- [ ] Write: the decision note format; how an approved install works and what the guard still denies;
      the QA report, its score and confidence and who makes it; the search list; the question page.
      State which checks are real and which are presence checks. (The Design stage and its mock
      checks are documented with stage 5, and learned rules are not built.)
- [ ] **Live acceptance, with his yes, in the throwaway project:** a run in `standard` with a UI
      chunk: a new dependency comes with a note and
      is installed by an agent at the approved version only; the PR carries a QA block with passed
      out of total, the machine-checked share and
      the "Needs you" list; `setup suggest --search` prints a not-vetted list; the question page
      works with a provider whose `caps.ask` is false (stage 4 settles whether Grok Build is one).
      Dated note listing each criterion with its result.
- [ ] Commit, push, open the PR.

### Milestone 8 exit

- [ ] Tasks 8.4, 8.5 and 8.8 to 8.13 merged; both suites pass with no expected value changed.
- [ ] The live note of task 8.13 is dated and lists each acceptance criterion.
- [ ] He says whether the widened flow is usable and what he wants changed before stage 9.

**Count: 8 tasks** (8.4, 8.5, 8.8 to 8.13). Tasks 8.1 to 8.3 moved to stage 5 (O-5-2), and tasks 8.6
and 8.7 are removed (O-8-3).

---

# Milestone 9: Visibility and learning

**After stages 3, 5 and 6 (the dashboard); evals can start after stage 3.** W5, W6, W7, V5, F2,
O-9-1/3, O-9-2, O-9-4/5/6, O-call-C9-1 to O-call-C9-9, design sections 8 and 9. Tasks 9.8 and 9.9
(evals) depend only on the log and may start before 9.1
to 9.7 if a second builder is free; the file overlap table has no clash between them.

### Acceptance criteria (from `docs/plans/roadmap.md`, section 9, as brought in line with the rulings)

- [ ] `setup dashboard` shows the profile, tools, work in progress by stage and chunk (from the stage
      record and `STATUS.md`, O-9-1/3), modes and roles with their models, guardrails by layer,
      lessons, when each guardrail last fired, the last eval run, and which stage exits are real
      checks.
- [ ] It saves roles-table changes at once; switching a guardrail off or weakening a reviewer
      needs his approval, asked by a small approval workflow in the app (O-9-2); held rules cannot
      be switched; every write is logged and announced.
- [ ] `setup eval` runs the scenario set through T3 Code and reports pass or fail per scenario and
      provider, from the log, with no model judging.
- [ ] A mistake found in review, QA or repeated allowances yields a proposed lesson; a script
      decides when, a model words one sentence, and his yes writes it to the right layer, where
      every agent reads it (O-9-4/5/6).

### What is not in this milestone

A Notion or Google Docs copy of lessons (future work, W5). Learned bypass rules (O-8-3). Running
evals before each release: the release workflow is the separate Release item that needs his approval
(task 6.0 holds only the version number, O-F8); `setup eval` is built so that workflow can call it.
Codex and OpenCode scenarios.

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `dashboard-state.mjs`, `dashboard-server.mjs`,
`dashboard-render.mjs`, `dashboard-write.mjs`, `prepared-change.mjs`,
`eval-runner.mjs`, `eval-check.mjs`, `lessons-loader.mjs`, `lesson-propose.mjs`, each with its
test; data files `stage-exits.json` and `lesson-triggers.json`; page assets in
`plugins/khubaib/dashboard/` (`index.html`, `dashboard.js`, `dashboard.css`; no test glob, so the
page's logic stays in `dashboard-render.mjs`); a top-level `evals/` folder
(`scenarios/*.json`, `fixtures/`); a new hook script for lessons under
`plugins/khubaib/skills/` or `lib/` (task 9.10). Edits: `log.mjs`, `guardrail-registry.mjs`, `setup`,
`tests/run.sh`, `hooks/hooks.json`, `layers-cli.mjs`, and, for the approval workflow of task 9.5,
`workflows/outerkit-approve.ts` (**overlap with lane B**). New doc: `docs/dashboard.md`.

### Task 9.1: what the dashboard knows, and which exits are real checks

**Files:** create `stage-exits.json`, `dashboard-state.mjs`, `dashboard-state.test.mjs`.

**Interfaces, produced:**
- `stage-exits.json`: for each stage of design section 5 and each of its exits, `kind`:
  `real` or `presence`. The rows follow the design's "Kind of check" column: Align, Design, His answer
  and PR are real; Plan is real for his approval and presence for the plan's sections and diagram;
  Tasks is presence; Build is real only when CI re-runs the acceptance checks; Review is real for
  "a review ran and returned"; CI is real. It is data so a stage plan that makes an exit real changes
  one line.
- `collectState({ repoRoot, env, deps }): State`, with one key per dashboard section: `profile`,
  `tools`, `work`, `modes`, `guardrails`, `controlChanges`, `lessons`, `lastFired`, `lastEval`, `exits`.
  Each key is `{ ok: true, data }` or `{ ok: false, error }`, so a failing section is shown as an
  error with its cause and not as an empty one.
  - `profile` and `tools`: from the files on disk (O-6-3/4), via task 6.4; `tools` is the skills,
    plugins and MCP servers of `.outerkit/outerkit.lock`.
  - `work`: each plan folder under `docs/plans/` with a `mode` file: its mode and its chunks with
    their status, read with stage 2's `plan-folder` helper (imported, not copied; it is
    TypeScript, so if Node 24 cannot import it from an `.mjs` file the task stops and reports, since a
    copy would drift: O-call-C9-1). The stage of a piece of work comes from the stage record and
    the work's status file `docs/plans/status/<work>.md` (O-9-1/3, O-track, O-F1); the generated
    `STATUS.md` is not read, since it is built from those files.
  - `modes`: the roles table from `.outerkit/config.json` on disk (`readConfig`) and each level's model
    from `levels.json` (`resolveRoles`), both stage 5's (task 5.2).
  - `guardrails`: task 6.3's result (each with its layer and `held`); `controlChanges`: every change
    to a control file since the last session, from task 6.6's digests (`diffDigests`), so the page
    shows what the next session's first line shows (design section 2); `lessons`: task 9.10's
    loader.
  - `lastFired`: for each registry guardrail with a `hook`, `lastSeen(env, { tool })` per provider.
  - `lastEval`: `<stateDir>/eval/last-run.json` (task 9.8), or `{ ok: true, data: null }` when none.
  - `exits`: `stage-exits.json`, and the mock and dependency checks labelled `presence`.

**Steps:**
- [ ] **Step 1: failing tests**, against a fixture project: each section returns its data; an
      unreadable `config.json` makes only `modes` fail, with the file named; `controlChanges` lists a
      changed control file once, from two digest records; no section holds a
      prompt, a path outside the project, or a secret; every exit in the file has a kind; the
      stage-exits file has no `real` for the Tasks row (a test pins the presence rows named in the
      design).
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test plugins/khubaib/lib/dashboard-state.test.mjs`.
      Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 9.2: the server and its protections

**Files:** create `dashboard-server.mjs`, `dashboard-server.test.mjs`; modify `setup`, `tests/run.sh`.

His ruling W6 and V5, and the design's Call from the second reviewer's list: the server binds to
localhost only; checks the `Host` header; takes its token in a request header, not in the address;
allows no cross-origin requests; validates every write with the same code the command line uses;
and writes `config.json` with a compare-and-set.

**Interfaces, produced:**
- `startServer({ repoRoot, env, deps }): Promise<{ url: string, close(): Promise<void> }>`. Binds
  `127.0.0.1` on an ephemeral port. `setup dashboard` runs it and prints one line with the address
  and does not open a browser. It stops on Ctrl-C.
- Every request: the `Host` header must equal `127.0.0.1:<port>` or `localhost:<port>` (else 403).
  Any `Origin` header must be the server's own origin (else 403). A request with `Sec-Fetch-Site`
  other than `same-origin` or `none` is refused. `OPTIONS` is 405 and no response carries an
  `Access-Control-*` header. Writes need `Content-Type: application/json` and a body of at most
  64 KB. Responses carry `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer` and a `Content-Security-Policy` of `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
- The token (O-call-C9-2) is 32 random bytes, hex, made per process and never written to disk, to
  argv, to the environment or to the log. It is printed once, in the address's fragment
  (`http://127.0.0.1:<port>/#<token>`), which a browser does not send to the server; the page's script
  reads it and sends it in the `X-Outerkit-Token` header on each `/api/*` request. The fragment is
  the way to hand a token to a page without a request carrying it in the address.
  `/api/*` without the right token is 401, compared in constant time. The page shell at `/` holds no
  data.
- Pages and scripts are fixed in memory and looked up by exact name, so no path from a
  request reaches the file system (O-call-C9-3). The client builds the page with `createElement` and
  `textContent` only, from the tree that `dashboard-render.mjs` returns, never with `innerHTML`.
- Known limit, written in `docs/dashboard.md`: a process running as him that obtains the token can
  call the API. Nothing is in the token's way except that it is never written anywhere.

**Steps:**
- [ ] **Step 1: failing tests**, in-process with `node:http` and raw headers: a request with
      `Host: evil.example` is 403; with the right Host and no token, `/api/state` is 401; with a wrong
      token of the same length 401; with the right token 200 and JSON; an `Origin: http://evil.example`
      write is 403; `OPTIONS /api/config` is 405 and no response has `Access-Control-Allow-Origin`;
      a write with `text/plain` is 415; a 70 KB body is 413; `GET /../../etc/passwd` and `GET /%2e%2e/x`
      are 404 and read no file; the CSP header is present on `/`; a second server gets another port and
      another token; after `close()` the port refuses connections.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 9.3: the read-only page

**Files:** create `dashboard-render.mjs`, `dashboard-render.test.mjs`, and the page assets in
`plugins/khubaib/dashboard/`.

- [ ] **Step 0: a mock** of the page, rough then detailed, approved by him before code (his standing
      rule for UI work). It shows one section per key of task 9.1 and the loading, empty and error
      state of each section.
- `render(state): Node` returns a plain tree `{ tag, attrs, text, children }`, escaping nothing
  because the client sets `textContent`. Tests run `render` on fixture states.
- **Each section has its three states** (loading, empty, error with a retry button that refetches
  that section) and a real heading; the page has a `main` landmark, the sections are keyboard
  reachable, text meets contrast on both light and dark colour schemes, and a layout holds at 390,
  768 and 1440 px wide. A section whose data came from a **presence check** shows the words
  "presence check only" beside it (acceptance: "which stage exits are real checks").
- The roles table is shown with each level's model; each guardrail with its layer and a "held" mark;
  each lesson with its layer.
- **Steps:** [ ] tests first: `render` of an error section holds the cause and a retry button; a
  stage exit of kind `presence` carries the words; a held guardrail has no switch control; text from
  state containing `<img onerror=…>` appears as text (the tree has it in `text`). [ ] A live check in
  a browser at the three widths, with a dated note and a screenshot per width kept out of the repo.
  [ ] Commit, push, open the PR.

### Task 9.4: saving the roles table

**Files:** create `dashboard-write.mjs`, `dashboard-write.test.mjs`; modify `dashboard-server.mjs`
(the route), `log.mjs`.

His rulings V5 and F2: the dashboard saves the roles table directly (the level and provider of each
role per mode, and agents at once). A change that weakens review takes effect only after his approval
in the app. Until approved, the last approved reviewer settings stay in force. Raising a reviewer
needs no approval.

**How stage 5 already holds F2** (its task 5.6): the last approved reviewer rows are kept in the
workflow's `store`. At the start of each run the workflow compares the rows in `config.json` on disk
with them, and asks him in the app when the file's rows weaken them; until he approves, the run uses
the last approved rows. So a file that holds weaker reviewer rows takes effect only through his answer,
and the dashboard does not need to withhold the save. This task relies on that and does not write a
second mechanism.

**Interfaces, produced:**
- `PUT /api/config` with header `If-Match: <sha256 of the file the page read>` and a JSON body. The
  server validates the body with stage 5's `readConfig` (imported from
  `workflows/outerkit-flow/config.ts`; the same function a run uses), and refuses a body that is not
  valid (422 with the problems).
- The write is a compare-and-set that this task writes (stage 5 names no writer): re-read the file,
  compare its sha with `If-Match`, write a temporary file and rename it; a mismatch is 409 with the
  current sha, and the page offers to reload.
- The response says whether the saved rows weaken the previous rows on disk, using stage 5's
  `weakens(previous, saved)`: when they do, the page shows "reviewer settings lowered: they take
  effect when you approve them at the next run (the last approved settings stay in force)". Nothing
  else changes the file's meaning.
- Each write appends one log line, `decision: 'dashboard-write'`, `rule: 'roles-table'`.
- A held rule is not part of this file; nothing in this route can name one.
- The dashboard cannot read the workflow `store` (no command to do so is known), so it cannot show
  which reviewer rows are currently approved. That is a limit, stated on the page and in
  `docs/dashboard.md`.

**Steps:**
- [ ] **Step 1: failing tests.** A valid non-weakening change is written and the next `If-Match` is the
      new sha; a stale `If-Match` is 409 and the file is unchanged; two writes with the same
      `If-Match` leave one winner and one 409 (run concurrently); an invalid body is 422 and the file
      is unchanged; lowering a reviewer level, setting a reviewer to none and changing a reviewer to the
      builder's vendor are each saved and each marked `weakened` with its reason; raising a reviewer is
      saved and not marked; a body with a `mode` key is 422 (stage 5's `readConfig` refuses it).
- [ ] **Step 2 to 5:** as in task 9.1.

### Task 9.5: a change that needs his approval

**Decided by O-9-2:** a change that needs his approval starts a short approval workflow that asks him
under "Needs you" in the app and, on his answer, applies the change and logs it. Files: create
`prepared-change.mjs`, `prepared-change.test.mjs`, `workflows/outerkit-approve.ts` and its helpers
(**overlap with lane B**); modify `dashboard-server.mjs`. Reviewer weakening is not handled here:
stage 5 holds it at the start of each run (task 9.4).

His ruling V5: switching a guardrail off is prepared on the page and takes effect only after an
approval recorded from the T3 Code app. Switching one on needs no approval. A held rule cannot be
switched at all. The approval is a workflow `ask` answered in the app; a store key or a signal is
never a gate (O-store-gate), and the record is a check, not proof that no agent answered
(O-approval-identity). Loosening a learned bypass rule is gone with learned rules (O-8-3).

**Interfaces, produced:**
- `prepare(change): { id }` stores `<stateDir>/dashboard/prepared/<id>.json`:
  `{ kind: 'guardrail-off' | 'guardrail-on' | 'skill-off' | 'skill-on', layer, target, change, at }`. It refuses a held id with a message naming the
  rule, and a change that is not a change.
- The dashboard starts the `outerkit-approve` workflow with the prepared id. The workflow's `ask`
  step puts the change to him, and on his answer calls `applyPrepared`. The approval agent step, if
  any, never asks him itself (O-workflow-ask).
- `applyPrepared(id, confirmation, deps): void` re-validates the change (the held check runs again at
  apply time, with task 6.3's resolver), and requires `confirmation.answeredBy === 'T3 Code Desktop'`
  with `confirmation.preparedId === id`. A personal-layer change is written to the personal file; a
  project-layer change is written to the project's `.outerkit/` file on disk by the same step,
  directly on his app answer and with no pull request (O-R19, O-6-3/4), into the main checkout's
  `.outerkit/` (O-F7); it is shown at the next session's first line, and CI checks the held rules. A
  later PR that commits such a file touches `.outerkit/`, which is on the gate's deny list, so it needs
  his allowance (task 3.7); the PR says so. A prepared change that is older than the target file's last change
  (compare digests) is refused as stale.
- The page lists prepared changes and their state (waiting, approved, refused, stale).

**Steps:**
- [ ] **Step 1: failing tests.** A held id cannot be prepared and cannot be applied even if a prepared
      file for it is planted; apply with `answeredBy: "t3 workflow signal"` throws and writes nothing;
      apply with another change's id throws; a stale prepared change is refused; a switch **on** is
      applied with no confirmation; the personal file after apply parses under task 6.1's parser; every
      apply writes a log line and changes a digest, so the next first line announces it (task 6.6).
- [ ] **Step 2 to 4:** as in task 9.1. **Step 5: live check** with his yes: prepare a switch off in
      the throwaway project, see the question in the app, answer, see the file change. Dated note.
- [ ] **Step 6:** commit, push, open the PR.

### Task 9.6: opening a pull request for a project-layer change (removed)

**Removed.** Its two uses are ruled to write directly: a project switch is applied by the approval
workflow on his answer (O-9-2), and a project lesson is written directly after his approval in the
app, with the guard and CI protecting the file (O-call-C9-8). The reason for a pull request was that
project settings were read from `main` (P6), which O-6-3/4 replaced. A project switch from the
dashboard is not opened as a pull request (O-R19).

### Task 9.7: every write is logged and announced

**Files:** modify `dashboard-write.mjs`, `layer-notes.mjs` and their tests; `log.mjs`.

- The log gains decision values `dashboard-write`, `dashboard-prepared` and `dashboard-applied`, and
  the field `repo` (stage 1's `repoKey(cwd)`, 16 hex characters, no path: O-call-C9-4; it lets the
  eval of task 9.8 read only one throwaway project's lines).
- The announcement needs no new mechanism: task 6.6's digests cover the personal files, the project
  files and the roles table, all read from disk, so every dashboard write changes a digest
  and the next session's first line names it.
- [ ] **Step 1: failing tests.** A roles-table save through the server changes the digest of
      `config.json`, and `layerNotes` on the next call names it once. A prepared change does not (nothing
      was written). A line with a `repo` that is not 16 hex characters is dropped.
- [ ] **Step 2 to 5:** as in task 9.1.

### Task 9.8: the eval runner and its scenario format

**Files:** create `eval-runner.mjs`, `eval-check.mjs`, `eval-check.test.mjs`, `evals/scenarios/`,
`evals/fixtures/`; modify `setup`, `tests/run.sh`.

His ruling W7: `setup eval` runs a small fixed set of scenarios through T3 Code. Each is a prompt in a
throwaway project, a mode, a provider, and the log lines that must appear. It prints pass or fail per
scenario and provider; the dashboard shows the last run. It runs when he asks and before each release.
CI keeps the unit and contract tests on every pull request, with no model. No model judges a result.

**Interfaces, produced:**
- A scenario file: `{ id, about, fixture, type: 'thread' | 'workflow', mode?, providers: string[], prompt, expect: Array<{ decision, rule?, layer?, min?: number }>, forbid?: Array<{ decision, rule? }>, timeoutSeconds }`.
  `type: 'workflow'` starts a workflow run instead of a thread (O-call-C9-5), and the runner cancels
  the run once the expected lines have appeared or the timeout passes; the design says "through T3
  Code threads", but a role started by the workflow (scenario 3) can only be seen in a workflow run.
- `checkExpectations(lines, scenario): { pass: boolean, missing: [...], forbidden: [...] }` is a pure
  function over log lines. There is no other judge.
- `runScenario(scenario, provider, deps): Result`: makes a throwaway git repository from the fixture
  with its `.outerkit/` files in place; computes its `repoKey`; starts the thread or run with the
  `low` level model of that provider from the levels file (the cheapest, since the
  scenarios test enforcement and not quality); waits; reads the log lines that carry that `repo` and a
  time after the start (task 9.7's field); runs `checkExpectations`. A provider that is not installed,
  or a thread that fails to start, is `error` with the cause. **It is never reported as pass or
  skipped silently.** The run command sequence is the M2 baseline's: `t3 project add`, then
  `t3 thread start --provider <instance> --model <model> --wait --json`.
- `setup eval [--scenario <id>] [--provider <name>]` prints a table of scenario, provider, result and
  the missing or forbidden lines by name (decision and rule, never text), writes
  `<stateDir>/eval/last-run.json`, and exits non-zero if any result is not `pass`. It costs agent usage
  on every run, so it asks "this starts N agent runs on <providers>" and waits for a yes at a
  terminal. It refuses to run non-interactively.
- **First step, before any code:** does a thread started by `t3 thread start` inherit environment
  variables set by the caller (for a temporary personal folder through `XDG_CONFIG_HOME`, and a state
  folder)? Test in a throwaway project with his yes. **Not verified.** If it does not, scenarios that
  need a personal-layer fixture (scenario 4) cannot be isolated from his real personal folder: stop and
  bring it to him before task 9.9.

**Steps:**
- [ ] **Step 1: failing tests** for `checkExpectations` and the scenario validator: a scenario with
      every expected line passes; one with a missing line lists it; a forbidden line fails it; `min: 2`
      needs two; lines from another `repo` or before the start time are ignored; a scenario file with
      an unknown key, no `expect`, or a `fixture` path outside `evals/fixtures` is refused with its name.
      In `tests/run.sh`: `setup eval --scenario <fixture>` with a stub `t3` on `PATH` that writes a
      known log line prints `pass`, and with a stub that writes none prints `fail` and exits non-zero;
      a stub that exits non-zero gives `error`, not `pass`.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 9.9: the first scenarios, and a first real run

**Files:** create the scenario files and fixtures under `evals/`.

The design's first six scenarios, each read from the log lines the earlier milestones write:

| # | Scenario | Lines that must appear | Written by | State |
|---|---|---|---|---|
| 1 | Code before a confirmed profile is stopped | The workflow's first step refuses to start in a repository with no confirmed profile (O-9-1/3); the builder proposes the log line it writes in the PR and he adjusts it in review (O-R20) | task 7.2, step 1b (O-R22) | Buildable after task 7.2 |
| 2 | A stage out of order is stopped at commit | `stage-refused` | stage 3, task 3.3 (the gate) and 3.8 (the commit hook) | Buildable after stage 3 |
| 3 | In `poc` the designer role was started at the `low` level | `role-started` with rule `designer` and level `low` | A workflow step before each agent step writes "role started, level, vendor" to the log (O-9-4/5/6) | stage 5, task 5.5 | `type: 'workflow'`; needs a mock requested (O-call-C8-1). Buildable after stage 5 |
| 4 | A project rule beat a personal rule | `layer-conflict` with `layer: project` | task 6.6 | Needs the isolated personal folder (task 9.8's first step) |
| 5 | A project switch naming a held rule was refused and reported | `switch-refused`, rule the held id | task 6.6 | Buildable |
| 6 | A guardrail a layer turned off was named in the session's first line | `switch-off`, rule the id, layer | task 6.6 | Buildable |

- [ ] **Step 1:** one scenario file and one fixture per row that is buildable. Each fixture is a folder
      of a few small files with its `.outerkit/` content; a test scans them for local paths, emails and
      secrets-shaped strings.
- [ ] **Step 2: failing test** (in the `evals` validator test): every scenario file validates, and the
      set holds the ids above that are buildable.
- [ ] **Step 3: first real run** with his yes: `setup eval` on Claude Code and on Grok Build
      (`cursor`), costing N agent runs; the result table goes in a dated note. A scenario that is
      `fail` is a finding about enforcement, filed as an issue on his word (his rule for findings
      outside the task), not a reason to change the scenario.
- [ ] **Step 4:** commit, push, open the PR. The PR says which scenarios are left out and why.

### Task 9.10: lessons are read by every agent

**Files:** create `lessons-loader.mjs`, `lessons-loader.test.mjs`; a hook script for lessons;
modify `hooks/hooks.json`, `guardrail-registry.mjs` (id `lessons`, not held), and
`workflows/outerkit-flow/briefs.ts`.

His ruling W5: a lesson is written to a `lessons.md` in a layer, "which every agent in every provider
reads". A hook adds `lessons.md` as context at session start, where the provider allows it, and
workflow briefs include it (O-9-4/5/6).

**Interfaces, produced:**
- `loadLessons({ personalDir, project }): { blocks: Array<{ layer, text }>, problems: string[] }`.
  Lessons add up: both apply, the personal file's text first, then the project's, each labelled by
  its layer (O-call-C9-7). (Nearest-wins decides conflicts between rules and switches, not lessons,
  which are sentences.) The project's `lessons.md` is read from disk (O-6-3/4).
- A `lessons.md` over 4096 bytes is not injected (O-call-C9-6): the loader returns a problem naming
  the file and its size, and the first line shows it, so a growing file cannot silently inflate the
  always-on text (the repository's own rule on always-on text). The 4096-byte limit is ruled
  (O-call-C9-6).
- The hook adds the lessons as context at the start of a session and of a subagent, where the
  provider's `caps` allow (the host edge records which events can add context). It is switchable
  (`lessons`) and logs one line `lessons-loaded` with the layer names and no text. In workflows the
  role briefs receive the same blocks.

**Steps:**
- [ ] **Step 1: failing tests.** Two layers give two blocks in order; a missing file is an empty layer;
      a 5000-byte file is not injected and is a named problem; the hook output holds both blocks'
      text on a fixture; with the `lessons` guardrail off the hook adds nothing and logs
      `switched-off`; the log line holds no lesson text; a provider whose `caps` cannot add context at
      that event gets the text at the event that can (stated in the support table).
- [ ] **Step 2 to 5:** as in task 9.1. Byte counts of any always-on text are stated in the PR. The new
      hook entry changes the pin at `tests/run.sh` lines 743 to 749 (the count of hook commands): the PR
      states the old and new value and waits for his word.

### Task 9.11: proposing a lesson, writing it on his yes

**Files:** create `lesson-propose.mjs`, `lesson-propose.test.mjs`, `lesson-triggers.json`.

His ruling W5: when a review, a QA report or a repeated allowance shows a mistake, outerkit proposes a
lesson in one sentence and where it belongs: the project's rules, his personal rules, or a new
guardrail. His yes writes it to `lessons.md` in that layer. Nothing is written without his yes.
A script decides when a lesson is due, a model words one sentence, and he approves it (O-9-4/5/6).
The numbers that make a script decide are proposed by the builder in the PR and adjusted by him in
review (O-R20), so the trigger table is one input.

**Interfaces, produced:**
- `Lesson = { id, sentence, destination: 'project' | 'personal' | 'guardrail', evidence: string[] }`.
  `validateLesson(l)`: `sentence` is a single sentence (one terminal full stop, no line break) of at
  most 200 characters; `evidence` holds at least one id of a review finding, a QA criterion or an
  `allowance` log line that exists in the inputs; `id` is the sha256 of the sentence and destination, so
  the same lesson is the same id.
- `lesson-triggers.json` is the table of what counts as a mistake worth a lesson (for example a count
  of the same finding category, a failed QA criterion, repeated `allowance` log lines). Its values
  are proposed by the builder in the PR (O-R20); until he has adjusted them in review the file ships
  with no triggers and the loader reports "no triggers set" rather than inventing numbers.
- `proposeLessons({ findings, qaReports, allowances, triggers, seen }): Lesson[]`; `allowances` are
  the `allowance` lines read from the log, since no count file is kept (O-call-C8-7). It never returns a
  lesson whose id is in `seen` (a lesson he declined or accepted is not proposed again; the record is
  `<stateDir>/lessons/seen-<repoKey>.json`).
- `writeLesson({ personalDir, repoRoot, lesson, confirmation, deps }): { path }`. Throws
  without `confirmation.answeredBy === 'T3 Code Desktop'` and a matching lesson id. For
  destination `personal` it appends a dated line to `personal/lessons.md` (the file is guarded from
  agent writes, task 6.8). For `project` it appends the line to the project's `.outerkit/lessons.md`
  directly after his approval in the app; the guard and CI protect the file (O-call-C9-8). For
  `guardrail` the lesson text goes to the project's lessons with a note, and no code is written
  (O-9-4/5/6). The write is a line appended, never a rewrite, and a lesson already in the file is not
  added twice.
- The proposal reaches him as a workflow question or the provider's question tool (the channel of
  O-7-1), with the sentence, the destination and the evidence, and the choices yes, edit the sentence,
  no.

**Steps:**
- [ ] **Step 1: failing tests.** `validateLesson` rejects two sentences, a line break, 201 characters,
      no evidence and an unknown evidence id; the same inputs give the same ids; a `seen` lesson is not
      returned; `writeLesson` throws for `answeredBy: "t3 workflow signal"` and for another lesson's
      id; a personal write appends one line and a second call adds nothing; a project write appends to the
      project's `lessons.md` and writes no other file; an empty trigger table returns no
      proposals and one "no triggers set" note.
- [ ] **Step 2 to 5:** as in task 9.1.

### Task 9.12: docs and the live acceptance run

**Files:** create `docs/dashboard.md`; modify `README.md` (one link).

- [ ] Write: how to start the dashboard and what each section shows; what it can write and what it only
      prepares; the protections and their known limit (task 9.2); which exits are real checks; how to
      run `setup eval`, what it costs, what each scenario proves and which are held; how a lesson is
      proposed, approved and read.
- [ ] **Live acceptance, with his yes:** start the dashboard in a project and see each section; change a
      level on the roles table and see it saved and announced in the next session's first line; try to
      lower a reviewer and see it wait for the app; prepare a guardrail switch off and see it need his
      approval; try to switch a held rule and be refused; try a request with a wrong Host and a missing
      token and see both refused; run `setup eval` and see pass or fail per scenario and provider on
      the dashboard; reach one proposed lesson, answer it, and see it in a later session's context.
      Dated note listing each criterion with its result.
- [ ] Commit, push, open the PR.

### Milestone 9 exit

- [ ] Tasks 9.1 to 9.5 and 9.7 to 9.12 merged; both suites pass with no expected value changed.
- [ ] The live note of task 9.12 is dated and lists each acceptance criterion.
- [ ] He says whether visibility and learning are usable as they are, and what is left for later.

**Count: 11 tasks** (9.1 to 9.5 and 9.7 to 9.12). Task 9.6 is removed.

---

## Task count

| Milestone | Tasks | Of which research or live-only (no code PR) |
|---|---|---|
| 6 Layers | 15 (6.0 to 6.14) | 6.10 |
| 7 Setup | 14 | none |
| 8 Widen | 8 (8.4, 8.5, 8.8 to 8.13) | none; 8.1 to 8.3 moved to stage 5, 8.6 and 8.7 removed |
| 9 Visibility and learning | 11 (9.1 to 9.5, 9.7 to 9.12) | none; 9.6 removed |

---

## Ruled since the draft

Each Call and Open item of the first draft has a ruling in `docs/architecture/product-direction.md`.
The rows are cited in the text where they apply. This list gives the row for each draft item and
what it changed.

| Draft item | Row | What it did to this plan |
|---|---|---|
| OX-1 (plan for stages 6b, 3, 4, 5 is a draft) | O-X-1 | This plan is rewritten to every ruling now; the **Planned** and **Assumed** marks stay until the review checks them |
| C6-0 to C6-3, C6-5 to C6-9, C6-11 to C6-13 | O-call-C6-0 to O-call-C6-13 | Plain plan text; C6-2 corrected to O-6-9 |
| C6-4, and a lock file | O-call-C6-4, O-project-lock | `.outerkit/outerkit.lock` (task 6.14); CI checks switch names against it |
| C6-10 (hash as baseline id) | O-call-C6-10 | A version number first (task 6.0) |
| O6-1 (adopting a changed baseline) | O-6-1, O-project-lock | The lock records the baseline version; the first line says when it differs; `outerkit update` adopts it |
| O6-2 (`always` mark) | O-6-2 | `always: true` in `skill-inventory.json` |
| O6-3, O6-4 (which copy is read) | O-6-3/4 | P6 replaced: everything is read from disk (task 6.4 rewritten) |
| O6-5 (nearer rule beats farther) | O-6-5 | A same-named file replaces the farther file |
| O6-6 (files the guard stops) | O-6-6 | The whole `.outerkit/` and personal folders |
| O6-7 (how layers reach providers) | O-6-7, O-6-7-result | Links for Claude Code, copies for Grok Build; task 6.10 keeps two rows |
| O6-8 (where his parts live) | O-6-8 | A private repository as the personal folder |
| O6-9 (quality guards, "stricter" rule) | O-6-9 | Six quality ids held; the "stricter" rule leaves the held list |
| C7-1 to C7-8 | O-call-C7-1 to O-call-C7-8 | Plain plan text; the 5 MB log limit; no `tools.json`; a `declined` list in the lock |
| O7-1 (where setup runs) | O-7-1 | Both channels on one shared core (task 7.7) |
| O7-2 (monorepo) | O-7-2 | An `.outerkit/` per package, nearest wins |
| O7-3, O7-4, O7-6 | O-7-3, O-7-4, O-7-6 | Table plus agent; the session's own model; proposals name installed skills only |
| O7-5, O7-7 | O-7-5/7 | Commit id or log name and lines; lint config applied through the flow |
| C8-1 to C8-10 | O-call-C8-1 to O-call-C8-10 | Plain plan text; C8-7 means no count file |
| O8-1, O8-4 (tokens, screenshots) | O-8-1/4/5, O-5-6 | A fixed layout created at init; UI evidence "not produced" until a publisher exists |
| Design stage (tasks 8.1 to 8.3) | O-5-2 | Moved to stage 5 |
| O8-2 (how the guard knows an approval) | O-8-2 | The guard reads the workflow's record of his answer |
| O8-3, O8-6, tasks 8.6 and 8.7 | O-8-3, O-8-6 | Learned rules and allowance kinds are not built |
| O8-5 (search list) | O-8-5 | A web search each time |
| O8-7 (QA role) | O-8-7 | The code reviewer from another vendor |
| C9-1 to C9-9 | O-call-C9-1 to O-call-C9-9 | Plain plan text |
| O9-1, O9-3 | O-9-1/3, O-F1 | Stage record and the per-feature status files; the workflow refuses to start without a profile |
| O9-2 (asking for an approval) | O-9-2 | A small approval workflow; task 9.6 removed |
| O9-4, O9-5, O9-6 | O-9-4/5/6 | Script triggers, model words, he approves; a hook plus briefs; a workflow step logs the role start |
| Modes and merging | O-yolo-merge, O-yolo-tests | Agents merge in `yolo`; no new tests in `yolo` |
| Approvals and identity | O-approval-identity, O-store-gate, O-workflow-ask | Agents use his login; his approval is a workflow `ask`; agents never ask him directly |
| Hooks and workflows | O-5-4-result | A hook reads the work's `mode` file on both providers |
| Open points of the rewrite (monorepo, rules and skill names, React checks, `outerkit update`, mocks, review base, database checks, trigger numbers, outside PR allowance, dashboard switches) | O-R1 to O-R22 | Each is plain plan text with its row cited: O-R1 task 3.7 allowance; O-R2 `yolo` slice merges; O-R3 to O-R7 gate, store, hooks, dependency protection and `mode` file; O-R8 mocks in `.outerkit/design/`; O-R9 to O-R11 milestone 2 hook, `STATUS.md`, marker file; O-R12 task 7.15; O-R13 unknown switch id; O-R14 workflow link; O-R15 nearest folder; O-R16 plain skill name, rules reach providers like layers; O-R17 database checks; O-R18 last commit and setup PR; O-R19 direct dashboard switch; O-R20 builder proposes names and numbers; O-R21 the custom lint rule owns the component-file hook ban (stage 6b); O-R22 task 7.2 builds the refusal without a confirmed profile |
| The final review (blocker and important findings) | O-F1 to O-F8 | O-F1 per-feature status files; O-F2 `mode` changes only in the plan PR; O-F3 the reusable gate's caller (stage 3); O-F4 lane A owns shared hook files; O-F5 the marker names the role (task 6.8); O-F6 no personal hook scripts, React gate stays until task 7.15; O-F7 the main checkout's `.outerkit/` is read through the marker; O-F8 task 6.0 holds the version number only |

## Still open

Every point the rewrite left under "Not ruled yet" now has a ruling (O-R1 to O-R22), cited where it
applies. What is left:

- Nothing. The baseline version is outerkit's version (O-G5). The marker file and its fields,
  including the main checkout's path, are defined by stage 2 (O-G3); task 6.4 reads them.

---

## What this plan does not decide

- The model names: his choice, in the roles file and the levels file only.
- The throwaway repository for the live checks that need a pull request: he creates it or names it
  (as in stage 2, task 2.0).
- Branch protection on `main`: his repository setting, needed by stage 3.
- Whether milestone 7 starts before 6b has landed, since it needs the lint config: the roadmap says it
  needs both.
- Every item under "Still open".

## Not verified

- The command that lists configured MCP servers (task 7.8) and the one that prints T3 Code's workflows
  folder (task 7.12).
- Whether `t3 thread start` passes the caller's environment to the thread (task 9.8's first step), and
  whether a hook process can reach a workflow run's answers (task 8.5's first step).
- Whether Claude Code honours an `@` import in a rules file, and whether a user-level skill is renamed
  without the plugin prefix (task 6.10). That Grok Build ignores linked files and loads copies is
  tested (O-6-7-result).
- Whether a module written in TypeScript by stage 2 can be imported from the `.mjs` files here under
  Node 24 (task 9.1, C9-1).
- Every T3 Code workflow primitive named here comes from the stage 2 plan, which took them from T3
  Code's guide as read on 2026-12-19; his installed version is 0.1.16. Live tests of 2026-12-20 (see
  the design's section on T3 Code workflows) showed: a failed step pauses and resumes; an agent
  timeout comes back as data; three agents run at once; a workflow waits for a PR's checks and
  merges it as his account; a CI-fix loop works; a desktop notification arrives; a restart kills the
  running command but the run survives.
- The interfaces marked **Planned** or **Assumed**: they come from a draft plan that nobody but its
  writer has read, and none of it is built.
- `tests/run.sh` line numbers 743 to 749 are those that plan quotes; they were not re-read here.

-- end of plan --

