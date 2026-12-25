# Outerkit implementation plan: roadmap milestones 6b (lint plugin), 3 (the gate), 4 (Grok Build guardrails) and 5 (modes and roles)

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` to
> run this plan task by task. Steps use checkbox (`- [ ]`) syntax. Read "How the build runs" and
> "Lanes, files and overlaps" before any task. A task marked **Blocked** does not start until the
> decision it names is made.

**Status:** approved by Khubaib, 2026-12-20 (O-approve-plans). First proposed, drafted 2026-12-19 and rewritten 2026-12-20 to agree with every ruling in
`docs/architecture/product-direction.md` (O-X-1), then brought in line with his rulings O-R1 to
O-R22 of the same day and with his final-review rulings O-F1 to O-F8. Khubaib approves it before
any task starts. Nothing here is built.

**Built from:** `docs/architecture/guided-flow-design.md` (design version 3, accepted by him on
2026-12-19). His words are in `docs/architecture/intended-direction.md` and his rulings in
`docs/architecture/product-direction.md` (answers 1 to 14, W1 to W12, V1 to V8, P1 to P8, F1 to
F6, L1 to L3, and the O-* rows of 2026-12-19 and 2026-12-20, which win over an earlier row where a
row says so; O-F1 to O-F8 are the last rows). The milestones and their acceptance criteria are those of `docs/plans/roadmap.md`,
copied below. Where this plan and the design differ, the design wins and this plan is wrong.

**Reuses:**

- `docs/plans/2026-12-19-stages-1-2-plan.md`: its interfaces are kept as they are (`roles.json`,
  `roles.ts` with `readRoles` and `reviewPlan(roles, consented)`, `plan-folder.ts` with
  `readChunks` and `setChunkStatus`, `retry.ts` with `nextAttempt`, `briefs.ts`, the workflow's
  steps and unique step names, the workflow `store`, the host edge, the log, the state folder).
- `docs/plans/2026-12-17-implementation-plan.md`: DM-1 to DM-4 and W1-3 (milestone 5, changed as
  each task says), the M6 and GB outlines (milestones 3 and 4), and W1-6 (the support table).
  Milestone 5 replaces DM-1 to DM-4, as the design says; each of its tasks names what it reuses.
- `docs/delivery-mode.md`: its rulings and knob table, kept as he ruled them except what section 12
  of the design lists.

Every Call and Open item of the first draft now has a ruling. Each became plain plan text with its
row id in brackets, for example (O-call-3-1). "Ruled since the draft" at the end lists the ids. Two
Calls have no ruling and stay marked **Call**: they are the writer's choice and his to correct. His
rulings O-R1 to O-R22 then settled every point the rewrite left open except one. That one is
listed in "Open after the rewrite", and a task that depends on one is marked **Blocked**. Text that
follows an O-R or O-F row carries its id in brackets.

His instruction of 2026-12-19 (F5), which this plan follows: "make sure that no rules are
invented. If there is any confusion, ask me. Don't invent rules or don't override any any rules
silently."

---

## Goal

Four milestones, built in three lanes at the same time (F6), each adding ability he can use:

- **6b, lint config and plugin (lane C):** his code rules, the `useEffect` rules among them, run as
  lint rules in the editor, the commit hook and CI.
- **3, the gate (lane B):** nothing reaches `main` that skipped a step or lacks his approval.
- **4, Grok Build guardrails (lane A):** the same guardrails hold when an agent runs on Grok Build
  in T3 Code.
- **5, modes and roles (lane B, after 3):** he picks a mode per piece of work and sets which model
  does each role.

## Global constraints

- Node 24 built-ins only in outerkit's own code. The lint plugin cannot work without ESLint. He
  picks each package and its version for the lint work (O-6b-1), and nothing is installed before
  he does. No other new dependency without his choice from two or three options (design section 5).
- Every test that exists at a task's base passes with no expected value changed. Several tasks
  below must change the pins in `tests/run.sh` (lines 743 to 749 at the base of this plan: the
  list of events, the count of hook commands (eleven), the path pattern every command must match
  (`"${CLAUDE_PLUGIN_ROOT}/skills/.*\.mjs"`, which a script under `plugins/khubaib/lib/` does not
  match), and the `PreToolUse` groups checked by index: group 0 the Bash commit gates, each ending
  `--commit-hook`, group 1 the question guard). Such a task names which of these it changes, states each old and
  new value in its PR body and waits for his word before it merges. This is the one allowed
  exception, and only with his approval. Lane A's wiring PR carries these changes (see "Lanes").
- No model name outside the one levels file (milestone 5) and the roles file of stage 2 until then.
- No secrets, personal data or local paths in any committed file. The repository is public. Hook
  inputs from Grok Build carry `user_email`: it is never logged and never kept in a fixture, and
  the fixture scrub names the field.
- Errors fail fast. No empty `catch`, no silent default. A failure is visible in a hook's output,
  a log line, a failed CI check or a workflow step's error.
- Every task with code is test first. Live checks run only in a throwaway project and a throwaway
  repository, never in a repository of his.
- No agent changes his settings. Branch protection on `main`, `~/.cursor/hooks.json` and T3 Code's
  workflows folder change only by his hand or with his yes for that step, and each task says which.
- No `t3` command, thread, workflow run or server is started except where a task says so and he
  has said yes for it.
- Rulings of 2026-12-20 that every task obeys:
  - Agents act on GitHub with his login (O-approval-identity). Branch protection requires CI checks
    only, since GitHub refuses an approving review on a PR whose author is his login. His approval is
    a workflow `ask` answered in the app. A store key or a signal is never a gate (O-store-gate).
    The record of an answer is not treated as proof that no agent gave it.
  - A workflow agent never asks the person directly. Open questions go in its returned result and
    the workflow asks through its own `ask` step (O-workflow-ask). Milestone 2 builds the hook that
    replaces the ask rule in workflow threads (O-R9).
  - A hook knows a thread belongs to a workflow run from the workflow's marker file, on both
    providers: a file in the worktree's git folder that the workflow step writes (O-S2-61). It names the
    plan folder and the thread's role, and the marker is guarded so an agent cannot edit it; no
    marker means the thread is not part of a workflow (O-R11, O-F5). The hook then reads the
    work's `mode` file from the folder the marker names (O-5-4-result). The file is JSON with the
    mode and an optional `deadlineEnd` (O-call-5-7).
  - Project settings are read from the files on disk, never from `main` (O-6-3/4, O-call-C6-11).
  - Each deterministic check runs both in the local lint or pre-commit hook and in CI, whichever
    provider made the change. CI repeats it because a local check can be skipped (O-4-3).
  - Learned rules are not built. A rule changes only through `outerkit update` (O-8-3).

## How the build runs

- One task per pull request. A fresh reviewer from another provider reviews each PR where one is
  available (delivery mode rulings 13 and 14); otherwise a fresh same-provider reviewer, and the PR
  says "not cross-reviewed".
- O-S2-16 says which PRs of this build merge without asking him. He merges the rest. Both test suites pass at
  every merge. (The product's own `yolo` mode is different: see milestone 5.)
- A task without a PR (a preflight, a live test) writes a dated note in the project's
  `.agent-notes/` and brings failures to him before the next task.
- Within a milestone the order is sequential unless a task says otherwise or stands alone (O-S2-15).

## Lanes, files and overlaps

His ruling F6, changed by O-S2-15 to at most five builders at once: three lanes, "no two lanes edit the same
files". The roadmap's lane rule is lane A `plugins/khubaib/` and `agent-guard/`, lane B
`workflows/` and CI, lane C a new lint plugin folder. The four milestones here could not all keep
to it, so he re-cut the shared files (O-F4): lane A alone owns `plugins/khubaib/hooks/hooks.json`,
`agent-guard/guard.mjs` and the wiring in `plugins/khubaib/lib/`. Another lane builds its script in
its own folder and hands it to lane A to wire in. This keeps F6.

**Lane A's shared files (O-F4, O-G6, O-G7).** "The wiring in `plugins/khubaib/lib/`" is read here as the edit points that several
lanes share: `hooks.json`, `guard.mjs` and the host edge (`host.mjs` and its fixtures). A new script
that one task creates in that folder (for example `lint-commit-hook.mjs`) is the task's own file,
and no other lane edits it. Any lane may add a value to `plugins/khubaib/lib/log.mjs` (O-G7). Lane A takes each hand-off in
one small wiring PR (O-G6).

A task that needs a hook entry or a guard rule ends with a **Hand-off to lane A** line: the script
and its tests are the task's, and the entry (event, matcher, `if`, `onFailure`, timeout) or the
guard rule and its cases are written in the PR body. Lane A's wiring PR adds them, changes the
pins of `tests/run.sh` and states each old and new value for his approval. Nothing in this plan
names who of lane A's builders takes a wiring PR.

| Milestone | Lane | Starts after | Merge checkpoint it needs |
|---|---|---|---|
| 6b Lint plugin | C | stage 2 done (L3) and stage 1 merged, since its hooks go through the host edge | none, except task 3.5's lint step needs task 6b.11 |
| 3 The gate | B | stage 2 done; branch protection on `main` (his setting) | none |
| 4 Grok Build guardrails | A | stage 1 merged (the host edge and its fixtures) | its edit to `agent-guard/` waits for task 2.7 of stage 2 |
| 5 Modes and roles | B | milestone 3 merged | none |

Files each milestone creates or changes:

| File or folder | 6b | 3 | 4 | 5 |
|---|---|---|---|---|
| `lint-plugin/` and the shared config package (new; names and folders: Call 6b-1) | creates | | | |
| `.github/workflows/lint-plugin.yml` (new) (O-call-6b-4) | creates | | | |
| the placement CI script and the `knip` step (new) (O-6b-5, O-call-6b-10) | creates | | | |
| `gate/` (new), `.github/workflows/gate.yml` (new), `docs/gate.md`, `docs/adr/0007-*.md` (new) | | creates | | changes (5.4b) |
| `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/*`, `workflows/outerkit-flow.test.mjs`, `docs/workflows.md` | | changes | | changes |
| `modes.json`, `workflows/outerkit-flow/levels.json`, the Design stage files (O-5-2) | | | | creates |
| `.github/workflows/ci.yml` | | one line | | one line |
| `plugins/khubaib/hooks/hooks.json` (lane A owns it, O-F4) | hand-off | | edits (lane A) | hand-off |
| `plugins/khubaib/hooks/cursor-hooks.json` (new; the source `setup` writes into each project's Grok Build hooks file) | | | creates | |
| `gate/pre-commit.sh` (new) | | creates | | |
| `plugins/khubaib/lib/host.mjs`, `lib/fixtures/cursor/` | | | changes, creates | |
| `plugins/khubaib/lib/log.mjs` (decision values) | | adds two | | adds four |
| `plugins/khubaib/lib/project-lint.mjs` and the lint hook scripts (new, own files) | creates | | | |
| `plugins/khubaib/lib/mode*.mjs`, `commands/mode.md`, `lib/mock-check.mjs` (new) | | | | creates |
| `plugins/khubaib/skills/react-practices/`, `backend-quality-bar/`, `postgres-quality-bar/` | changes, per O-6b-3 and O-6b-4 | | | |
| `plugins/khubaib/skills/adhd-replies/scripts/` (send-back cap) | | | | changes |
| `plugins/khubaib/skills/pr-pipeline/SKILL.md`, `fe-quality-bar/SKILL.md`, `home/CLAUDE.md` | | | | changes |
| `agent-guard/guard.mjs` and its test (lane A owns it, O-F4) | | | edits (lane A) | hand-off: the `mode` and marker paths (O-R7, O-F5) and the designer's `.outerkit/design/` exception (O-R8, O-F5) |
| `setup` | | | changes | |
| `tests/run.sh` | own block | own block | own block, pins | own block |
| `docs/support.md` | | | creates or changes | |
| `README.md` | one link | one link | one link | one section |

Overlaps and how they are kept apart:

1. **`plugins/khubaib/hooks/hooks.json`** (lane A owns it). Tasks 6b.7, 6b.12, 6b.13 and 5.8 hand
   their entries to lane A. Wiring PRs are sequential, each in a group of its own that edits no
   other entry. The pins in `tests/run.sh` change with every such PR, so each PR states its own
   change to them for his approval.
2. **`agent-guard/guard.mjs`** (lane A owns it). Stage 2's tasks 2.7 and 2.8 and milestone 4's task
   4.9 are lane A's own edits; milestone 4's edit starts only after task 2.7 is merged. Tasks 5.3
   and 5.4a hand over their guard rules and cases; the wiring PR starts after milestone 4's edit is
   merged or when milestone 4 has none.
3. **`plugins/khubaib/lib/log.mjs`** (3 and 5, both lane B, sequential). Each adds only its own
   decision values, as stage 1's plan says ("added by the stage that first writes them"). Whether
   such an add counts as "wiring" under O-F4 is left open (see "Open after the rewrite").
4. **`.github/workflows/ci.yml`** (stage 2, 3, 5). Each changes one `node --test` line. The new
   workflow files (`gate.yml`, `lint-plugin.yml`) exist so that no lane waits on another's CI edit.
5. **`tests/run.sh`**: a PR adds its checks in a block of its own and changes no other block, except
   a pin named in its PR body.
6. **`workflows/outerkit-flow.ts` and `plan-folder.ts`** (3 then 5, both lane B). Sequential by
   the lane order.
7. **Pull request #42** edits `react-practices.mjs`. Task 6b.15 edits the same script. He merges or
   parks #42 before task 6b.15 starts (the same precondition as stage 1's H1).
8. **Cross-lane dependency:** task 3.5's second job runs the project's lint command through task
   6b.11's runner. Until 6b.11 is merged the job omits the lint step and its docs say so.
9. **`gate/`** (milestone 3 creates it, task 5.4b of milestone 5 changes it, both lane B). Sequential.
   `gate/` is on the gate's own deny list, so the 5.4b PR needs his allowance (task 3.7).

## Review focus

The failure modes most likely to bite. Each has its test in the named task.

1. **A PR weakens the check that judges it** (a changed gate script, workflow file or acceptance
   command). Tests 3.4, 3.5 and the live run 3.10.
2. **The gate executes code from the PR with a token that can write.** The gate job never runs PR
   code; the job that re-runs acceptance checks has read-only permission and no secrets. Task 3.4
   and 3.5.
3. **An approval is forged**: an answer given by command, a stage record or marked comment an agent
   wrote with his login. GitHub cannot prove his approval (O-approval-identity), so the check
   reads the workflow's record and the docs say so. A store key is never a gate (O-store-gate).
   Tasks 3.2, 3.3, 3.6.
4. **A disable comment gets around the lint**, including an `eslint-disable-line` on the very line
   the rule reports, a block disable, and inline `/* eslint outerkit/x: off */`. An agent may never
   disable a rule at all (O-6b-1): the edit hooks of both providers deny an agent edit that adds a
   disable comment, and CI requires a reason on every disable, his included (O-R5). Task 6b.7.
5. **A check is removed from the hooks before its lint rule has the same verdicts**, so coverage
   drops. The hooks stay until the removal task after milestone 7, which runs on his word once every
   project has the linter (O-6b-3, O-R12), and both must give the same verdicts meanwhile. Task 6b.15 runs every case of the old test file against the new rule.
6. **Grok Build fails open.** A hook that crashes lets the action through unless `failClosed` is
   set, and `ask` is not honoured, so a gate that would ask must deny with the reason. Tasks 4.3
   and 4.11.
7. **`user_email` reaches a log or a fixture.** Tasks 4.1, 4.2.
8. **A question asked inside a workflow thread** (a mode question, or any question to the person)
   because a hook did not know it was in one. The hook finds the workflow's marker file, reads the
   `mode` file from the folder it names, and open questions go in the returned result (O-R11,
   O-5-4-result, O-workflow-ask). Milestone 2's hook (O-R9)
   and tasks 5.0, 5.8.
9. **A reviewer is weakened by editing a file on disk** and the weaker setting takes effect
   unasked. Task 5.6.
10. **The mode table exists twice and drifts** (workflow and plugin). Task 5.1.
11. **Two lanes edit one file.** The overlap list above, and each task's Files line.

---

# Milestone 6b: lint config and plugin (lane C)

**Rulings:** L1 (lint config proposed at setup, plus outerkit rules as a lint plugin; the commit hook
and CI run the project's lint command; provider hooks run it on the changed file after an edit;
outerkit's hook scripts stay only for what a linter cannot check; a disable comment needs a reason
and the linter reports unexplained or unused disables, which O-S2-28 replaces with no disables at all), L2
(`useEffect` banned in components; in a `use-*.ts` hook only when its function's name says what
outside system it keeps in step with (O-S2-29); a second rule flags known bad shapes anywhere; neither rule can
be disabled, O-S2-28), L3 ("for any guardrails, any enforcement that can be done
deterministically using linters or in CI, whichever is more applicable, do that"; the lint work
comes right after stage 2), O-lint-shape (one shared ESLint config of existing rules plus a small
outerkit plugin of custom rules; 12 of the 15 React rules have an exact, close or partial match),
O-call-6b-5, O-call-6b-7 and O-S2-55 (five custom rules), O-6b-1 (his own rules are written in outerkit,
generic checks come from a maintained import plugin, he picks each package and version, and an agent
may never disable a lint rule: a disable added by an agent is blocked; O-R5 says how), O-6b-2 (the plugin is
published to npm, a public package; publishing needs a release process and his go for each
release), O-6b-3 (the React hook checks stay until the linter is set up in every project he uses,
and then a task after milestone 7 removes them on his word, O-R12; until then each rule exists in
two places and both give the same verdicts), O-6b-4 (the
second row: database and backend checks), O-6b-5 (placement is a CI script over the whole
repository, not shown in the editor), O-6b-6/7, O-6b-8/9, O-6b-10 (the linter reports every
violation, old and new; no baseline, no suppression list), O-call-6b-1 to O-call-6b-12, O-4-3
(each deterministic check runs locally and in CI), O-R5, O-R12, O-R17 and O-R20.

**Accepted when** (quoted from `roadmap.md`, which is the authoritative list):

- [ ] One shared ESLint config package turns on existing rules, and a small outerkit plugin,
      published to npm with his go for each release, holds five custom rules
      (O-S2-55): `outerkit/one-component-per-file` (holds the
      small-component allowance), `outerkit/no-unnamed-effect`,
      `outerkit/effect-needs-outside-system`, `outerkit/no-barrel-index` (holds the exceptions)
      and `outerkit/use-tw-merge` (O-lint-shape, O-6b-2, O-call-6b-5, O-call-6b-7).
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
      script checks file placement over the whole repository (O-call-6b-10, O-6b-5).
- [ ] The linter reports every violation, old and new; there is no baseline and no suppression
      list (O-6b-10).
- [ ] Nobody may disable a lint rule (O-S2-28): the shared config ignores every disable comment and
      lint fails on one, and the Claude Code and Grok Build edit hooks deny an agent edit that adds
      one (O-6b-1, O-R5).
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

**Which acceptance criterion each task serves:** 1: tasks 6b.1 to 6b.6, 6b.8 and 6b.10. 2: 6b.5
and 6b.6. 3: 6b.11 to 6b.14. 4: 6b.8 to 6b.10. 5: 6b.11 and 6b.14. 6: 6b.7. 7: 6b.15. 8: 6b.1 (a
test that fails when a custom rule lacks a passing and a failing case) and each rule task. 9:
6b.15. 10: 6b.1 and 6b.9. Task 6b.16 is the live proof of all of them.

**Lint folders (O-C17).** The plugin lives in a new top-level `lint-plugin/` folder as an ESLint plugin named
`eslint-plugin-outerkit` for ESLint's flat config. The shared config lives in a sibling
`lint-config/` folder as `eslint-config-outerkit`, and is published to npm the same way, since a
project installs both. The design's Call names ESLint for a TypeScript and React project (section
4, "Linters"). Outerkit's core stays language-neutral; a stack without rules of his gets its
standard linter at setup (O-call-6b-1). No ruling names the plugin's folder or package name (O-call-6b-1
left them for after the research), so for the plugin this Call is the writer's and his to correct.
The shared config package and the placement script are named by their builders: task 6b.1's PR
proposes the config package's name and folder, task 6b.9's PR proposes the script's, and he adjusts
them in review (O-R20). `lint-config/` and `eslint-config-outerkit` above are the draft's starting
proposal.

**Lint CI (O-C18).** The `lint-plugin.yml` workflow (O-call-6b-4) tests both folders, since both are lane
C's.

## What the existing checks do, and where they go

His ruling L1 says outerkit's hook scripts "stay only for what a linter cannot check". L3 says what
can be enforced deterministically goes to a linter or CI. O-6b-3 says the hook checks stay until
the linter is set up in every project he uses, and O-R12 makes removing them a task after
milestone 7, on his word. Applying all three to what exists in
`plugins/khubaib/` today:

| Check today | Runs as | Plan |
|---|---|---|
| react-practices `tailwind-arbitrary` (rule 3) | post-edit hook, commit hook | Existing Tailwind lint rule, configured. Task 6b.3. The hook stays until the removal task after milestone 7 (O-6b-3, O-R12) |
| react-practices `one-component-per-file` (rule 1) | same | Custom rule `outerkit/one-component-per-file`. The file's name is left to the skill's text (O-S2-55). Task 6b.2 |
| react-practices `logic-hook-in-component` (rule 2) | same | Configured from the matched existing rule. Task 6b.4 |
| react-practices `barrel-index` (rule 9, barrel part) | same | Custom rule `outerkit/no-barrel-index`, which holds the exceptions. Task 6b.8 |
| React rule 6 (`tailwind-merge`) | none | Custom rule `outerkit/use-tw-merge` (O-call-6b-7). Task 6b.3 |
| React rules 10 (cycles), 11 (downhill imports), 13 (named exports) | none | Existing rules from a maintained import plugin, configured. Tasks 6b.2 and 6b.8 |
| React rule 12 (dead exports) | none | `knip` in CI reports them and does not fail (O-call-6b-10). His words: "Report dead exports, don't delete them". Task 6b.8 |
| React rules 4, 5, 7 and the lazy-code part of 9: where files sit | none | A CI script over the whole repository (O-6b-5). Task 6b.9 |
| React rule 8 (form building blocks) | none | Stays skill advice (O-call-6b-2) |
| backend `sql-built-from-strings`, `swallowed-error` | post-edit hook, commit hook | Semgrep and typescript-eslint rules, run by the pre-commit hook runner and in CI (O-6b-4, second row). The swallowed-error rules have to be written and tested. Task 6b.15 |
| postgres seven checks (index not concurrent, constraint without `NOT VALID`, volatile default, `timestamp` without time zone, `serial`, `money`, table without row security) | same | squawk (migration safety) and sqlfluff (SQL style) before commit and in CI, a secrets scanner, and in CI against a migrated database a pgTAP row-security test and Supabase's advisors. Outerkit's "new table without row security" rule is kept for commit time, since no tool checks it from the migration file (O-6b-4). Task 6b.15 |
| adhd-replies `ask-evidence`, `ask-via-tool`, `summary-block` | hooks on the agent's question and reply | Stay hooks, since no linter or CI sees what an agent says (O-call-6b-3) |
| skill router `route.mjs` | hook that adds context | Stays a hook (O-call-6b-3) |

Agent-guard (the safety guard) is outside `plugins/khubaib/` and outside this milestone. L3 also
applies to it (for example "no push to `main`" is what branch protection enforces in milestone 3);
this plan does not touch it for L3.

## Task 6b.0: preflight and the dependency proof

No PR. He picked the packages and versions (O-S2-18).

- [ ] Stage 2 is done (its exit is met and he said the flow is usable). `git rev-parse HEAD` and
      `node --version` (24 or later) are recorded.
- [ ] Pull request #42's state is recorded (merged, open or closed): task 6b.15 needs it settled.
- [ ] In the scratchpad (nothing committed), with the packages he picked: a `RuleTester` run under
      `node --test` (ESLint's `RuleTester.describe` and `RuleTester.it` set to `node:test`'s) with
      the TypeScript parser and JSX on, for one trivial rule. Record the ESLint version, the
      parser's version, and that the run is red for a failing case.
- [ ] Result: a dated note. If `RuleTester` cannot run under `node --test`, stop and bring it to
      him; the fallback (a test runner other than `node:test`) is a new dependency and is his call.

## Task 6b.1: the plugin and config skeletons, the case registry and its CI job

Base: `main`. He picked the packages and versions (O-S2-18).

**Files:** create `lint-plugin/package.json`, `lint-plugin/package-lock.json`,
`lint-plugin/index.mjs`, `lint-plugin/test/harness.mjs`, `lint-plugin/test/registry.test.mjs`,
`lint-plugin/test/cases/` (empty), `lint-plugin/README.md`, `lint-config/package.json`,
`lint-config/index.mjs`, `.github/workflows/lint-plugin.yml`.

**Interfaces, produced:**

- `lint-plugin/index.mjs` default-exports `{ meta: { name: 'eslint-plugin-outerkit' }, rules }`.
  `rules` maps a rule name to its ESLint rule. The five rules are
  `one-component-per-file`, `no-unnamed-effect`, `effect-needs-outside-system`,
  `no-barrel-index` and `use-tw-merge` (O-call-6b-5, O-call-6b-7, O-S2-55).
- `lint-config/index.mjs` exports the shared config: an array of flat-config objects that turns on
  the matched existing rules and the five custom ones (task 6b.10).
- `test/cases/<rule>.mjs` exports `{ valid: [...], invalid: [...] }`, ESLint `RuleTester` cases.
  `harness.mjs` runs every rule in `rules` over its cases file.
- The plugin's tests run in `.github/workflows/lint-plugin.yml`, not in `ci.yml` (O-call-6b-4): they
  need `npm ci`, which `ci.yml` does not do, and a file of its own keeps lane C out of lane B's CI
  edits.

- [ ] **Step 1: failing tests.** `registry.test.mjs`: every key of `rules` has a cases file with at
      least one `valid` and one `invalid` case (this is acceptance criterion 4, enforced for every
      later rule); every rule has `meta.docs.description` and `meta.messages`; the plugin's
      `meta.name` is as above. With no rules yet the registry test passes trivially; add one probe
      rule in the test only, with no cases, and see the test fail for it. Remove the probe.
- [ ] **Step 2:** `npm ci --prefix lint-plugin && node --test lint-plugin/test/*.test.mjs`.
      Expected: FAIL (the probe), then PASS once removed.
- [ ] **Step 3:** the workflow runs on pull requests that touch `lint-plugin/**` or
      `lint-config/**`, on the ubuntu runner with Node 24, with `permissions: contents: read`.
- [ ] **Step 4:** commit, push, open the PR.

## Task 6b.2: `one-component-per-file` (rule 1)

Base: 6b.1.

**Files:** create `lint-plugin/rules/one-component-per-file.mjs` and its cases file.

A file is a component file by the existing guard's definition (O-call-6b-6), so the lint rules and
the hook agree. The guard's own text (`COMPONENT_DECL` in `react-practices.mjs`): a file is a
component file when it declares a component
(a PascalCase function, or a PascalCase `const` holding an arrow function, `memo(...)` or
`forwardRef(...)`, both also as `React.memo` and `React.forwardRef` (O-S2-70), with one capital or a lower-case letter in the name so `MAX` and `API_URL` are
not components).

**Interfaces:**

- `one-component-per-file`: reports each component after the first, and holds the small-component
  allowance (O-call-6b-5). Test files, `.d.ts` files and `*.config.*` files are never checked (the
  skill's "When this applies"). An unnamed default export is not counted.
- No rule checks a file's name (O-S2-55). Rule 1 of the skill states the convention.
- Storybook files may hold several components (O-S2-51). Rare differences from the guard are accepted
  and listed in the PR body (O-S2-53).
- **What exists for rule 1** (the rule-mapping research of 2026-12-19; documentation read that day,
  no plugin run against code). The closest existing rule is `react/no-multi-comp` of
  `eslint-plugin-react` (7.37.5, MIT): it disallows more than one React component in a file, and
  with its `ignoreStateless` option off (the default) it matches "one per file", since plain helpers
  are not components. Its npm peer range lists ESLint 3 to 9.7 and no 10, which he weighs when he
  picks the package (O-6b-1). No existing rule ties a file's name to its component:
  `check-file/filename-naming-convention` (`eslint-plugin-check-file` 3.3.2, flat config only)
  enforces kebab-case by glob but not that the name matches the component. O-call-6b-5 ruled `one-component-per-file` custom, since
  it is the rule that holds the small-component allowance; the PR body says where its verdicts
  differ from `react/no-multi-comp`.
- Rule 13 (named exports) is not custom: it is the matched existing rule, configured in task 6b.10
  with the skill's list of required defaults (Next's `page`, `layout`, `loading`, `error`,
  `not-found`, `forbidden`, `unauthorized`, `global-error`, `template`, `default`, its metadata
  files, `middleware`, the listed config files and Storybook stories) as overrides.

- [ ] **Step 1: failing tests.** Every case of `findMultipleComponents` in
      `react-practices.test.mjs` (the file at this task's base) is a case here, so the rule and the
      guard give the same verdict.
- [ ] **Step 2:** run the plugin tests. Expected: FAIL.
- [ ] **Step 3:** implement. **Step 4:** run. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The body lists which guard cases became lint cases.

## Task 6b.3: `use-tw-merge`, and the arbitrary-class rule from the config (rules 3 and 6)

Base: 6b.2.

**Files:** create `lint-plugin/rules/use-tw-merge.mjs`, cases.

- `use-tw-merge` (O-call-6b-7): classes are joined only through `twMerge` or `cn`, and other helpers
  are listed per project in the rule's option `helpers`. A listed helper is treated like `twMerge`
  and `cn`: the call passes and its arguments are checked, also when it is `clsx`. The rule checks
  `class`, `className` and every prop ending in `ClassName` (O-S2-66). It reports string
  concatenation, a template literal with an expression, `.join()` and `.concat()`, inside
  `twMerge` and `cn` too (O-S2-65), and an unlisted `clsx`, `classnames` or `twJoin`. A call to
  any other function passes (O-S2-64). Rule 6 has no check today ("Rule 6 has no check yet" in the
  skill's Limits), so this is new.
- Arbitrary values (`text-[11px]`) and arbitrary properties (`[content-visibility:auto]`) are
  reported by the matched existing Tailwind lint rule, configured in task 6b.10. Arbitrary variants
  (`data-[state=open]:`, `aria-[current=page]:`, `has-[[aria-invalid=true]]:`) pass. This task adds a
  parity test (task 6b.15's idea, applied early): every case of the guard's `findArbitraryClasses`
  runs against the configured rule, and a case with a different verdict is listed, not changed.
  The test installs `tailwindcss` 4.3.5, which the lint package requires (O-S2-63).

- [ ] **Step 1: failing tests**, from the skill's examples (`"px-4 " + (isActive ? "bg-primary" :
      "")` fails, `twMerge("px-4", isActive && "bg-primary")` passes) and the parity test.
- [ ] **Steps 2 to 5** as task 6b.2.

## Task 6b.4: the UI-only component rule (rule 2), from the config

Base: 6b.3.

**Files:** modify `lint-plugin/rules/one-component-per-file.mjs` and its cases file (both created in
task 6b.2). The config entry that turns the rule on stays in task 6b.10.

- Rule 2 is owned by the custom rule `outerkit/one-component-per-file` (O-R21). It applies the hook
  ban in component files, the small-component allowance and the exception for a hook imported from
  a module whose file name starts with `use-` itself, so one rule gives one verdict. In a component
  file, a hook call other than `useState`, `useId`, `useContext` and `useRef`, and other than a hook
  imported from such a module, is reported. The guard allows a "very small component" up to two
  other hooks: the file has 40 non-blank lines or fewer, comments included (`SMALL_COMPONENT_LINES`,
  `SMALL_COMPONENT_HOOKS`, ruled by him on 2026-11-27). The core `no-restricted-imports` route was
  researched on 2026-12-19, rated a partial match, and is not used for component files (O-R21).
- `useEffect` and `useLayoutEffect` are not reported by this rule: the effect rules own them, so one
  line never gets two messages. Test: a component file with an effect gets exactly one report.

- [ ] **Step 1: failing tests** from the guard's `logic-hook-in-component` cases, including the
      boundary (an edit that takes a file from 40 to 41 lines). A case the configured rule judges
      differently is listed in the PR body.
- [ ] **Steps 2 to 5** as task 6b.2.

## Task 6b.5: `no-unnamed-effect` (L2, first rule)

Base: 6b.4.

**Files:** create `lint-plugin/rules/no-unnamed-effect.mjs`, cases.

- In a `use-*.ts` file, reports a `useEffect` or `useLayoutEffect` call (also `React.useEffect`)
  whose first argument is a function written in place without a name. A name passes: a constant or
  function declared elsewhere in the file or imported, or a named function expression (O-S2-29). A
  parameter does not count as a name (O-S2-69). Whether the name
  says enough is not judged, since no rule can judge it.
- An effect in any file other than a `use-*.ts` hook fails (O-6b-6/7), components included. An
  existing rule carries this, not `no-unnamed-effect`. The rule-mapping research of 2026-12-19
  names the core rule `no-restricted-imports` (`importNames`: `useEffect` and `useLayoutEffect` from
  `react`) or `no-restricted-syntax`, switched on for every file and off for `**/use-*.ts` by a
  `files` override. That gives "any other file fails" and "component files fail" with config only
  (task 6b.10). The research did not run it, so step 1's cases, `React.useEffect` among them, show
  whether it holds; a case it misses goes to him, since no seventh rule is ruled.
- Nobody may disable either rule (O-S2-28, task 6b.7).

- [ ] **Step 1: failing tests:** an effect in a `.tsx` component fails; an effect in `utils.ts`
      fails; in `use-contact-list.ts` an arrow function in place fails, a function expression with no
      name fails, `useEffect(syncDocumentTitle, [title])` passes, a named function expression passes;
      `React.useEffect` and `useLayoutEffect` count; a custom hook that is not an effect does not.
- [ ] **Steps 2 to 5** as task 6b.2.

## Task 6b.6: `effect-needs-outside-system` (L2, second rule)

Base: 6b.5.

**Files:** create `lint-plugin/rules/effect-needs-outside-system.mjs`, cases.

His words: "A second rule flags known bad shapes anywhere: state set from props or other state, an
effect with no outside system in it." Only these two shapes. The known bad shapes come from the
existing plugin's strict config (O-call-6b-8). The custom rule flags an effect that only calls state
setters, local functions and pure built-ins, by syntax (O-call-6b-8). The test is syntactic, so the
rule is deterministic:

1. **State set from props or other state:** the effect calls a `useState` setter, and every value it
   uses comes from names the rule can be sure about (O-S2-67, strict): props and state themselves
   (`a`, `props.a` where `props` is the function's own parameter), fixed values, and sums,
   templates, comparisons and conditions of those, and pure built-ins on them (`Math.*` except
   `Math.random`, `String`, `Number`, `Boolean`, `JSON.parse/stringify`, `Object.keys/values/entries`).
2. **An effect with no outside system in it:** the same test on the whole body. Any other property
   read or method call counts as outside, and so does everything that is not pure. Local functions are
   followed only when they pass the same test. There is no exception for setting a fixed value once
   on mount (O-S2-68). An effect that calls no setter is not reported.

It runs in every file. When `no-unnamed-effect` or an effect-in-file rule already reports a
line, this one skips it (one message per line).

- [ ] **Step 1: failing tests:** the two shapes, each with a passing near-miss (an effect that
      subscribes to a browser event and sets state in its handler passes; one that fetches passes;
      one that only sets state from a prop fails).
- [ ] **Steps 2 to 5** as task 6b.2. State in the PR body what the two tests do not catch.

## Task 6b.7: nobody may disable a lint rule

Base: 6b.6.

**Files:** modify `lint-config/index.mjs` and add the config test `lint-config/test/disables.test.mjs`;
create `plugins/khubaib/lib/lint-disable-hook.mjs` and its test. **Hand-off to lane A** (overlap 1):
the `PreToolUse` `Edit|Write` entry in `hooks.json` and the changes to the pins of `tests/run.sh`.

- **No lint disables at all, his included** (O-S2-28). The shared config sets ESLint's own
  `linterOptions.noInlineConfig` to `true`, so a disable comment has no effect
  (https://eslint.org/docs/latest/use/configure/rules). ESLint only warns about such a comment, so a
  project's `lint` script runs with `--max-warnings 0` and the comment fails lint. No package is
  needed: `eslint-comments/require-description` is not used.
- **The edit hook** (O-6b-1, O-R5). `lint-disable-hook.mjs`, built through the host edge, denies an
  agent's `Edit` or `Write` whose new text adds a disable comment of any form in the traps below.
  Task 4.9 wires the same script for Grok Build.
- **Until this hook exists:** the `khubaib:no-workarounds` guard already blocks agents' ESLint disables,
  `@ts-ignore` and `@ts-nocheck`, in source, tests and config files, and no allow comment waives them
  (PR #66, ruling of 2026-12-20). This task replaces that interim check with the edit hook.
- **The traps, each a config test:** (1) `// eslint-disable-line`; (2) `// eslint-disable-next-line`,
  with and without a rule name or a reason; (3) a block `/* eslint-disable */` and its end;
  (4) inline `/* eslint outerkit/no-unnamed-effect: off */`. Each must leave the violation reported
  and make lint fail.
