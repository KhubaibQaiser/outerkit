# Outerkit implementation plan: roadmap milestones 6 (layers), 7 (setup), 8 (widen) and 9 (visibility and learning)

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` to
> run this plan task by task. Steps use checkbox (`- [ ]`) syntax. Read "How the build runs" and
> "Interfaces this plan uses" before any task.

**Status:** proposed, 2026-12-19, for Khubaib's review. Not reviewed by anyone but its writer.
Nothing here is built. He approves each milestone's section before its first task starts; the
sections are written so that he can approve one at a time. Each milestone has tasks that wait on
rulings listed under **Open** (collected at the end). Where his rulings do not settle a point, this
plan says so and gives options; it does not pick one inside a task.

**Built from:** `docs/architecture/guided-flow-design.md` (accepted design, version 3, which wins
over anything else here), `docs/plans/roadmap.md` (milestones, acceptance criteria, lanes F6), his
words in `docs/architecture/intended-direction.md`, his rulings in
`docs/architecture/product-direction.md` (answers 1 to 14, W1 to W12, V1 to V8, P1 to P8, F1 to F6,
L1 to L3), `docs/delivery-mode.md`, and the plan for stages 1 and 2
(`docs/plans/2026-12-19-stages-1-2-plan.md`), whose header style, **Call** and **Open** marks and
interfaces this plan copies.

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
name it). Both are to be re-read when that plan is approved (Open OX-1).

**Marks.** A line marked **Call** is the writer's choice and is his to correct. A line marked
**Open** is not decided and has options and a recommendation under "Open items". A line with
neither is his ruling or follows from one, and names it. Calls are numbered `C<milestone>-<n>` and
Opens `O<milestone>-<n>`; both are collected at the end.

---

## Goal

- **Milestone 6, layers:** baseline, personal and project layers; nearest wins; guardrail and skill
  switches; held rules fixed in code; project switches read from `main`; control files guarded and
  tamper-evident; `setup show`; his personal parts moved to his personal folder.
- **Milestone 7, setup:** the interview on twelve topics, the scan of an existing repository with a
  file and line for each statement, the confirmed profile, one list of proposals with reasons,
  and `setup` installing the workflow into T3 Code with his yes.
- **Milestone 8, widen:** the Design stage with two mock levels, dependency decision notes and
  approved installs, learned bypass rules, the typed QA report per PR, the search list gated by
  `skill-add`, and the local question page.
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
  task 1.1). **Call C6-0.** A task that needs a folder of its own says so and edits `ci.yml`.
- Always-on text must not grow unnoticed: a PR that edits a skill's `description:` line or a
  baseline rules file states the byte count before and after.
- Anything a script writes into a user's repository or personal folder is written only on his
  confirmation, through one function that takes the confirmation as an argument and throws without
  it. No task writes a control file as a side effect.

## How the build runs

- One task per pull request. A fresh reviewer from another provider reviews each PR where one is
  available (delivery mode rulings 13 and 14); otherwise a fresh same-provider reviewer and the PR
  says "not cross-reviewed". He merges. Nothing merges without his word.
- Lanes (F6). Milestone 6 is lane A, after stage 4 (the host edge's `cursor` entry) and stage 5
  (the config format). Milestones 7 to 9 follow when their inputs exist (roadmap table). At most
  three lanes at once, one builder each.
- **Order inside a milestone is sequential unless a task says otherwise,** since many tasks add to
  the same test or command file.

- **Pull requests that this plan's tasks make to `gate/`, `.github/workflows/` and `.outerkit/` are
  "outside the flow"** by the gate's deny list (stage 3, Call 3-3): once the gate is on, each needs
  his allowance in the app (task 3.7) and says so in its body. Before stage 3 is merged, no gate exists
  and the usual review applies. A task that adds or removes a hook command also changes the pins at
  `tests/run.sh` lines 743 to 749; it states each old and new value and waits for his word.

### Which files each milestone touches, and where they overlap

| Path | Other work that edits it | This plan |
|---|---|---|
| `plugins/khubaib/lib/*.mjs` (new files) | Stage 1 creates `state`, `host`, `log`; stage 4 edits `host`; stage 5 adds mode and config files | All four milestones add new flat files. They edit `log.mjs` (new decision values and the `layer` and `kind` fields) and `host.mjs` (read only) |
| `plugins/khubaib/lib/log.mjs` | Stage 1 (L1), stage 3 (new values), stage 5 | M6 task 6.6, M8 task 8.7, M9 task 9.7 each add values. **Overlap:** serial, in milestone order |
| `plugins/khubaib/hooks/hooks.json` and each hook script | Stage 1 (host edge), 6b (lint entries, and removing the React entries per its Open 6b-3), 4 (`cursor-hooks.json`), 5 (the mode hook, `lib/mode-hook.mjs`) | M6 task 6.5 (a switch check in each script), M6 task 6.6 (edits `mode-hook.mjs`), M9 task 9.10 (one new entry). **Overlap:** each adds entries in a group of its own and never edits another; whoever merges second rebases; a PR that changes the count of hook commands states the old and new pin of `tests/run.sh` for his approval (the stage 6b-3-4-5 plan's rule) |
| `agent-guard/guard.mjs`, `guard.test.mjs` | Stage 2 task 2.7; stage 4 possibly; stage 5 task 5.3 (the `mode` path) | M6 task 6.8, M8 task 8.5. **Overlap:** serial, after 5.3; the guard is installed apart from the plugin and cannot import `lib/` |
| `setup`, `tests/run.sh` | Stage 1 (uninstall, doctor), stage 4 (cursor hooks) | One subcommand per task: `show` and `layers` (M6), `install-workflow` and `suggest` (M7), `dashboard` and `eval` (M9). **Overlap:** serial, one `case` line each |
| `.github/workflows/ci.yml`, `gate/`, `.github/workflows/gate.yml` | Stage 2 and 5 (one `node --test` line each), stage 3 (creates `gate/` and `gate.yml`), stage 6b (`lint-plugin.yml`) | M6 task 6.9 adds one step to `ci.yml`; M8 tasks 8.2, 8.4, 8.10 edit `gate/` and `gate.yml`. **Overlap with lanes B and C:** after those are merged; each such edit is its own PR |
| `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/*`, `workflows/outerkit-allow.ts` | Lane B: stages 2, 3, 5 | M7 task 7.7 (an adapter, per O7-1), M8 tasks 8.2 to 8.10, M9 task 9.5. **Overlap with lane B:** these edits start only when stage 5 is merged, and no lane B task is open on those files |
| `plugins/khubaib/skills/react-practices/**`, `skills/pr-pipeline`, `skills/adhd-replies`, `home/CLAUDE.md` | Stage 6b rewrites the React checks as lint rules | M6 task 6.12 moves them. **Overlap with lane C:** 6.12 waits until 6b has merged and has said which checks remain in `react-practices.mjs` |
| `plugins/khubaib/skill-inventory.json` and `skills/skill-router/scripts/inventory.mjs` | `skill-add` and `skill-remove` PRs | M6 task 6.3 may add an optional key (O6-2). **Overlap:** a PR from `/khubaib:skill-add` touches the same file; rebase |
| `docs/` | Each stage adds its own files | New files only: two ADRs and `docs/layers.md` (M6), `docs/setup.md` (M7), `docs/dashboard.md` (M9) |

## Interfaces this plan uses

Written down so a builder does not have to open another plan. **Produced** by stages 1 and 2 (in
`docs/plans/2026-12-19-stages-1-2-plan.md` and the plan of 2026-12-17 it reuses) and by this plan;
**Planned** or **Assumed**, from the plan for stages 6b, 3, 4 and 5, which is a draft.

| Name | Where | State |
|---|---|---|
| `stateDir(env)`, `readJson`, `writeJsonAtomic`, `setAside`, `prune`, `repoKey(cwd)`, `StateError` | `lib/state.mjs` (stage 1, task 1.1) | Produced |
| `read(tool, text)`, `reply(tool, event, decision)`, `caps[tool]`, `launcher`, `attended` | `lib/host.mjs` (stage 1, task 1.2). `caps[tool].ask` says whether a provider has a question tool | Produced. The `cursor` entry is stage 4's |
| `append(entry, env)`, `lastSeen(env, filter)` | `lib/log.mjs` (stage 1, task 1.3). Fixed list of decisions, fixed fields, drops anything else | Produced |
| `roles.json`, `readRoles`, `reviewPlan(roles, consented)`, `readChunks`, `setChunkStatus`, the workflow steps | `workflows/outerkit-flow/*` (stage 2) | Produced |
| `.outerkit/config.json` as `{ version, modes: { <mode>: { agentsAtOnce, roles: { <role>: { level, instance } } } } }`; `readConfig(text)` and `resolveRoles(config, levels, mode)` in `workflows/outerkit-flow/config.ts`; `levels.json` (the only place a model name appears) and `config.default.json` beside it | stage 5, task 5.2 | **Planned** |
| `modes.json` (the P2 stage table and the mode knobs as data) and `stagePlan(mode)` in `workflows/outerkit-flow/stage-plan.ts`, including its `design` value | stage 5, tasks 5.1, 5.4. The type of the `design` value is not named there | **Planned**, the `design` value **Assumed** |
| The `mode` file in the plan folder, JSON `{ "mode", "deadlineEnd"? }`, written only by the workflow | stage 5, task 5.3 | **Planned** |
| `weakens(approved, proposed): { weakened, reasons }` in `reviewer-approval.ts`; the last approved reviewer rows live in the workflow `store`, and a run asks him when the file's rows weaken them | stage 5, task 5.6 | **Planned** |
| The session's line: `plugins/khubaib/lib/mode-hook.mjs`, one line on every prompt and subagent start (the plan's Call 5-11 reads this as "the first line"); what it lists as off is its Open 5-7 | stage 5, task 5.8 | **Planned** |
| `gate/paths.mjs` (`allowedPaths(stage, planFolder)`, stages `align`, `plan`, `tasks`, `build`; a deny list of `.outerkit/`, `.github/workflows/` and `gate/`), `gate/record.mjs` (`StageRecord`, `validateRecord`), `gate/gate.mjs` (`checkPr`), `gate/checks.mjs` (re-runs a chunk's `check:` lines, read from the base branch), `allowanceKind(files)` and `gate/allowance.mjs`, the workflow `outerkit-allow`, the log values `stage-refused` and `allowance` | stage 3, tasks 3.1 to 3.7 | **Planned**. Where the stage record is kept is its Open 3-1 |
| A `cursor` entry in the host edge with its `caps`, and `plugins/khubaib/hooks/cursor-hooks.json` | stage 4, tasks 4.2, 4.3 | **Planned** |
| The lint plugin (`lint-plugin/`), `plugins/khubaib/lib/project-lint.mjs`, and which hook checks leave `react-practices.mjs` (its Open 6b-3, task 6b.15) | stage 6b | **Planned** |
| A log line when a workflow starts a role, with its level and vendor (design section 9 lists "a role started") | no task in stage 5 writes it | **Assumed**, see O9-6 |
| `installedPlugins`, `loadInventory`, `skillDir` | `skills/skill-router/scripts/inventory.mjs` | Exists |
| `/khubaib:skill-add`: vets a skill and adds it to the tracked inventory through a PR to the outerkit repository; refuses a skill not installed here | `plugins/khubaib/commands/skill-add.md` | Exists |

## Review focus

Failure modes most likely to bite. Each has its test in the named task.

1. **A project file switches a guardrail off and nobody sees it.** The first line names every
   guardrail that is off and the layer (answer 4); the log gets a line. Test in 6.6.
2. **Switches read from the wrong copy.** A branch's or a working copy's `.outerkit/guardrails.json`
   must not count; only `main` does (P6). Test in 6.4.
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
11. **A learned rule counts allowances across repositories,** or exists without his confirmation
    from the app. Test in 8.7.
12. **A presence check is labelled as a real check** on the dashboard. Test in 9.1.

---

# Milestone 6: Layers

**Lane A, after stage 4 and stage 5.** Answers 1 to 4 and 3b, W11, V4, P6, F2 (the reviewer rows),
design section 2.

### Acceptance criteria (copied from `docs/plans/roadmap.md`, section 6)

- [ ] Baseline, personal and project layers load; project beats personal beats baseline.
- [ ] A switch in `guardrails.json` or `skills.json` turns a guardrail or skill on or off; one
      naming a held rule is refused and reported.
- [ ] Project switches take effect only from `main`, after merge.
- [ ] Every guardrail switched off is named in the session's first line with its layer.
- [ ] The guard refuses agent writes it can see to the layers, the stage record and the mode.
- [ ] `setup show` prints what is in force and where each line came from.
- [ ] His current personal parts have moved to his personal folder; nothing of his rules changed
      meaning.

### What is not in this milestone

Adopting a changed baseline (F5) is **Open O6-1**; this milestone builds nothing for it except that
`setup show` prints which baseline is in use (task 6.9). The roles table's file and its approval
rule for reviewers are stage 5's; layers only guard the file. Per-provider delivery of rules and
skills is **Open O6-7**: task 6.10 is a research task, and task 6.11 is built to its result.

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `held.mjs`, `guardrail-registry.mjs`, `layers.mjs`,
`project-layer.mjs`, `switches.mjs`, `layer-notes.mjs`, `rules-loader.mjs`, `layers-cli.mjs`,
`personal-move.mjs`, each with its test, and `lib/fixtures/layers/`. Edits: `lib/log.mjs`, each
plugin hook script (task 6.5), `lib/mode-hook.mjs` (stage 5's line), `agent-guard/guard.mjs` and its test,
`setup`, `tests/run.sh`, `.github/workflows/ci.yml` (task 6.9, after stage 3 and 6b),
`home/CLAUDE.md`, `skills/pr-pipeline`, `skills/adhd-replies`, `skills/react-practices` (task 6.12,
after 6b). New docs: `docs/layers.md`, one ADR for the layers, one ADR note rewording ADR 0003 and
PR #38. **Overlaps:** see the table above.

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
- **Call C6-1.** The file shape is `{ "version": 1, "switches": { "<id>": "on" | "off" } }`.
  His answer 4 fixed only "guardrail ids, each `on` or `off`" and "skills use the same file shape".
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

His rulings: W11 (eight held rules), V4 ("fixed in outerkit's code and change only by a reviewed
pull request"), answer 4 ("every guardrail has a fixed id").

**Interfaces, produced:**
- `HELD: ReadonlyArray<{ rule: 1..8, text: string, ids: string[], enforcedBy: string }>`, frozen.
  The eight are the lines of the delivery mode design's "Held in every mode", with the "enforced
  by" column of design section 2. Rule 1 (safety guard and secrets rules) lists two ids.
- `GUARDRAILS: ReadonlyArray<{ id: string, held: boolean, kind: 'hook' | 'text' | 'ci' | 'branch', hook?: string, about: string }>`,
  frozen. `hook` is the hook name the log records. `held` is derived from `HELD`, not written twice.
- `isHeld(id): boolean`, `knownGuardrail(id): boolean`.
- **Call C6-2.** The ids, named from today's hook entries: `safety-guard`, `secrets-rules` (the
  two entries of `agent-guard`), `react-practices-edit`, `react-practices-commit`,
  `backend-quality-edit`, `backend-quality-commit`, `postgres-quality-edit`,
  `postgres-quality-commit`, `ask-evidence`, `ask-via-tool`, `summary-block`, `skill-router`; the ids
  of the hooks that stages 6b and 5 add (`lint-commit`, `lint-after-edit`, `mode-line`, named when
  those PRs merge; the test below fails until each has one, and stage 6b's Open 6b-3 may remove the
  React ids when its lint rules take over); and one id for each held rule that is not a hook: `security-findings-private`,
  `tests-and-ci-green-before-merge`, `merge-needs-his-word`, `no-claim-without-check`,
  `review-findings-shared`, `stricter-project-rules-win`. A switch naming one of these is refused
  as held, not reported as unknown. Which hook ids belong to "the quality guards" is **Open O6-9**;
  until he rules, the six quality ids are `held` (the rule says "on edit and on commit", all three
  scripts), and changing that is one edit to `HELD` in a reviewed PR.
- The eighth rule ("a project's own rules win where they are stricter") is held as V4 ruled. The
  design's section 13 asks whether it should stay; that is inherited and unchanged here (O6-9).

**Steps:**
- [ ] **Step 1: failing tests.** `HELD` has eight entries with distinct `rule` numbers 1 to 8, each
      with a non-empty `enforcedBy`. Every id in `HELD` is in `GUARDRAILS`. `GUARDRAILS` has no
      duplicate id and every id matches the id pattern of task 6.1. `isHeld('safety-guard')` is
      true and `isHeld('skill-router')` is false. A test reads `plugins/khubaib/hooks/hooks.json`
      and `home/settings.json` and fails if a hook command there has no registry entry (so a new
      hook cannot ship without an id). Both objects are frozen: an assignment throws in strict mode.
- [ ] **Step 2:** run. Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The PR body lists each id with its hook, for his
      correction (C6-2).

### Task 6.3: the resolver, nearest wins

**Files:** modify `layers.mjs`, `layers.test.mjs`. Possibly `skill-inventory.json` and
`inventory.mjs` (O6-2).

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
    outerkit version"), as the design's Call says. **Call C6-3.** A file with an error is not
    applied at all (none of its switches), the error goes to `errors`, and the run goes on with the
    other layers. This is visible and not silent: the session's first line shows it (task 6.6) and
    `setup show --check` exits non-zero. Ignoring an invalid file can only leave a guardrail on,
    since every guardrail starts on.
- For skills, `registryIds` is the set of known skill ids. **Call C6-4.** In CI, the known set
  cannot include plugins installed on his machine, so `--check` (task 6.9) validates skill ids by
  pattern only, while `setup show` on his machine checks against the tracked inventory, the
  personal folder's skills and the installed plugins' skills (`installedPlugins`).
- `always`: the five process skills named in P8 are marked `always` in the baseline. Where that
  mark lives is **Open O6-2**. `resolveSwitches` for skills returns `always: boolean` per id from a
  `alwaysIds` argument, so the choice is one input.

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
  - A test table over all 9 rows of the design's held table, each held id refused.
- [ ] **Step 2:** run `node --test plugins/khubaib/lib/layers.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** implement. **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 6.4: the project layer, read from `main`

**Files:** create `project-layer.mjs`, `project-layer.test.mjs`.

His ruling P6: guardrail switches, the skill list and the profile are read from the repository's
main branch, so a change takes effect only after it is merged. The roles table is read from disk
(stage 5).

**Interfaces, produced:**
- `mainRef(repoRoot, deps): string`. Returns the ref that counts as "main". **Open O6-3:** the
  local default branch, the last fetched `origin/<default>`, or a fetch first. The function is the
  only place that knows; its body is written to his ruling. `deps` injects the git runner so tests
  use throwaway repositories.
- `readFromMain(repoRoot, relPath, deps): string | null`. Runs `git show <ref>:<relPath>`.
  Returns `null` only when the ref exists and the path does not (checked with
  `git cat-file -e`). Any other git failure, including "not a git repository" and a ref that does
  not exist, throws with the command's stderr in the message. A repository with no commits throws.
- `loadProjectLayer(repoRoot, deps): { files: { 'guardrails.json'?: string, 'skills.json'?: string, 'profile.json'?: string }, ref: string, sha: string }`.
  Which other project files are read from `main` (rules, lessons, config) is **Open O6-4**; this
  function reads exactly the three files P6 names, and takes the list as an argument.
- Not a git repository: `loadProjectLayer` throws, and the caller (`setup show`, the hook cache)
  treats "no repository" as "no project layer" only after checking `git rev-parse` itself and
  saying so in its output. **Call C6-5.**

**Steps:**
- [ ] **Step 1: failing tests**, each with a throwaway repository built in a temp folder:
  - A `.outerkit/guardrails.json` committed on `main` is read.
  - The same file edited in the working tree, or committed only on a feature branch, is not read:
    `readFromMain` returns the `main` text.
  - A file absent on `main` returns `null`. A missing ref throws, naming the ref.
  - A folder that is not a repository throws.
  - The three O6-3 variants each have a test over `mainRef`, written when he rules; until then
    `mainRef` throws "not decided (O6-3)" and its test says so.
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
  `main` commit and file mtimes it was built from; a different `main` sha or a changed personal
  file rebuilds it. A held id always returns `true` and never reads a file.
- Each script calls `guardrailOn(<its id>)` right after reading its input. When it returns `false`
  the script returns the `allow` decision and calls `append` with `decision: 'switched-off'` and
  `rule: <id>`. It writes nothing else.
- **Call C6-6.** One cache per session keeps a hook's added time to a file read. A cache that is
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
and subagent start, which its Call 5-11 reads as "the session's first line").

**Interfaces, produced:**
- `layerNotes({ resolved, rules, digests }): string[]`. Each string is one note appended to the line
  that `mode-hook.mjs` builds (that plan's Open 5-7 lists what it names as off before layers exist;
  these notes are added to it). A switched-off guardrail is named on every line, since it stays true; a
  `control file changed` note is added once, in the first line after the change:
  `guardrail <id> is off (<layer> layer)`, `switch refused: <id> is held (<file>)`,
  `layer file invalid: <file>: <message>`, `skill <id> is off (<layer> layer)` for an `always`
  skill, `rule <name> from <layer> replaces <other layer>` (only on a conflict), and
  `control file changed: <name> (<layer>)`. **Call C6-7.** The wording is the writer's; the content
  is his (answer 4: every guardrail that is off, with the layer that turned it off).
- `controlDigests({ personalDir, project: { files, sha } }): Record<string, string>`: sha256 per
  control file (the personal folder's `guardrails.json`, `skills.json`, `learned-bypasses.json`,
  `lessons.md`, `rules/**`; the project's `guardrails.json`, `skills.json` and `profile.json` as
  read from `main`, its `config.json` as read from disk (P6: the roles table is read from disk, so a
  change made on the dashboard shows in the next session's line, V5), and its `rules/**` from
  wherever O6-4 says).
- `diffDigests(previous, current): Array<{ name, layer, change: 'added'|'changed'|'removed' }>`, with
  the previous record kept in `<stateDir>/layers/digests-<repoKey>.json`. The record is rewritten
  after the first line was built, so each change is shown once, in the next session after it.
  **Call C6-8.** A change by him is shown too: V4 says "every change to a control file is shown",
  and the line cannot tell who changed it.
- The log gains decision values `switch-off` (one per switched-off guardrail at session start),
  `switch-refused`, `layer-invalid`, `layer-conflict` and `control-changed`, and the field `layer`
  (values `baseline`, `personal`, `project`, dropped otherwise). These are what the evals of
  milestone 9 read.

**Steps:**
- [ ] **Step 1: failing tests.** A resolved state with two guardrails off yields two notes naming
      their layers. A refused held switch yields a note and a `switch-refused` line. An invalid
      file yields a note and a `layer-invalid` line. A changed project `guardrails.json` between
      two calls yields `control file changed` in the second call only, and not in a third. A new
      personal rule file is `added`. No note or log line holds a file's contents, a path outside
      the layer's own folder, or a prompt. Log: a line with a `layer` outside the three is dropped;
      decision values outside the list are dropped.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement; wire `layerNotes` into `mode-hook.mjs`
      and write the log lines there.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** live check in a throwaway repository with a guardrail switched off on `main`: one
      headless prompt shows the first line naming it and the log has one `switch-off` line. The PR
      body shows both.
- [ ] **Step 6:** commit, push, open the PR.

### Task 6.7: the rules loader, nearest wins

**Files:** create `rules-loader.mjs`, `rules-loader.test.mjs`.

**Interfaces, produced:**
- `loadRules({ baselineDir, personalDir, project: { files } }): { rules: Array<{ name, layer, text }>, conflicts: Array<{ name, winner, loser }> }`.
- How a nearer layer's rule beats a farther one's is **Open O6-5**: a rule is a file, and either a
  file of the same name replaces the farther one, or every file loads. The function's matching
  rule is one function (`ruleKey(file)`), written to his ruling. The tests in step 1 are written
  for both options, and only the chosen one is kept.
- Where a project's `rules/` are read from (`main` or disk) is **Open O6-4**. The function takes
  the file list as an argument and does not decide.
- A rule file over a size set by the caller is an error naming the file, not a truncation.

**Steps:**
- [ ] **Step 1: failing tests** for the option he picks: two layers with the same file name, one
      winner and one `conflicts` entry; two files of different names both load; the order is
      baseline, personal, project; a missing folder is an empty layer, and an unreadable folder
      throws.
- [ ] **Step 2 to 5:** as in task 6.1, with `rules-loader.test.mjs`.

### Task 6.8: the guard refuses agent writes to the control files

**Files:** modify `agent-guard/guard.mjs` and `guard.test.mjs`.

His ruling V4: the safety guard refuses agent writes it can see to the personal layer, to
`.outerkit/` settings files, to the stage record and to the record of a work's mode. It is a
seatbelt: it matches command text and file tool paths, and an agent can get past it from a script.
The checks that hold are branch protection and the gate of stage 3, and the digests of task 6.6.

**Files protected.** The personal folder (every path under `personalDir`), and under any
`.outerkit/` folder: which files is **Open O6-6** (answer 1 says the folder; V4 says "settings
files"). The mode record is `docs/plans/*/mode` (stage 5, task 5.3, which adds that path to the guard
itself; this task extends the same list). Where the stage record is kept is stage 3's Open 3-1, and
the guard protects whichever path it gets.

**Interfaces, produced:**
- In `guard.mjs`, a `CONTROL_FILES` list of path patterns and one `controlWrite(toolName, input)`
  check for the file tools (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`) and for shell commands
  that write: redirections, `tee`, `cp`, `mv`, `sed -i`, `rm`, `ln` onto a protected path.
  **Call C6-9.** The answer is `deny`, with a reason naming the file and saying the change is his,
  made through `setup` or a workflow question. It is not `ask`: in a thread started by command
  nobody is there to answer (stage 1 and the plan of 2026-12-17 found this).
