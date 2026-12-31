# Outerkit roadmap: every milestone, what it delivers, and how it is accepted

**Status:** approved by Khubaib, 2026-12-20 (O-approve-plans). First proposed 2026-12-19, for Khubaib's review before he approves the plan for stages 1
and 2. Built from the accepted design (`docs/architecture/guided-flow-design.md`, section 10) and
his rulings in `docs/architecture/product-direction.md`, including those of 2026-12-19 and
2026-12-20, brought in line in one docs change (O-X-1), with his rulings O-R1 to O-R22 and O-F1
to O-F8 applied to every point that was open. Milestone 1 is built, with two criteria partly met;
nothing else is built.

**How to read it.** Each milestone says what he can do when it is done, and the acceptance
criteria that decide it is done. Each criterion is something a person or a script can check.
Only stages 1 and 2 have a written plan (`docs/plans/2026-12-19-stages-1-2-plan.md`); every
later stage gets its own plan, for his approval, before it is built. A row id in brackets, such
as (O-call-C6-10), names the ruling behind a line. This file is the authoritative acceptance
list: each plan quotes a milestone's list exactly from here and maps its tasks to it.

**Always true, in every milestone.** One task per pull request. Each PR is reviewed by another
provider where one is available, else marked "not cross-reviewed". He merges; nothing merges
without his word, in every mode except `yolo`, where each slice PR merges once CI is green and
the one review runs at the end of the run (O-yolo-merge, O-R2). For the PRs of this build, O-S2-16 says
which ones merge without asking him. Both test suites pass at every merge, with no existing expected value
changed unless he approved the change. No secrets, personal data or local paths in the repository.

---

## At a glance

**Production ready** means that every milestone in this table is done, and Codex support with it (O-S2-185).

| # | Milestone | What he gets at the end | Depends on |
|---|---|---|---|
| 1 | Foundations | Nothing new to use; outerkit can now see and record what its hooks do, under T3 Code too | nothing |
| 2 | First usable flow | He runs a real feature from idea to reviewed PRs through one T3 Code workflow, answering each question in the app, and merges them himself (O-S2-96) | nothing |
| 3 | The gate | Nothing reaches `main` that skipped a step or lacks a stage record; required CI checks decide | 2, branch protection on (CI checks only) |
| 4 | Grok Build guardrails | The same guardrails hold when an agent runs on Grok Build in T3 Code; where Grok cannot ask, a gate denies with the reason | 1 |
| 5 | Modes and the roles table | He picks a mode per piece of work, sets which model does each role, and gets the Design stage with mocks | 2 |
| 6 | Layers | Outerkit gets a version number; his own rules and skills plug in from his folder; each project carries its own and a lock file; held rules can't be switched off | 1, 4, 5 |
| 6b | Lint plugin | His code rules, the `useEffect` rule among them, run as lint rules in editor, commit hook and CI | 1, 2 |
| 7 | Project setup | `outerkit` in a new or existing repo interviews him, shows its understanding with sources, and sets the project up on his yes | 5, 6, 6b |
| 8 | Widen | Dependency choices from options, the full QA report, a local page for providers that cannot ask | 7, 3 |
| 9 | Visibility and learning | A dashboard of the project's state, evals that prove enforcement, lessons that stop repeat mistakes | 3, 5, 6; follows 8 in its lane |

Beside the main line: the router's measured test set, two sizes of brief, `setup doctor --live`,
a release only he approves. Codex guardrails come next
after Claude Code, before milestone 4 (O-S2-168). Later: OpenCode in T3 Code, a Notion copy of lessons.

## Proposed for his review: lanes, so it is usable sooner and built in parallel

His instruction of 2026-12-19 (F5): usable as soon as possible, more ability with each milestone,
and milestones built in parallel where they can be. His ruling L3: the lint plugin comes right
after stage 2, and any guardrail that can be enforced deterministically goes to a linter or CI.
**Ruled 2026-12-19 (F6), "Three lanes, stages 1 and 2 together (Recommended)".** It changes no
milestone's content, only when each starts. **Changed 2026-12-23 (O-S2-15, O-S2-17):** up to five
builders at once, a task that stands alone may start before its milestone, and the lint work starts now.

What each milestone needs, from the design and the stage 1-2 review:

| Milestone | Needs before it can start |
|---|---|
| 1 Foundations | nothing |
| 2 First usable flow | nothing: its code (the workflow and its helpers) uses nothing from stage 1 |
| 6b Lint plugin | stage 2 done (his ruling L3) and stage 1 merged, since its hooks go through the host edge |
| 3 Gate | stage 2 (the stage record and approvals it checks); branch protection on, requiring CI checks only (O-approval-identity) |
| Codex guardrails | stage 1 (the host edge); its plan is still to be written (O-S2-168) |
| 4 Grok Build guardrails | stage 1 (the host edge); after Codex (O-S2-168) |
| 5 Modes and roles | stage 2 (the flow it configures) |
| 6 Layers | stage 1 (state folder, host edge); stage 5 (the project config format); stage 4, which lane A builds first (F6); its own first task, a version number (O-call-C6-10) |
| 7 Setup | stages 5, 6 and 6b (it writes the roles table, the layers, the lock and the lint config) |
| 8 Widen | stage 7, and stage 3 for approved installs |
| 9 Visibility | stages 3, 5 and 6 for the dashboard; evals can start after stage 3 |

Order within each lane (F6); the table above says what each milestone needs.

```
Lane A (hooks)   1 Foundations ---> Codex ---> 4 Grok Build ---------> 6 Layers --+
Lane B (flow)    2 First flow ---> 3 Gate ---> 5 Modes and roles ------^          +--> 7 Setup --> 8 Widen --> 9 Visibility
Lane C (lint)                 \--> 6b Lint plugin --------------------------------+
```

- **First real use** moves from "after stage 1 and 2" to "when stage 2 is done", because stage 1
  and stage 2 run at the same time in lanes A and B.
- **Each lane's next milestone adds ability he can use:** lint feedback in his editor and CI
  (6b), the gate on `main` (3), Grok Build guarded (4), modes, model choice and mocks (5), his own
  layers (6), setup in any repository (7).
- **Three lanes, and at most five builders at once** (O-S2-15; F6 had one builder per lane). Two
  builders never edit the same files, and two
  lanes never edit the same files: lane A works in `plugins/khubaib/` and `agent-guard/`, lane B
  in `workflows/` and CI, lane C in a new lint plugin folder. Files other lanes need are owned by
  lane A alone: `hooks.json`, `agent-guard/guard.mjs` and the wiring in `plugins/khubaib/lib/`.
  Another lane builds its script in its own folder and hands it to lane A to wire in (O-F4).
- Stage 1 and stage 2 run at the same time (F6), which changes V3's order.

---

## 1. Foundations

**He gets:** no new feature. Outerkit's hooks now speak to any provider through one host edge,
keep state in one folder, and log each decision, so every later stage can be built and proven.