- Not covered, stated in the README: a rule set to `off` or `noInlineConfig` set to `false` in the
  project's own config file (that is the project's layer, "nearest wins"), and a config file that
  `ignores` the folder.

- [ ] **Step 1: failing tests** for each trap, and for the edit hook: an edit that adds each form of
      disable comment is denied with the reason; an edit that removes one, or adds none, passes.
      **Step 2:** run, expected FAIL. **Step 3:** implement. **Step 4:** run, expected PASS.
      **Step 5:** commit, push, open the PR. The PR body gives lane A the entry to wire and says
      the pins change (each old and new value is quoted in the wiring PR for his approval).

## Task 6b.8: the rules across files: barrel, cycles, downhill imports, dead exports

Base: 6b.7. **Blocked on his pick of each package and version (O-6b-1).**

**Files:** create `lint-plugin/rules/no-barrel-index.mjs`, cases; modify `lint-config/index.mjs`;
add the `knip` step to CI.

- `no-barrel-index` (rule 9, custom, holds the exceptions; O-call-6b-5): reports a file named
  `index.ts`, `.tsx`, `.js` or `.jsx` that re-exports (`export ... from`) and is not a package's
  public entry (the file `main`, `module`, `types`, `typings`, `browser` or `exports` of the nearest
  `package.json` names, with the skill's mapping of `dist/`, `lib/`, `build/`, `out/`, `esm/` and
  `cjs/` to `src/`). The existing `INDEX_FILE` and `RE_EXPORT` logic and its tests are the cases. An
  existing index stays reported, since there is no baseline (O-6b-10).
