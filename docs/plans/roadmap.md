# Outerkit roadmap: every milestone, what it delivers, and how it is accepted

**Status:** proposed, 2026-12-19, for Khubaib's review before he approves the plan for stages 1
and 2. Built from the accepted design (`docs/architecture/guided-flow-design.md`, section 10) and
his rulings in `docs/architecture/product-direction.md`. Nothing here is built.

**How to read it.** Each milestone says what he can do when it is done, and the acceptance
criteria that decide it is done. Each criterion is something a person or a script can check.
Only stages 1 and 2 have a written plan (`docs/plans/2026-12-19-stages-1-2-plan.md`); every
later stage gets its own plan, for his approval, before it is built. A line marked **Call** is
the writer's choice and is his to correct.

**Always true, in every milestone.** One task per pull request. Each PR is reviewed by another
provider where one is available, else marked "not cross-reviewed". He merges; nothing merges
without his word. Both test suites pass at every merge, with no existing expected value changed
unless he approved the change. No secrets, personal data or local paths in the repository.

---

## At a glance

| # | Milestone | What he gets at the end | Depends on |
|---|---|---|---|
| 1 | Foundations | Nothing new to use; outerkit can now see and record what its hooks do, under T3 Code too | — |
| 2 | First usable flow | He runs a real feature from idea to merged PRs through one T3 Code workflow, approving each step in the app | 1 |
| 3 | The gate | Nothing reaches `main` that skipped a step or lacks his approval | 2, branch protection on |
| 4 | Grok Build guardrails | The same guardrails hold when an agent runs on Grok Build in T3 Code | 1 |
| 5 | Modes and the roles table | He picks a mode per piece of work and sets which model does each role | 2 |
| 6 | Layers | His own rules and skills plug in from his folder; each project carries its own; held rules can't be switched off | 5 |
| 6b | Lint plugin | His code rules, the `useEffect` rule among them, run as lint rules in editor, commit hook and CI | 6 |
| 7 | Project setup | `outerkit` in a new or existing repo interviews him, shows its understanding with sources, and sets the project up on his yes | 6, 6b |
| 8 | Widen | Mocks before code, dependency choices from options, learned shortcuts, the full QA report | 7 |
| 9 | Visibility and learning | A dashboard of the project's state, evals that prove enforcement, lessons that stop repeat mistakes | 8 |

Beside the main line: the router's measured test set, two sizes of brief, `setup doctor --live`,
a versioned release. Later, when he uses them: Codex and OpenCode in T3 Code, a Linear mirror, a
Notion copy of lessons.

## Proposed for his review: lanes, so it is usable sooner and built in parallel

His instruction of 2026-12-19 (F5): usable as soon as possible, more ability with each milestone,
and milestones built in parallel where they can be. His ruling L3: the lint plugin comes right
after stage 2, and any guardrail that can be enforced deterministically goes to a linter or CI.
**This lane plan is the writer's proposal and needs his approval;** it changes no milestone's
content, only when each starts.

What each milestone needs, from the design and the stage 1-2 review:

| Milestone | Needs before it can start |
|---|---|
| 1 Foundations | nothing |
| 2 First usable flow | nothing: its code (the workflow and its helpers) uses nothing from stage 1 |
| 6b Lint plugin | stage 2 done (his ruling L3) |
| 3 Gate | stage 2 (the stage record and approvals it checks); branch protection on |
| 4 Grok Build guardrails | stage 1 (the host edge) |
| 5 Modes and roles | stage 2 (the flow it configures) |
| 6 Layers | stage 1 (state folder, host edge); stage 5 (the project config format) |
| 7 Setup | stages 5, 6 and 6b (it writes the roles table, the layers and the lint config) |
| 8 Widen | stage 7, and stage 3 for approved installs |
| 9 Visibility | stages 3, 5 and 6 for the dashboard; evals can start after stage 3 |

```
Lane A (hooks)   1 Foundations ---> 4 Grok Build guardrails ---------> 6 Layers --+
Lane B (flow)    2 First flow ---> 3 Gate ---> 5 Modes and roles ------^          +--> 7 Setup --> 8 Widen --> 9 Visibility
Lane C (lint)                 \--> 6b Lint plugin --------------------------------+
```

- **First real use** moves from "after stage 1 and 2" to "when stage 2 is done", because stage 1
  and stage 2 run at the same time in lanes A and B.
- **Each lane's next milestone adds ability he can use:** lint feedback in his editor and CI
  (6b), the gate on `main` (3), Grok Build guarded (4), modes and model choice (5), his own
  layers (6), setup in any repository (7).