**Accepted when:**
- [x] A state folder exists at the rule he ruled (`$OUTERKIT_STATE_DIR`, else
      `$XDG_STATE_HOME/outerkit`, else `~/.local/state/outerkit`), and `setup uninstall` removes
      it only when it holds outerkit's marker.
      Evidence: [PR 62](https://github.com/KhubaibQaiser/outerkit/pull/62), with tests for both.
- [x] All six hook scripts read their input and write their reply through the host edge. Every
      test that existed before passes with no expected value changed. Each hook is no more than
      5 ms slower.
      Evidence: [PR 63](https://github.com/KhubaibQaiser/outerkit/pull/63). Test edits were
      setup only (O-S1-3). Its timing table was measured on one Mac, before the log was added.
- [ ] Each hook decision writes one line to the log, with ids and rule names and never prompt
      text or paths. `setup doctor` shows when each hook last fired.
      Partly met, so not ticked. [PR 65](https://github.com/KhubaibQaiser/outerkit/pull/65) does it
      for every plugin hook. The safety guard is not logged yet: it is installed apart from the
      plugin, and the plan makes that a follow-up (ADR 0008).
- [ ] In a T3 Code thread started by command, a dated note shows a log line, or "never", for
      every hook, and whether a hook sees T3 Code's variables.
      Partly met, so not ticked. The baseline note of 2026-12-21 (a local note, not in this
      repository) has a line or "never" for every plugin hook, but only "not logged yet" for the
      safety guard. A hook process receives at least one of `T3CODE_CLI_PATH` and
      `T3CODE_DESKTOP_HOST_SCOPE`; task 2.0 finds out which.
- [x] ADR 0004 (the host edge) is written, status proposed.
      Evidence: [PR 64](https://github.com/KhubaibQaiser/outerkit/pull/64).

## 2. The first usable flow (unenforced)

**He gets:** he starts one T3 Code workflow for a feature. It aligns with him, writes a plan with
diagrams, breaks it into chunks, builds up to three chunks at once in separate worktrees, opens
a PR per chunk, has another provider review each, waits for CI and fixes failures, and asks him
"merge, changes needed, or stop" for each green PR. Mode is fixed to `standard`; models are set
in one file by hand.

**Accepted when:**
- [ ] Task 2.0's checks pass on his T3 Code. The test of 2026-12-20 already showed: a failed step
      pauses the run and resumes; an agent timeout comes back as data; three agents run at once;
      the PR wait and the merge work, and the merge acts as his account; the CI-fix loop works; a
      desktop notification arrives; a restart kills the running command and the run survives;
      T3 Code follows a link in its workflows folder (design, section on T3 Code workflows).
      Still to check: every open box under task 2.0 in the stage 1 and 2 plan.
- [ ] One live run on a real piece of work he chooses, from Align to PRs he merges himself, with every
      approval question answered by him in the app. A dated note records each step, approval, PR,
      review and merge.
- [ ] He merges each PR on GitHub, and that merge is his approval (O-S2-96, O-S2-192). Every other
      approval is a workflow `ask` answered in the app and recorded by the workflow; a store key or a
      signal is never a gate (O-store-gate). The record is not treated as proof that no agent
      answered (O-approval-identity).
- [ ] Workflow agents never ask the person directly: open questions go in their returned result,
      and the workflow asks through its own `ask` step (O-workflow-ask).
- [ ] A repository is asked once before code goes to another vendor; on no, the review falls back
      to the builder's vendor and the PR says "not cross-reviewed".
- [ ] The workflow asks once per repository which project tracker to use, or none. With one, each
      chunk is an issue there whose state follows the work; the plan and acceptance criteria stay in
      the repository (O-S2-9). One small agent copies the workflow's list into the tool through its
      connector, so any tool with a connector can be used; labels show the models (O-S2-12, O-S2-13).
- [ ] When a provider reaches its limit, the workflow pauses that work and asks him; it never
      switches provider by itself, reviewers included, and the limit does not count as a failed
      try (O-S2-7, O-S2-8).
- [ ] The same question comes for an outage or an API error, and also when an agent can't start or
      takes too long. It suggests a model of the same level at another provider, and lists the
      providers available (O-S2-169). Built for the providers of
      `roles.json`; a builder keeps its tries first. Finding the available providers is not built.
- [ ] The workflow writes the plan folder's path and the thread's role into a marker
      file in the worktree's git folder (O-S2-61), and the guard stops agents editing it; a hook that finds no
      marker treats the thread as not part of a workflow (O-R11, O-F5).
- [ ] The hook that replaces the ask rule in workflow threads is built here, with the first
      workflow (O-R9, O-workflow-ask).
- [ ] Each feature has `docs/plans/status/<work>.md`, and each chunk PR updates only its own entry
      in it, on merge. `docs/plans/STATUS.md` is generated from those files on read by a
      command the workflow and the dashboard run, and is never committed (O-F1, O-G2).
- [ ] The helper tests run and pass in CI.
- [ ] He says the flow is usable, and what he wants changed before stage 3.

## 3. The gate

**He gets:** the rules hold even if an agent goes around the workflow. A PR that skipped a step,
touched files its stage may not touch, or lacks a stage record cannot be merged. Agents act on
GitHub with his login, so GitHub cannot prove his approval; his approval is the workflow's
recorded answer in the app, and the required CI checks decide (O-approval-identity).

**Accepted when:**
- [ ] Branch protection on `main` requires the gate's check (`outerkit-gate`, folder `gate/`),
      the acceptance re-run job's check, and the project's CI checks. It cannot require an approving review, and the docs say so
      (O-approval-identity, O-call-3-1).
- [ ] The stage record is a file in the plan folder merged to `main` by the plan PR, plus a
      marked PR comment the workflow writes for the chunk PR's final approval (O-3-1).
- [ ] The check fails a PR that changes files outside its stage's allowed paths. A build may
      change anything except `.outerkit/`, the gate, CI workflows, other chunks' files,
      dependency manifests and lock files, environment and secrets files, and lint and test
      configuration (O-3-3, O-call-3-3b). In the plan folder a chunk PR may change only its own
      chunk file, and in the feature's status file only its own entry (O-F1). It also fails a PR
      with no stage record and no allowance.
- [ ] CI re-runs each chunk's acceptance checks: a `check:` command per criterion, plus the
      whole suite and lint; criteria without one are listed as not re-run (O-3-4). It never reads
      results an agent wrote.
- [ ] The gate job only reads data; PR code runs only in a separate read-only job with no
      secrets (O-call-3-2). Other repositories call outerkit's public CI workflow at a pinned
      commit (O-3-8). A project's caller workflow runs on `pull_request_target`, branch
      protection pins the required check to GitHub Actions, and a live test PR that edits the
      caller must fail (O-F3).
- [ ] The local commit script binds his own commits too, and a fault in the gate blocks every
      commit with no override; CI with branch protection is the check nobody can skip (O-3-7).
- [ ] A PR made outside a workflow passes only with an allowance, logged with its kind. Outerkit
      starts a one-question workflow for that PR, and his answer in the app is the allowance; it
      replaces the GitHub-approval allowance of O-3-5 (O-R1).
- [ ] A `yolo` stage record carries no merge approval; the gate reads the mode (O-R3). The plan
      folder's `mode` file is written before the plan PR merges, and CI fails any later PR that
      changes it (O-R7, O-F2). Each feature's status file may change only in its own entry (O-F1).

## 4. Grok Build guardrails

**He gets:** when T3 Code runs Grok Build, outerkit's guardrails block and warn the same way they
do in Claude Code, or the support table says exactly where they are weaker. Grok Build does not
honour `ask`, so its gates deny with the reason.

**Accepted when:**
- [ ] A `cursor` entry in the host edge, with a contract test from recorded real inputs kept in
      `plugins/khubaib/lib/fixtures/cursor/` (no email or other personal data kept in fixtures)
      (O-call-4-1).
- [ ] Each guardrail that exists for Claude Code either works under Grok Build or its row names
      why not. The support table is created in this milestone with Grok Build rows and "not
      supported yet" for the other providers (O-call-4-5).
- [ ] Tested live under T3 Code: a hook blocks a shell command and a file write. `ask` is not
      honoured, so a Grok Build gate that would ask denies with the reason (O-4-2, tested
      2026-12-20).
- [ ] Hooks are one committed hooks file in each project, in Grok Build's format and reusing the
      Claude Code scripts. Each entry is marked so `setup` adds and removes only its own
      (O-call-4-2, O-call-4-4). The probe of O-4-1 still runs, with his yes: back up, add one
      probe, restore.
- [ ] A fault in a commit gate blocks; a fault in an edit check or a reply hook warns. Every
      entry whose fault must block sets `failClosed` (O-call-4-3).
- [ ] Each deterministic check runs in the local lint or pre-commit hook and again in CI,
      whichever provider made the change; no provider has its own enforcement path (O-4-3).

## 5. Modes and the roles table

**He gets:** at the start of each piece of work he is asked the mode (`critical`, `standard`,
`yolo`, `poc`), with his last one pre-selected. Each mode runs the stages and depth he ruled,
the Design stage with its mock levels among them (O-5-2). He sets which level and provider does
each of the seven roles, per mode, per project.

**Accepted when:**
- [ ] Four modes, each running the stage table he ruled (P2). One `modes.json` in the repository
      is copied beside the installed workflow, and a CI test fails if the copies differ (O-5-1).
- [ ] Seven roles on three levels, each with provider and vendor, in one `levels.json` with an
      entry per provider instance (O-call-5-3); the starting table as he corrected it; agents at
      once 3, 3, 4, 4 (P3). A review by "another provider" compares vendors (O-call-5-8). The old
      builder and reviewer settings per mode are removed and `effort` stays (O-call-5-2).
- [ ] The mode is asked once per piece of work and recorded in the work's `mode` file, a small
      JSON file with the mode and an optional deadline end time, which only the workflow writes,
      before the plan PR merges (O-call-5-7, O-F2). On both providers a hook knows a thread
      belongs to a workflow run by the workflow's marker file, which names the plan folder and
      the role; the `mode` file is read from that folder (O-5-4-result, O-R11, O-F5). In such a
      thread the ask rule is replaced and open questions go in the returned result
      (O-workflow-ask).
- [ ] A change that weakens a reviewer takes effect only after his approval in the app. The first
      run in a repository asks him once to approve the reviewer rows (O-call-5-9); the store
      holds the value only and his app answer is the approval (O-R4). A project with
      no config file stops the run, naming the file and how to create it (O-call-5-5). A retry
      runs on the next level above the builder's, same provider, and none at `frontier`
      (O-call-5-4).
- [ ] The line a hook adds to every prompt states the mode and anything switched off; before
      layers exist it lists roles set to none and reviews that ran same-vendor (O-5-7,
      O-call-5-11). `/khubaib:mode` prints each role's level and the model it maps to, read from
      the levels file (O-call-5-10).
- [ ] A workflow step writes a "role started, level, vendor" line to the log, with decision value
      `role-started`, before each agent step, where roles are started per mode (task 5.5). It
      has a test (O-9-4/5/6).
- [ ] The send-back cap holds once per check per turn.
- [ ] The Design stage is built here (O-5-2): a rough grey-box page or a clickable flow, by mode,
      and it waits for his approval. `poc` is rough by default and detailed on request;
      detailed mocks carry `data-state` markers for loading, empty and error states that a
      script checks (O-call-C8-1, O-call-C8-2). `critical` writes `design.md` in the plan folder
      before `plan.md` (O-5-3). Mocks stay in `.outerkit/design/`; the `.outerkit/` guard has one
      exception, the designer role, which may write there, and this milestone creates the folder
      if setup has not (O-R8).
- [ ] `yolo` asks for a deadline with four choices: none, 24h, 48h, or a typed end time
      (O-call-5-6). Its settings are the ones he ruled: questions batched at slice end, no new
      tests, main state of each screen with one end pass for UI evidence, local checks on touched
      packages, one review at the end of the run, docs and findings once at the end, high
      subagent effort, short question briefs (O-yolo-decisions, O-yolo-tests, O-yolo-ui,
      O-yolo-local, O-yolo-review, O-yolo-docs, O-yolo-findings, O-yolo-effort, O-yolo-brief).
      Existing tests still pass before merge. Each slice PR merges when CI is green; the one
      review runs at the end of the run and its fixes go in a last PR (O-R2). The held rule
      reads "merge needs his word, in every mode except `yolo`" (O-yolo-merge). In `critical`, `standard` and `poc` he reviews and merges each PR himself.
- [ ] Each slice PR in `poc` gets one review round (O-5-5). Until a publisher exists, the PR says
      "UI evidence: not produced" (O-5-6). Questions batched at slice end are asked one after
      another, each with a short brief (O-5-8).
- [ ] The rest of the delivery mode's settings (docs, brief, findings, local checks, review
      timing, the PR body's "Skipped in" lines) work as he ruled. Workflows by task type are not
      built until he has used the flow on real work (O-5-9).

## 6. Layers

**He gets:** outerkit has a version number. He drops a skill, rule or guardrail into
`~/.config/outerkit/personal/`, runs `setup`, and it works in every provider. Each repository
carries its own `.outerkit/` and a lock file. The nearest layer wins, except the held rules,
which nothing can switch off.

**Accepted when:**
- [ ] First task (6.0): outerkit gets a version number (`version.json`, O-S2-19) and a
      `versions()` function before any layer work, so the project lock can record it. The
      release workflow stays the separate Release item (O-call-C6-10, O-F8).
- [ ] Baseline, personal and project layers load; project beats personal beats baseline. A rule
      file in a nearer layer replaces the file of the same name in a farther layer (O-6-5). An
      invalid layer file is ignored and its error shown in the session line, and checks fail
      until it is fixed (O-call-C6-3). Outside a git repository outerkit says so and continues
      with the other layers (O-call-C6-5). The switch cache is rebuilt when the project or
      personal files change on disk (O-call-C6-6).
- [ ] A switch in `guardrails.json` or `skills.json`, shaped `{"version": 1, "switches":
      {"<id>": "on" or "off"}}`, turns a guardrail or skill on or off; one naming a held rule is
      refused and reported (O-call-C6-1). An unknown switch id is treated like an invalid file:
      the file is ignored and the error shown (O-R13). The six quality guards are held; the "stricter" rule
      is not a guardrail id (O-6-9, O-call-C6-2). `always` is an optional `always: true` on a
      skill's entry in `skill-inventory.json` (O-6-2).
- [ ] Every project setting, skill list, profile, `rules/` and `lessons.md` is read from the
      files on disk, never from `main` (O-6-3/4). In CI the check reads the PR's own files
      (O-call-C6-11); locally, hooks and the workflow read the main checkout's `.outerkit/`, found
      through the marker file, so builder worktrees see his latest settings (O-F7).
- [ ] Every guardrail switched off is named in the per-prompt line with its layer. The line also
      says when the installed baseline differs from the lock; he adopts a change by command
      after reading the diff (O-6-1). A change to his own control files is shown next session
      like any other (O-call-C6-8).
- [ ] The guard refuses agent writes it can see to the whole `.outerkit/` folder, the whole
      personal folder, the stage record and the mode file (O-6-6); the plan-folder `mode` files
      join the protected list, and the workflow step writes each one before the plan PR merges
      (O-R7, O-F2). The one exception is the designer role, found from the marker file, which may
      write under `.outerkit/design/` (O-R8, O-F5). The refusal names
      the file and says the change is his (O-call-C6-9).
- [ ] Each project commits `.outerkit/outerkit.lock`, written only by setup and update, and
      agents cannot write it. It records the outerkit and baseline versions and every skill,
      plugin and MCP server with source and version, plus a `declined` list. CI checks switch
      names against it, and his machine checks that what is installed matches it
      (O-project-lock, O-call-C6-4). There is no `tools.json` (O-call-C7-6).
- [ ] Layers reach each provider: a layer's skills are linked into Claude Code's user folder, and
      skills and rules are copied into Grok Build's user skills and rules folders. `outerkit
      update` rewrites the copies, and `setup` check flags a copy that has drifted
      (O-6-7-result). Links are made only after his yes at a terminal prompt, and refused from a
      script or agent (O-call-C6-12). A project's `rules/` reach providers the same way as
      layers: links for Claude Code, copies for Grok Build (O-R16).
- [ ] A skill moved to the personal layer takes a plain name, with references updated in the same
      PR (O-R16). Where two `.outerkit/` folders exist in a monorepo, the nearest wins for the
      whole folder (O-R15).
- [ ] `setup show` prints what is in force and where each line came from.
- [ ] His current personal parts have moved to `~/.config/outerkit/personal/`, a private git
      repository of his, and are removed from outerkit's public repository once it works;
      nothing of his rules changed meaning (O-6-8). The React gate is not moved: it stays in the
      plugin until task 7.15 removes it, and personal guardrails live as lint rules (O-F6). The layers ADR takes the next free number
      (O-call-C6-13).

## 6b. Lint plugin

**He gets:** his code rules run as lint rules everywhere the project's linter runs, for anyone,
with or without outerkit. Outerkit's core stays language-neutral; a stack without rules of his
gets its standard linter at setup (O-call-6b-1).

**Accepted when:**
- [ ] One shared ESLint config package turns on existing rules, and a small outerkit plugin,
      published to npm with his go for each release, holds five custom rules
      (O-S2-55): `outerkit/one-component-per-file` (holds the
      small-component allowance), `outerkit/no-unnamed-effect`,
      `outerkit/effect-needs-outside-system`, `outerkit/no-barrel-index` (holds the exceptions)
      and `outerkit/use-tw-merge` (O-lint-shape, O-6b-2, O-call-6b-5, O-call-6b-7, O-S2-30).
- [ ] A `useEffect` or `useLayoutEffect` in any file other than a `use-*.ts` hook fails. In a
      hook the effect's function needs a name that says what it keeps in step (O-S2-29). An effect that only
      calls setters, local functions and pure built-ins is flagged by syntax; other bad shapes
      come from the existing plugin's strict config (O-6b-6/7, O-call-6b-8). A component file
      is the existing guard's definition (O-call-6b-6).
- [ ] The commit hook, the after-edit hook and CI run one runner, the nearest `package.json`
      `lint` script. CI runs it in the gate's job, so branch protection requires it. An agent's
      commit is blocked when lint fails or the hook breaks; after an edit it warns (O-6b-8/9,
      O-call-6b-11, O-call-6b-12).
- [ ] Every ESLint rule fails the build. knip reports dead exports in CI without failing. A CI
      script checks file placement over the whole repository (O-call-6b-10, O-6b-5), and the
      folder layout where the project has it on (O-S2-57 to O-S2-59).
- [ ] The linter reports every violation, old and new; there is no baseline and no suppression
      list (O-6b-10).
- [ ] Nobody may disable a lint rule (O-S2-28): the shared config ignores every disable comment and
      lint fails on one, and the Claude Code and Grok Build edit hooks deny an agent edit that adds
      one (O-6b-1, O-R5).
      Until that edit hook exists, the no-workarounds guard already blocks agents' ESLint disables,
      `@ts-ignore` and `@ts-nocheck` (PR #66, ruling of 2026-12-20).
- [ ] The four React hook checks keep running until setup has installed the linter in every
      project he uses, and both give the same verdicts (O-6b-3). A task after milestone 7 removes
      them: once he confirms every project has the linter, one PR removes the hook checks
      (O-R12). The reply and question checks
      stay hooks, and React rule 8 stays skill advice (O-call-6b-3, O-call-6b-2).
- [ ] Each rule has tests with passing and failing examples, run in their own workflow file
      `lint-plugin.yml`; `ci.yml` is unchanged (O-call-6b-4).
- [ ] Database and backend checks before commit: squawk, sqlfluff, a secrets scanner, and
      Semgrep and typescript-eslint rules for string-built SQL and swallowed errors, run by a
      pre-commit hook runner. In CI against a migrated database: a pgTAP row-security test and
      Supabase's advisors. Outerkit's "new table without row security" rule stays at commit
      time. He picks each package and version; the swallowed-error rules are written and tested
      (O-6b-4, the second row).
- [ ] The names and small numbers of this milestone (the shared ESLint config package and the
      placement script) are proposed by the builder in the PR, and he adjusts them in review
      (O-R20).

## 7. Project setup

**He gets:** in a new repository, outerkit interviews him on twelve topics until each has an
answer or his own "not decided yet". In an existing one, it reads the repository, shows what it
understood with the file behind each point, and asks about every gap. On his yes it writes the
profile and proposes the skills, guardrails, linter and workflow settings for the project.

**Accepted when:**
- [ ] The interview runs as a Claude Code skill and command for plain sessions and as a T3 Code
      workflow, on one shared core. In the workflow his confirmation is recorded as given in
      the app; in a plain session it is not provable (O-7-1). It uses the model of the session
      it runs in, not a role from the roles table (O-7-4).
- [ ] The interview covers all twelve topics and ends with each confirmed or marked by him. A
      topic marked "not decided yet" is asked again at the next profile change (O-call-C7-2).
- [ ] For an existing repository, every statement shown has a source: a file and line, a commit
      id, or a log file name and line range, never quoted text, or says "not found, asking
      you" (O-call-C7-3, O-7-5/7). The git history and application logs are read; a log above
      5 MB is skipped and named with its size (O-call-C7-5). The detection rules are a
      reviewable data table (O-call-C7-4).
- [ ] The profile is written to `.outerkit/profile.json` only after his confirmation.
- [ ] One list of proposed skills, plugins, MCP servers, guardrails and lint rules, each with a
      reason citing the profile; written on his yes. A data table maps profile facts to
      proposals for known stacks, an agent proposes for gaps, and one validator checks every
      line (O-7-3). Proposals name skills already on the machine; for a new skill he installs
      it and `skill-add` then vets and records it (O-7-6). He installs plugins and MCP servers
      himself; outerkit records them only in `.outerkit/outerkit.lock` (O-call-C7-6). A declined
      proposal goes in the lock's `declined` list and is not offered again unasked
      (O-call-C7-8). Setup writes the starting roles table for his confirmation and no mode
      (O-call-C7-7). The proposed lint config lines are shown to him and applied through the
      flow as a normal reviewed change (O-7-5/7).
- [ ] Each package in a monorepo may have its own `.outerkit/`; the nearest one by path wins,
      above the repository root's (O-7-2).
- [ ] Setup creates a fixed layout (the step the design calls `outerkit init`): `.outerkit/design/` for tokens and mocks, the plan
      folder, and evidence screenshots under the work's plan folder (O-8-1/4/5).
- [ ] `setup` installs the workflow into T3 Code's workflows folder with his yes, as a copy of
      outerkit's shipped files, and only while no run is open (O-S2-194).
- [ ] To a project with a database, setup proposes the database checks of O-6b-4 as proposals he
      accepts or declines; declined ones go in the lock's `declined` list (O-R17).
- [ ] `setup profile review` compares with the last committed profile, and the files setup writes
      go through a PR he merges (O-R18).
- [ ] The builder proposes in the PR, and he adjusts in review: the evidence screenshots folder
      name, the design tokens file, where `outerkit update` lives and what it prints, the lesson
      trigger numbers and the profile-refusal log line (O-R20).

## 8. Widen

**He gets:** the rest of the flow he described: dependencies chosen from two or three options,
and a QA report that counts criteria with proof. The Design stage and its mocks moved to
milestone 5 (O-5-2). Learned shortcuts are not built (O-8-3).

**Accepted when:**
- [ ] A new or changed dependency comes with a decision note at
      `docs/plans/<work>/decisions/NN-<package>.md`: two or three options with trade-offs,
      ending `Chosen: name@version`. A lock-file-only change needs no note, and a dependency
      file the check cannot read fails visibly until that kind is supported (O-call-C8-3,
      O-call-C8-4, O-call-C8-5, P4).
- [ ] Once he approves in the app, an agent may install exactly that package at exactly that
      version. The dependency-file protection lifts only for the package and version in the
      approved note's `Chosen:` line (O-R6). The guard reads the workflow's record of his answer;
      if a test shows a hook cannot, this returns to him (O-8-2, O-call-C8-6).
- [ ] No learned bypass rule is built, locally or in CI; any change to a rule is made through
      `outerkit update` (O-8-3). His allowance for one piece of work stays; each allowance is
      logged and no count file is kept (O-call-C8-7).
- [ ] Each PR carries a QA report made by the code reviewer, from another vendor than the
      builder; the UI reviewer adds screenshots where the mode has one (O-8-7). It counts
      criteria passed out of total with proof, the share machine-checked, and what only he can
      check. It travels as an optional `qa` key in the stage record, and CI re-runs its
      `check:` lines, whose results are what count (O-call-C8-10, O-call-C8-8).
- [ ] The search list of skill candidates is a web search each time; results are marked not
      vetted and go through `skill-add` after he installs one (O-8-5).
- [ ] Where a provider cannot ask questions, a self-contained local page with a "Copy answers"
      button asks for it. The copied text is a header line, then one line per answer, and a
      wrong question set is rejected (O-call-C8-9).

## 9. Visibility and learning

**He gets:** a dashboard of the project's state that also lets him set models per role; evals
that prove the rules are enforced; lessons that stop a mistake happening twice.

**Accepted when:**
- [ ] `setup dashboard` shows the profile, tools from the lock, work in progress by stage and
      chunk (read from the stage record and the status files), modes and roles with their models,
      guardrails by layer, lessons, when each guardrail last fired, the last eval run, and which
      stage exits are real checks. It imports stage 2's plan-folder code and never copies it
      (O-9-1/3, O-call-C9-1).
- [ ] The workflow's first step refuses to start in a repository with no confirmed profile
      (O-9-1/3).
- [ ] It saves roles-table changes at once. Switching a guardrail off or weakening a reviewer
      starts a short approval workflow that asks him in "Needs you" and, on his answer, applies
      the change and logs it (O-9-2). A project switch change is written directly on his app
      answer, like project lessons, shown next session, and CI checks held rules (O-R19). Held
      rules cannot be switched; every write is logged and announced.
- [ ] The dashboard runs on localhost only, with a per-run token handed over in the URL fragment
      and then sent in a header, never stored or logged, and an origin check. It serves a fixed
      set of pages with no path lookup, content built as text only (O-call-C9-2,
      O-call-C9-3). Each log line carries a 16-character repository key and no path
      (O-call-C9-4).
- [ ] `setup eval` runs the scenario set through T3 Code and reports pass or fail per scenario and
      provider, from the log, with no model judging. A scenario may start a workflow run,
      cancelled once the expected lines appear or time runs out. It uses each provider's `low`
      level (O-call-C9-5, O-call-C9-9).
- [ ] A mistake found in review, QA or repeated allowances yields a proposed lesson. A script
      decides when a lesson is due, a model words one sentence, and his yes in the app writes
      it directly to the right layer, where the guard and CI protect the file (O-9-4/5/6,
      O-call-C9-8). Personal and project lessons both apply, personal first, each labelled by
      layer; a `lessons.md` over 4096 bytes is not added and is named as a problem
      (O-call-C9-7, O-call-C9-6).
- [ ] A hook adds `lessons.md` at session start where the provider allows it, and workflow
      briefs include it. The "role started, level, vendor" log line is built in milestone 5
      (O-9-4/5/6).

---

## Beside the main line

| Item | He gets | Accepted when |
|---|---|---|
| Router test set | The skill router's accuracy measured on 120 labelled prompts | Rates reported; any change to the router keeps or beats them |
| Two sizes of brief | Short briefs for small questions | Three sections, with checks that send a code decision back to the full brief |
| `setup doctor --live` | One command proves each provider's guardrails fire under T3 Code | A support row reads "verified" only from it |
| Release | A release only he approves; it also publishes the lint plugin to npm (O-6b-2). The version number itself moved to milestone 6 (O-call-C6-10) | The release workflow needs his approval |

## Not on this roadmap yet

- OpenCode in T3 Code: when he uses it there.
- A Notion copy of lessons.
- A publisher for UI evidence images, as its own later milestone (O-5-6).
- Workflows by task type: decided after he has used the flow on real work (O-5-9).
- Learned bypass rules: not built (O-8-3).
- What he said he will come back to: the PR template, and more on models, flow and providers.