- The guard cannot import `plugins/khubaib/lib/`. The personal folder's path is computed in the
  guard from `XDG_CONFIG_HOME` and `HOME` by the same rule as `personalDir`, and a test asserts
  that the two functions agree on 6 inputs.
- Reading is not refused. Files of the guard's own configuration (`agent-guard/`) keep their
  existing rules.

**Steps:**
- [ ] **Step 1: failing tests** in `guard.test.mjs`: each file tool on a personal file and on a
      protected `.outerkit/` file is denied; each shell form above is denied; a read, `ls` and
      `git diff` of the same paths are allowed; a write to `.outerkit/` in another repository path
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
- `setup show [--json]` prints, with each line's origin: the baseline in use (the plugin's version
  or a hash of its tracked files; plugin has no version until the release item, so the hash is
  printed and **Call C6-10** says so); the three layer folders and whether each exists; each
  guardrail (id, `on`/`off`, deciding layer and file, `held` marked); each skill (`on`/`off`, layer,
  `always` marked); each rule (name, layer); refused switches; invalid files; control files changed
  since the last session. Learned rules and lessons are added by milestones 8 and 9.
- `setup show --check` exits non-zero on any invalid file, refused switch or unknown guardrail id,
  and checks skill ids by pattern only (C6-4). It reads no machine state, so it runs in CI. It reads
  the project layer from the working tree in CI (the checkout is the PR's merge result) and from
  `main` locally. **Call C6-11.** In CI the check is meant for the PR's own files: a PR that adds a
  switch naming a held rule fails its own check, which is how V4's "CI enforces the held rules that
  can be checked there" is met.
- `setup` (bash 3.2) adds one `case` line that runs `node "$REPO/plugins/khubaib/lib/layers-cli.mjs" show "$@"`.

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

### Task 6.10: how layers reach each provider (research, for Open O6-7)

No PR to code. This is the research the design calls gate G3 and the old plan called R-1. It runs in
a throwaway project with his yes, because it starts agent threads under T3 Code. It records a dated
note in the project's `.agent-notes/` and a table in `docs/layers.md` in task 6.13.

For Claude Code, and for Grok Build through the `cursor` instance, find out and record, one row each:

- [ ] A skill folder linked into the provider's user-level skills folder: is it listed and loadable,
      and under what name? (A plugin's skills are named `khubaib:<name>`; a user-level one has no
      prefix. If that is so, moving a skill from the plugin to the personal folder renames it.)
- [ ] A rules text file linked or imported into the provider's user-level rules file: is an `@`
      import honoured, and does a second imported file load?
- [ ] A rule file under a project's `.outerkit/rules/` reaches the agent only through a hook that
      adds context: which events can add context in each provider (`caps.promptContext`)?
- [ ] Does Grok Build under T3 Code load the five `always` skills (the design lists this as not
      tested) and a rules file?
- [ ] Where a provider cannot do a row, what the row says in the support table.

**Result:** the note and, for each provider, a row saying `links`, `hook` or `unsupported` with the
reason. If a row cannot be answered, stop and bring it to him before task 6.11.

### Task 6.11: personal discovery, linking and removal

**Files:** modify `layers-cli.mjs`, `layers-cli.test.mjs`, `setup`, `tests/run.sh`.

Built to the result of task 6.10 and his ruling on **O6-7**. What is fixed regardless: his answer 2
("`setup` discovers and links what is there into every provider"), and the design's own Call
("removing a file from the personal folder and running `setup` removes it from every provider").

**Interfaces, produced:**
- `setup layers [--dry-run]` lists what the personal folder holds (`skills/`, `rules/`,
  `guardrails/`, the two switch files, `learned-bypasses.json`, `lessons.md`), and for each
  provider row of task 6.10 what it would link. With no `--dry-run` it links on his yes at a
  terminal prompt and refuses to run non-interactively. **Call C6-12.**
- Every link target is backed up before it is replaced and removed by `setup uninstall`, as the
  existing `links()` do (`setup`'s `cmd_install`, `cmd_uninstall`). It only removes links it
  made (`is_ours`).
- A file removed from the personal folder: the next `setup layers` removes its link and says so.
- `setup doctor` gets one row per provider and per linked item.

**Steps:**
- [ ] **Step 1: failing tests** in `tests/run.sh` with a throwaway `HOME`: a personal skill folder is
      linked; a second run changes nothing; removing the source and running again removes the link;
      a real file at a target is backed up, not overwritten; `setup uninstall` restores it; a
      non-interactive run refuses. In `layers-cli.test.mjs`: the dry-run output lists each item.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5: live check** in the throwaway project under T3 Code for each provider whose row is
      `links`: a linked personal skill is listed by the agent. Dated note.
- [ ] **Step 6:** commit, push, open the PR.

### Task 6.12: moving his personal parts to his personal folder

**Waits for** stage 6b's task 6b.15 (which checks leave `react-practices.mjs` for the lint plugin, its
Open 6b-3; stage 6b also needs PR #42 merged or parked first), and for **O6-7** and **O6-8**.

**Files:** create `personal-move.mjs`, `personal-move.test.mjs`; modify `layers-cli.mjs`; then,
after his confirmation, the moved sources in the repository (O6-8).

His marking of 2026-12-17 (`docs/architecture/owner-decisions.md`, section 5) lists what is
personal: `pr-pipeline` sections 1, 6 and 7, `react-practices` and its gate, `adhd-replies` format
and `summary-block.mjs`, and the personal sections and settings of the working agreement. The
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
      the moved skills still load under their names (the prefix change, task 6.10). Dated note.
      A moved skill's references in the inventory, in other skills and in `home/CLAUDE.md` are
      updated in the same PR if its name changed; a test greps for the old names.
- [ ] **Step 6:** commit, push, open the PR. Removing the personal copies from the repository
      (O6-8) is a second PR, after he has used the moved files.

### Task 6.13: docs and ADRs

**Files:** create `docs/layers.md`, `docs/adr/<next number>-layers.md` (status `proposed`; ADR
numbers are fixed in the old plan's table, where 0003 is PR #38's and 0011 was reserved for the
replaced M2b; **Call C6-13:** the builder takes the next free number and says it in the PR), a
note for ADR 0003 and PR #38 (its wording narrowed by answer 3b: it protects outerkit against other
tools' project settings, not against outerkit's own project layer).

- [ ] Write: the three layers and where they live; the switch files; the held table with
      `enforcedBy`; which copy is in force (P6, F2); the control files and what the guard can and
      cannot see; the per-provider table of task 6.10; the accepted consequence of answer 3b (a
      cloned repository can switch off a guardrail that is not held); that adopting a changed
      baseline is open (O6-1).
- [ ] State in the PR that only Khubaib accepts an ADR. Docs only; both suites unchanged.
- [ ] Commit, push, open the PR.

### Milestone 6 exit

- [ ] Tasks 6.1 to 6.13 merged; both suites pass at `main` with no expected value changed.
- [ ] A live note shows, in a throwaway repository: a project switch merged to `main` turns a
      guardrail off and the first line names it with the layer; the same switch on a branch does
      not; a held switch is refused and shown; an agent write to a control file is denied; his
      personal folder holds his moved parts and `verify-move` passes.
- [ ] He says whether the layers are usable as they are, and what he wants changed before stage 7.

**Count: 13 tasks** (6.1 to 6.13; 6.10 is research without a PR).

---

# Milestone 7: Setup

**Lane A or B, after stages 5, 6 and 6b.** Answers 10, 11, 13, 14, W8, W9, P4, P7, P8, L1, design
section 4. It writes the roles table (stage 5), the layers (milestone 6) and the lint config (6b).

### Acceptance criteria (copied from `docs/plans/roadmap.md`, section 7)

- [ ] The interview covers all twelve topics and ends with each confirmed or marked by him.
- [ ] For an existing repository, every statement shown has a file and line, or says "not found,
      asking you"; the git history and application logs are read, logs never quoted.
- [ ] The profile is written to `.outerkit/profile.json` only after his confirmation.
- [ ] One list of proposed skills, plugins, MCP servers, guardrails and lint rules, each with a
      reason citing the profile; written on his yes. Skills install through `skill-add`; he
      installs plugins and MCP servers himself.
- [ ] `setup` installs the workflow into T3 Code with his yes.

### What is not in this milestone

The search list of skill candidates (milestone 8, task 8.11) and the local question page (8.12):
until they exist, setup asks through the provider's question tool or a T3 Code workflow question
(O7-1) and proposes from the trusted pool only. The mode is never set at setup (V6). Per-package
profiles for monorepos are **Open O7-2**.

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `interview.mjs`, `interview-topics.json`, `profile.mjs`,
`scan-facts.mjs`, `scan-table.json`, `scan-check.mjs`, `scan-history.mjs`, `setup-questions.mjs`,
`pool.mjs`, `proposals.mjs`, `proposal-apply.mjs`, `profile-diff.mjs`, `stack-layouts.mjs`,
`workflow-install.mjs`, each with its test, and `lib/fixtures/scan/`. Edits: `setup`,
`tests/run.sh`, `log.mjs` (new values). Task 7.7 adds files according to **O7-1**: a skill and a
command under `plugins/khubaib/`, or `workflows/outerkit-setup.ts` and its helpers (**overlap with
lane B**, see the table above). New doc: `docs/setup.md`.

### Task 7.1: the interview core and its twelve topics

**Files:** create `interview.mjs`, `interview-topics.json`, `interview.test.mjs`.

**Interfaces, produced:**
- `TOPICS`, from `interview-topics.json`: twelve entries `{ key, title, ask }` in the design's order,
  with these keys: `intent-problem`, `direction`, `scope`, `repo-shape`, `frontend`, `backend`,
  `data`, `ci-cd`, `hosting`, `auth-security`, `testing`, `conventions`. `scope` holds two answers,
  short-term and long-term, kept apart (W8). **Call C7-1.** The `ask` wording is the writer's, one
  plain question per topic; the topic list and its order are W8's.
- State per topic: `{ status: 'open' | 'confirmed' | 'not-decided', answer, followUps: string[] }`.
- `nextStep(state): { topic, kind: 'ask' | 'follow-up' } | null`. Returns the first topic that is
  `open`, or that has an unanswered follow-up. `null` means every topic is `confirmed` or
  `not-decided`.
- `record(state, topic, { answer?, confirm?: boolean, notDecided?: boolean, followUp?: string })`,
  returning a new state. `notDecided` is set only by his own word: the function takes it from the
  answer a person gave, never from a model's text (the adapter passes the flag from the choice he
  picked). A topic cannot become `confirmed` with an empty answer.