- **At most three lanes at once**, one builder each, so his review of PRs stays manageable. Two
  lanes never edit the same files: lane A works in `plugins/khubaib/` and `agent-guard/`, lane B
  in `workflows/` and CI, lane C in a new lint plugin folder.
- **Open:** whether running stage 1 and stage 2 at the same time is acceptable to him; his ruling
  V3 ordered stage 1 before stage 2.

---

## 1. Foundations

**He gets:** no new feature. Outerkit's hooks now speak to any provider through one host edge,
keep state in one folder, and log each decision, so every later stage can be built and proven.

**Accepted when:**
- [ ] A state folder exists at the rule he ruled (`$OUTERKIT_STATE_DIR`, else
      `$XDG_STATE_HOME/outerkit`, else `~/.local/state/outerkit`), and `setup uninstall` removes
      it only when it holds outerkit's marker.
- [ ] All six hook scripts read their input and write their reply through the host edge. Every
      test that existed before passes with no expected value changed. Each hook is no more than
      5 ms slower.
- [ ] Each hook decision writes one line to the log, with ids and rule names and never prompt
      text or paths. `setup doctor` shows when each hook last fired.
- [ ] In a T3 Code thread started by command, a dated note shows a log line, or "never", for
      every hook, and whether a hook sees T3 Code's variables.
- [ ] ADR 0004 (the host edge) is written, status proposed.

## 2. The first usable flow (unenforced)

**He gets:** he starts one T3 Code workflow for a feature. It aligns with him, writes a plan with
diagrams, breaks it into chunks, builds up to three chunks at once in separate worktrees, opens
a PR per chunk, has another provider review each, waits for CI and fixes failures, and asks him
"merge, changes needed, or stop" for each green PR. Mode is fixed to `standard`; models are set
in one file by hand.

**Accepted when:**
- [ ] Task 2.0's checks pass on his T3 Code: a PR opened, checks awaited, a failed step resumed,
      three agents at once, a merge, a timeout, a question that times out or is withdrawn, a
      consent question kept per repository.
- [ ] One live run on a real piece of work he chooses, from Align to merged PRs, with every
      approval given by him in the app. A dated note records each step, approval, PR, review and
      merge.
- [ ] A merge happens only when every approval in the run is recorded as given in the app; an
      answer given by command stops the chunk.
- [ ] A repository is asked once before code goes to another vendor; on no, the review falls back
      to the builder's vendor and the PR says "not cross-reviewed".
- [ ] The helper tests run and pass in CI.
- [ ] He says the flow is usable, and what he wants changed before stage 3.

## 3. The gate

**He gets:** the rules hold even if an agent goes around the workflow. A PR that skipped a step,
touched files its stage may not touch, or lacks his approval cannot be merged.

**Accepted when:**
- [ ] Branch protection on `main` requires the gate's check and an approving review.
- [ ] His "merge" answer in the app becomes an approving review on the PR, under an account an
      agent cannot use; if that cannot be done, he approves on GitHub himself and the docs say so.
- [ ] The check fails a PR that changes files outside its stage's allowed paths, and one with no
      stage record and no allowance from him.
- [ ] CI re-runs each chunk's acceptance checks instead of reading results an agent wrote.
- [ ] The check's own definition is read from `main`, so a PR cannot weaken the check that
      judges it.
- [ ] A PR made outside a workflow passes only with his allowance, given in the app and logged.

## 4. Grok Build guardrails

**He gets:** when T3 Code runs Grok Build, outerkit's guardrails block and warn the same way they
do in Claude Code, or the support table says exactly where they are weaker.

**Accepted when:**
- [ ] A `cursor` entry in the host edge, with a contract test from recorded real inputs (no
      email or other personal data kept in fixtures).
- [ ] Each guardrail that exists for Claude Code either works under Grok Build or its row names
      why not.
- [ ] Tested live under T3 Code: a hook blocks a shell command and a file write; a user-level hook
      file works; whether "ask" works.
- [ ] Every entry whose fault must block sets `failClosed`.

## 5. Modes and the roles table

**He gets:** at the start of each piece of work he is asked the mode (`critical`, `standard`,
`yolo`, `poc`), with his last one pre-selected. Each mode runs the stages and depth he ruled. He
sets which level and provider does each of the seven roles, per mode, per project.

**Accepted when:**
- [ ] Four modes, each running the stage table he ruled (P2); `yolo` with an optional deadline
      and cut list.
- [ ] Seven roles on three levels, each with provider and vendor; the starting table as he
      corrected it; agents at once 3, 3, 4, 4.