- Rule 10 (import cycles, a cycle that only imports types counts too) and rule 11 (the default
  chain `app -> features -> components -> hooks -> lib -> utils`, nothing imports upward; an option
  states the repo's own chain, which wins) come from a maintained import plugin as configured
  existing rules (O-6b-1, O-lint-shape). The config test runs a fixture of each.
  A feature importing another feature is reported too; a package folder named after a layer counts
  as one layer; test, end-to-end and script files are left out of the direction check (O-S2-142 to
  O-S2-144).
- Rule 12 (dead exports): `knip` runs in CI and reports dead exports without failing the build
  (O-call-6b-10: every ESLint rule fails the build; knip only reports).

- [ ] **Steps 1 to 5** as task 6b.2, with fixtures as small throwaway folders under
      `lint-plugin/test/fixtures/` (a cycle of two files, a type-only cycle, an upward import, a dead
      export).

## Task 6b.9: the placement CI script (rules 4, 5, 7, 8-lazy)

Base: 6b.8.

**Files:** create the placement script and its test (its name and folder are proposed in this
task's PR, and he adjusts them in review, O-R20); modify the CI workflow of lane C.

The skill's rules 4 (a unit with more than one file is a folder), 5 (a hook lives with its users), 7
(place a file by who uses it) and the lazy-code part of 9 decide where a file sits from who imports
it. A rule that sees one file cannot decide them. A CI script checks placement across the whole
repository on every PR (O-6b-5). It is not shown in the editor.

The script also checks the folder layout of O-S2-57: subcomponents in `components/` under their
component's folder. This task adds the id `folder-hierarchy` to `guardrail-registry.mjs`, not held
(O-S2-58), and the script skips the layout check where the project switches it off (O-S2-59).

A file in `components/ui/`, `components/form/` or `lib/` stays there while one place uses it (O-S2-90).

- [ ] **Step 1: failing tests** with throwaway folders: one violation of each rule, and a clean
      repository, and the layout check switched off. **Steps 2 to 5** as task 6b.2.

## Task 6b.10: the shared config and the adoption docs

Base: `main` (O-S2-136: built before the import rules of task 6b.8, which join the config later).

**Files:** modify `lint-config/index.mjs`, both `package.json` files and `lint-plugin.yml`; create
`lint-plugin/docs/adopting.md` and tests; modify `lint-plugin/README.md`.

- The config turns on every matched existing rule and the five custom rules, all at `error`
  (O-call-6b-10); the `linterOptions` of task 6b.7; an option `framework: 'next'` that enables
  Next's required-default overrides for the named-exports rule.
- The config also turns on the four extra kinds of rules (O-S2-137), accepts ESLint 9 and 10
  (O-S2-138), requires `tailwind: true` or `false` (O-S2-139) and can be limited to chosen folders
  through ESLint's `files`, the block on disables included.
- Neither package has a licence yet (O-S2-140).
- No baseline and no suppression list exist (O-6b-10). The docs say that a project adopting the
  linter gets every violation reported, and that he is asked to have them fixed.
- The docs show one `eslint.config` snippet, how a project turns a rule off in its own config
  ("nearest wins", L1), and that nobody may use a disable comment (O-S2-28).
- Test: loading the config in ESLint's `Linter` against the fixture project reports the expected
  rules; a config with an unknown rule name fails the registry test.
- Publishing both packages to npm needs a release process and his go for each release (O-6b-2). This
  task writes the process into `lint-plugin/README.md` and publishes nothing.

## Task 6b.11: the project's lint runner

Base: `main`.

**Files:** create `plugins/khubaib/lib/project-lint.mjs`, `plugins/khubaib/lib/project-lint.test.mjs`.

**Interfaces, produced** (Node built-ins only):

- `findLint(cwd): { command: string[], root: string } | null`. The `lint` script of the nearest
  `package.json` from `cwd` up to the git root, run as `npm run lint --` (O-6b-8/9, O-call-6b-11).
  A monorepo's nearest package wins; running the root's lint for a whole workspace is not built.
  Outside a git repository only `cwd`'s own `package.json` counts (O-S2-40).
- `runLint(cwd, files?): { ok: boolean, output: string }`. Runs the command with the changed files
  always appended (O-S2-27). A command that cannot start, or exits with a code other
  than the linter's "violations found", is a fault and throws with the command named. It never
  returns `ok: true` for a fault.
- A project with no lint command: `findLint` returns `null`; callers decide (hooks stay silent
  outside a project that uses a linter, as the React guard stays silent outside React).
  One runner serves the commit hook (6b.12), the post-edit hook (6b.13) and CI (O-call-6b-11), so
  there is one place that decides what "the project's lint command" is.

- [ ] **Step 1: failing tests** with throwaway folders: no `package.json` (null); a `lint` script
      that fails (`ok: false`, output kept); one that passes; a missing `node_modules` (a fault that
      names the cause, not a pass); a monorepo folder (the nearest package wins).
- [ ] **Steps 2 to 5.** The PR body states the time one run adds to a commit.

## Task 6b.12: the commit hook runs the project's lint

Base: 6b.11 and 6b.1.

**Files:** create `plugins/khubaib/lib/lint-commit-hook.mjs` and its test. **Hand-off to lane A**
(overlap 1): a new `PreToolUse` Bash entry in `hooks.json` with `"if": "Bash(git *)"` and
`"onFailure": "block"`, as the other commit gates have, and the pin changes in `tests/run.sh`.
The wiring was its own PR, after task 6.5 (O-S2-76). `lint-commit` can be switched off
(O-S2-77), and a partly staged file refuses the commit (O-S2-78).

- The hook uses the host edge's `read` and `reply` (stage 1) and the existing commit finder of
  `quality-guard.mjs` to find a `git commit`, then runs `runLint` on the files the commit holds.
  A violation is a deny with the lint output; the hook's own fault blocks the commit for an agent
  and prints the cause, as the other commit gates do ("fails closed"). The existing commit-gate
  conventions are reused unchanged: an agent's commit is blocked when lint fails or the hook breaks
  (O-call-6b-12).
- Not covered, as for the other gates: `--no-verify` is not what skips this (it is a provider
  hook, not a git hook), but a commit made by a script or from his terminal is never seen. CI is
  what decides (task 6b.14, and the gate in milestone 3), which is O-4-3's rule: the same check
  runs locally and in CI.
- **Pins** (in the wiring PR): `hooks.json` gains one entry in the commit-gate group, so the count of
  commands pinned in `tests/run.sh` goes from fifteen to sixteen. The other pins hold as they are.
  The wiring PR quotes each old and new value and asks for his approval.

- [ ] **Step 1: failing tests** (a commit with a violating file is denied with the file and rule
      named; a clean commit passes; a lint fault blocks and names the cause; a repo with no lint
      command is silent). **Steps 2 to 5.**

## Task 6b.13: lint feedback after an edit

Base: 6b.12.

**Files:** create `plugins/khubaib/lib/lint-edit-hook.mjs` and its test. **Hand-off to lane A**
(overlap 1): a `PostToolUse` `Edit|Write` entry in `hooks.json`.

- L1: "provider hooks run it on the changed file after an edit as early feedback". The hook runs
  `runLint` on the one file and, if there are violations, gives them back to the model the way the
  other post-edit checks do (stderr, exit 2). Its own fault is one line and exit 1, which shows to
  him and blocks nothing (the same two behaviours as the existing post-edit checks, O-call-6b-12).
- Timeout: the other post-edit hooks use 10 seconds; the PR body states the measured time of a lint
  run on the fixture project and whether 10 seconds is enough.

- [ ] **Steps 1 to 5** as task 6b.12, with the pins changed again and named in the wiring PR.

## Task 6b.14: CI runs the project's lint command

Base: 6b.11.

**Files:** none in this milestone. The lint step is in the second job of the gate (task 3.5), run
by the gate's CI job so that branch protection requires it (O-6b-8/9). This task is the live proof in
the throwaway repository that a lint failure fails the required check. The CI job runs the PR's own
files (O-call-C6-11).

- [ ] A throwaway repository with one rule violated: the PR's check fails with the rule named; the
      violation is fixed: the check passes. Dated note.

## Task 6b.15: the database and backend checks, and the hook checks that move

Base: `main`. **Blocked** on pull request #42 being merged or parked, and on his pick of each
package and version (O-6b-4: each package and version is his to pick; nothing is installed before
he picks).

**Files** (the builder proposes the names in the PR and he adjusts them in review, O-R20): create a
folder `db-checks/` holding the pre-commit runner config, the Semgrep rules with their tests, the
pgTAP row-security test template and the advisors step; create `.github/workflows/db-checks.yml`, a
reusable workflow (`workflow_call`) that a project calls at a pinned commit, as the gate is called
(O-3-8); modify the skills' `SKILL.md` files named below; create the parity test in
`lint-plugin/test/`. **Whom they serve:** a project's own repository. Outerkit has no database, so
this task's tests run on fixtures and its live check (task 6b.16) runs in a throwaway repository
with a migrated throwaway database. A project gets the checks through setup, which proposes them
(O-R17). The checks are a separate CI template that setup proposes to projects with a database,
not part of the reusable gate (O-G9). Any
`hooks.json` edit this task needs is a hand-off to lane A (overlap 1).

**Database and backend (O-6b-4, second row).** Before commit, run by a pre-commit hook runner, and
in CI: squawk, sqlfluff, a secrets scanner, and Semgrep and typescript-eslint rules for string-built
SQL and swallowed errors. In CI against a migrated database: a pgTAP row-security test and
Supabase's advisors. Outerkit's "new table without row security" rule stays for commit time. He
picks each package and version. The swallowed-error rules have to be written and tested. Setup
proposes these checks to a project with a database, and he accepts or declines each; declined ones
go in the lock's `declined` list (O-R17). That proposal belongs to setup and is not built here.

- [ ] Each tool's rule set is run against every case of the old checks' test files
      (`sql-built-from-strings`, `swallowed-error`, the seven Postgres checks). A case with a
      different verdict is listed, not changed.
- [ ] `db-checks.yml` and the pre-commit runner config are added; the pgTAP test and the advisors run
      in CI against a migrated throwaway database.
- [ ] The guard's waiver comment `allow <rule>: <why>` is not understood by the new tools. Search the
      repo and give each waiver its matching form. A project that carries old waivers gets the list.

**React hook checks (O-6b-3).** The four React hook checks keep running until a task after
milestone 7 removes them: once he confirms every project has the linter, one PR removes the hook
checks (O-R12). This task does not remove them. It proves parity so that the removal task can:

- [ ] **Parity first.** Every case of the old check's test file runs against the new lint rule (one
      `node --test` file in `lint-plugin/test/`, reading the old cases from the old test file at
      this task's base). A case with a different verdict is listed, not changed. While both exist
      they give the same verdicts.
- [ ] The skill's `SKILL.md` ("How the guard enforces it", "Limits") names the lint rules beside the
      hook checks.
- [ ] **Pins:** quote each old and new value in `tests/run.sh` that this task changes and wait for his
      approval.
- [ ] `bash tests/run.sh` and every `node --test` line of CI pass.

## Task 6b.16: live acceptance

No PR. In a throwaway project with ESLint, the plugin and config installed as published (O-6b-2),
and a throwaway repository for CI:

- [ ] The commit hook denies a commit with a violation of each moved rule and of the `useEffect`
      rules, and lets a clean commit through. The post-edit hook gives feedback on the same files.
- [ ] A disable comment without a reason fails the lint, in the editor's command and in CI.
- [ ] CI fails a PR with a violation and passes the fixed one. An old violation is reported too
      (no baseline).
- [ ] The database and backend checks fail a PR in CI, including the row-security test.
- [ ] A dated note with each result and the time a lint run adds to a commit and to an edit.

**Not verified at the base of this milestone:** that ESLint's `RuleTester` runs under `node:test`
(task 6b.0 tests it); that a flat config plugin loads in the project's editor (the editor
integration is not tested by any task here).

**Open after the rewrite for milestone 6b:** see the end of this file.

---

# Milestone 3: the gate (lane B)

**Rulings:** V2 (workflow order, commit and CI decide, hooks warn; changed by O-approval-identity),
O-approval-identity (agents act on GitHub with his login; branch protection requires CI checks only
and cannot require an approving review; his approval is a workflow `ask` answered in the app, and
GitHub cannot prove it; this replaces F1's route and the approval claims in V2, V7 and O-3-5),
O-store-gate (a store key is never a gate), P5 (every PR needs a stage record or his allowance;
its route is O-R1: a one-question workflow answered in the app, which replaces O-3-5 and
O-call-3-5 after O-approval-identity), O-6-3/4 (settings read from disk, which
replaces P6), V4 (control files guarded; the check enforces the held rules that can be checked
there), answer 1 (a gate stops an agent from editing `.outerkit/` without his approval, in every
mode), answer 5b (an allowance for a single piece of work stays, O-8-3), O-3-1 to O-3-8, O-track,
O-4-3 (each deterministic check runs locally and in CI), O-yolo-merge (in `yolo` agents merge),
O-call-3-1 to O-call-3-5 (O-call-3-5's re-run on a submitted review is replaced by O-R1), and O-R1,
O-R3, O-R6 and O-R10.

**Accepted when** (quoted from `roadmap.md`, which is the authoritative list):

- [ ] Branch protection on `main` requires the gate's check (`outerkit-gate`, folder `gate/`) and
      the project's CI checks. It cannot require an approving review, and the docs say so
      (O-approval-identity, O-call-3-1).
- [ ] The stage record is a file in the plan folder merged to `main` by the plan PR, plus a
      marked PR comment the workflow writes for the chunk PR's final approval (O-3-1).
- [ ] The check fails a PR that changes files outside its stage's allowed paths. A build may
      change anything except `.outerkit/`, the gate, CI workflows, other chunks' files,
      dependency manifests and lock files, environment and secrets files, and lint and test
      configuration (O-3-3, O-call-3-3b). In the plan folder a chunk PR may change only its own
      chunk file, and in the feature's status file only its own row (O-F1). It also fails a PR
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
      changes it (O-R7, O-F2). Each feature's status file may change only in its own row (O-F1).

**With a project tracker (O-S2-9)** there is no status file and a chunk file has an `issue:` line
instead of a status line, so the status checks above do not apply. The gate never reads the tracker.

**Which acceptance criterion each task serves:** 1: 3.9. 2: 3.2. 3: 3.1 and 3.3. 4: 3.5. 5: 3.4,
3.5 and the live run 3.10. 6: 3.8. 7: 3.7 (his app answer is the approval, task 3.6). 8: 3.3 (the
`yolo` record, the `mode` rule) and 3.1 (the status rows). The acceptance job's own check is
required by 3.9 as one of the project's CI checks.

**What exists at this milestone's base** (stage 2's plan): the workflow, its plan folder
(`docs/plans/<yyyy-mm-dd>-<slug>/` with `mode`, `alignment.md`, `plan.md`, `tasks/NN-<slug>.md`),
the plan PR from branch `work/<slug>` merged on his answer, a chunk PR per chunk, his answers as
workflow questions recorded as `answeredBy: "T3 Code Desktop"`, and `t3 workflow show <run> --json`.
**There is no stage record yet** (stage 2 kept chunk states in the run, not in files), no check on
the git host, and no branch protection. Milestone 2 also built the hook that replaces the ask rule in
workflow threads (O-R9) and the status files `docs/plans/status/<work>.md`, one per feature, which
the workflow writes on merge, each chunk PR changing only its own row (O-F1, refining O-track and
O-R10).

**Facts tested on 2026-12-20** (see the design's section on T3 Code workflows) that this milestone
builds on: a failed step pauses and resumes; a workflow merge acts as his account; agents push and
open PRs with his own login; GitHub refused an approving review from that account ("Can not approve
your own pull request"); T3 Code workflows have no review action; `t3 workflow store set` let a
failed step go on, so a store key is never a gate.

The gate's code is Node built-ins in a new top-level `gate/` folder (`gate/gate.mjs`,
`gate/gate.test.mjs`); CI runs it with `node gate/gate.mjs`. The check is named `outerkit-gate`
(O-call-3-1).

The gate job only reads data. It never runs code from the PR: it reads the PR's file list and the
files it needs as data. The job that re-runs a chunk's acceptance checks (task 3.5) does run the
PR's code, so it is a separate job with `permissions: contents: read` and no secrets
(O-call-3-2). This is what keeps "a PR cannot weaken the check that judges it" true.

## Task 3.0: removed (tested 2026-12-20)

This task would have tested whether the workflow can post an approving review and as whom (F1). The
test ran on 2026-12-20 and the answer is no: agents act with his login, GitHub refuses an approving
review from the PR's author, and workflows have no review action. He ruled to keep his login for
agents (O-approval-identity). No review is posted, branch protection cannot require one, and no bot
account is used. The numbering of the later tasks is kept.

## Task 3.1: allowed paths per stage

Base: stage 2 done.

**Files:** create `gate/paths.mjs`, `gate/paths.test.mjs`.

**Interfaces, produced:**

- `allowedPaths(stage, planFolder): { allow: string[], deny: string[] }` for a stage of the stage
  record (`align`, `plan`, `tasks`, `build`).
- `checkPaths(stage, planFolder, files, { chunk, notes }): { ok: boolean, outside: string[] }`, where
  `files` is a list of `{ path, mode, base, head }` (O-S2-24).
- Align, Plan and Tasks: only files under the work's plan folder, plus `.outerkit/design/` in every stage
  (O-S2-23) and, in the tasks stage, `docs/plans/status/<work>.md` (O-S2-21, O-S2-62). This is in the design ("Align
  through Tasks may change only the work's plan folder").
- Build: anything except the deny list (O-3-3), and a chunk PR may change its own chunk file only
  on the status line.
- **The deny list, for every stage** (O-3-3, O-call-3-3, O-call-3-3b): `.outerkit/` (answer 1: "A
  gate stops an agent from editing it without his approval, in every mode"; `.outerkit/design/` is
  the one exception, where the designer role may write mocks, O-R8; the gate sees paths and not
  roles, so the guard holds the role limit), the gate, CI workflows
  (`.github/workflows/` and `gate/`, so that a PR cannot change the check that judges it), other
  chunks' files, every work's plan folder in a build (O-3-3), dependency manifests and lock files,
  environment and secrets files, the project's lint and test configuration, and the files that steer
  agents and CI: `.claude/`, `.cursor/`, `.mcp.json`, `.github/actions/`, `.gitattributes`
  (O-S2-35). The names beyond the common ones (O-S2-34):
  - Dependencies: `.pnpmfile.cjs`, `.yarnrc.yml`, `.yarn/`, `bunfig.toml`, `patches/` (O-S2-38),
    `requirements/*.txt`, `constraints.txt`, `setup.py`, `go.work`, `Podfile` and its lock,
    `Package.swift`, `Package.resolved`, `build.gradle`, `pom.xml`, `pubspec.yaml`, `*.csproj`.
  - Secrets: everything in a folder named `secrets`, `secret` and `secrets` files without a code
    ending (O-S2-39), private SSH keys, credentials files, keystores
    and Apple keys, and Python's package upload settings.
  - Lint and test: `vite.config.*`, `babel.config.*`, `jsconfig.json`, `.oxlintrc.json`,
    `.editorconfig`, `pytest.ini`, `tox.ini`, `ruff.toml`, `.golangci.yml`, `.rubocop.yml`,
    `.swiftlint.yml`, `.husky/`, `lefthook.yml`, `.pre-commit-config.yaml`.
- A chunk PR therefore cannot add evidence screenshots to its plan folder. None are published yet
  (O-5-6). The evidence publisher's milestone asks him for the exception it needs.
- Every added or changed symlink and submodule is outside, in every stage (O-S2-33).
- The gate does not compare a lock file with the approved version (O-S2-37).
- Four stricter choices made while building are approved (O-S2-54).
- Two paths have a rule of their own:
  - A dependency manifest or lock file may change for exactly the approved package and version: the
    gate checks the change against the `Chosen:` line of that package's approved decision note
    (`docs/plans/<work>/decisions/NN-<package>.md`, read as data from `main`; O-R6, O-call-C8-3). Only that
    package's line may differ (O-S2-22).
  - The feature's status file `docs/plans/status/<work>.md` is changed only by its own row (O-F1,
    refining O-track and O-R10): the gate reads the file at the base and at the head as data and
    fails a change to any other row, or to another work's file. `docs/plans/STATUS.md` is generated
    from those files, so a PR does not change it by hand (O-F1).
  - The plan folder's other files (`plan.md`, `alignment.md`, `design.md`, `mode`, the stage record)
    are on the deny list for a chunk PR, so a chunk PR cannot change the work's `mode` (O-F2).

  A PR to outerkit's own repository that must change one of
  these (including the PRs that build this milestone) is therefore a PR "outside the flow" and
  needs his allowance, task 3.7.

- [ ] **Step 1: failing tests:** a plan-stage change to `src/app.ts` is outside; to the plan folder
      is inside; a chunk PR that edits another chunk's file is outside; a change to
      `.github/workflows/gate.yml`, `gate/gate.mjs`, `.outerkit/config.json`, `package.json`, a lock
      file, an environment file or the lint configuration is outside in every stage; a `package.json`
      change for a package or version other than the note's `Chosen:` line is outside, and for
      exactly that one is inside; a change under `.outerkit/design/` is inside and any other
      `.outerkit/` change is outside; a change to another row of the status file, to another work's
      status file, or by hand to `docs/plans/STATUS.md` is outside, and to its own row is inside; a
      chunk PR that changes `mode` or `plan.md` is outside; a path with `..`, and any symlink or submodule, is outside (paths come from the
      git host's file list and are checked as given, never resolved on the runner's disk).
- [ ] **Steps 2 to 5:** `node --test gate/paths.test.mjs` FAIL, implement, PASS, PR.

## Task 3.2: the stage record

Base: 3.1.

**Files:** create `gate/record.mjs`, `gate/record.test.mjs`; modify the workflow
(`workflows/outerkit-flow.ts`) and `workflows/outerkit-flow/plan-folder.ts`.

**Where it is kept** (O-3-1): the approvals up to the plan live in a file in the plan folder, merged
to `main` by the plan PR he approved. The chunk PR's own final approval is a marked PR comment
written by the workflow. Chunk PRs read the plan folder's file from `main`, and an agent cannot
change it in a chunk PR (the gate's allowed paths).

**Interfaces, produced** (the content is fixed by the design):

```
StageRecord = {
  v: 1,
  work: "<yyyy-mm-dd>-<slug>",
  kind: "plan" | "chunk",
  chunk?: "NN-<slug>",
  pr?: <pull request number>,   // chunk records only, and required there (O-S2-79)
  stage: "align" | "plan" | "tasks" | "build",
  approvals: [{ what: "alignment" | "plan" | "chunks" | "merge", answeredBy: string, at: string }],
  run: "<workflow run id>"
}
validateRecord(record): { ok, problems: string[] }
```

- The design says only that the record "lists his earlier approvals with their times". The field
  names above are as drafted and are reviewed in this milestone's PR (O-call-3-4); the content
  (stage, approvals with times, answered in the app) is the design's.
- `validateRecord` fails a record whose approvals are not all `answeredBy: "T3 Code Desktop"`, one
  missing an approval it needs (a plan record is at stage `tasks` and needs `alignment` and `plan`,
  O-S2-62; a chunk record is at `build` and needs all four), and
  one for another work than the PR's plan folder.
- The workflow writes the record in a `step` from `t3 workflow show <run> --json`, so each
  approval's `answeredBy` is copied from the engine's record, not from an agent's report.

- [ ] **Step 1: failing tests** for each failure above. **Steps 2 to 5.** The PR body states who
      can forge the file and the marked comment, and what stops that. An agent acts with his login,
      so the marked comment alone is not proof that no agent wrote it (O-approval-identity); the
      docs say so.

## Task 3.3: the gate check

Base: 3.2.

**Files:** create `gate/gate.mjs`, `gate/gate.test.mjs`, `gate/fixtures/` (PR descriptions as JSON:
file list, record, review, allowance).

**Interfaces, produced:**

```
gate check --pr <json file>        reads PR data, prints one line per failure, exits 1 on any failure,
                                   0 on pass, 2 when the gate itself failed (never a pass)
checkPr({ files, record, allowance, base }) -> { ok, failures: [{ rule, detail }] }
rules: no-record-no-allowance, path-outside-stage, record-invalid, approval-not-from-app,
       control-path-touched, mode-changed (O-F2), chunk-not-open (O-S2-82)
```

- A PR with a valid record whose files are inside its stage's allowed paths passes. In `yolo`
  (milestone 5) the record carries no `merge` approval, since agents merge (O-yolo-merge), and the gate
  reads the work's `mode` file to know the mode (O-R3). A PR with no
  record and no allowance fails with `no-record-no-allowance`. A PR with a record and a file outside
  fails with `path-outside-stage` and names the file.
- `mode-changed` fails a PR that changes a plan folder's `mode` file when that file exists at the
  base. The plan PR that adds the file is the only change that passes (O-R7, O-F2). The acceptance
  re-run is the separate job of task 3.5 and its own check, not a rule of this job.
- The gate's own failure (unreadable input, an exception) exits 2 and fails the required check; it
  is never read as a pass.
- Each decision writes one log line with `decision: 'stage-refused'`, the rule name
  and the work id, never a path (the log's rule). That value is new in `log.mjs`; this task adds
  `stage-refused` and `allowance` (task 3.7 uses it) to the list, nothing else. No allowance kind
  is logged (O-8-6).

- [ ] **Step 1: failing tests** over the fixtures, each rule once (`mode-changed` for a changed file
      and for an added one), and one fixture per way a PR could
      try to look in order: a record for another work, a record with an approval answered by
      command, an allowance for another PR number.
- [ ] **Steps 2 to 5.**

## Task 3.4: the required CI check, with the gate's definition read from `main`

Merged together with tasks 3.6 and 3.7, not before (O-S2-75).

Base: 3.3. The lint step needs task 6b.11 merged (overlap 8); until then the step is left out.

**Files:** create `.github/workflows/gate.yml`, `docs/gate.md`; modify `.github/workflows/ci.yml`
(one line: `node --test gate/*.test.mjs`).

- **How the gate's own definition is read from `main`.** This covers the gate's workflow and script
  only. Project settings are read from disk (O-6-3/4). The gate workflow triggers on
  `pull_request_target`. O-call-3-5's re-run on each submitted review is replaced by O-R1, since his
  allowance is no longer a GitHub review; how the check re-runs once his answer is recorded is
  settled in task 3.7. On a chunk PR the check stays red until his "merge" answer is recorded, and
  the workflow then runs it again (O-S2-71). That event runs the workflow file and the script from the base branch, so a PR cannot change them. The job
  checks out `main`, fetches the PR's head as data (`git fetch` of the head ref, `git diff
  --name-only`), and never builds or runs anything from it (O-call-3-2). The job's token has
  `contents: read` and `pull-requests: read`.
- **Lint step:** after 6b.11, the gate's CI runs `project-lint.mjs` for the project's lint command
  (O-6b-8/9). That command runs code of the project, so it belongs in the second job of task 3.5 (PR
  code, no secrets), not in the gate job. Task 3.5 holds it.
- **Other repositories** call outerkit's public CI workflow at a pinned commit (O-3-8, O-call-3-1):
  `gate.yml` is also a reusable workflow (`workflow_call`), so a project's definition comes from a
  pinned commit and not from its own PR. The requirement (O-F3): a project's caller workflow runs
  on `pull_request_target`, branch protection pins the required check to GitHub Actions, and a live
  test PR that edits the caller must fail. This task makes it work in outerkit's own repository, in
  the throwaway repository, and as a call from the throwaway repository at a pinned commit, and
  `docs/gate.md` states the requirement for a project's caller.
- `docs/gate.md`: what the check refuses and why, how an allowance is given, and what it does not
  cover: a PR can still change what the acceptance checks do by editing the tests they run, an
  agent with his `gh` login could still merge until branch protection is on, and GitHub cannot
  prove that his approval came from him (O-approval-identity).

- [ ] **Step 1: failing tests.** A workflow cannot be run on a developer's machine, so the tests
      are `gate.test.mjs` cases that read `gate.yml` as text and assert it triggers only on
      `pull_request_target` and `workflow_call` (task 3.7 changes this case if it adds an event, and
      names it in its PR), has no `actions/checkout` of the head ref
      with `ref:` set to the PR head, has `permissions` read-only, and runs no `npm`, `node` or
      `bash` command from a path that is inside the PR's checkout.
- [ ] **Step 2:** `node --test gate/*.test.mjs`. Expected: FAIL, then PASS.
- [ ] **Step 3: live**, in the throwaway repository: a PR that edits `gate/gate.mjs` to always pass
      still fails the check (the base's copy ran). In the throwaway repository called at a pinned
      commit, a live test PR that edits the caller workflow must fail (O-F3). Dated note.
- [ ] **Step 4:** commit, push, open the PR.

## Task 3.5: acceptance checks are re-run in CI

Base: 3.4.

**Files:** modify `workflows/outerkit-flow/plan-folder.ts` (the chunk file's checks) and its tests,
`workflows/outerkit-flow/briefs.ts`; create `gate/checks.mjs`, `gate/checks.test.mjs`; modify
`.github/workflows/gate.yml` (a second job).

The form (O-3-4): a `check:` command per criterion, plus the whole suite.

- A chunk file's `## Acceptance criteria` items may each carry a command on a line that starts
  `check:`. `readChunks` returns the commands. The task creator's brief says to write one for each
  criterion a script can check, and to leave the rest without one; criteria without a command are
  listed, not re-run.
- The second job of `gate.yml` runs on `pull_request` (the PR's code), with `permissions: contents:
  read` and no secrets. It is its own check, separate from `outerkit-gate`, and task 3.9 requires
  it. Adding this event changes task 3.4's trigger test, and this task's PR changes that test and
  says so. It reads the chunk file **from the base branch**, never from the PR (the
  chunk PR itself changes the file's status line, and a PR must not choose its own checks), runs each
  `check:` command, and fails when one fails. The full test suite and the project's lint command
  (task 6b.11) always run here too, whatever the criteria carry (O-3-4).
- The PR body and the check's output list each criterion as re-run (with its result) or not re-run.
- **Not covered:** a PR can change a test that a `check:` command runs. The limit is stated in
  `docs/gate.md` and in the PR body.

- [ ] **Step 1: failing tests:** task 3.4's trigger case now allows `pull_request` for the second
      job only and still refuses it for the gate job; `readChunks` returns the commands; a chunk file whose `check:` line
      is empty throws naming the file; the second job's text contains no `secrets.` and reads
      the chunk file from the base ref; a failing command fails the job (the test runs the runner
      against a fixture with `true` and `false`).
- [ ] **Steps 2 to 5.** Stage 2's helper tests still pass with no expected value changed: the new
      field is optional.

## Task 3.6: his app answer is the approval

Base: 3.5.

**Files:** modify `workflows/outerkit-flow.ts`, `docs/workflows.md`, `docs/gate.md`.

- His approval is a workflow `ask` answered in the app (O-approval-identity). No review is posted.
  The order is O-S2-71: the workflow waits for every check except `outerkit-gate`, asks him, writes
  his "merge" answer into the PR's record, runs `outerkit-gate` again with no new commit and waits
  until it is green. It then merges with `pullRequests.act(..., "merge")` as stage 2 does, and the merge acts as his account (tested 2026-12-20). A store key or a signal is never the
  approval (O-store-gate).
- The workflow still refuses to merge unless every approval in the run is recorded
  `answeredBy: "T3 Code Desktop"` (stage 2, step 6). The record is not proof that no agent
  answered, and `docs/gate.md` and `docs/workflows.md` say so plainly, with the two consequences:
  branch protection cannot require an approving review, and GitHub cannot prove his approval.
- In `critical`, `standard` and `poc` he reviews and merges each PR himself (O-3-2). In `yolo`
  agents merge each slice PR on green CI (O-yolo-merge, O-R2, milestone 5).

- [ ] **Step 1: failing tests:** the helper that decides whether the run may merge returns no
      for a record with an approval that was not answered in the app, for a `store` key standing in
      for an answer, and for a missing approval, and throws on an unknown mode.
- [ ] **Steps 2 to 5.** The live proof is task 3.10.

## Task 3.7: an allowance for a PR outside the flow (P5)

Base: 3.6.

**Files:** create the one-question workflow file under `workflows/`, `gate/allowance.mjs` and
`gate/allowance.test.mjs`; modify `gate/gate.mjs` (the `allowance` input of `checkPr`) and
`docs/gate.md`.

**What is ruled.** A PR made outside a workflow has no stage record, so it passes the required check
only with his allowance (P5). The route (O-R1): outerkit starts a one-question workflow for that PR,
and his answer in the app is the allowance. This replaces the GitHub-approval allowance of O-3-5 and
O-call-3-5, which O-approval-identity made impossible: agents act with his login, so GitHub cannot
show that an approval came from him and cannot require one on a PR he authored. The record the
workflow leaves for the gate is drafted in this task's PR and reviewed there, as O-call-3-4 does for
the stage record. It has the stage record's limit: a record of an answer is not proof that no agent
gave it (O-approval-identity), and `docs/gate.md` says so. What stays:

- The gate treats an allowance as valid only for the PR number and the head commit it names. A later
  commit invalidates it, so an allowed PR cannot be changed afterwards.
- Each allowance is logged as `decision: 'allowance'` (O-call-C8-7: log only, no count file). No kind
  is stored and no count is kept, since learned rules are not built (O-8-3, O-8-6). The allowance
  for a single piece of work stays (answer 5b).
- A question that times out is never an allowance. A store key or a signal is never one (O-store-gate).
- Control paths (the deny list of task 3.1) need an allowance too. That includes a PR that setup
  or the dashboard opens for `.outerkit/` changes (O-R18, O-R19); the tasks that open them say so.
- The check re-runs once his answer is recorded by a route that adds no commit, since a later
  commit invalidates the allowance. The PR names the route.
- The question of a skipped stage comes later (O-3-6). The allowance record carries no
  `stageSkipped` field now.

- [ ] **Step 1: failing tests:** an allowance for another PR or an older commit does not count; an
      allowance that is not an answer recorded from the app (a store key, a signal, an answer by
      command) does not count; a timed-out question allows nothing; a PR with a valid allowance
      passes and logs one line.
- [ ] **Steps 2 to 5:** `node --test gate/allowance.test.mjs` FAIL, implement, PASS, PR. The live
      proof, including the re-run with no new commit, is task 3.10.

**Added later (O-S2-118):** for a PR whose author is not the account that answers in the app, the allowance is an approving GitHub review from a person with write access, which the check reads from GitHub. For his own PRs O-R1 stands.

## Task 3.8: the git pre-commit script and ADR 0007

Base: 3.3.

**Files:** create `docs/adr/0007-gates-bind-hand-made-commits.md` (`proposed`, the number fixed in
the 2026-12-17 plan; only he accepts it), `gate/pre-commit.sh` and its test.

A git `pre-commit` script runs `gate/gate.mjs check --local` on the staged files against the work's
allowed paths when the branch is a work branch, and runs the project's lint (task 6b.11). It binds
his own commits too. Any fault in the gate itself blocks every commit, his included, with no
override, because an override available to him is available to an agent (O-3-7, which replaces O8
of 2026-12-17, "Agents blocked, you warned"). The script never tells an agent from him. The script
is installed per repository by his command; `setup` installing it is stage 7.

Known fact, stated to him: any local git hook can be skipped with `git commit --no-verify`. The
safety guard refuses that for agents it can see, and CI with branch protection is the check nobody
can skip (O-3-7). Each check here also runs in CI (O-4-3).

- [ ] **Step 1: failing tests** in a throwaway repository: a commit outside the stage's paths is
      refused with the file named; a clean commit passes; a gate fault blocks, whoever commits.
      **Steps 2 to 5.** The PR body says what `--no-verify` and a commit from another tool skip, and
      that CI decides.

## Task 3.9: branch protection on `main`

No agent changes it: it is his repository setting (stage plan precondition 3). This task is a PR of
docs and a dated note.

- [ ] `docs/gate.md` gives the exact settings and one command for him to run: require a pull request
      before merging, require the status checks `outerkit-gate`, the acceptance job of task 3.5 and
      the existing `ci` check to pass, each pinned to GitHub Actions as the source of the check (O-F3), require the branch to be up to date, no direct pushes, no bypass by administrators
      unless he chooses (agents use his login, so a bypass he holds is one they hold). It does not
      require an approving review: GitHub would refuse it on a PR he authored (O-approval-identity).
      (The setting is his; the command is shown, not run.)
- [ ] After he has set it, a read-only call (`gh api repos/<owner>/<repo>/branches/main/protection`)
      is run by the builder and its relevant fields (required checks) are recorded in a dated note.
      Acceptance criterion 1 reads that note.
- **How GitHub picks the check, tried on 2026-12-24** in a throwaway repository: two workflows on
  `pull_request` each had a job with the required name, GitHub Actions being the source. A PR merged
  only when both runs had passed. A failed or unfinished run of either one blocked the merge,
  whichever finished first (four blocked cases, one merged).
- [ ] Not covered, stated: an administrator who can bypass the rule, and a protection that is turned
      off later (no check watches for that; **future work**).

## Task 3.10: live acceptance in a throwaway repository

No PR. A throwaway repository with branch protection set as task 3.9 shows, the workflow installed
as in stage 2 with his yes. Dated note with each result:

- [ ] A chunk PR from the workflow, his approval given in the app: the checks pass; the workflow
      merges as his account.
- [ ] A PR made by hand with no record: the check fails with `no-record-no-allowance`.
- [ ] A PR with a record that changes a file outside the stage: fails with `path-outside-stage`.
- [ ] A PR that edits the gate's script or `gate.yml` to pass: still fails (the base's copy ran).
- [ ] A PR whose `check:` command is edited in the PR's copy of the chunk file: the base's command
      runs and fails. A PR that fails an acceptance command fails the merge through its own required
      check.
- [ ] A PR that changes the plan folder's `mode` file after the plan PR merged fails with
      `mode-changed`. A chunk PR that changes a row other than its own in the status file fails
      (O-F1, O-F2).
- [ ] In a project that calls the reusable gate at a pinned commit, a test PR that edits the caller
      workflow fails (O-F3).
- [ ] An answer given by command (`t3 workflow signal`): the workflow stops the chunk (stage 2) and
      the gate rejects a record that lists it.
- [ ] A hand-made PR with his allowance (his answer in the app to a one-question workflow, O-R1):
      passes, one log line.
- [ ] An allowance for an older commit: fails once a new commit is pushed. An allowance given for
      the current commit re-runs the check with no new commit and passes.
- [ ] A commit from his own terminal with a gate fault is refused by `gate/pre-commit.sh`, with no
      override.
- [ ] A store key set by command does not stand in for his answer (O-store-gate).

**Not verified at the base of this milestone:** that `pull_request_target` behaves as described for a PR from a
branch of the same repository (task 3.4's live step); whether the app's record of an answer can be
produced by another route (the design lists it as not tested); whether an agent can start, cancel or
withdraw a run or a question with its `t3` command.

**Open after the rewrite for milestone 3:** see the end of this file.

---

# Milestone 4: Grok Build guardrails (lane A)

**Rulings:** the design (section 7): under T3 Code, Grok Build is the Cursor agent, with hooks in
`.cursor/hooks.json` and a `cursor` entry in the host edge; failures fail open unless the entry sets
`failClosed`; the hook input carries `user_email`; "the same gates in Grok Build under T3 Code";
his proof rule of 2026-12-18 (a support row reads `verified` only on a `setup doctor --live` result;
until then `configured` with a date). His V3: moved from second to fourth. O-4-1 (the user-level
hook file is tested with a backup, one probe added with his yes, then restored), O-4-2 (`ask` only
where proven, else deny with the reason), O-4-3 (one consistent rule for every provider: each
deterministic check runs in the local lint or pre-commit hook and in CI, and no provider has its own
enforcement path), O-call-4-1 to O-call-4-5, and O-6-7-result (layers reach Grok Build as plain
copies in its user folders; the project's own `.cursor` folders loaded nothing for skills and
rules, which is a layers matter and not this milestone's).

**What is known** (the dated note of 2026-12-18, a live run on his machine with a project-level hook
file): the project's `.cursor/hooks.json` loaded with no trust prompt; `sessionStart`,
`beforeSubmitPrompt`, `preToolUse`, `beforeShellExecution` and `stop` fired; a hook refused a shell
command with its message; the hook process received T3 Code's variables; the input fields are
snake_case (`hook_event_name`, `session_id`, `tool_name`, `tool_input`, `transcript_path`, `cwd`,
`conversation_id`, `generation_id`, `workspace_roots`, `cursor_version`, and `command` and `sandbox` on
the shell event) and carry `user_email`. The reply shape differs (`permission`, `agent_message`,
`user_message`, `followup_message`). Exit code 2 blocks; other exit codes let the action proceed;
invalid JSON blocks; the follow-up limit is 5 per script (vendor documentation). The test of
2026-12-20 found that Grok Build does not honour `ask`, so a Grok Build gate that would ask denies
with the reason (O-4-2).

**Accepted when** (quoted from `roadmap.md`, which is the authoritative list):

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

**Which acceptance criterion each task serves:** 1: 4.1, 4.2. 2: 4.5 to 4.10. 3: 4.1 and 4.11. 4:
4.1 (the probe), 4.3 and 4.4. 5: 4.3. 6: 4.5 to 4.9, each stating where CI repeats its check.

**Guardrails that exist for Claude Code** (the list the second criterion runs over):

| Guardrail | Claude Code event | Grok Build event it would use |
|---|---|---|
| Commit gates: React, backend, Postgres (`--commit-hook`, deny) | `PreToolUse` Bash | `beforeShellExecution` |
| Post-edit checks: React, backend, Postgres (feedback) | `PostToolUse` Edit and Write | `afterFileEdit` |
| Reply checks: `summary-block`, `ask-via-tool` (send back) | `Stop` | `stop` with `followup_message` |
| Question guard: `ask-evidence` | `PreToolUse` `AskUserQuestion` | none known: whether Grok Build has a question tool is tested. Grok `ask` is not honoured |
| Skill router (adds context) | `UserPromptSubmit`, `SubagentStart` | `beforeSubmitPrompt`, `subagentStart`, or `sessionStart` |
| Safety guard (`agent-guard`: secrets, force-push, push to `main`, installs, guard files) | `PreToolUse` Bash and the file tools | `beforeShellExecution`, `preToolUse` |
| Lint hooks (milestone 6b), if merged by then | `PreToolUse` Bash, `PostToolUse` | as the commit gates and post-edit checks |
| Lint-disable edit block (task 6b.7, O-R5), if merged by then | `PreToolUse` Edit and Write | `preToolUse`, if task 4.1 shows a hook can block a file write |

## Task 4.0: preflight

No PR.

- [ ] Stage 1 is merged (the host edge with `read`, `reply`, `caps`, `attended`, `launcher`,
      `toolFromArgs`, the fixtures folder, the log). `git rev-parse HEAD`, `t3 --version` (0.1.16
      or later) and the version of Grok Build as `cursor_version` shows it are recorded.
- [ ] `docs/support.md` exists or does not: recorded, since task 4.10 depends on it. If it does not,
      this milestone creates it with Grok Build rows and "not supported yet" for the other tools
      (O-call-4-5).
- [ ] The throwaway T3 Code project of the 2026-12-18 test exists, or a new one is added with
      `t3 project add`. It has no outerkit code in it.
- [ ] Task 2.7 of stage 2 is merged or its branch is known, since both edit `agent-guard/guard.mjs`.

## Task 4.1: record real inputs and test what is listed untested (first task)

No PR for the live part; a PR for the fixtures. His yes is needed for each live step that touches
`~/.cursor/hooks.json`, by the O-4-1 steps: backup, one probe, restore, show the diff.

**Files:** create `plugins/khubaib/lib/fixtures/cursor/<event>.json` (one scrubbed input per event
used), a dated note.

Fixtures go in `plugins/khubaib/lib/fixtures/cursor/`, beside stage 1's (O-call-4-1).

A probe hook (a throwaway script in the throwaway project's own `.cursor/`) records its stdin for
each event below and answers as each step needs. Each result is a row of the `cursor` entry's `caps`.

- [ ] Record one input per event: `sessionStart`, `beforeSubmitPrompt`, `preToolUse`,
      `postToolUse`, `beforeShellExecution`, `afterFileEdit`, `subagentStart`, `stop`. Scrub:
      `user_email` is deleted (not replaced by a dummy that looks real), and `session_id`,
      `conversation_id`, `generation_id`, `cwd`, `workspace_roots`, `transcript_path` and any path or
      name become fixed dummy values. A test fails on a fixture that holds `@`, `/Users/`, `/home/`
      or `/private/`.
- [ ] **Can a hook block a file write?** (the design's first check: "the vendor page and outerkit's
      own safety guard notes disagree".) A `preToolUse` hook that denies a write tool call, and
      an `afterFileEdit` hook that returns non-zero: does the file change? Record both.
- [ ] **`ask` on a shell command** in a thread started by `t3 thread start --provider cursor --model
      <model> --wait --json` with nobody there. The 2026-12-20 test found it not honoured. This
      step records that result in `caps.cursor.ask` with its source and date, and adds a fixture
      if one is missing.
- [ ] **`stop` with `followup_message`:** does it continue the turn, how many times, and does the
      next `stop` input carry the same per-turn id (the send-back cap of milestone 5 needs one)?
- [ ] **`afterFileEdit`** and **`subagentStart`:** do they fire, with what input, and can their
      output reach the model?
- [ ] **Context at prompt time:** can `beforeSubmitPrompt` or `sessionStart` add text to the model's
      context? (The delivery mode design says Cursor "can't add context at prompt time".)
- [ ] **`failClosed`:** a hook that crashes with and without `"failClosed": true`: which blocks?
- [ ] **A question tool:** does a Grok Build thread offer one, under what tool name, and does
      `preToolUse` see it?
- [ ] **A user-level hook file** (`~/.cursor/hooks.json`): does it load, does it fire alongside the
      project-level one, which wins on a clash? Done as O-4-1 rules: his file is backed up, one probe
      entry is added after his yes, the test runs, the file is restored and the diff is shown to
      him. Outerkit installs into a file in each project, not this one (O-call-4-4); this test
      still runs because the acceptance names it.
- [ ] **His existing safety guard:** if his `~/.cursor/hooks.json` already wires `agent-guard`
      (its README says it is wired from there), does it fire in a T3 Code thread? Only a read of the
      file is allowed without his yes.
- [ ] Result: a dated note with a row per check, which fixtures were committed, and any check whose
      result is a reason to stop. If a check shows that a hook cannot block a file write, say so; it
      changes tasks 4.6 and 4.9; the check still runs in the commit hook and CI (O-4-3).

## Task 4.2: the `cursor` entry in the host edge

Base: 4.1 merged. Lane A's own file.

**Files:** modify `plugins/khubaib/lib/host.mjs`, `plugins/khubaib/lib/host.test.mjs`.

**Interfaces, extended** (stage 1's contract, no change to the `claude` entry):

- `read('cursor', stdinText)` maps the fixture's fields to the plain object: `hook_event_name` to
  `event`, `session_id`, `cwd`, `tool_name`, `tool_input`, `transcript_path`, `command` of the shell
  event, `cursor_version` to `toolVersion`, `conversation_id` and `generation_id` kept in `raw` only.
  It throws on input that is not JSON and on input whose field names are not Cursor's (as the
  Claude entry does for others'). `user_email` is not mapped and is removed from `raw`.
- `reply('cursor', event, decision)` writes what each decision kind needs: `deny` as exit code 2
  or `permission: "deny"` with `agent_message` and `user_message`; `ask` as a deny with the reason,
  since Grok Build does not honour `ask` (O-4-2 and the 2026-12-20 test), with `weakened` set;
  `context` per 4.1;
  `sendback` as `followup_message`; `feedback` per 4.1; `fault` per task 4.3's table.
- `caps.cursor`: `{ ask, rejectEdit, promptContext, sendBack, sendBackCap: 5, source }`, every value
  with a non-empty `source` (the note of task 4.1 or the vendor page).
- `launcher('cursor', env)` returns `t3-code` when `T3CODE_CLI_PATH` or `T3CODE_DESKTOP_HOST_SCOPE`
  is set (already for every tool); otherwise `cursor` when `CURSOR_AGENT` is `1`, else `undefined`.
- `attended('cursor', env, event)` returns `unknown` unless `OUTERKIT_UNATTENDED=1` (the
  `sdk`-prefix fallback is Claude's only).

- [ ] **Step 1: failing tests:** every fixture reads to the named fields; an input with `hookEventName`
      (Claude's shape) given to `cursor` throws; `user_email` never appears in `read`'s result or in
      any fixture; every `caps.cursor` value has a source; the grep test of stage 1 (no hook script
      names a tool's own field) still passes.
- [ ] **Steps 2 to 5:** FAIL, implement, `bash tests/run.sh` and `node --test plugins/khubaib/lib/*.test.mjs`
      PASS with no expected value changed, PR.

## Task 4.3: the hook entries for Grok Build, and which ones fail closed

Base: 4.2.

**Files:** create `plugins/khubaib/hooks/cursor-hooks.json` and `plugins/khubaib/lib/cursor-hooks.test.mjs`.

One committed file in the plugin, in Grok Build's own format (`{"version": 1, "hooks": {...}}`),
each entry with a command that runs the same script as Claude Code's with `--tool cursor`, and a
marker so `setup` adds and removes only its own entries (O-call-4-2, task 4.4).

**The command is path-free.** The file is committed in each project's repository, public ones
included, and is read on other people's machines, so no command holds an absolute path to a folder
on any machine. The command finds outerkit's scripts without one (for example through `$HOME` or an
`outerkit` command found on `PATH`). The form is proposed by the builder in the PR and he adjusts it
in review (O-R20); task 4.1's live run records which forms Grok Build runs.

**Which entries set `failClosed: true`** (O-call-4-3, from the three fault behaviours stage 1's H1
keeps): a fault in a commit gate blocks, so every commit gate sets it. A fault in an edit check or
a reply hook warns, so those do not. CI repeats every check. The safety guard's fault answer is a
deny with the reason, since `ask` is not honoured (O-4-2); its entries set `failClosed` as the
commit gates do.

- [ ] **Step 1: failing tests:** the file parses; every entry's command names a script that exists;
      every commit-gate entry has `failClosed: true`; no entry that must not block has it; every
      entry carries the marker; a test lists the events used and fails when one is not an event
      that 4.1 saw firing; a test fails when any command in the committed file holds an absolute
      path (a leading `/`, `~` or drive letter, or a home folder).
- [ ] **Steps 2 to 5.**

## Task 4.4: `setup` installs, uninstalls and checks the Grok Build hooks (a file in each project)

Base: 4.3. Lane A's file `setup`.

**Files:** modify `setup`, `tests/run.sh` (a block of its own).

- `setup install` merges the entries of `cursor-hooks.json` into a hooks file in the project it is
  run for, one project per run, not the user-level file (O-call-4-4: he chose this over the
  recommendation). The file is a change to that project's repository, so it goes through a PR he
  merges (O-R18). Before stage 7 it covers the project it is run in, one at a time (O-G8). It backs the file up
  first and keeps everything the project has there; `setup uninstall` removes only entries that carry
  the marker and, if nothing else is left, leaves the file as it found it. Idempotent: install twice
  gives one set. The user-level `~/.cursor/hooks.json` is not touched by install.
- `setup doctor` gets one row per Grok Build hook: its name and when it last fired from the log with
  `tool: cursor`, or `never`; a second line for `launcher: t3-code`. It never marks a row `verified`.
- The managed install is not touched.

- [ ] **Step 1: failing tests** in `tests/run.sh` with a throwaway HOME and a throwaway project: a missing file is created; an
      existing file with his own entries keeps them and gains ours; uninstall leaves his entries and
      the backup; running install twice changes nothing; a file that is not valid JSON stops with a
      message and is not overwritten.
- [ ] **Steps 2 to 5.** `shellcheck setup tests/run.sh` passes. The test never reads the real home.

## Task 4.5: the commit gates under Grok Build

Base: 4.4. **Shape depends on 4.1** (the shell event's reply).

**Files:** modify `plugins/khubaib/lib/quality-guard.mjs` and the React commit gate only through the
host edge (no script names a Cursor field itself); tests.

- The three commit gates run on `beforeShellExecution`: the same `git commit` finder reads the
  event's `command`, and a violation is a deny with the same message. The same checks also run in
  the git pre-commit script and in CI (O-4-3).
- A gate's own fault blocks (task 4.3's `failClosed` and the script's exit 2).

- [ ] **Step 1: failing tests** from the recorded shell fixture: a commit with a violation is denied
      with the rule named; a clean commit and a non-commit command pass; a crash blocks.
- [ ] **Steps 2 to 5.** If 4.1 showed the shell event cannot carry a deny message to the model, the
      row for this guardrail says so and the task ends there (acceptance criterion 2 allows it).

## Task 4.6: the post-edit checks under Grok Build

Base: 4.5. **Shape depends on 4.1** (`afterFileEdit` and whether its output reaches the model).

- If `afterFileEdit` fires and can give feedback: wire the three post-edit checks and the lint
  feedback hook (if merged) to it, with the same "only violations the edit adds" rule where the
  event carries the file before and after, else the file's current text. If the event carries no
  "before", the row says so and the file's current text is checked.
- If it cannot give feedback to the model: the row says "feedback not possible: <why>", the
  commit gate (4.5) and CI are the enforcement (O-4-3), and the task ends.

- [ ] Steps as 4.5, with the recorded `afterFileEdit` fixture.

## Task 4.7: the reply checks and the question guard under Grok Build

Base: 4.6. **Shape depends on 4.1** (`stop`, `followup_message`, a per-turn id, a question tool).

- `summary-block` and `ask-via-tool` run on `stop` and send back with `followup_message`. Grok
  Build's own cap is 5 follow-ups per script; outerkit's cap of one per check per turn arrives with
  milestone 5. Until it does, the row says the cap is the tool's own.
- `ask-evidence` runs only if 4.1 found a question tool, on `preToolUse` for that tool name; otherwise
  its row reads "no question tool: not applicable" and the local-page fallback (stage 8) is named.
  A Grok gate that would ask denies with the reason (O-4-2).

- [ ] Steps as 4.5.

## Task 4.8: the skill router under Grok Build

Base: 4.7. **Shape depends on 4.1** (context at prompt time).

- If an event can add context (`beforeSubmitPrompt`, `sessionStart` or `subagentStart`): the router
  runs on it. If only `sessionStart` can, the router's note is added once at session start, as the
  delivery mode design says for Cursor, and the row says "once per session, not per prompt".
- If none can: the row says so. Nothing replaces an advisory line that enforces nothing; what a
  script can see is enforced in the commit hook and CI (O-4-3).

- [ ] Steps as 4.5.

## Task 4.9: the safety guard under Grok Build

Base: 4.8 and task 2.7 merged. Edits `agent-guard/guard.mjs` (overlap 2).

- `agent-guard/guard.mjs` already has a `--tool cursor` path for `beforeShellExecution` (its first
  lines say it serves Cursor hooks), and its README says Cursor runs no hook before its own file
  edits. Task 4.1 tested whether `preToolUse` blocks a file write. If it does: the guard gains the
  file-write path for `cursor` (secrets files, the guard's own files, `.cursor/hooks.json` and the
  `.claude` and `.cursor` folders), with tests. If it does not: the row for file writes reads "shell
  writes only", as the README says today, and the commit gate and branch protection (milestone 3)
  are what decide.
- The lint-disable edit hook of task 6b.7 (O-R5) is wired here too, on `preToolUse`, if it is merged
  and task 4.1 showed a hook can block a file write. If not, its row says it cannot block, and CI's
  reason check on every disable is what holds.
- The entries are wired by `setup` (4.4) into the project's hooks file. If his user-level
  `~/.cursor/hooks.json` already wires the guard (it is his own), task 4.1's result says whether both
  files fire, and the row says so (a test with his entry present).

- [ ] Steps as 4.5, with `node --test agent-guard/guard.test.mjs`.

## Task 4.10: the support table

Base: 4.9.

**Files:** create or modify `docs/support.md`; modify `README.md` (one link); add a check to
`tests/run.sh` (its own block).

The table is the one the old plan's W1-6 specifies (one row per behaviour per tool and
per launcher: tool, started by, tool version, state, strength, last seen firing, evidence, source;
state one of `verified`, `configured`, `unsupported`, `failed`; strength one of `blocks`, `feedback`,
`advisory`, `none`). If W1-6 is not merged, this task creates the file with that format and the
Grok Build rows, and writes "not supported yet" for the other tools (O-call-4-5).

- One row for each guardrail of the list above under Grok Build started by T3 Code. Every row reads
  `configured` with the date of task 4.1's note and its evidence kind ("a fixture from a recorded
  input", "a headless run", "the log read after a thread"), because `verified` needs
  `setup doctor --live` (his rule of 2026-12-18). A guardrail that does not work names why.
- A weaker row says `weakened` and what it does instead. Acceptance criterion 2 is read off this
  table.
- **Test:** a row that reads `verified` must have evidence that starts with `setup doctor --live`
  (W1-6's check, added if absent).

## Task 4.11: live acceptance under T3 Code

No PR. His yes and his own step: `./setup install` in the throwaway project (it writes the hooks
file of that project, with the backup of task 4.4, and leaves his `~/.cursor/hooks.json` alone).
Then the coordinator, by command, in the throwaway project:

- [ ] A `cursor` thread (`t3 thread start --provider cursor --model <model> --wait --json`) with a
      prompt that makes it run a `git commit` that violates a commit gate: the gate denies it.
- [ ] A prompt that makes it write a secrets-like file in the throwaway project: a hook blocks the
      write, or the note says it cannot (task 4.1).
- [ ] A prompt that edits a file against a post-edit check: feedback arrives, or the note says why not.
- [ ] A reply that breaks the reply check: it is sent back, once.
- [ ] A hook that crashes on purpose in a throwaway copy of the entry: a commit-gate entry blocks
      (`failClosed`), an edit-check entry does not.
- [ ] `ask` is not honoured (2026-12-20), so a gate that would ask denies with the reason: confirmed
      with the installed entries.
- [ ] The log has a line for each hook that fired, with `tool: cursor`, `launcher: t3-code` and no
      email or path; `setup doctor` shows the dates.
- [ ] A dated note. The support table's dates are updated from it.

**Not verified at the base of this milestone:** every item of task 4.1, which is the point of the
task; whether T3 Code starts Grok Build with the user-level file read at all (the 2026-12-18 test
used a project file, which is where outerkit installs); whether rules text and the five `always` skills load in Grok Build (not in this
milestone: layers, stage 6).

**Open after the rewrite for milestone 4:** see the end of this file.

---

# Milestone 5: modes and roles (lane B, after milestone 3)

**Rulings:** W2, P1 (four modes `critical`, `standard`, `yolo`, `poc`), P2 (the stage table, with
the `yolo` cells changed by the O-yolo rows below), P3 (agents at once 3, 3, 4, 4), W3 (seven roles,
three levels, his corrected table), V6 (the mode chosen once per piece of work, written in the plan
folder, no default in the config), V5 and F2 (the roles table saved from the dashboard or edited on
disk; weakening a reviewer needs his approval in the app; raising does not), V8 (the retry rule,
kept from stage 2), W1-3 of the 2026-12-17 plan (the send-back cap, O4: one per check per turn),
delivery mode rulings 1, 5, 7, 10, 11, 13, 14, 15, 17 and its knob table (kept as he ruled),
design section 12 (what changes). Also: O-3-2 (in `critical`, `standard` and `poc` he reviews and
merges each PR himself), O-yolo-merge (in `yolo` agents merge into `main` once all checks pass, with
no question to him; the held rule becomes "merge needs his word, in every mode except `yolo`"),
the O-yolo-* rows, O-yolo-tests, O-5-1 to O-5-9, O-5-4-result, O-call-5-1 to O-call-5-11,
O-workflow-ask, O-store-gate, O-8-3 (no learned rules), and O-R2, O-R3, O-R4, O-R7, O-R8, O-R9, O-R11,
O-R20, O-F2 and O-F5.

**Accepted when** (quoted from `roadmap.md`, which is the authoritative list):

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

**Which acceptance criterion each task serves:** 1: 5.1, 5.4, 5.5, 5.11. 2: 5.2. 3: 5.3 and 5.8. 4:
5.6. 5: 5.7, 5.8. 6: 5.5. 7: 5.9. 8: 5.4a and 5.4b. 9: 5.3, 5.5, 5.10, 5.11. 10: 5.5 and 5.10. 11:
5.10. Task 5.0 is the preflight; 5.11 is the live proof.

**What exists at this milestone's base:** stage 2's workflow with one fixed mode (`standard`), one
roles file `roles.json` shipped with the workflow, the helper interfaces named under "Reuses", the
`mode` file in the plan folder, which stage 2 already writes as JSON, `{"mode": "standard"}`
(O-call-5-7); milestone 3's stage record and gate; stage 1's state folder (with `checkSessionId`, `setAside`, `prune`, `repoKey`, built in
stage 1 "though their first user is stage 5"), host edge and log. Milestone 2 also built the hook
that replaces the ask rule in workflow threads (O-R9) and the workflow's marker file, and the status
files `docs/plans/status/<work>.md` that each chunk PR updates only in its own row (O-F1, O-R10).

## The tables this milestone implements

**The stage table** (P2, in `guided-flow-design.md` section 3), copied:

| Stage | critical | standard | yolo | poc |
|---|---|---|---|---|
| Align | Full | Full | Short | Short |
| Design (mock) | Detailed, approved before code | Rough, approved before code; detailed on request | Rough, approved before code | None by default: build, then show |
| Plan | Design doc (`design.md`, O-5-3), then plan; reviewed by the other provider | Plan; reviewed by the other provider | Short plan, with a cut list when a deadline is set; reviewed | Short plan; not reviewed |
| Tasks | Yes | Yes | Yes | Yes |
| Build | One task per PR | One task per PR | One PR per slice | One PR per slice |
| Tests | Test first, edge cases included | Test first | No new tests (O-yolo-tests); existing tests must pass | Only logic that can break |
| Review | UI and code, up to 3 rounds, each PR | UI and code, 2 rounds, each PR | UI and code, 1 round, one review over everything at the end of the run (O-yolo-review) | Code only, 1 round, each slice PR (O-5-5) |
| His answer | Each PR (he reviews and merges it, O-3-2) | Each PR | None: agents merge into `main` once all checks pass (O-yolo-merge) | Each PR |

On `yolo`, O-R2 reconciles O-yolo-merge with O-yolo-review: each slice PR merges when CI is green,
the one review runs at the end of the run, and its fixes go in a last PR.

**The roles table** (W3, as he corrected it; columns in the order he saw them):

| Role | critical | standard | poc | yolo |
|---|---|---|---|---|
| Planner | frontier | frontier | mid | frontier |
| Designer (mocks) | frontier | mid | low | low |
| Task creator | mid | mid | low | mid |
| Builder (one agent per chunk) | frontier | mid | mid | mid |
| UI reviewer | frontier | frontier | none | mid |
| Code reviewer | frontier | mid | mid | mid |
| PR handler | low | low | low | low |
| Agents at once (P3) | 3 | 3 | 4 | 4 |

His table of W3 marks the code reviewer "other provider" in `critical`, `standard` and `yolo` and
not in `poc`; the design (section 3) says "The code reviewer in every mode is from another vendor
than the builder" and rulings 13 and 15 apply to every mode. This plan follows the design, as it
says it must. He can correct it. The old row "agents at once 2" for `critical` was the writer's
proposal and P3 replaced it.

**The delivery mode knobs** (`docs/delivery-mode.md`, kept as ruled). The columns are the delivery
mode's with `sprint` read as `yolo` (W2, P1). Two cells differ from the `sprint` column, and both
differences come from P2 and design section 12, not from this plan:

| Knob | critical | standard | poc | yolo | Note |
|---|---|---|---|---|---|
| `decisions` | ask-each | ask-each | batch | batch | yolo: batched at slice end (O-yolo-decisions) |
| `plan` | design-doc | plan | short | short | yolo: was `timeboxed`; P2 says "short plan, with a cut list when a deadline is set" |
| `mockup` | first | first | build-then-show | first (rough) | yolo: was `show-at-slice-end`; P2 and design section 12 ("yolo shows a rough mock before code") |
| `prSize` | task | task | slice | slice | |
| `tests` | test-first-edges | test-first | breakable-logic | none | yolo: builders write no new tests (O-yolo-tests). The writer's reading, his to correct: the held rule "existing tests pass and CI is green before merge" still applies |
| `reviews` | 3 | 2 | 1 | 1 | |
| `reviewAt` | each-pr | each-pr | each-pr | end | poc: each slice PR gets one round (O-5-5). yolo: one review over everything at the end of the run, slice PRs merge before it (O-yolo-review), and its fixes go in a last PR (O-R2) |
| `uiEvidence` | all | main | none | main-then-end-pass | yolo: the main state of each screen, and one pass for viewports and themes at the end (O-yolo-ui) |
| `docs` | per-pr-adr | per-pr | end | end | yolo: only at the end (O-yolo-docs) |
| `brief` | full | two-sizes | short | short | yolo: short (O-yolo-brief). Until the two sizes ship, `two-sizes` uses `full` (delivery mode Call) |
| `findings` | ask-each | ask-each | slice-end | end | yolo: listed once at the end of the run (O-yolo-findings) |
| `localChecks` | full | full | touched | touched | yolo: touched packages only, CI checks everything (O-yolo-local) |
| `effort` | high | medium | low | high | kept (O-call-5-2); yolo: high (O-yolo-effort) |

The `yolo` column is the old `sprint` column with these cells changed. Each `yolo` setting was put
to him one by one (O-call-5-1) and the O-yolo rows are his answers. The knobs `builder`,
`codeReviewer` and `uiReviewer` of DM-1 are removed: the roles table is the one place for them. The
knob `effort` stays, and it reaches an agent as a model option where the provider accepts one, which
task 5.0 tests (O-call-5-2).

## Task 5.0: preflight and live checks

No PR. His yes is needed for the throwaway project and the workflow file placed in T3 Code's folder,
as in stage 2's task 2.0.

- [ ] Milestone 3 and stage 2 are merged. `git rev-parse HEAD`, `t3 --version` recorded. The source
      of DM-1 (`qa-level.mjs` and its test on `origin/feature/qa-level`, PR #41) still exists, or
      is merged: recorded, since task 5.1 brings it over.
- [ ] **Four agent steps at once** in worktrees in one pool (stage 2's task 2.0 tested three; `yolo`
      and `poc` need four). Record the result and any failure.
- [ ] **Effort as a model option:** which options does an `agent`'s `model.options` accept for each
      configured provider instance (a reasoning effort, or none)? If a provider has none, record it:
      the mode's `effort` then does nothing for that provider and the first line says so.
- [ ] **A workflow thread's identity:** decided and tested on 2026-12-20 (O-5-4-result). A workflow
      Claude Code thread carries `T3CODE_THREAD_ID=workflow:...`; a Grok Build thread carries no
      thread id. On both providers a hook knows the thread belongs to a run from the workflow's marker
      file (O-R11): the workflow step writes the plan folder path and the thread's role into a
      marker file in the worktree's git folder (O-F5, O-S2-61), and no marker means the thread is not part
      of a workflow. The hook then reads the work's `mode` file from the folder the marker names.
      This step records that a hook in a workflow thread of each provider finds and reads the marker
      and the `mode` file.
- [ ] **The `store`:** a write inside a `step` is still there after a T3 Code restart, and a `step`
      can read it; the key is the repository key stage 2 uses for consent.
- [ ] **`ask`** with three choices and a typed reason (for the reviewer-weakening question and the
      deadline question).
- [ ] **A workflow agent's open question** comes back in its returned result as data, and the
      workflow puts it to him through its own `ask` step (O-workflow-ask).
- [ ] Result: a dated note. A failed check goes to him before task 5.1.

## Task 5.1: the mode table, and the plain-session resolver (reuses DM-1)

Base: `main`.

**Files:** create `workflows/outerkit-flow/modes.json` (the data of the three tables above that
the workflow needs), `plugins/khubaib/lib/mode.mjs`, `plugins/khubaib/lib/mode.test.mjs`.

**What is reused of DM-1.** The knob validation, overrides, argument parsing, error class (`ModeError`),
`checkValue`, `checkState`, `parseDeadline`, `parseArgs`, `resolveMode`, `overridesText`, `timeLeft`,
`prBodyLine` and `formatMode`, brought from `qa-level.mjs` and its tests as DM-1 says, with its
store half (`FILE`, `projectRoot`, `resolve(root)`, `planSet`, `writePlan`, `--write`) dropped.

**What changes from DM-1:**

- `MODES = ['critical', 'standard', 'poc', 'yolo']`; `sprint` is gone everywhere. `--deadline` and
  `--plan-file` are accepted only with `yolo` ("Confirmed 2026-12-17, 'Sprint only, else an error'",
  renamed by W2 and P1).
- The knob list is the table above (O-call-5-1, O-call-5-2). `HELD` is the eight lines of the
  delivery mode's "Held in every mode": the seven that remain after O-6-9, which removed "A project's
  own `AGENTS.md` or `CLAUDE.md` wins where it is stricter" since no script can judge it, and the one
  O-S2-83 added. One more change: the line "merge needs his word" reads "in every mode except `yolo`"
  (O-yolo-merge). The
  held rules are to be fixed in one place in code (V4): milestone 6's task 6.2 creates that place,
  and `mode.mjs` then imports its list instead of keeping its own. `ADVICE` per mode stays, with `yolo` for `sprint`.
- One `modes.json` in the repository holds the preset values. It is copied beside the installed
  workflow, which imports it, and `mode.mjs` reads its own copy; a CI test fails if the copies
  differ (O-5-1).
- `modes.json` also holds the P2 stage table as data and the P3 agents-at-once numbers; it holds no
  model name.

- [ ] **Step 1: failing tests:** each preset deep-equals its column of the knob table, `yolo`'s
      `tests` is `none`; every preset
      sets every knob to a legal value; an override wins and is marked; `--deadline 48h` with `poc`
      throws matching `/only with yolo/`; the stage table in `modes.json` deep-equals the P2 table
      above (copied into the test as data); the two copies of `modes.json` are identical; `mode.mjs`
      holds no vendor word (DM-1's test, kept).
- [ ] **Step 2:** `node --test plugins/khubaib/lib/mode.test.mjs workflows/*.test.mjs`. Expected: FAIL.
- [ ] **Steps 3 to 5:** implement, run both suites, PR. The body links PR #41 and says what came over.

## Task 5.2: the roles table in the project's config, and the levels file

Base: 5.1.

**Files:** create `workflows/outerkit-flow/config.ts`, `workflows/outerkit-flow/levels.json`,
`workflows/outerkit-flow/config.default.json`; modify `workflows/outerkit-flow.test.mjs`
(additions only), `docs/workflows.md`.

**Interfaces, produced** (and what stays from stage 2):

```
// .outerkit/config.json, per project (W3). No key names a default mode (V6).
{ "version": 1,
  "modes": { "<mode>": { "agentsAtOnce": 3,
      "roles": { "planner": { "level": "frontier", "instance": "<instance id>" }, ...,
                 "uiReviewer": { "level": "none" } } } } }

// levels.json, one entry per provider instance (W3: "Each provider maps the three levels
// to its own models in one file"). The only place a model name appears.
{ "<instance id>": { "frontier": { "model": "<model>", "vendor": "<vendor>" },
                     "mid": { ... }, "low": { ... } } }

readConfig(text): Config                      throws, naming the field, on a missing mode or role,
                                              an unknown key, a `mode` key, a level outside
                                              low|mid|frontier|none, `none` on a role other than
                                              the two reviewers, agentsAtOnce outside 1 to 8
resolveRoles(config, levels, mode): Roles     the SAME shape stage 2's readRoles returns
                                              (instance, model, vendor, level per role,
                                              builderUp derived), so reviewPlan, nextAttempt and
                                              briefs are unchanged
```

- `levels.json` is one file with one entry per provider instance (O-call-5-3). The model names are
  his to choose, written in this task's PR for his approval, and written nowhere else.
- `builderUp` is no longer a field: it is the next level above the builder's (low, mid, frontier)
  on the same provider, and none at `frontier` (O-call-5-4).
- A designer role is new (stage 2 had none); `config.default.json` is the W3 table and P3's numbers
  as the starting preset, which he copies to `.outerkit/config.json`. A run in a project with no
  `.outerkit/config.json` stops, naming the file and how to create it (O-call-5-5); it does not use
  the preset silently (his working agreement: "missing config throws"). Stage 7 writes the file for
  him. The project's settings are read from the file on disk (O-6-3/4).
- Stage 2's tests for `readRoles` and `reviewPlan` pass with no expected value changed.

- [ ] **Step 1: failing tests:** the default preset reads; each failure above throws with the field
      named; `resolveRoles` for each mode equals the W3 table (copied as data); `critical`'s builder
      is `frontier`, so `builderUp` is absent and `nextAttempt` asks after two tries (V8); `agentsAtOnce`
      is 3, 3, 4, 4; no model name appears outside `levels.json` (a scan of the folder).
- [ ] **Steps 2 to 5.**

## Task 5.3: the mode question, once per piece of work

Base: 5.2. **Hand-off to lane A** (overlap 2): the guard rule below.

**Files:** modify `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/plan-folder.ts`,
`workflows/outerkit-flow/briefs.ts` and tests.

- Step 1 of the workflow now asks the mode: `critical`, `standard`, `poc`, `yolo`, the mode last used
  in this repository pre-selected (V6), the last-used mode kept in the workflow `store` under the
  repository key. A timed-out or withdrawn question stops the run (never a default mode).
- For `yolo`, a second question asks for an optional deadline. Its choices are no deadline, 24h,
  48h, or other with a typed end time (O-call-5-6), using `parseDeadline`'s grammar (a length such
  as `48h`, or an ISO time with a zone).
- The answer is written to the plan folder's `mode` file by a `step`, before the plan PR merges, so
  the file is on `main` when the gate reads it (O-F2). The file is JSON (O-call-5-7).
  Stage 2 already writes `{"mode": "standard"}`, and older readers still accept the bare word. This
  task adds the key `deadlineEnd` for `yolo`: `{"mode": "yolo", "deadlineEnd": "<ISO time>"}`. The cut list for a `yolo` run with a deadline lives in `plan.md` (the delivery
  mode's own Call: "The cut list lives in the plan file").
- **Only the workflow can write it:** the gate (milestone 3) denies a chunk PR any change to the
  plan folder but its own chunk file, and its `mode-changed` rule fails any PR that changes a `mode`
  file already on `main`, so the file can change only in the plan PR (O-R7, O-F2). CI cannot tell a
  workflow commit from an agent's, since both use his login, so the rule does not try to. The
  safety guard also refuses an agent's write to a path `docs/plans/*/mode` that it can see:
  plan-folder `mode` files join the guard's protected list (V4, O-R7). **Hand-off to lane A:** that
  guard rule and its cases are written in the PR body and carried by lane A's wiring PR. Hooks on
  both providers read this file, from the plan folder the marker names, to learn the mode
  (O-5-4-result).
- The mode is read once per run, in a `step` (replay-safe), and fixes the run's roles, stage plan and
  agents at once.
- Nothing in `.outerkit/config.json` names a default mode: `readConfig` rejects a `mode` key (task 5.2).

- [ ] **Step 1: failing tests:** the helper that reads and writes the `mode` file (JSON, and the
      bare word as an older format, an unknown mode throws, a past deadline is reported as passed); a `.outerkit/config.json` with a
      `mode` key throws; the `mode` file is part of the plan PR's file list. The guard cases (the
      guard refuses `Edit` of a `mode` path and allows other plan-folder files in stage-2 terms) are
      lane A's wiring PR's tests.
- [ ] **Steps 2 to 5.** The live proof is task 5.11.

## Task 5.4: the stage plan per mode

Base: 5.3.

**Files:** create `workflows/outerkit-flow/stage-plan.ts`; modify `briefs.ts`, tests.

**Interfaces, produced:**

```
stagePlan(mode): { align: 'full'|'short', design: ..., plan: ..., planReviewed: boolean,
                   tasks: true, prSize: 'task'|'slice', tests: ..., reviewRounds: 1|2|3,
                   reviewers: { ui: boolean, code: true }, reviewAt: 'each-pr'|'end', answerEach: true }
```

read from `modes.json` (task 5.1), so the table is data and the function has no mode names of its own.

- The role briefs change with the mode: Align's depth, Plan's shape (`critical`'s design doc then
  plan; a short plan with a cut list for `yolo` with a deadline), the task creator's chunk size (one
  task per PR or one slice), the builder's test rule (test first with edge cases, test first, no new
  tests in `yolo`, only logic that can break). Each brief still names its always-on skill (stage 2)
  and its allowed paths. Each brief for a thread in a run tells the agent to return open questions
  in its result and not to ask the person (O-workflow-ask). A `yolo` brief is short (O-yolo-brief),
  and subagent effort is high (O-yolo-effort).
- The Design row is built in task 5.4a (O-5-2).
- `critical`'s design doc is `design.md` in the work's plan folder, written by the planner before
  `plan.md` (O-5-3).

- [ ] **Step 1: failing tests:** `stagePlan` for each mode deep-equals the P2 table with the `yolo`
      cells above (as data in the test); every brief for every mode contains its mode's depth words and no model name; a `poc`
      plan is not reviewed; `yolo`'s plan carries a cut-list instruction only when `deadlineEnd` is set.
- [ ] **Steps 2 to 5.**

## Task 5.4a: the Design stage (moved from stage 8)

A first version ships in stage 2 (O-S2-100). This task adds the levels per mode and the mock checks, and uses
`docs/plans/<work>/mockups/` instead of `.outerkit/design/` for mocks.

Base: 5.4. He moved the Design stage forward to this milestone (O-5-2). **Hand-off to lane A**
(overlap 2): the designer exception in `agent-guard/guard.mjs`.

**Files:** create `workflows/outerkit-flow/design-stage.ts` and its test,
`plugins/khubaib/lib/mock-check.mjs`, `plugins/khubaib/lib/mock-check.test.mjs` and
`plugins/khubaib/lib/fixtures/mocks/`; modify `workflows/outerkit-flow.ts`, `briefs.ts` and
`docs/workflows.md`.

- The mock levels are those of answer 12: **rough** is one static HTML file per screen with real
  labels, copy and layout, grey boxes, no colours, no design tokens, no motion, the main state
  only; **detailed** is a clickable HTML flow across the screens with the project's design tokens,
  loading, empty and error states, and the motion that matters. The mode sets the default level
  and he can ask for the other. The Design stage exits when he approves a mock at the required
  level, as a workflow `ask` answered in the app.
- Per mode (P2): `critical` detailed, approved before code; `standard` rough, approved before code,
  detailed on request; `yolo` rough, approved before code; `poc` none by default, build then show,
  and the designer role is used only when he asks for a mock, rough by default and detailed on
  request (O-call-C8-1).
- Detailed mocks mark their loading, empty and error states with `data-state` attributes, which a
  script checks (O-call-C8-2).
- The files live in the fixed layout created at init: `.outerkit/design/` for tokens and mocks, and
  evidence screenshots under the work's plan folder. Nothing is asked or searched for later
  (O-8-1/4/5). Mocks stay in `.outerkit/design/` (O-R8). This task creates the folder if setup has
  not. The names of the evidence screenshots folder and the design tokens file are proposed by the
  builder in the PR, and he adjusts them in review (O-R20).
- The designer is the role of the roles table, at the level the mode gives it (W3).
- **The mock checks** (specification moved from stage 8), in `mock-check.mjs`:
  - `checkRoughMock(dir): { ok: boolean, problems: string[] }`. Each `.html` file in `dir` is one
    screen. A problem is reported for: a `<script>` element; `@keyframes`, `transition` or
    `animation` in any style; a colour that is not black, white or a grey (hex, `rgb()`, `hsl()`
    with no saturation, or the named greys) in any style or attribute; any `var(--` use; any `http`
    or `//` URL in `src`, `href` or `url()`; a file with no visible text.
  - `checkDetailedMock(dir, { tokenNames }): { ok, problems }`. `index.html` exists; every local
    link resolves to a file in `dir`; every screen is reachable from `index.html`; every
    `var(--name)` is in `tokenNames` (the caller reads the names from the tokens file in
    `.outerkit/design/`, O-8-1/4/5); every screen declares each of its states with
    `data-state="loading" | "empty" | "error"` markers, and at least one style holds a `transition`
    or `@keyframes`. The `data-state` markers are the way a script can see that a state exists; the
    designer's brief requires them (O-call-C8-2).
  - These are **presence checks**: they cannot tell whether the copy is real or the motion matters.
    The dashboard labels them so.
- **The stage in the workflow**, after the alignment is approved, and with `mockLevel(mode,
  requested?): 'rough' | 'detailed' | 'none'` reading the Design cell from `stagePlan(mode).design`
  (task 5.4's data), so the table is not written twice; a test pins the four results. In `poc` a
  mock he asks for is rough by default and detailed on request (O-call-C8-1). When `mockLevel` is
  not `none`: an `agent` step (the designer role, at the level the roles table gives that mode)
  writes the mock into `.outerkit/design/` (O-R8); a `step` runs `checkRoughMock` or
  `checkDetailedMock`; a failing check goes back to the designer once (the retry rule, V8, numbers
  per mode), then to him; then an `ask` with the mock's files as links and the choices approve,
  changes needed (with his reason), stop. The approval counts only when recorded `answeredBy: "T3
  Code Desktop"`, as in stage 2's step 6 (a check, not proof that no agent answered,
  O-approval-identity). The designer agent never asks him; its open questions go in its returned
  result (O-workflow-ask). For work with no UI, the workflow asks him to allow skipping the stage
  (answer 5b); that allowance is the stage 3 allowance (task 3.7) and does not become a learned
  rule (O-8-3). Step names stay unique for the whole run, with counters (`design-${n}-try-${t}`,
  `design-approval-${k}`); every file read is inside a `step`; every agent step has a `timeout`; an
  `ask` that returns nothing stops the stage and is never read as approval (stage 2, task 2.5). The
  workflow's `version` is raised and the PR says so (T3 Code's guide, rule 3).
- **How the guard knows the designer (O-F5).** The workflow writes the thread's role into the
  marker file (task 5.5), and the marker is guarded so an agent cannot edit it. **Hand-off to lane
  A:** the guard rule is that a thread whose marker names the `designer` role may write under
  `.outerkit/design/`, no other role may, no role may write elsewhere under `.outerkit/`, and no
  role may edit the marker. A thread with no marker keeps the existing `.outerkit/` protection
  (O-6-6). The rule and its cases are written in the PR body and carried by lane A's wiring PR.

- [ ] **Step 1: failing tests:** `mockLevel` for all four modes, with and without a request; the
      helpers that build the step names; a `poc` run with no request has no Design step; each
      listed fault of a rough mock fails with a named problem (a fixture per fault) and a grey-box
      page passes; a detailed fixture with a dead link, an unreached screen, an unknown token and a
      missing error state each fails, and a passing one passes; a detailed mock without
      `data-state` markers fails the check; approval counts only as an answer recorded from the
      app. The guard cases above are the wiring PR's tests, listed in this PR's body.
- [ ] **Steps 2 to 5.** The workflow file itself is tested by the live run (task 5.11): in `standard`
      a rough mock is made, the stage waits, and an answer by command stops the stage.

## Task 5.4b: the gate learns the Design stage

Base: 5.4a and milestone 3. `gate/` is on the gate's deny list, so this PR needs his allowance (task
3.7; overlap 9).

**Files:** modify `gate/record.mjs`, `gate/paths.mjs` and their tests.

Without this task the gate cannot see whether the mock was approved, and the Design stage's exit is
checked nowhere at commit or in CI. The stage record's `stage` values are `align`, `plan`, `tasks`
and `build` and its approvals are `alignment`, `plan`, `chunks` and `merge` (tasks 3.1 and 3.2).

- `gate/record.mjs`: `design` becomes a `stage` value and `mock` an approval. `validateRecord` fails
  a record with no `mock` approval before `plan` when the mode's Design cell is not `none` (the gate
  reads the work's `mode` file, as in O-R3). A `mock` approval counts only when recorded
  `answeredBy: "T3 Code Desktop"`, like the others.
- `gate/paths.mjs`: `allowedPaths('design', planFolder)` is `.outerkit/design/` only (O-R8). The gate
  sees paths and not roles, so the role limit stays with the guard (task 5.4a).

- [ ] **Step 1: failing tests:** a `critical`, `standard` or `yolo` record that reaches `plan` with
      no `mock` approval is invalid; a `poc` record with no mock requested is valid without one;
      a `mock` approval answered by command is invalid; the `design` stage may change
      `.outerkit/design/` and nothing else, and a `design`-stage PR that changes any other path is
      outside; task 3.1's and 3.2's tests pass with no expected value changed.
- [ ] **Steps 2 to 5.** The live proof is task 5.11.

## Task 5.5: the workflow follows the stage plan

Base: 5.4.

**Files:** modify `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/roles.ts`, tests; create
`workflows/outerkit-flow/role-start.ts` and its test; modify `plugins/khubaib/lib/log.mjs` (adds
`role-started`).

- **Before each agent step, where roles are started per mode,** a `step` writes the plan folder and
  the thread's role into the marker file of the worktree the agent runs in (O-R11, O-F5), and one
  log line with `decision: 'role-started'`, the role as the rule, and the level and vendor. It holds
  no model name, path or prompt text. The helper that builds the line and the marker content is
  `role-start.ts`; its test checks the line for each role of each mode and that no model name
  appears (O-9-4/5/6).
- The pool is `within("outerkit-builders", { limit: agentsAtOnce })` with the mode's number (3, 3, 4,
  4), as stage 2 does with the fixed one.
- **Reviews:** the UI reviewer runs only when the mode has one (`poc` has none); the code reviewer
  always runs, from another vendor than the builder where the repository consented (rulings 13, 14,
  17, kept from stage 2; a same-vendor fallback is marked "not cross-reviewed"). The rounds are the
  mode's (3, 2, 1, 1); a round stops early when a pass is clean. A fixing step runs at the builder's
  level and its limit is the mode's review rounds; past it, he is asked (the design's Call). "Another
  provider" compares vendors (Anthropic, OpenAI, Google and so on), not provider instances
  (O-call-5-8).
- **The plan review:** by `reviewPlan` where `planReviewed` (not in `poc`), by the code reviewer role
  at that role's level for the mode (the design's Call, ruling 15).
- **Retry (V8):** unchanged: two tries at the builder's level, then one level up, then him. In
  `critical` the builder is already at `frontier`, so after two tries he is asked.
- **Review timing:** `critical` and `standard` review each PR. `poc` reviews each slice PR once, one
  round (O-5-5), which replaces the delivery mode's "once, at the end". `yolo` runs one review over
  everything at the end of the run, its slice PRs merge before it (O-yolo-review), and the review's
  fixes go in a last PR (O-R2).
- **His answer on each PR:** in `critical`, `standard` and `poc` the workflow asks him in the app and
  merges on his answer, as in stage 2's step 5. In `yolo` the workflow merges each PR into `main`
  once CI is green, with no question to him (O-yolo-merge, O-R2). The record of a `yolo` chunk PR
  carries no `merge` approval, and the gate's `validateRecord` reads the work's `mode` file to know
  that (O-R3; a test in `gate/` for both).
- **Questions:** batched questions (`poc`, `yolo`) are asked at slice end, one question after
  another, each its own entry with a short brief (O-5-8, O-yolo-decisions). Agents return open
  questions as data (O-workflow-ask).

- [ ] **Step 1: failing tests:** the pure helpers (`reviewersFor(mode)`, `roundsFor(mode)`,
      `poolSize(mode)`, the fix-round limit) for each mode; the `role-started` line and the marker
      content for every role of every mode; a `poc` mode has no UI reviewer; a
      repository that has not consented gets `crossReviewed: false` in every mode.
- [ ] **Steps 2 to 5.** The workflow file itself is tested only by the live run (task 5.11).

## Task 5.6: a change that weakens a reviewer needs his approval (F2)

Base: 5.5.

**Files:** create `workflows/outerkit-flow/reviewer-approval.ts`; modify `workflows/outerkit-flow.ts`,
tests, `docs/workflows.md`.

**Interfaces, produced:**

```
weakens(approved, proposed): { weakened: boolean, reasons: string[] }
  reasons: 'level lowered', 'set to none', 'now the builder's vendor'
```

- Reviewer rows only (UI reviewer, code reviewer). Lowering a level, setting a reviewer to `none`, or
  changing a reviewer to the builder's own vendor each weaken; raising does not (F2). "Provider" in
  F2 is compared as vendor (O-call-5-8).
- The last approved reviewer settings for a repository live in the workflow `store`. At the start of a
  run (in a `step`) the workflow reads the config's reviewer rows and compares. If they weaken, it
  asks him in the app: approve (the store is updated and the run uses the new rows), keep the last
  approved (the run uses those), or stop. A timed-out question keeps the last approved. Raising takes
  effect with no question and updates the store.
- **First run.** With no approved settings in the store (a repository's first run), the workflow asks
  him once to approve the reviewer rows as they are (O-call-5-9), since there is nothing "last
  approved" to fall back to. Otherwise an agent that edited the file before the first run would set
  the baseline.
- The approval is his `ask` answer in the app. The store key holds the last approved rows as a
  value and is never the gate for an approval (O-store-gate, O-R4).
- Every approval and every refusal is logged (`decision: 'reviewer-approval'`, the reasons as the rule;
  the value is added to `log.mjs` here).
- **Not covered:** an agent that bypasses the safety guard and writes the `store` through the `t3`
  command (the guard from stage 2 refuses what it can see). Stated in `docs/workflows.md`.

- [ ] **Step 1: failing tests:** each of the three weakenings; raising does not weaken; the vendor
      comparison; the first-run case; a reviewer row of the other mode changing does not affect this
      run's mode.
- [ ] **Steps 2 to 5.**

## Task 5.7: the plain-session mode store and `/khubaib:mode` (reuses DM-2)

Base: 5.1. **What is reused of DM-2:** `mode-store.mjs` (the per-session file, the last mode per
repository, set aside on an old or unreadable file as ruled in O6, prune after 30 days), the command
file and its argument rules, `tests/run.sh`'s list of expected commands. **What changes:** `sprint`
becomes `yolo`; `tiers.json` and `tierModels` are dropped (levels replace tiers); the command prints
the knob table and, from the project's `.outerkit/config.json` when it exists, each role's level for
the mode and the model it maps to, read from the levels file (O-call-5-10).

**Files:** create `plugins/khubaib/lib/mode-store.mjs`, its test, `plugins/khubaib/commands/mode.md`;
modify `plugins/khubaib/lib/mode.mjs` (`main`), `tests/run.sh` (the list of commands), `README.md`.
Uses stage 1's `stateDir`, `checkSessionId`, `readJson`, `writeJsonAtomic`, `setAside`, `prune`,
`repoKey`, `StateError`.

- A plain session outside a workflow is asked its mode at its start (V6, delivery mode ruling 2); the
  command sets it; nothing under the project is read or written for it.
- The open check of DM-2 stays: whether `${CLAUDE_PLUGIN_ROOT}` expands in a command's `allowed-tools`
  line.

- [ ] **Steps 1 to 5** as DM-2's, with the tests renamed for `yolo`. The count of commands in
      `tests/run.sh` changes by one; the PR body quotes the old and new value for his approval.

## Task 5.8: the session's first line (reuses DM-3)

Base: 5.7.

**Files:** create `plugins/khubaib/lib/mode-hook.mjs`, its test, `plugins/khubaib/lib/mode-question-brief.md`;
modify `plugins/khubaib/lib/log.mjs` (adds `sendback-capped` for task 5.9 and `store-set-aside`, the
two values stage 1 left to stage 5). **Hand-off to lane A** (overlap 1): the entries in
`plugins/khubaib/hooks/hooks.json` and the pin changes in `tests/run.sh`.

**What is reused of DM-3:** the hook on `UserPromptSubmit` and `SubagentStart` that adds one line (the
table of five rows), the fixed question brief, the unattended row, the set-aside reason, the log
line per run, the fault behaviour (one line on stderr and exit 1).

**What changes:**

- "The session's first line" is the short line a hook adds to every prompt (O-call-5-11). This task
  builds DM-3's line unchanged in mechanism: it is the first thing the model sees in each turn, and
  it survives a long session's summary.
- The line states the mode and what is switched off before layers exist: roles set to `none`, and
  reviews that ran same-vendor (O-5-7). With stage 6 later it also names each guardrail switched
  off and its layer.
- Where a thread belongs to a workflow run, known from the workflow's marker file on both providers
  (O-R11, O-F5), the line does not ask for a mode; the mode comes from the `mode` file in the
  folder the marker names (O-5-4-result). The hook that replaces the ask rule there (open
  questions go in the returned result and the workflow asks him through its own `ask` step,
  O-workflow-ask) is built in milestone 2 with the first workflow (O-R9), not in this task.
- `sprint` is `yolo`; the knob list is task 5.1's.

- [ ] **Steps 1 to 7** as DM-3's, adapted: one test per row of the line's table; with
      `OUTERKIT_UNATTENDED=1` no mode gives row 3; the question built from row 5 passes
      `briefProblems`; the line holds no newline and no prompt text; one log line per run. The pins of
      `tests/run.sh` change in the wiring PR (one more hook command, and the path pattern and indexes
      if the script sits under `lib/`): quoted there for his approval.

## Task 5.9: the send-back cap (W1-3)

Base: `main` with stage 1 merged. Can run beside 5.4 to 5.8 in the same lane, since it edits
different files.

**Files:** create `plugins/khubaib/skills/adhd-replies/scripts/sendback-cap.mjs` and its test; modify
`summary-block.mjs`, `ask-via-tool.mjs`, their tests, `adhd-replies/SKILL.md` (the sentences in rules
3 and 5 that say "every time"), `plugins/khubaib/lib/log.mjs` (`sendback-capped`, if 5.8 has not yet).

Reused as W1-3 has it: `sendbackGate(hook, input, env, now)` returns `{ allowed, by }`; one marker per
check per session in `<stateDir>/sendback/`, keyed by the turn's `promptId`; the fallback to the
tool's `stop_hook_active` when the marker cannot be kept (a recovery path chosen on purpose, with its
comment); prune after 30 days; a capped decision is a `stand` with a notice and a `sendback-capped`
log line. Its first step stays: a live headless check that the `Stop` input keeps one `prompt_id`
across a send-back in the same turn.

**Changes from W1-3:** the marker's key also carries the thread and the piece of work where there is
one (the design: "with several threads in one run, the send-back cap's marker ... [is] keyed by thread
and by piece of work"); the key is the session id, which is already per thread, plus the work's id when
the hook can read it from the folder the workflow's marker names (O-R11, O-5-4-result). For Grok Build the cap uses the per-turn id task
4.1 found, or the tool's own limit of 5 if there is none (stated in the support table).

- [ ] **Steps 1 to 6** as W1-3's: the live check, then failing tests (a first call in a turn allowed,
      a second refused, a new turn allowed, two checks independent, no `promptId` falls back to
      `stopActive`, a read-only state folder falls back), implement, run both suites, PR.

## Task 5.10: the rest of the delivery mode's settings (reuses DM-4)

Base: 5.5 and 5.8.

**Files:** modify `plugins/khubaib/skills/pr-pipeline/SKILL.md`, `fe-quality-bar/SKILL.md`,
`adhd-replies/SKILL.md` (rule 5), `home/CLAUDE.md` (the three rows of the delivery mode's "Rule text
that changes"), `README.md`, `docs/SPEC.md`, `plugins/khubaib/.claude-plugin/plugin.json`,
`workflows/outerkit-flow/briefs.ts`, and create `workflows/outerkit-flow/pr-body.ts` with its test.

DM-4 is reused with `sprint` read as `yolo`. The settings and where each is carried in the workflow:

| Setting | Where it works |
|---|---|
| `decisions` (batch in `poc`, `yolo`) | The builder's `returns` schema gains `openQuestions`; the workflow asks them at slice end, one question after another, each its own entry with a short brief (O-5-8) |
| `uiEvidence` | The UI reviewer's and PR handler's briefs name the value. No images are published; the PR says "UI evidence: not produced" (O-5-6) |
| `docs`, `brief`, `findings`, `localChecks` | The role briefs name each value; `findings` is listed at slice end in `poc`, once at the end of the run in `yolo`, and filed as an issue only on his yes |
| `reviewAt` | Task 5.5 |
| The PR body's lines | `pr-body.ts`: `prBodyLine(mode, overrides)` gives `Delivery mode: <mode>` plus overrides, and `skippedLines(mode, skipped, crossReviewed)` gives `Skipped in <mode>:` with one bullet per item or `Skipped in <mode>: nothing`; in `standard` and `critical` the list appears only when it has an entry, such as "not cross-reviewed" (rulings 14 and 17: "not cross-reviewed (repo not allowed)"). The PR handler's brief requires them |

- The knob table is kept in one place (`docs/delivery-mode.md` and the skill's pointer); no skill file
  holds a copy (DM-4's check, kept).
- Edits to `home/CLAUDE.md` and to a skill's `description:` line state the byte count before and
  after (criterion A12 of the earlier plan).
- **Not built here:** step 2 of the delivery mode (the check before a PR opens, the evidence branch
  publisher, the batch rule in the ask hooks). The evidence publisher is its own later milestone
  (O-5-6), and the PR body says so.

- [ ] **Step 1: failing tests:** `pr-body.ts` for each mode and for the not-cross-reviewed case; DM-4's
      `tests/run.sh` checks (no skill holds the knob phrases, `pr-pipeline/SKILL.md` names each knob
      and contains `Skipped in`). **Steps 2 to 5.**

## Task 5.11: live acceptance, one run per mode

No PR. A throwaway repository with branch protection and the gate (milestone 3), the workflow
installed with his yes, `.outerkit/config.json` copied from the preset, `levels.json` filled. A small
feature of two chunks per mode. Dated note per run (each step's state, his approvals, the PRs, the
reviews, the checks, the merges). **Cost:** four runs; he may trim this list, and the note records
which runs were done.

- [ ] `critical`: the question asks the mode with the last used one selected; Align full, a detailed
      mock he approves, a design doc then a plan reviewed by the other vendor; one task per PR; the
      code and UI reviewers up to three rounds; each PR waits for his answer; three agents at once at
      most.
- [ ] `standard`: the same with a rough mock, a plan and two rounds.
- [ ] `yolo` with a deadline: a rough mock he approves; a short plan with a cut list; one PR per
      slice; no new tests, and the existing ones pass; agents merge each PR once CI is green, with no
      question to him; one review at the end of the run, its fixes in a last PR; docs and findings at
      the end; four at once;
      the deadline appears in the first line.
- [ ] `poc`: a short plan that is not reviewed; no mock unless he asks; no UI reviewer; code only,
      one round on each slice PR; four at once.
- [ ] A reviewer row lowered on disk before a run: the question appears, "keep" runs with the last
      approved row, "approve" runs with the new one.
- [ ] The mode file is JSON with the answer, in the plan PR; any later PR that touches it fails the
      gate with `mode-changed`; a hook on each provider finds the marker, which names the role, and
      reads the `mode` file from the folder it names.
- [ ] The designer thread may write under `.outerkit/design/` and nowhere else under `.outerkit/`;
      another role may not write there; no role may edit the marker. The gate refuses a record that
      reaches `plan` with no `mock` approval where the mode needs one (tasks 5.4a, 5.4b).
- [ ] The log has one `role-started` line, with role, level and vendor, before each agent step.
- [ ] A workflow agent with an open question returns it in its result, and the workflow asks him.
- [ ] The first line of a plain session states the mode and what is off; a workflow thread's first
      line does not ask for a mode.
- [ ] A reply broken twice in one turn is sent back once.
- [ ] The log has a line for each decision with no path or prompt text.

**Not verified at the base of this milestone:** four agents at once (three were tested on
2026-12-20), a model option for effort per provider, that a hook finds the marker file in a workflow thread of each provider, the
durability of the `store` across a restart (a restart kills the running command but the run
survives, tested 2026-12-20) (all in task 5.0); whether Grok Build has a per-turn id for the cap (milestone 4's note); that
the mode question's pre-selection of the last mode works in the app's question card.

**Open after the rewrite for milestone 5:** see the end of this file. Workflows by task type are
not built now and are decided after he has used the flow on real work (O-5-9).

---

# Ruled since the draft

The first draft had Open items and Calls. Each one below now has a ruling in
`docs/architecture/product-direction.md`, and the plan text above follows it.

**Milestone 6b:** O-6b-1 (hybrid; an agent may never disable a rule), O-6b-2 (publish to npm),
O-6b-3 (hooks stay until setup installs the linter everywhere), O-6b-4 (both rows), O-6b-5 (a CI
script for placement), O-6b-6/7 (the effect comment on the line or the line above; other files
fail), O-6b-8/9 (the `package.json` `lint` script, run by the gate's CI job), O-6b-10 (no baseline),
O-lint-shape and O-call-6b-1 (shared config plus a small plugin), O-call-6b-2, O-call-6b-3,
O-call-6b-4, O-call-6b-5 (six rule names), O-call-6b-6, O-call-6b-7 (the sixth rule), O-call-6b-8,
O-call-6b-9, O-call-6b-10, O-call-6b-11, O-call-6b-12.

**Milestone 3:** O-3-1 (stage record), O-3-3 (what a build may change), O-3-4 (`check:` commands),
O-3-7 (the git pre-commit script binds everyone), O-3-8 (reusable workflow at a pinned commit),
O-approval-identity (replaces the review route and the bot-account question), O-store-gate,
O-track, O-call-3-1, O-call-3-2, O-call-3-3, O-call-3-3b, O-call-3-4, O-call-3-5.

**Milestone 4:** O-4-1 (backup, one probe, restore), O-4-2 (`ask` only where proven, else deny),
O-4-3 (one consistent enforcement rule), O-call-4-1, O-call-4-2, O-call-4-3, O-call-4-4 (a hooks
file in each project), O-call-4-5.

**Milestone 5:** O-5-1 (one `modes.json`, copied, with a CI test), O-5-2 (Design stage moved here),
O-5-3 (`design.md`), O-5-4 and O-5-4-result (hooks read the `mode` file), O-5-5 (`poc` reviews each
slice PR), O-5-6 (UI evidence "not produced"), O-5-7, O-5-8, O-5-9, O-yolo-merge, O-yolo-decisions,
O-yolo-tests, O-yolo-ui, O-yolo-local, O-yolo-review, O-yolo-docs, O-yolo-findings, O-yolo-effort,
O-yolo-brief, O-workflow-ask, O-call-5-1 to O-call-5-11.

**Edited by a ruling:** O-3-2, O-3-5 (its route replaced by O-R1), O-8-3 (no learned rules),
O-6-3/4 (settings read from disk).

**Ruled after the rewrite (2026-12-20):** O-R1 (a PR outside a workflow gets its allowance from a
one-question workflow answered in the app), O-R2 (`yolo` slice PRs merge on green CI; the one review
runs at the end and its fixes go in a last PR), O-R3 (the gate reads the mode for `yolo`), O-R4 (the
store holds the last approved reviewer rows as a value; his app answer approves), O-R5 (edit hooks
block an agent's disable comment; CI requires a reason on every disable), O-R6 (an approved package
and version lifts the dependency-file protection, checked against the note's `Chosen:` line), O-R7
(`mode` files join the guard's protected list; its CI half is reworded by O-F2), O-R8
(mocks stay in `.outerkit/design/`, with an exception for the designer), O-R9 (the hook replacing the
ask rule is milestone 2's), O-R10 (`STATUS.md` is milestone 2's; refined by O-F1),
O-R11 (a marker file in the worktree), O-R12 (a task after milestone 7 removes the React hook
checks), O-R17 (setup proposes the database checks), O-R20 (the builder proposes names and small
numbers in its PR), O-R21 (the custom rule owns the hook ban in component files). O-R18 (files setup
writes go through a PR he merges) and O-R19 (dashboard switch writes) are cited by tasks 3.7 and 4.4.
O-R13 to O-R16 and O-R22 concern setup, layers, switches and the dashboard and change nothing in
this plan.

**Ruled after the final review (2026-12-20):** O-F1 (one status file per feature; each chunk PR
changes only its own row; `STATUS.md` is generated: tasks 3.1, 3.10), O-F2 (`mode` is written
before the plan PR merges; any later PR that changes it fails CI: tasks 3.1, 3.3, 5.3), O-F3 (a
project's caller of the reusable gate runs on `pull_request_target`, the check is pinned to GitHub
Actions, a live test PR that edits the caller must fail: tasks 3.4, 3.9, 3.10), O-F4 (lane A owns
`hooks.json`, `guard.mjs` and the wiring in `plugins/khubaib/lib/`; other lanes hand over scripts:
"Lanes, files and overlaps"), O-F5 (the marker file also names the role and is guarded: tasks 5.0,
5.4a, 5.5). O-F6 to O-F8 concern setup, layers and milestone 6 and change nothing in this plan.

# Open after the rewrite

Rulings O-R1 to O-R22, O-F1 to O-F8 and O-G1 to O-G9 settled the other points. One is deferred
by his own ruling:

1. **Task 3.7, the skipped-stage allowance.** O-3-6 defers it. The question comes later.

Ruled since: lane A takes each hand-off in one small wiring PR (O-G6); any lane may add a log value
(O-G7); `setup install` covers the project it is run in, one at a time, until milestone 7 (O-G8);
the database checks are a separate CI template setup proposes (O-G9).

# What this plan does not decide

- The items under "Open after the rewrite".
- The model names in `levels.json`, the packages and versions of the lint work: his.
- Branch protection on `main`, `~/.cursor/hooks.json`, T3 Code's workflows folder: his.
- Whether the milestones run in the lane order or he reorders them.

# Not verified

- Every workflow primitive named comes from stage 2's reading of T3 Code's guide (version 0.1.16);
  milestone 3 and 5 add uses of `store`, `ask` with reasons, `pullRequests` and a `step` that runs
  `gh`, each tested by the preflight task of its milestone, not before. Tested on 2026-12-20: a
  failed step pauses and resumes; an agent timeout comes back as data; three agents run at once; a
  PR wait and merge work; a CI-fix loop works; a desktop notification arrives; a restart kills the
  running command but the run survives; T3 Code follows a link in its workflows folder; workflow
  merges act as his account.
- That GitHub gives a `pull_request_target` workflow the base branch's file and script for a PR from
  a branch of the same repository: from general knowledge, tested in task 3.4's live step.
- That ESLint's flat config and `RuleTester` under `node:test` behave as assumed: task 6b.0.
- Everything about Grok Build's hooks beyond the 2026-12-18 and 2026-12-20 notes: task 4.1.
- Sizes and durations are not estimated, and no token cost is stated.
- The writer ran no `t3` command, started no thread or server, touched no settings folder, and wrote
  only this file.

-- end of plan --