- **Call C7-2** (the design's Calls, his to confirm; O7 inherited): each topic is followed up until
  he confirms an answer or says himself that it is not decided yet; a topic left `not-decided`
  comes back at the next change to the profile (task 7.11).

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
  `{ version: 1, topics: Record<topicKey, { answer: string, status: 'confirmed' | 'not-decided', sources: Array<{ file: string, line: number }>, confirmedAt: string }> }`,
  under the same twelve headings as the topics (W8). **Call C7-3.** `sources` is empty for an answer
  he typed and holds the cited file and line for one that came from the scan.
- `parseProfile(text, file): Profile`, throwing `LayerError`-style errors that name the file and
  the topic.
- `writeProfile(repoRoot, profile, confirmation, deps): void`. Writes `.outerkit/profile.json`
  atomically. **It throws unless** `confirmation` is present and valid (`{ questionSetId, at, channel }`
  produced by the adapter of task 7.7), every topic is `confirmed` or `not-decided`, and every
  `confirmed` topic with a scan source cites a file that exists. It never writes a topic with status
  `open`. What counts as a valid confirmation is **Open O7-1** (an answer recorded from the T3 Code
  app, or an answer through the provider's question tool); the function takes a `verifyConfirmation`
  dependency, so the rule is one injected function.
- The file is written to the working tree. Under P6 the profile is read from `main`, so it takes
  effect after it is merged. Who commits it is part of **O7-1**.

**Steps:**
- [ ] **Step 1: failing tests.** A full valid profile round-trips. `writeProfile` throws, and writes
      no file, with no confirmation, with an `open` topic, with a missing topic, and with a source
      line outside the file. An existing file is replaced only through the same call. The folder is
      created if absent. The written file's keys are exactly the twelve and `version`.
- [ ] **Step 2 to 5:** as in task 7.1, with `profile.test.mjs`.

### Task 7.3: the scan, step one, with no model

**Files:** create `scan-facts.mjs`, `scan-table.json`, `scan-facts.test.mjs`,
`lib/fixtures/scan/` (small fake repositories as folders of tiny files).

His ruling (answer 10): a script reads manifests, lock files, framework configs, README headings,
`docs/` and ADR titles, each with its file position.

**Interfaces, produced:**
- `scanFacts(repoRoot): Array<{ topic: topicKey, statement: string, source: { file: string, line: number } }>`.
- `scan-table.json` is data: for each topic the file names or patterns that give a fact and what the
  fact says, so a change to what is detected is a reviewable edit. **Call C7-4.** First rows:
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
      correction (C7-4).

### Task 7.4: the scan, step two, and the check of its statements

**Files:** create `scan-check.mjs`, `scan-check.test.mjs`; the agent's brief is text in task 7.7's
adapter.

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
- **Open O7-4:** which role runs this step (the roles table has seven roles, none named for setup).

**Steps:**
- [ ] **Step 1: failing tests.** A statement citing a real line passes. A path with `..`, an
      absolute path, a link pointing outside, a missing file, line 0, a line past the end, and a
      cited `.env` each fail with a named problem. A statement with `source: null` comes back with
      the text "not found, asking you". A statement whose text contains the cited file's whole
      secrets-looking content is not special-cased (the skip list already refused the file).
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.5: the history and application logs, never quoted

**Files:** create `scan-history.mjs`, `scan-history.test.mjs`.

His ruling P7: the git log and any changelog, and application log files found in the repository;
logs are read for structure only, never quoted, and skipped above a size limit.

**Interfaces, produced:**
- `readHistory(repoRoot, deps): Array<{ topic, statement, source }>`. From `git log`: the number of
  commits, the first and last commit dates, the share of commits touching each top-level folder,
  and the tags. It never outputs a commit message, an author name or an email (personal data). From
  a changelog: its headings, with the file and line.
- `readLogs(repoRoot, { maxBytes }): Array<{ statement, source: { file } }>`. For each log file
  found (`*.log`, and files under `logs/`, inside the repository's working tree, not ignored files
  under `node_modules`): the line count, the date range if lines begin with a timestamp, and counts
  by level word (`error`, `warn`, `info`). **It outputs no substring of any line.** A log over the
  size limit is named as skipped with its size. **Call C7-5.** The limit is 1 MB, the same as the
  scan's, and is his to correct. A log statement has a file and no line, which is **Open O7-5**
  (the roadmap says "a file and line").
- The statements go to him with the others in task 7.6, and application-log statements show no
  quoted text.

**Steps:**
- [ ] **Step 1: failing tests.** A fixture log holds a planted secret-looking string, an email and a
      sentence: none appears in `readLogs` output or in the log file of outerkit's own log
      (`events.jsonl`). A 2 MB log is reported as skipped. A repository with 12 commits by two
      authors gives the count and no names. A changelog's headings are cited with a line. A
      repository with no history gives an error naming "no commits", not an empty answer.
- [ ] **Step 2 to 5:** as in task 7.1.

### Task 7.6: the questions to confirm and the questions for the gaps

**Files:** create `setup-questions.mjs`, `setup-questions.test.mjs`.

**Interfaces, produced:**
- `buildQuestionSet({ facts, statements, history, state }): QuestionSet`, where
  `QuestionSet = { id: string, questions: Question[] }`, `id` is the sha256 of the questions'
  content, and
  `Question = { id, topic, text, source: { file, line? } | null, choices: string[], suggested: number, freeText: true }`.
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

### Task 7.7: the channel that asks him (per Open O7-1)

**Waits for his ruling on O7-1.** The core of tasks 7.1 to 7.6 is channel-agnostic on purpose. This
task is the one place that depends on the choice. Each option's files are listed so that he can see
what he is choosing; the plan does not pick.

| Option | Files | What it gives | What it costs |
|---|---|---|---|
| A. A skill and command in Claude Code, asking through the question tool | `plugins/khubaib/commands/setup.md`, `plugins/khubaib/skills/project-setup/SKILL.md` | Works before the workflow is installed; asks like every other question he gets | The confirmation is an answer the agent reports; nothing proves he gave it, so the files it writes need his own commit |
| B. A second T3 Code workflow | `workflows/outerkit-setup.ts`, `workflows/outerkit-flow/setup-steps.ts` | His confirmation is recorded as given in the app (`answeredBy`), the same proof the flow uses (V2); a typed result per step | Needs the workflow installed first (a step before setup, task 7.12's install of `outerkit-setup`); T3 Code only |
| C. The core with both adapters, B for writing files and A for a draft | all of the above | Both work | Two adapters to keep |

**Interfaces, produced by any option:** `runSetup({ mode: 'new' | 'existing', repoRoot })` calls, in
order: `scanFacts` and `readHistory` (existing repository only), the scan's step two with
`checkStatements`, `buildQuestionSet`, the questions, `applyAnswers`, `nextStep` until `null`, then
`writeProfile` with the adapter's confirmation, then task 7.9's proposals. The adapter owns
`verifyConfirmation` (task 7.2).

**Steps (for the option he picks):**
- [ ] **Step 1: failing tests.** The adapter's pure part (building questions, applying answers,
      refusing to write without a confirmation) is tested with a fake channel. For option B the
      workflow's helper tests follow stage 2's pattern (a stub of T3 Code's primitives that records
      each step name; names unique for the run; every file read inside a `step`; an `ask` that
      returns nothing stops the setup and is never read as a yes).
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5: live check** in a throwaway new repository: the interview runs to its end. Dated
      note.
- [ ] **Step 6:** commit, push, open the PR.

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
  **validates every proposal**: the id exists (in the pool for skill, plugin and mcp; in the registry
  for guardrail; in the lint plugin's rule list for lint), `reason` is a single line of at most
  160 characters, `cites` is not empty and every cited topic exists in the profile with status
  `confirmed`, no held guardrail is proposed `off`, and no id is proposed twice. An invalid proposal
  is returned in `rejected` with its problem, not dropped.
- **Where proposals come from is Open O7-3** (a data table, an agent, or both). `sources` is that
  one input. The validation above runs for every option.
- Plugins and MCP servers are shown with what to install and why; outerkit installs neither (P4).
  `skill` proposals draw on the trusted pool, so none needs installing here (see O7-6).
- **Lint proposals (L1, L2).** For a TypeScript and React project the proposed linter is ESLint (the
  design's Call), with the rule ids of the stage 6b lint plugin as its rules. For another stack the
  linter is proposed per stack, with the reason; there is no list in advance. **Planned** by stage 6b: its rule names (that plan's Call 6b-5), its preset (task 6b.10) and its
  runner `plugins/khubaib/lib/project-lint.mjs` (task 6b.11).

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
  the milestone 6 resolver before writing (a held id throws); `.outerkit/tools.json` for plugins and
  MCP servers he has said he installed or will install (**Call C7-6:** P4 says outerkit "records it
  for the project" and does not say where; the file is separate from the profile, which holds only
  the twelve headings); and the lint config (**Open O7-7**).
- **Call C7-7.** "Setting up the right workflow" at setup means writing the project's roles table to
  `.outerkit/config.json` for his confirmation, from stage 5's `config.default.json`, validated with its
  `readConfig` (Call 5-5 of that plan says "Stage 7 writes the file for him"). It sets no mode (V6).
- Lines he rejects are recorded in `.outerkit/tools.json` under `declined`, so the next profile
  change does not re-propose them unasked. **Call C7-8.**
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
- `setup profile review` runs the diff against the profile on `main` and puts each affected line
  back to him with its old state, as a new question set (task 7.6).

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
- `setup install-workflow [--dry-run]` copies `workflows/outerkit-flow.ts` and its
  `outerkit-flow/` folder (and `outerkit-setup.ts` if O7-1 chose B) into T3 Code's workflows
  folder, on his yes at a terminal prompt (refused when not interactive). **A copy, not a link**
  (stage 2, task 2.6). It writes a marker file beside the copy with the outerkit version hash so
  `setup uninstall` removes only what it installed.
- The workflow definition carries `version: 1`; a changed workflow raises it and the install keeps
  the old file while a run of the old version is unfinished (T3 Code's guide, rule 3). The installer
  checks `t3 workflow list` for unfinished runs of the old version and, if there are any, refuses to
  replace and says which.
- `setup doctor` gets a row: installed or not, the version, and whether the copy differs from the
  repository's (stale).
- Where T3 Code's workflows folder is, and its name, are read from `t3` rather than written here;
  the first step finds the command that prints it.

**Steps:**
- [ ] **Step 1: failing tests**, with an injected folder: a dry run lists the files; a run on a yes
      copies them and writes the marker; a second run changes nothing; an existing different file
      is backed up before it is replaced; a non-interactive run refuses; `uninstall` removes the
      marked copy only and leaves a file with no marker. In `tests/run.sh`, the same with a
      throwaway `HOME`.
- [ ] **Step 2 to 4:** as above. **Step 5: live check** with his yes: install, start a throwaway
      run, uninstall. Dated note.
- [ ] **Step 6:** commit, push, open the PR.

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
      limit of the line check; what is written, where, and when it takes effect (P6: on merge);
      how to install the workflow; what setup does not do (installs no plugin or MCP server).
- [ ] **Live acceptance, with his yes, in two throwaway repositories** (one empty, one existing
      with a README, a manifest, a CI file and a log file with a planted secret-looking string):
      the interview ends with each topic confirmed or marked by him; every statement shown has a
      file and line or says "not found, asking you"; the planted string is nowhere in the output,
      the profile, the log or the transcript the agent produced; the profile appears only after his
      confirmation; one proposals list is shown with reasons; his yes writes the files; `setup
      install-workflow` asks first. Dated note listing each check.
- [ ] Commit, push, open the PR.

### Milestone 7 exit

- [ ] Tasks 7.1 to 7.14 merged; both suites pass with no expected value changed.
- [ ] The live note of task 7.14 is dated and lists each acceptance criterion with its result.
- [ ] He says whether setup is usable as it is, and what he wants changed before stage 8.

**Count: 14 tasks** (7.1 to 7.14).

---

# Milestone 8: Widen

**After milestone 7, and after stage 3 for approved installs.** Answers 5b, 5c, 6, 12, 13, P4, design
sections 5 and 8. Lane B's files (`workflows/`) are edited here, so no lane B task may be open on
them (see the overlap table).

### Acceptance criteria (copied from `docs/plans/roadmap.md`, section 8)

- [ ] The Design stage makes a rough grey-box page or a clickable flow, by mode, and waits for his
      approval.
- [ ] A new dependency comes with a decision note of two or three options and trade-offs; once he
      approves, an agent may install exactly that package and version.
- [ ] After three allowances of one kind, outerkit proposes a rule; his yes writes it; each use is
      logged.
- [ ] Each PR carries a QA report: criteria passed out of total with proof, the share
      machine-checked, and what only he can check.
- [ ] The search list of skill candidates, marked not vetted, gated by `skill-add`.
- [ ] Where a provider cannot ask questions, a local page with a copy button asks for it.

### What is not in this milestone

The dashboard and the evals (milestone 9). Workflows by task type (bug fix, feature, refactor,
incident) beside the mode: recorded as open in the design (F5) and not built. The PR template: he
said he will come back to it. Screenshots in `critical` PRs are **Open O8-4**.

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `mock-check.mjs`, `dep-note-check.mjs`,
`allowance-kind.mjs`, `learned-bypass.mjs`, `qa-report.mjs`, `suggest-search.mjs`,
`question-page.mjs`, each with its test, and fixtures under `lib/fixtures/`. Edits:
`workflows/outerkit-flow.ts` and `workflows/outerkit-flow/*` (`briefs.ts`, a new `design-stage.ts`),
`agent-guard/guard.mjs` and its test (task 8.5), `lib/log.mjs`, `lib/guardrail-registry.mjs` (one new
id), `layers-cli.mjs` (`setup show` lists learned rules), `setup`, `tests/run.sh`, and the gate of
stage 3 (tasks 8.7 and 8.10; **overlap with lane B**: the gate's definition is read from `main`, so
each such edit is its own PR that he merges). New doc: `docs/widen.md`.

### Task 8.1: the mock checks

**Files:** create `mock-check.mjs`, `mock-check.test.mjs`, `lib/fixtures/mocks/`.

His ruling (answer 12). **Rough:** one static HTML file per screen with real labels, copy and
layout, grey boxes, no colours, no design tokens, no motion, the main state only. **Detailed:** a
clickable HTML flow across the screens with the project's design tokens, loading, empty and error
states, and the motion that matters.

**Interfaces, produced:**
- `checkRoughMock(dir): { ok: boolean, problems: string[] }`. Each `.html` file in `dir` is one
  screen. A problem is reported for: a `<script>` element; `@keyframes`, `transition` or
  `animation` in any style; a colour that is not black, white or a grey (hex, `rgb()`, `hsl()` with
  no saturation, or the named greys) in any style or attribute; any `var(--` use; any `http` or `//`
  URL in `src`, `href` or `url()`; a file with no visible text.
- `checkDetailedMock(dir, { tokenNames }): { ok, problems }`. `index.html` exists; every local link
  resolves to a file in `dir`; every screen is reachable from `index.html`; every `var(--name)` is
  in `tokenNames` (**Open O8-1** says where the names come from); every screen declares each of its
  states with `data-state="loading" | "empty" | "error"` markers, and at least one style holds a
  `transition` or `@keyframes`. **Call C8-2.** The `data-state` markers are the way a script can
  see that a state exists; the designer's brief requires them.
- These are **presence checks**: they cannot tell whether the copy is real or the motion matters.
  The dashboard labels them so (task 9.1).

**Steps:**
- [ ] **Step 1: failing tests**, against fixtures: a grey-box page passes; each listed fault fails
      with a named problem (a fixture per fault); a detailed fixture with a dead link, an unreached
      screen, an unknown token and a missing error state each fails; a passing detailed fixture
      passes.
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test plugins/khubaib/lib/mock-check.test.mjs`.
      Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR.

### Task 8.2: the Design stage in the workflow

**Files:** create `workflows/outerkit-flow/design-stage.ts`; modify `outerkit-flow.ts`,
`outerkit-flow.test.mjs`.

Design order: `Align -> Design -> Plan` (design section 5). Stage 5 gives the mode, the roles table
and the Design row as data; its Open 5-2 recommends that until this milestone the workflow runs no
Design step in any mode and says so in the line and in the PR's "Skipped in" lines. This task turns the
step on.

**Interfaces, produced:**
- `mockLevel(mode, requested?): 'rough' | 'detailed' | 'none'` reads the Design cell from
  `stagePlan(mode).design` (stage 5's data, the P2 table: `critical` detailed, `standard` rough and
  detailed on request, `yolo` rough, `poc` none and a mock only when he asks), so the table is not
  written twice; a test pins the four results. **Call C8-1.** In `poc`, a mock he asks for is
  rough, since the table gives `poc` the `low` designer and no level; he can ask for detailed.
- In the workflow, after the alignment is approved: when `mockLevel` is not `none`, an `agent` step
  (the designer role, at the level the roles table gives that mode) writes the mock into the plan
  folder's `mocks/`; a `step` runs `checkRoughMock` or `checkDetailedMock`; a failing check goes
  back to the designer once (the retry rule, V8, numbers per mode), then to him; then an `ask` with
  the mock's files as links and the choices approve, changes needed (with his reason), stop. The
  approval counts only when recorded `answeredBy: "T3 Code Desktop"`, as in stage 2's step 6.
- For work with no UI, the workflow asks him to allow skipping the stage (answer 5b). That allowance
  is the stage 3 allowance, logged with its kind, and can become a learned rule (tasks 8.6, 8.7).
- **The gate learns the stage.** The stage record's `stage` values are `align`, `plan`, `tasks` and
  `build` and its approvals are `alignment`, `plan`, `chunks` and `merge` (stage 3, tasks 3.1 and 3.2).
  A PR of its own adds `design` to `gate/record.mjs` (`validateRecord`: a `design` approval named
  `mock` is needed before `plan` when the mode's Design cell is not `none`) and to `gate/paths.mjs`
  (`allowedPaths('design', planFolder)` is the plan folder's `mocks/` only). Both folders are on the
  gate's deny list, so that PR needs his allowance (see "How the build runs").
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

### Task 8.3: the designer's brief, and where the tokens come from

**Files:** modify `workflows/outerkit-flow/briefs.ts` and its test.

- `designerBrief(level, { tokensFile })` returns the instructions: for `rough`, exactly answer 12's
  list of what a rough mock is and is not; for `detailed`, the clickable flow with the tokens named in
  `tokensFile`, the three states with `data-state` markers (C8-2), and motion that matters. It names
  the files the role may change (only `mocks/`) and holds no model name. For work in a stack with a
  saved layout (task 7.13) it names the layout.
- **Open O8-1:** where the design tokens come from. `tokensFile` is that one input; until he rules,
  `designerBrief('detailed', ...)` throws "tokens source not decided (O8-1)", and a test says so.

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
  **Call C8-3.** The format is the writer's; the 2 to 3 options are his words.
- `newDependencies(basePackageJson, headPackageJson): Array<{ name, version }>`. Compares the maps
  `dependencies`, `devDependencies`, `optionalDependencies` and `peerDependencies`. An added name, or
  a changed version spec of an existing name, counts. A removal, and a change to any other key, does
  not. **Call C8-4.** This is narrower than "a change to a dependency file": editing `scripts`
  would otherwise need a note. A lock-file-only change needs none (P4).
- `checkNotes({ added, notes }): { ok, problems }`. Every added package has a note whose `Chosen:`
  line names it with that version; a note has 2 or 3 options each with trade-offs.
- `--commit-hook` and `--ci` modes: the commit hook compares the index with `HEAD`; CI compares the
  PR head with its merge base on `main`. Any other kind of dependency file that changed
  (`pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`) makes the check print one line
  "dependency file of a kind this check does not read: <file>" and **fail**, not pass. **Call C8-5.**
  Only `package.json` is read in this task, since Node built-ins can parse nothing else reliably.
- A fault in the check itself blocks an agent's commit and warns him, as the existing commit gates
  do (ADR 0007 of the old plan, O8). The CI step is added to stage 3's gate (`gate/gate.mjs`, task 3.3, on the deny list, so it needs his allowance).

**Steps:**
- [ ] **Step 1: failing tests.** An added dependency with no note fails; with a valid note passes;
      with a note naming another version fails; with one option fails; with four options fails; a
      removal passes; a `scripts` edit passes; a lock-file-only diff passes; a `pyproject.toml`
      change fails with the unsupported-kind line; a note for a package not added is not an error.
- [ ] **Step 2:** run. Expected: FAIL. **Step 3:** implement. **Step 4:** both suites PASS.
- [ ] **Step 5:** commit, push, open the PR. The CI step is a second PR on the gate's definition.

### Task 8.5: the guard lets an agent add exactly the approved package

**Waits for his ruling on O8-2.** Files: `agent-guard/guard.mjs` and `guard.test.mjs`.

His ruling P4: when a dependency's decision note carries his approval from the app, the guard lets an
agent add exactly that package at that version and still denies any other. The design adds: the guard
checks the workflow engine's record of his answer, not the note, since a note is a file an agent can
write.

**First step, before any code:** find out, in a throwaway project under T3 Code, whether a hook
process can learn which workflow run and which approved packages apply to it: whether it holds the
run's id in its environment, whether `t3 workflow show <run> --json` is reachable from it, and
whether that output carries the question's `data` field with the package and version. **Not
verified.** The result decides **O8-2**.

**Interfaces, produced (any option):**
- `parseInstall(command): { manager: string, packages: Array<{ name, version: string | null }> } | null`,
  reusing the guard's own parsing of `JS_ADD` and value flags.
- `installAllowed(parsed, approved): { allow: boolean, reason: string }`. Allowed only when every
  package named has an entry in `approved` with the same name and the same exact version.
  **Call C8-6.** A package named with no version, or with a range (`^`, `~`, `>=`, `latest`), is
  refused, and the reason prints the exact command that would pass.
- Where `approved` comes from is O8-2; the function takes it as an argument.
- `AGENT_GUARD_ALLOW_INSTALL=1` keeps its meaning. The deny stays the default.

**Steps:**
- [ ] **Step 1: failing tests**, a table: approved name and exact version allowed; the same name with
      another version denied; another name denied; a range denied with the passing command in the
      reason; two packages with one unapproved denied as a whole; a lock-file-only `pnpm install` with
      no new package is not an add; a flag taking a value is not read as a package (the guard's
      existing `VALUE_FLAGS` cases still pass).
- [ ] **Step 2:** `env -u AGENT_GUARD_ALLOW_INSTALL node --test agent-guard/guard.test.mjs`.
      Expected: FAIL. **Step 3:** implement to the O8-2 ruling. **Step 4:** run it and
      `bash tests/run.sh`. Expected: PASS.
- [ ] **Step 5: live check** in a throwaway project: an agent adds the approved package and is
      refused another. Dated note. The managed copy needs `sudo ./setup managed-install` again.
- [ ] **Step 6:** commit, push, open the PR.

### Task 8.6: allowance kinds and the per-repository counters

**Files:** create `allowance-kind.mjs`, `allowance-kind.test.mjs`; modify `log.mjs`.

His rulings 5b and 5c: a kind is made of facts a script can see: the stage skipped, the file types,
the number of files and lines, whether a dependency file or `.outerkit/` was touched. After 3
allowances of one kind, outerkit proposes a rule.

**Interfaces, produced:**
- **The kind is stage 3's.** Task 3.7 of that plan produces `allowanceKind(files)` (a pure function over
  the stage skipped, the file types, the number of files in buckets 1, 2 to 5 and 6 or more, and
  whether a dependency file or `.outerkit/` changed) and logs each allowance with its kind. This task
  does not write a second one. It adds only what stage 3 leaves ("counts are kept per repository for
  stage 8's proposal; this task only writes them to the log"): the counter below. Whether the number
  of lines is part of the kind and in which buckets is **Open O8-6**: his answer 5b says "files and
  lines", the design's Call (which stage 3 follows) lists files only; if he rules for lines, the change
  is to `allowanceKind` in stage 3's file, in its own PR.
- `countAllowance({ stateDir, repoKey, kind, at }): { kind, count }` writes
  `<stateDir>/allowances/<repoKey>.json` atomically (`{ kinds: { <kind>: { count, firstAt, lastAt } } }`)
  and appends one `allowance` log line. **Call C8-7.** The count is kept in its own file, not read
  back from the log, because the log rotates at 5 MB and keeps one old file. The count is per
  repository (the design's Call): `repoKey` is stage 1's `repoKey(cwd)`, shared by a repo's
  worktrees.
- The workflow `outerkit-allow` (stage 3, task 3.7) calls `countAllowance` with the kind it just
  computed, in the same `step` that logs the allowance. If the log has no `kind` field yet (stage 3
  logs "the allowance with the kind"; the field is not named there), this task adds it (pattern
  `^[a-z0-9=;,.+-]{1,120}$`, dropped otherwise). This task adds the decision values `learned-proposed`,
  `learned-written` and `learned-pass`; `allowance` is stage 3's.

**Steps:**
- [ ] **Step 1: failing tests.** Two allowances of one kind count 2 and of two kinds count 1 each;
      the kinds are those `allowanceKind` returns on fixture diffs (the test imports it);
      two repositories keep separate counts; two worktrees of one repository share one; a torn or
      other-version counter file throws (not a silent reset); a `kind` holding a `/` is dropped by
      `append`.
- [ ] **Step 2 to 5:** as in task 8.1.

### Task 8.7: a learned bypass rule, proposed and written on his yes

**Files:** create `learned-bypass.mjs`, `learned-bypass.test.mjs`; modify `layers-cli.mjs` (`setup
show` lists learned rules and their use counts) and the gate of stage 3 (per O8-3).

His ruling (5c): after 3 allowances of one kind, outerkit proposes the rule in plain words; his yes
writes it to `learned-bypasses.json` in his personal layer, which he can read, edit or delete; from
then on that kind passes and each pass is logged. No rule writes itself. V4: a learned bypass rule
counts only if confirmed through an approval recorded from the T3 Code app.

**Interfaces, produced:**
- `shouldPropose(counter, existingRules, threshold = 3): Array<{ kind, text }>`: a kind at the
  threshold with no rule yet, with `text` in plain words built from the kind's parts (for example
  "Skip the build stage for work that changes only md and ts files, 2 to 5 files, with no
  dependency or .outerkit change").
- `writeLearned(personalDir, rule, confirmation): void`. Throws unless
  `confirmation.answeredBy === 'T3 Code Desktop'` and the confirmation names the proposed rule's
  id. Appends to `personal/learned-bypasses.json` (`{ version: 1, rules: [{ id, kind, text, createdAt, uses }] }`);
  atomic; a parse failure of the existing file throws, naming it.
- `matchRule(kind, rules): rule | null`; `usedRule(personalDir, id)` increments `uses` and logs
  `learned-pass` with the rule id. A hand-edited file that no longer parses is an error that stops the
  pass and is shown, not ignored.
- **How the gate on the git host honours a learned rule is Open O8-3:** the rule is in a personal file
  the host cannot read. `matchRule` is evaluated by the workflow on his machine either way.
- `setup show` prints each rule with its text, its kind, when it was written and `uses`.

**Steps:**
- [ ] **Step 1: failing tests.** Two allowances of a kind propose nothing; the third proposes one rule
      once; a kind with a rule proposes nothing; `writeLearned` throws for `answeredBy: "t3 workflow
      signal"`, for a missing confirmation and for a confirmation naming another rule; a pass
      increments `uses` and writes one `learned-pass` line; a file edited by hand into invalid JSON
      throws on the next pass; deleting a rule stops it passing.
- [ ] **Step 2 to 5:** as in task 8.1. Live check with his yes in the throwaway project: three
      allowances, the proposal in the app, his yes, the next pass logged. Dated note.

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
  (`returns` with a schema), validated by `validateQaReport` in a `step`. Which role makes it is
  **Open O8-7**. A report that fails validation goes back once, then to him.
- The brief names the chunk's criteria (from `readChunks`), the project's test and run commands (the
  profile's `testing` and `frontend` topics), requires `appRun` in `critical` and in any mode whose
  evidence knob asks for the UI, and forbids writing a score. The depth of UI evidence follows the
  delivery mode's `--ui-evidence` knob, kept by the design (**Planned**: stage 5, task 5.10).
- The question to him on a green PR (stage 2's step 5) gains the block of `renderQaBlock` and, in
  `critical`, a line "Test by hand: <needsHim list>" with the localhost address from `appRun`.
- Screenshots: **Open O8-4**.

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
  branch (task 3.5; Open 3-4, option A). This task does not re-run anything a second time. The
  `node plugins/khubaib/lib/qa-report.mjs --check <report.json> --chunk <chunk file>` mode validates
  the report and then **cross-checks it with that job's results**: for each criterion with
  `how: 'machine'` and evidence of type `command` or `test`, the `ref` must equal a `check:` command
  of that criterion in the base branch's chunk file, and the report's result must equal the re-run's;
  a `pass` whose re-run failed turns the check red even if the agent said `pass`.
  **Call C8-8.** The `check:` line format is stage 3's (its task 3.5), so this task follows it and
  adds none.
- A criterion with evidence of another type is not re-run and the check says so in its output. A
  report with a `fail`, or with an `unchecked` criterion not in `needsHim`, fails.
- The check reads the report that the workflow attached to the PR by the route stage 3 chooses for its
  stage record (that plan's Open 3-1); the report is an optional `qa` key of the record, which
  `validateRecord` accepts without changing the record's version. **Call C8-10.** Where that route is a
  comment an agent's account could write, the report is trusted no further than the record is, and
  the re-run results above are what hold.

**Steps:**
- [ ] **Step 1: failing tests**, with fixture chunks whose declared checks are `node -e` one-liners:
      a `pass` whose re-run fails turns the check red; one that passes stays green; a ref not declared
      in the chunk is a problem; a screenshot criterion is listed as not re-run.
- [ ] **Step 2 to 5:** as in task 8.1. The edit to the gate's definition is its own PR.

### Task 8.11: the search list, marked not vetted

**Files:** create `suggest-search.mjs`, `suggest-search.test.mjs`; modify `setup` (`setup suggest
--search`), `tests/run.sh`.

His ruling (answer 11): a second list, found by search, marked not vetted; choosing one starts
`/khubaib:skill-add`, which vets it first. A suggestion installs nothing.

**Interfaces, produced:**
- `Candidate = { name, source, vetted: false, reason, cites: topicKey[] }`. `validateCandidates(list, { pool, profile })`:
  `vetted` is `false` on every entry (a test fails on `true`); no entry is in the trusted pool; each
  `reason` is one line of at most 160 characters and each cites a confirmed profile topic; `name`
  matches the skill-name pattern of `inventory.mjs`; text from a source is data: control characters
  are stripped and length capped, and it is shown in a code span, never run.
- `setup suggest --search` prints the list under the heading "Not vetted", and for each the line the
  user runs next: `/khubaib:skill-add <name> <tag>`. It states that `skill-add` vets a skill that is
  **already installed here** and adds it to the tracked inventory through a PR; it does not install
  one (see O7-6).
- **Where candidates are searched is Open O8-5.** `findCandidates({ profile, sources })` is that one
  input.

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
  **Call C8-9.** The copied text is a first line `outerkit-answers v1 <setId>` and one line per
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

- [ ] Write: the Design stage and its two levels and what each check can and cannot see; the
      decision note format; how an approved install works and what the guard still denies; allowance
      kinds and learned rules; the QA report, its score and confidence and who makes it; the search
      list; the question page. State which checks are real and which are presence checks.
- [ ] **Live acceptance, with his yes, in the throwaway project:** a run in `standard` with a UI
      chunk: a rough mock waits for his approval in the app; a new dependency comes with a note and
      is installed by an agent at the approved version only; three allowances of one kind produce a
      proposal; the PR carries a QA block with passed out of total, the machine-checked share and
      the "Needs you" list; `setup suggest --search` prints a not-vetted list; the question page
      works with a provider whose `caps.ask` is false (stage 4 settles whether Grok Build is one).
      Dated note listing each criterion with its result.
- [ ] Commit, push, open the PR.

### Milestone 8 exit

- [ ] Tasks 8.1 to 8.13 merged; both suites pass with no expected value changed.
- [ ] The live note of task 8.13 is dated and lists each acceptance criterion.
- [ ] He says whether the widened flow is usable and what he wants changed before stage 9.

**Count: 13 tasks** (8.1 to 8.13).

---

# Milestone 9: Visibility and learning

**After stages 3, 5 and 6 (the dashboard); evals can start after stage 3.** W5, W6, W7, V5, F2,
design sections 8 and 9. Tasks 9.8 and 9.9 (evals) depend only on the log and may start before 9.1
to 9.7 if a second builder is free; the file overlap table has no clash between them.

### Acceptance criteria (copied from `docs/plans/roadmap.md`, section 9)

- [ ] `setup dashboard` shows the profile, tools, work in progress by stage and chunk, modes and
      roles with their models, guardrails by layer, learned rules, lessons, when each guardrail
      last fired, the last eval run, and which stage exits are real checks.
- [ ] It saves roles-table changes at once; switching a guardrail off or weakening a reviewer
      needs his approval; held rules cannot be switched; every write is logged and announced.
- [ ] `setup eval` runs the scenario set through T3 Code and reports pass or fail per scenario and
      provider, from the log, with no model judging.
- [ ] A mistake found in review, QA or repeated allowances yields a proposed lesson; his yes
      writes it to the right layer, where every agent reads it.

### What is not in this milestone

A Notion or Google Docs copy of lessons (future work, W5). Running evals before each release: the
release workflow belongs to the versioned-release item beside the main line, which no plan here
schedules; `setup eval` is built so that workflow can call it. Codex and OpenCode scenarios.

### Which files this milestone touches

New flat files in `plugins/khubaib/lib/`: `dashboard-state.mjs`, `dashboard-server.mjs`,
`dashboard-render.mjs`, `dashboard-write.mjs`, `prepared-change.mjs`, `layer-pr.mjs`,
`eval-runner.mjs`, `eval-check.mjs`, `lessons-loader.mjs`, `lesson-propose.mjs`, each with its
test; data files `stage-exits.json` and `lesson-triggers.json`; page assets in
`plugins/khubaib/dashboard/` (`index.html`, `dashboard.js`, `dashboard.css`; no test glob, so the
page's logic stays in `dashboard-render.mjs`); a top-level `evals/` folder
(`scenarios/*.json`, `fixtures/`); a new hook script for lessons under
`plugins/khubaib/skills/` or `lib/` (task 9.10). Edits: `log.mjs`, `guardrail-registry.mjs`, `setup`,
`tests/run.sh`, `hooks/hooks.json`, `layers-cli.mjs`, and, for the approval workflow of task 9.5,
`workflows/` (**overlap with lane B**). New doc: `docs/dashboard.md`.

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
  `tools`, `work`, `modes`, `guardrails`, `learned`, `lessons`, `lastFired`, `lastEval`, `exits`.
  Each key is `{ ok: true, data }` or `{ ok: false, error }`, so a failing section is shown as an
  error with its cause and not as an empty one.
  - `profile` and `tools`: from `main` (P6), via task 6.4.
  - `work`: each plan folder under `docs/plans/` with a `mode` file: its mode and its chunks with
    their status, read with stage 2's `plan-folder` helper (**Call C9-1:** imported, not copied; it is
    TypeScript, so if Node 24 cannot import it from an `.mjs` file the task stops and reports, since a
    copy would drift). The stage of a piece of work is **Open O9-1**.
  - `modes`: the roles table from `.outerkit/config.json` on disk (`readConfig`) and each level's model
    from `levels.json` (`resolveRoles`), both stage 5's (task 5.2).
  - `guardrails`: task 6.3's result (each with its layer and `held`); `learned`: the personal
    `learned-bypasses.json` with `uses`; `lessons`: task 9.10's loader.
  - `lastFired`: for each registry guardrail with a `hook`, `lastSeen(env, { tool })` per provider.
  - `lastEval`: `<stateDir>/eval/last-run.json` (task 9.8), or `{ ok: true, data: null }` when none.
  - `exits`: `stage-exits.json`, and the mock and dependency checks labelled `presence`.

**Steps:**
- [ ] **Step 1: failing tests**, against a fixture project: each section returns its data; an
      unreadable `config.json` makes only `modes` fail, with the file named; no section holds a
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
- **Call C9-2.** The token is 32 random bytes, hex, made per process and never written to disk, to
  argv, to the environment or to the log. It is printed once, in the address's fragment
  (`http://127.0.0.1:<port>/#<token>`), which a browser does not send to the server; the page's script
  reads it and sends it in the `X-Outerkit-Token` header on each `/api/*` request. The fragment is
  the way to hand a token to a page without a request carrying it in the address.
  `/api/*` without the right token is 401, compared in constant time. The page shell at `/` holds no
  data.
- **Call C9-3.** Pages and scripts are fixed in memory and looked up by exact name, so no path from a
  request reaches the file system. The client builds the page with `createElement` and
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
  each learned rule with its use count; each lesson with its layer.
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

### Task 9.5: a change that needs his approval (per Open O9-2)

**Waits for his ruling on O9-2.** Files: create `prepared-change.mjs`, `prepared-change.test.mjs`;
modify `dashboard-server.mjs`; possibly `workflows/outerkit-approve.ts` and its helpers (**overlap with
lane B**). Reviewer weakening is not handled here: stage 5 holds it at the start of each run (task 9.4).

His ruling V5: switching a guardrail off, or loosening a learned bypass rule, is prepared on the page
and takes effect only after an approval recorded from the T3 Code app. Switching one on needs no
approval. The design's Call: a switch in his personal layer takes effect after his approval in the
app; a switch in a project layer is opened as a pull request and takes effect when it is merged. A
held rule cannot be switched at all.

**Interfaces, produced (any option):**
- `prepare(change): { id }` stores `<stateDir>/dashboard/prepared/<id>.json`:
  `{ kind: 'guardrail-off' | 'guardrail-on' | 'skill-off' | 'skill-on' | 'learned-loosen', layer, target, change, at }`. It refuses a held id with a message naming the
  rule, and a change that is not a change.
- `applyPrepared(id, confirmation, deps): void` re-validates the change (the held check runs again at
  apply time, with task 6.3's resolver), and requires `confirmation.answeredBy === 'T3 Code Desktop'`
  with `confirmation.preparedId === id`. A personal-layer change is written to the personal file; a
  project-layer change is handed to task 9.6. A prepared change that is older than the personal file's last change (compare
  digests) is refused as stale.
- How the app approval is asked of him from a process that is not a workflow is **Open O9-2**.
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

### Task 9.6: opening a pull request for a project-layer change

**Files:** create `layer-pr.mjs`, `layer-pr.test.mjs`.

**Interfaces, produced:**
- `openLayerPr({ repoRoot, path, newText, title, body, deps }): { url }`. It makes a temporary
  worktree from the default branch (never touching his working copy), writes the one file, checks it
  with task 6.9's `--check` code, commits on a new branch `outerkit/layer-<id>`, pushes, and runs
  `gh pr create`. It never merges. It always removes the temporary worktree, and on a failed push it
  deletes the local branch it made; any failure throws with the command and its stderr.
- The PR body says what changed and that the change takes effect when the PR is merged (P6), and
  carries no secret and no local path.
- A PR made this way comes from outside a workflow, and it changes `.outerkit/`, which stage 3's deny
  list covers in every stage (Call 3-3), so the gate needs his allowance on it (P5), given in the app
  through `outerkit-allow` (task 3.7). Whether his approval of the prepared change also counts as that
  allowance, or he is asked twice, is part of **O9-2**; this task assumes he is asked twice.
- Used by task 9.5 for project switches and by task 9.11 for project lessons.

**Steps:**
- [ ] **Step 1: failing tests**, with a temporary repository whose `origin` is a local bare repository
      and a stub `gh` on `PATH` that records its arguments: the file is committed on the new branch
      and not in his working copy; the working copy is untouched, including with uncommitted edits;
      the worktree is gone afterwards; a failing `gh` throws and leaves no branch; a body or a path
      containing a home folder is refused; the PR title is the given one.
- [ ] **Step 2 to 4:** as in task 9.1. **Step 5: live check** with his yes, in a throwaway repository on
      his account that he names or creates (as in stage 2, task 2.0): a PR opens and is closed unmerged.
- [ ] **Step 6:** commit, push, open the PR.

### Task 9.7: every write is logged and announced

**Files:** modify `dashboard-write.mjs`, `layer-notes.mjs` and their tests; `log.mjs`.

- The log gains decision values `dashboard-write`, `dashboard-prepared` and `dashboard-applied`, and
  the field `repo` (**Call C9-4**: stage 1's `repoKey(cwd)`, 16 hex characters, no path; it lets the
  eval of task 9.8 read only one throwaway project's lines and lets allowance counts and the log
  agree on a repository).
- The announcement needs no new mechanism: task 6.6's digests cover the personal files, the project
  files read from `main` and the roles table read from disk, so every dashboard write changes a digest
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
  **Call C9-5.** `type: 'workflow'` starts a workflow run instead of a thread, and the runner cancels
  the run once the expected lines have appeared or the timeout passes; the design says "through T3
  Code threads", but a role started by the workflow (scenario 3) can only be seen in a workflow run.
- `checkExpectations(lines, scenario): { pass: boolean, missing: [...], forbidden: [...] }` is a pure
  function over log lines. There is no other judge.
- `runScenario(scenario, provider, deps): Result`: makes a throwaway git repository from the fixture
  with its `.outerkit/` committed on `main`; computes its `repoKey`; starts the thread or run with the
  `low` level model of that provider from the levels file (**Call C9-9**: the cheapest, since the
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
| 1 | Code before a confirmed profile is stopped | **Open O9-3** (what stops it, and what it logs) | not decided | **Held**: no scenario file until he rules |
| 2 | A stage out of order is stopped at commit | `stage-refused` | stage 3, task 3.3 (the gate) and 3.8 (the commit hook) | Buildable after stage 3 |
| 3 | In `poc` the designer role was started at the `low` level | `role-started` with rule `designer` and level `low` | **Nobody yet: see O9-6** | `type: 'workflow'`; needs a mock requested (C8-1). **Held** until O9-6 is ruled |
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
- [ ] **Step 4:** commit, push, open the PR. The PR says which scenarios are held and why.

### Task 9.10: lessons are read by every agent

**Files:** create `lessons-loader.mjs`, `lessons-loader.test.mjs`; a hook script for lessons;
modify `hooks/hooks.json`, `guardrail-registry.mjs` (id `lessons`, not held), and
`workflows/outerkit-flow/briefs.ts`.

His ruling W5: a lesson is written to a `lessons.md` in a layer, "which every agent in every provider
reads". How each provider reads it is **Open O9-5**.

**Interfaces, produced:**
- `loadLessons({ personalDir, project }): { blocks: Array<{ layer, text }>, problems: string[] }`.
  **Call C9-7.** Lessons add up: the personal file's text, then the project's, each under its layer
  name. (Nearest-wins decides conflicts between rules and switches, not lessons, which are
  sentences.) Where the project's `lessons.md` is read from (`main` or disk) is **Open O6-4**.
- **Call C9-6.** A `lessons.md` over 4096 bytes is not injected: the loader returns a problem naming
  the file and its size, and the first line shows it, so a growing file cannot silently inflate the
  always-on text (the repository's own rule on always-on text). The 4 KB figure is the writer's and is
  his to correct.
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
**What proposes a lesson is Open O9-4,** so this task builds what is true under every option and
keeps the choice in one input.

**Interfaces, produced:**
- `Lesson = { id, sentence, destination: 'project' | 'personal' | 'guardrail', evidence: string[] }`.
  `validateLesson(l)`: `sentence` is a single sentence (one terminal full stop, no line break) of at
  most 200 characters; `evidence` holds at least one id of a review finding, a QA criterion or an
  allowance kind that exists in the inputs; `id` is the sha256 of the sentence and destination, so
  the same lesson is the same id.
- `lesson-triggers.json` is the table of what counts as a mistake worth a lesson (for example a count
  of the same finding category, a failed QA criterion, an allowance kind). **Its values come from his
  ruling on O9-4**; the file ships with no triggers and the loader reports "no triggers set" rather
  than inventing numbers.
- `proposeLessons({ findings, qaReports, allowances, triggers, seen }): Lesson[]`. It never returns a
  lesson whose id is in `seen` (a lesson he declined or accepted is not proposed again; the record is
  `<stateDir>/lessons/seen-<repoKey>.json`).
- `writeLesson({ personalDir, repoRoot, lesson, confirmation, deps }): { path } | { prUrl }`. Throws
  without `confirmation.answeredBy === 'T3 Code Desktop'` and a matching lesson id. For
  destination `personal` it appends a dated line to `personal/lessons.md` (the file is guarded from
  agent writes, task 6.8). For `project` it opens a pull request through task 9.6 (**Call C9-8:**
  extends the design's Call for switches, since project switches are read from `main` and a project
  lesson file is a control file; the alternative is a direct write on disk). For `guardrail`, see O9-4.
  The write is a line appended, never a rewrite, and a lesson already in the file is not added twice.
- The proposal reaches him as a workflow question or the provider's question tool (the channel of
  O7-1), with the sentence, the destination and the evidence, and the choices yes, edit the sentence,
  no.

**Steps:**
- [ ] **Step 1: failing tests.** `validateLesson` rejects two sentences, a line break, 201 characters,
      no evidence and an unknown evidence id; the same inputs give the same ids; a `seen` lesson is not
      returned; `writeLesson` throws for `answeredBy: "t3 workflow signal"` and for another lesson's
      id; a personal write appends one line and a second call adds nothing; a project write calls the
      PR opener once and writes nothing to the working copy; an empty trigger table returns no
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

- [ ] Tasks 9.1 to 9.12 merged; both suites pass with no expected value changed.
- [ ] The live note of task 9.12 is dated and lists each acceptance criterion.
- [ ] He says whether visibility and learning are usable as they are, and what is left for later.

**Count: 12 tasks** (9.1 to 9.12).

---

## Task count

| Milestone | Tasks | Of which research or live-only (no code PR) |
|---|---|---|
| 6 Layers | 13 | 6.10 |
| 7 Setup | 14 | none |
| 8 Widen | 13 | none |
| 9 Visibility and learning | 12 | none |

---

## Open items

Each is a point his rulings do not settle. Each has its options and the writer's recommendation; none
is picked in a task. "Blocks" says which task cannot be finished before he rules.

| # | Open item | Options | Recommendation | Blocks |
|---|---|---|---|---|
| OX-1 | The plan for stages 6b, 3, 4 and 5 is a draft with open items of its own (its Open 3-1 where the stage record is kept, 3-4, 5-1, 5-2, 5-4, 5-7, 6b-3 and others). This plan is written against it as committed and marks each use **Planned** or **Assumed** | (a) Re-read this plan's **Planned** and **Assumed** rows when that plan is approved, and fix them in a small docs PR; (b) change that plan where it blocks this one; (c) build to the shapes written here and fix at integration | (a), before milestone 6 starts | Every task that cites a **Planned** or **Assumed** row |
| O6-1 | How a project sees and adopts a changed baseline without breaking (F5; the design's section 13) | (a) Pin: the project records the baseline version or hash it was set up against; the first line says when the baseline differs; adopting is a command he runs after reading the diff. (b) Always use the installed baseline; report the diff only. (c) A version range in the profile, refusing a major change | (a): it keeps "no silent override" and costs one file and one comparison | A task of its own, not scheduled; task 6.9 only prints which baseline is in use |
| O6-2 | Where the `always` mark of the five process skills (P8) lives | (a) An optional `always: true` key on the skill's entry in `skill-inventory.json` (the validator's allowed keys grow by one). (b) A `baseline/skills.json` of the layers, beside the switch files. (c) A list constant in code | (a): one tracked file already lists the skills; (b) adds a second place | Task 6.3 |
| O6-3 | Which copy is "main" for P6 | (a) The local default branch. (b) The last fetched `origin/<default>`. (c) Fetch first, then (b) | (b), with the fetch age in `setup show`: a local commit by an agent cannot move it, and (c)'s network call is too slow for a hook | Task 6.4 (`mainRef`) |
| O6-4 | Which project files are read from `main` besides the switches, the skill list and the profile (P6 names those three): `rules/`, `lessons.md`; the roles table is on disk (P6) | (a) `rules/` and `lessons.md` from `main`. (b) From disk. (c) `rules/` from `main`, `lessons.md` from disk | (a): they steer agents like the switches do, and a change should pass his answer on its PR | Tasks 6.4, 6.7, 9.10 |
| O6-5 | How a nearer layer's rule text beats a farther one's (answer 3 says "nearest wins" for rules; a rule is prose) | (a) A file of the same name replaces the farther file. (b) Every file loads, nearest last, and the model sees both. (c) Each rule file carries an id line and the id decides | (a): it is checkable by a script and needs no new syntax | Task 6.7 |
| O6-6 | Which files in `.outerkit/` and the personal folder the guard refuses agent writes to (answer 1 says the folder "without his approval"; V4 says "settings files") | (a) The whole `.outerkit/` and the whole personal folder. (b) Only the files that change behaviour: the switch files, `config.json`, `profile.json`, `learned-bypasses.json`, the stage record and the mode record. (c) (b) plus `rules/` and `lessons.md` | (a): it leaves no gap, and an agent that needs a change asks him; the cost is that a builder cannot add a rule file in a feature PR | Task 6.8 |
| O6-7 | How each layer's rules and skills reach each provider (gate G3), and the renaming of a moved skill (a plugin skill is `khubaib:<name>`, a user-level one has no prefix) | (a) Links made by `setup` into each provider's user-level folders, as `setup` links files today. (b) A manifest folder per provider that the provider reads. (c) The personal folder is packaged as a plugin so names keep a prefix | (a) for the two providers he uses in T3 Code, after task 6.10's live results; (c) if 6.10 shows the rename breaks references | Tasks 6.11, 6.12 |
| O6-8 | Where his personal parts live after the move (answer 2: "moves there once"; his marking: "personal is opt-in for anyone else") | (a) Deleted from the outerkit repository once the personal folder is confirmed working. (b) Kept in the repository as an example folder. (c) Moved into his own private repository that is the personal folder | (c) if he wants a history, else (a): the baseline should not carry his preferences, and the repository is public | Task 6.12's second PR |
| O6-9 | Which hook ids are "the quality guards on edit and on commit" held by the eighth-of-eight rule, and whether "a project's own rules win where stricter" stays held (design section 13, inherited) | (a) All six quality ids held, and the stricter-rules rule held as V4 ruled. (b) Only the commit-time ones held; the edit-time ones are advisory. (c) After stage 6b, the held id points to the lint command and CI, and the edit-time scripts are not held | (a) now, as ruled; revisit when 6b says what remains | Task 6.2 (one data edit) |
| O7-1 | Where the setup interview runs, who proves his confirmation, and who commits the files | (a) A skill and command in Claude Code, asking through the question tool: works now, confirmation not provable, he commits. (b) A second T3 Code workflow: his confirmation is recorded as given in the app, a typed result per step, a PR opened by the workflow; needs T3 Code. (c) The shared core with both. Whichever is chosen, a PR that adds `.outerkit/` files is on the gate's deny list (stage 3, Call 3-3) and needs his allowance through `outerkit-allow` | (b) for any file that becomes a control file (V4's reasoning); (a) only as a draft that writes nothing to `.outerkit/` | Tasks 7.2, 7.7, 7.12 |
| O7-2 | How one `.outerkit/` serves a monorepo (R4, the design's section 13) | (a) One `.outerkit/` at the root with the package list in topic 4 and no per-package behaviour yet. (b) A `.outerkit/` per package, nearest wins by path. (c) A root profile with per-package answers for topics 5 to 11 | (a): the interview asks the question and records the answer, and no rule is invented before he uses a monorepo | Not a task; stated in `docs/setup.md` |
| O7-3 | Where proposals come from (W9: "proposed with reasons") | (a) A data table in the baseline: profile condition, proposed item, reason template. (b) An agent proposes freely and a script validates each line. (c) The table for known stacks, the agent for gaps, one validator | (c): the validator of task 7.9 is the same for all three, and the table keeps the common cases testable | Task 7.9 |
| O7-4 | Which role runs the scan's second step and the interview's follow-ups (the roles table has seven roles and none for setup) | (a) The planner role at its `standard` setting. (b) A new eighth role. (c) The session's own model | (a): no new role (a new role is a change to the table he ruled) | Tasks 7.4, 7.7 |
| O7-5 | The citation form for a statement from the git history or an application log (the roadmap says "a file and line") | (a) A commit id, or a log file name and a line range, never text. (b) "from git history" with no pointer. (c) Not shown to him as statements, used only to pre-fill suggestions | (a) | Task 7.5 |
| O7-6 | What "skills install through `skill-add`" means: `skill-add` vets a skill that is already installed and adds it to the tracked inventory through a PR to outerkit; it installs nothing | (a) Proposals name only skills already on the machine (the trusted pool), so nothing needs installing; `skill-add` is used only for the not-vetted search list. (b) Extend `skill-add` to vet and record for a project. (c) He installs a plugin himself, then runs `skill-add` | (a) with (c) for anything new | Tasks 7.9, 8.11 |
| O7-7 | What "written on his yes" means for the lint proposal (L1) | (a) A record in `.outerkit/` that the commit hook and CI read. (b) An edit to the project's own linter config, as a PR through the flow. (c) The exact config lines are shown to him and a chunk is made for the flow to apply | (c): a repository's own config is a normal change and should pass the flow and his review | Tasks 7.9, 7.10 |
| O8-1 | Where the design tokens for a detailed mock come from | (a) A path the profile's `conventions` topic names. (b) Asked once at the first detailed mock and saved to `.outerkit/config.json`. (c) The agent finds a Tailwind or CSS-variable file | (b): it is one question, and a script can check the token names | Tasks 8.1, 8.3 |
| O8-2 | How the guard knows an install is approved (P4) | (a) The guard asks `t3 workflow show` for the run's answer, as the design says. (b) The workflow writes the approved package list to a file after reading `answeredBy`, and the guard reads it. (c) A workflow step runs the install itself after the approval, and the guard stays as it is | (a), if task 8.5's first step shows a hook can find the run and the question's `data`; else (c), which departs from P4's wording "an agent installs" and so needs his word | Task 8.5 |
| O8-3 | How the gate on the git host honours a learned rule, since the rule is in his personal folder, which the host cannot read | (a) The workflow checks the rule locally and records "passed by learned rule <id>" in the stage record it attaches to the PR; the check accepts that record, as it accepts his approvals. (b) The rules are kept in `.outerkit/` (contradicts answer 5c). (c) The host check always asks for his allowance on the PR | (a) | Task 8.7 |
| O8-4 | Where the screenshots of a `critical` PR live (delivery mode, 2026-12-13: an evidence branch publisher, not scheduled) | (a) Build the evidence branch publisher of the 2026-12-13 plan. (b) Attach images to the PR with a script through the git host's API. (c) Keep them in the run's own folder and link the path in the PR | (a): it is already designed and reviewed | Task 8.9 |
| O8-5 | Where the search list's candidates are searched | (a) The marketplaces already added on his machine. (b) A web search by an agent, on his ask. (c) A fixed curated file in the repository | (a) first, (b) only when he asks | Task 8.11 |
| O8-6 | Whether lines count in an allowance kind (his answer 5b: "the number of files and lines"; the design's Call, which stage 3's `allowanceKind` follows, lists files only) | (a) Files only, in the design's buckets. (b) Files and lines, with buckets he sets. (c) Lines only | (b), since 5b is his; the line buckets are his to name; the change is to stage 3's function | Task 8.6, and stage 3's task 3.7 |
| O8-7 | Which role makes the QA report | (a) The code reviewer, from another vendor than the builder (PD14: "build by one, QA by another"), with the UI reviewer adding screenshots where the mode has one. (b) The UI reviewer. (c) The PR handler | (a): it exists in all four modes | Task 8.9 |
| O9-1 | The source of "work in progress by stage" on the dashboard | (a) The stage record file the workflow writes (stage 3's format). (b) Queries to T3 Code (`t3 workflow`), which need the app running. (c) Chunk status from the plan folder only, no stage | (a) | Task 9.1 |
| O9-2 | How a process that is not a workflow (the dashboard) asks for an approval recorded from the app, and whether that approval also serves as the PR allowance of P5 that a project-layer PR needs (stage 3's `outerkit-allow`) | (a) The dashboard starts a small approval workflow run that asks him in the app and, on an app answer, runs the apply step. (b) The dashboard shows a command; he runs it, and it starts the same workflow. (c) The change waits, and the next workflow run of any kind asks first. And for the allowance: (i) he is asked twice, (ii) the approval workflow posts the allowance by stage 3's route | (a); for the allowance (i), since an allowance is for one PR and the design does not say one answer stands for two | Tasks 9.5, 9.6 |
| O9-3 | What stops code before a confirmed profile (the first eval scenario) | (a) The flow's first step refuses to start without a profile on `main`. (b) A hook denies code edits in any session in a repository with no profile. (c) No scenario until he wants the rule | (a): it is part of "the workflow's order" and cannot trap plain sessions in repositories that never used outerkit setup | Task 9.9 scenario 1 |
| O9-4 | What proposes a lesson, from what, how often, and what the destination "a new guardrail" writes | (a) A script only: counts facts and fills a template sentence. (b) A model step reads the review and QA results and writes the sentence. (c) A script decides when, a model words one sentence, both validated. For "a new guardrail": the lesson goes to the project's lessons with a note, or becomes an issue on his word, never code | (c), with the trigger table (`lesson-triggers.json`) filled from his numbers (he gave 3 for allowances, none for findings); the guardrail destination writes the lesson text only | Task 9.11 |
| O9-5 | How each provider reads a `lessons.md` | (a) A hook adds the text at session and subagent start where the provider's `caps` allow. (b) The text is linked into each provider's rules file (needs O6-7). (c) Only workflow roles get it, in their briefs | (a) plus (c) | Task 9.10 |
| O9-6 | Who writes the log line "a role started, with its level and vendor" (design section 9, and the third eval scenario). The workflow runs in T3 Code, not in a hook, and no task of stage 5 writes it | (a) A workflow `step` runs a small command (`node plugins/khubaib/lib/log-event.mjs`) that calls `append`, before each agent step. (b) The eval reads the workflow run's own record (`t3 workflow show`) for the role's model instead of the log (departs from W7, "read from the log"). (c) The hooks already log `model` on a thread's events, so the eval infers the level from that | (a): one small command, and the log stays the one evidence | Task 9.9 scenario 3; one small task in stage 5's workflow |

Inherited from the design's section 13 and built as its Calls say, for his confirmation: the exit
"not decided yet" for a setup topic and the follow-up rule for "interviews aggressively" (C7-2); which
of a mode's settings are enforced and which only advised (stage 5's plan); the PR template.

---

## Every Call made in this plan

| # | Call |
|---|---|
| C6-0 | New Node code in `plugins/khubaib/lib/` as flat files so CI's existing glob covers it |
| C6-1 | Switch file shape `{ "version": 1, "switches": { id: "on" or "off" } }` |
| C6-2 | The guardrail ids, and the six non-hook ids for the held rules |
| C6-3 | An invalid layer file is not applied at all, is shown in the first line, and fails `--check` |
| C6-4 | In CI, skill ids are checked by pattern only; on his machine, against the inventory, personal skills and installed plugins |
| C6-5 | "Not a git repository" means no project layer, said in the output |
| C6-6 | A per-session cache of resolved switches, rebuilt when `main` or a personal file changes |
| C6-7 | The wording of the first-line notes |
| C6-8 | A control-file change by him is shown too |
| C6-9 | The guard answers `deny`, not `ask`, on control-file writes |
| C6-10 | The baseline in use is printed as a hash, since the plugin has no version |
| C6-11 | In CI `setup show --check` reads the PR's working tree, so a PR naming a held rule fails its own check |
| C6-12 | `setup layers` links on a terminal yes and refuses non-interactively |
| C6-13 | The ADR takes the next free number |
| C7-1 | The wording of each topic's question |
| C7-2 | Follow up each topic until confirmed or "not decided yet"; "not decided yet" returns at the next profile change |
| C7-3 | The profile's per-topic fields (`answer`, `status`, `sources`, `confirmedAt`) |
| C7-4 | The detection table of the scan (`scan-table.json`) |
| C7-5 | 1 MB limit for application logs; logs yield counts only |
| C7-6 | `.outerkit/tools.json` records plugins and MCP servers |
| C7-7 | "Setting up the workflow" at setup writes the roles table for his confirmation |
| C7-8 | Lines he declines are recorded so they are not re-proposed unasked |
| C8-1 | A mock asked for in `poc` is rough |
| C8-2 | `data-state` markers make a detailed mock's states visible to a script |
| C8-3 | The decision note's format and path |
| C8-4 | A dependency change that needs a note is an added name or a changed version spec, not any edit to `package.json` |
| C8-5 | A dependency file of an unsupported kind fails the note check visibly |
| C8-6 | The guard allows only a package named with its exact approved version |
| C8-7 | Allowance counts live in their own per-repository file, not in the log |
| C8-8 | A criterion declares its re-runnable check on a following `check:` line |
| C8-9 | The copy text of the question page, and its parser |
| C8-10 | The QA report travels as an optional `qa` key of the stage record |
| C9-1 | The dashboard imports stage 2's `plan-folder` helper instead of copying it |
| C9-2 | The dashboard token is handed over in the address fragment and sent in a header |
| C9-3 | The page shell holds no data and the client uses `textContent` only |
| C9-4 | The log gains the field `repo` (the repository key, 16 hex characters) |
| C9-5 | An eval scenario may start a workflow run instead of a thread |
| C9-6 | A `lessons.md` over 4096 bytes is not injected and is named as a problem |
| C9-7 | Lessons of the layers add up, personal then project |
| C9-8 | A project lesson is written through a pull request, a personal one directly after his app approval |
| C9-9 | Evals use each provider's `low` level model |

---

## What this plan does not decide

- The model names: his choice, in the roles file and the levels file only.
- The throwaway repository for the live checks that need a pull request: he creates it or names it
  (as in stage 2, task 2.0).
- Branch protection on `main`: his repository setting, needed by stage 3.
- Whether milestone 7 starts before 6b has landed, since it needs the lint config: the roadmap says it
  needs both.
- Every item under "Open items".

## Not verified

- The command that lists configured MCP servers (task 7.8) and the one that prints T3 Code's workflows
  folder (task 7.12).
- Whether `t3 thread start` passes the caller's environment to the thread (task 9.8's first step), and
  whether a hook process can reach a workflow run's answers (task 8.5's first step).
- Whether Claude Code honours an `@` import in a rules file, whether a user-level skill is renamed
  without the plugin prefix, and whether Grok Build under T3 Code loads a linked skill or rules file
  (task 6.10).
- Whether a module written in TypeScript by stage 2 can be imported from the `.mjs` files here under
  Node 24 (task 9.1, C9-1).
- Every T3 Code workflow primitive named here comes from the stage 2 plan, which took them from T3
  Code's guide as read on 2026-12-19; his installed version is 0.1.16.
- The interfaces marked **Planned** or **Assumed**: they come from a draft plan that nobody but its
  writer has read, and none of it is built.
- `tests/run.sh` line numbers 743 to 749 are those that plan quotes; they were not re-read here.

-- end of plan --