- [ ] The mode is asked once per piece of work and recorded where only the workflow can write it.
- [ ] A change that weakens a reviewer takes effect only after his approval in the app.
- [ ] The session's first line states the mode and anything switched off.
- [ ] The send-back cap holds once per check per turn.
- [ ] The rest of the delivery mode's settings (decisions, UI evidence, docs, brief, findings,
      local checks, review timing, the PR body's "Skipped in" lines) work as he ruled.

## 6. Layers

**He gets:** he drops a skill, rule or guardrail into `~/.config/outerkit/personal/`, runs
`setup`, and it works in every provider. Each repository carries its own `.outerkit/`. The
nearest layer wins, except the held rules, which nothing can switch off.

**Accepted when:**
- [ ] Baseline, personal and project layers load; project beats personal beats baseline.
- [ ] A switch in `guardrails.json` or `skills.json` turns a guardrail or skill on or off; one
      naming a held rule is refused and reported.
- [ ] Project switches take effect only from `main`, after merge.
- [ ] Every guardrail switched off is named in the session's first line with its layer.
- [ ] The guard refuses agent writes it can see to the layers, the stage record and the mode.
- [ ] `setup show` prints what is in force and where each line came from.
- [ ] His current personal parts have moved to his personal folder; nothing of his rules changed
      meaning.

## 6b. Lint plugin

**He gets:** his code rules run as lint rules everywhere the project's linter runs, for anyone,
with or without outerkit.

**Accepted when:**
- [ ] An outerkit lint plugin holds his React structure rules and the two `useEffect` rules (none
      in components; in a `use-*.ts` hook only with a reason; known bad shapes flagged anywhere).
- [ ] The commit hook and CI run the project's lint command; a failure blocks.
- [ ] A disable comment without a reason fails the lint.
- [ ] Each rule has tests with passing and failing examples.
- [ ] Which current backend and Postgres checks move into a linter is decided and done.

**Call:** it can move earlier, since it does not need the flow.

## 7. Project setup

**He gets:** in a new repository, outerkit interviews him on twelve topics until each has an
answer or his own "not decided yet". In an existing one, it reads the repository, shows what it
understood with the file behind each point, and asks about every gap. On his yes it writes the
profile and proposes the skills, guardrails, linter and workflow settings for the project.

**Accepted when:**
- [ ] The interview covers all twelve topics and ends with each confirmed or marked by him.
- [ ] For an existing repository, every statement shown has a file and line, or says "not found,
      asking you"; the git history and application logs are read, logs never quoted.
- [ ] The profile is written to `.outerkit/profile.json` only after his confirmation.
- [ ] One list of proposed skills, plugins, MCP servers, guardrails and lint rules, each with a
      reason citing the profile; written on his yes. Skills install through `skill-add`; he
      installs plugins and MCP servers himself.
- [ ] `setup` installs the workflow into T3 Code with his yes.

## 8. Widen

**He gets:** the rest of the flow he described: mocks before code at two levels, dependencies
chosen from two or three options, shortcuts the flow learns from his repeated allowances, and a
QA report that counts criteria with proof.

**Accepted when:**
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

## 9. Visibility and learning

**He gets:** a dashboard of the project's state that also lets him set models per role; evals
that prove the rules are enforced; lessons that stop a mistake happening twice.

**Accepted when:**
- [ ] `setup dashboard` shows the profile, tools, work in progress by stage and chunk, modes and
      roles with their models, guardrails by layer, learned rules, lessons, when each guardrail
      last fired, the last eval run, and which stage exits are real checks.
- [ ] It saves roles-table changes at once; switching a guardrail off or weakening a reviewer
      needs his approval; held rules cannot be switched; every write is logged and announced.
- [ ] `setup eval` runs the scenario set through T3 Code and reports pass or fail per scenario and
      provider, from the log, with no model judging.
- [ ] A mistake found in review, QA or repeated allowances yields a proposed lesson; his yes
      writes it to the right layer, where every agent reads it.

---

## Beside the main line

| Item | He gets | Accepted when |
|---|---|---|
| Router test set | The skill router's accuracy measured on 120 labelled prompts | Rates reported; any change to the router keeps or beats them |
| Two sizes of brief | Short briefs for small questions | Three sections, with checks that send a code decision back to the full brief |
| `setup doctor --live` | One command proves each provider's guardrails fire under T3 Code | A support row reads "verified" only from it |
| Versioned release | A version number and a release only he approves | `plugin.json` has a version; the release workflow needs his approval |

## Not on this roadmap yet

- Codex and OpenCode in T3 Code: when he uses them there.
- A Linear mirror of chunks; a Notion copy of lessons.
- What he said he will come back to: the PR template, and more on models, flow and providers.
