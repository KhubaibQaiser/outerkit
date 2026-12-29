# Delivery mode: design

Status: approved by Khubaib on 2026-12-17 as the design to plan from ("Approve (Recommended)").
Written the same day from a design interview with him. Not built. It replaces the QA level spec of PR #41 (`docs/qa-levels.md` on
`feature/qa-level`), which covered review and UI evidence only.

Lines marked **Ruling** quote Khubaib. Lines marked **Call** are the writer's choices and are his
to correct.

## Intent

One setting trades delivery speed against depth for a whole piece of work. The owner sets it. An
agent never picks it.

Why: today every task pays the full price of the careful process. That suits a critical feature
and slows the work where speed matters more. In his words (2026-12-17):

> QA levels sound very specific to testing only. one of the problem that i want to solve is the
> time it takes to develop and ship a feature. for critical features its okay to take time and do
> more reasoning and in depth QA and evidences (e.g. pictures at different viewports, themes,
> motion tracking etc.) but this comes at the cost of slow shipping speed. but for a task like POC
> or a testing a new feature that needs faster development so that it can be tested quickly that
> may not need that level of reasoning and QA. similarly for something like a hackathon (or lets
> say i get an assessment to submit for a job interview within a specified time frame e.g. 24/48H
> that needs much faster development, if i keep using high reasoning and QA then it will become
> difficult to ship in time. so for features that are time sensitive i need a way to fine tune the
> shipment speed but with minimal compromise (only where can) on the quality and evidences

## Goals, non-goals, anti-goals

**Goals**

- Four named modes for his four situations, set with one command.
- Fine tuning of a single job through per-knob overrides.
- Fewer interruptions in the fast modes, with every decision still his.
- A record of what a fast mode skipped, so it can be done later.

**Non-goals**

- An agent that classifies the work and picks a mode.
- Work-type profiles (bugfix, refactor and the like) or a list of lifecycle stages.
- A mode stored in the project, or one mode per domain.
- A hardening command that works through the skipped lists. The lists are in scope. The command
  is future work.
- Codex and Cursor support in the first build. The design must not block it (see Constraints).

**Anti-goals.** The design has failed, even if it runs, when any of these is true:

- A fast mode lets an agent make a decision that is his to make.
- A fast mode weakens the safety guard, the secrets rules or the handling of security findings.
- A PR hides what was skipped.
- Setting the mode costs more of his attention than it saves.

## Rulings

| # | Ruling | His words | Date |
|---|---|---|---|
| 1 | In the fast modes the agent keeps working on what does not depend on an answer, and asks all open questions in one dialog at the end of each slice | "Batch at slice end" | 2026-12-17 |
| 2 | A mode holds for the session. It is not stored in the project. It is asked at session start. Rulings 2 and 3 of 2026-12-13 stand | "Per session" | 2026-12-17 |
| 3 | Four presets plus per-knob overrides: `critical`, `standard`, `poc`, `sprint` | "A but use poc instead of trial for naming" | 2026-12-17 |
| 4 | The knob table below holds as starting values | "Approve as start (Recommended)" | 2026-12-17 |
| 5 | In a batch mode, a decision that blocks the rest of the slice is asked at once, alone | "Ask that one now (Recommended)" | 2026-12-17 |
| 6 | A mode sets the model tier and effort of subagents and advises on the main session, with his approval where possible | "Option A, but with human approval (if possible)." | 2026-12-17 |
| 7 | In `sprint`, scope is cut first, from a cut list he approved with the plan | "Cut scope first (Recommended)" | 2026-12-17 |
| 8 | Built in two steps: the mode first, the checks second | "A: two steps (Recommended)" | 2026-12-17 |
| 9 | This doc is a new docs PR from `main` | "New docs PR from main (Recommended)" | 2026-12-17 |
| 10 | The command is `/khubaib:mode`. Docs and PR bodies say "Delivery mode" | "/khubaib:mode (Recommended)" | 2026-12-17 |
| 11 | Set by command, never inferred from the wording of a prompt | QA level spec, ruling 1 | 2026-12-13 |
| 12 | Step 1 starts from new PRs off `main`. PR #41 is closed with a link once the first PR merges | "New PRs from main (Recommended)" | 2026-12-17 |
| 13 | Every review is done by a different provider than the one that did the work. It replaces the same-provider review | "Replace it. Fallback to same provider if other provider not available for any reason" | 2026-12-17 |
| 14 | When the other provider can't run, a fresh same-provider reviewer runs and the PR is marked "not cross-reviewed" in its skipped list | "Fall back and mark (Recommended)" | 2026-12-17 |
| 15 | The phases reviewed per mode are those in "Review by another provider" | "The proposed table (Recommended)" | 2026-12-17 |
| 16 | The review is run by outerkit's own runner, after a spike | "Own runner, spike first (Recommended)" | 2026-12-17 |
| 17 | Code is sent to the other provider only from a repo he has allowed, asked once per repo | "Opt-in per repo (Recommended)" | 2026-12-17 |

## The four modes

| Mode | For |
|---|---|
| `critical` | A feature where a defect is costly. Slow is acceptable |
| `standard` | Ordinary work. Today's process |
| `poc` | A proof of concept, or a feature built to be tried quickly |
| `sprint` | Work against a deadline that others will judge: a hackathon, a timed assessment |

## The knobs

**Ruling 4.** Bold cells differ from `standard`.

| Knob | Flag | critical | standard | poc | sprint |
|---|---|---|---|---|---|
| Decisions | `--decisions` | Ask each | Ask each | **Batch at slice end** | **Batch at slice end** |
| Plan | `--plan` | **Design doc, then plan** | Plan | **Short plan** | **Plan against the time left, with a cut list** |
| Mockup | `--mockup` | Approved before code | Approved before code | **None. Build, then show** | **Build, then show at slice end** |
| PR size | `--pr-size` | One task per PR | One task per PR | **One PR per slice** | **One PR per slice** |
| Tests | `--tests` | **Test first, edge cases included** | Test first | **Only logic that can break** | **Core flows, and what a reviewer will run** |
| Code review rounds | `--reviews` | **Up to 3, stops early when clean** | 2 | **1** | **1** |
| Review timing | `--review-at` | Each PR | Each PR | **Once, at the end of the work** | Each PR |
| UI evidence | `--ui-evidence` | **Every state, viewport and theme, motion strips** | Main state, each viewport, both themes | **None, and the PR says so** | **Main state per screen. One pass for viewports and themes at the end** |
| Docs | `--docs` | **Per PR, with ADRs** | Per PR | **At the end** | **README kept current, the rest at the end** |
| Question brief | `--brief` | **Full** | Two sizes | **Short** | **Short** |
| Findings outside the task | `--findings` | Ask before each | Ask before each | **Listed at slice end** | **Listed at slice end** |
| Local checks before push | `--local-checks` | Full workspace | Full workspace | **Touched packages** | **Touched packages** |

**Call.** The flag names, and the value names each flag accepts, are the builder's to fix. The
table above is the contract for what each value means.

**Call.** The approved "Code review" row is written here as two knobs, a count and a timing, so
that `--reviews 2` has one meaning. The values are the approved ones. Who reviews is in "Models
and effort".

**Call.** "Two sizes" of brief is its own ruling of 2026-12-16 (a short brief for fact and
preference questions, a full one for problems and code decisions). Until that ships, `standard`
uses the full brief.

**Call.** The UI evidence values for `critical` and `standard` are those of the QA level spec's
`strict` and `standard` (rulings 7 and 9 of 2026-12-13: supported viewports from the project, or
390, 768 and 1440 px wide when it states none, and images on a separate evidence branch).

### Held in every mode

No knob and no override changes these.

- The safety guard, and the secrets rules.
- Security findings go to Khubaib privately, never into a public issue.
- The quality guards on edit and on commit, the no-workarounds guard (O-6-9, O-S2-41) and the
  web security guard (Khubaib, 2026-12-25) included.
- Existing tests pass and CI is green before merge.
- Merge needs his word, in every mode except `yolo` (O-yolo-merge).
- No claim without a check. What was not checked is stated.
- Review findings are shared with him, including the ones not fixed.
- A workflow agent returns its questions as data (O-S2-83).

### A mode defers, it does not drop

Every PR body states the mode, in every mode. Below that line it lists what was skipped:

```
Delivery mode: sprint (reviews 2)
Skipped in sprint:
- UI evidence for tablet and dark theme (planned for the end pass)
- Tests for the import edge cases
- ADR for the cache choice
```

A PR that skipped nothing says "Skipped in sprint: nothing". In `standard` and `critical` the list
appears only when it has an entry, such as "not cross-reviewed" (see "Review by another
provider").

## Setting a mode

```
/khubaib:mode                         print the mode in force, every knob, and where each value comes from
/khubaib:mode sprint --deadline 48h   set a preset
/khubaib:mode sprint --reviews 2      set a preset with one knob changed
```

- **Ruling 2.** The mode is kept per session, outside the project. Nothing under the project is
  read or written.
- **Ruling 2.** Until a mode is set in a session, the agent asks which one before starting work.
- **Call.** That question would need a five-section brief every time. The plugin ships one fixed
  brief for it, and the brief guard accepts it, so the question costs one click.
- **Call.** The store remembers the last mode used in each repo, on this machine and outside the
  project. The repo is keyed by its common git folder, which all its worktrees share. The
  session-start question lists that mode first.
- **Call.** A `sprint` deadline that is still running is offered in that first option, with the
  time left, so he does not type it again. It is never reused without the question. A deadline
  that has passed is not carried, and the question says that it passed.
- **Call.** A subagent uses its parent's mode.
- **Call.** A session that another session starts is a session of its own. The starting session
  writes the mode into the brief, and the new session sets it with the command. A brief that
  names no mode leaves the new session to ask. This is rule text only. No code carries it.
- **Call.** Changing the mode takes effect at once for work not yet started. There is no pending
  state. A PR body states the mode in force when the PR is opened, and names a change made while
  that slice was in progress.
- **Call.** A run with nobody to ask uses `standard` and says so in the PR body. This is the QA
  level spec's rule, kept. A T3 Code thread is not such a run: its entrypoint is `t3-code` (the
  owner's check, 2026-12-17), so it is asked like any session.
- An unknown mode, knob or value fails and changes nothing. A store that does not parse is an
  error, never a fallback.

## Decisions in a batch mode

**Rulings 1 and 5.**

- A slice is one PR-sized piece of work. **Call.**
- In `poc` and `sprint` the agent collects open questions while it works on what does not depend
  on them. At the end of the slice it asks them in one dialog, each as its own entry with its
  short brief. The question tool takes four entries a call, so more than four means calls in a row.
- A decision that blocks everything left in the slice is asked at once, that one alone.
- Asked at the moment they come up, in every mode: anything that can't be undone or that leaves
  the machine (merge, deploy, delete, send), a change of scope, anything about security or
  secrets, and usage limits. **Call.**
- The agent never builds on its own answer to an open question.
- Findings outside the task follow the same batch: listed at slice end, each still filed only on
  his yes.

This changes the working agreement in `home/CLAUDE.md`. See "Rule text that changes".

## Models and effort

**Ruling 6.** Tiers are named `default` and `strong`, and each tool maps them to its own models.
In Claude Code today `default` is Sonnet and `strong` is Opus.

**Call.** The starting table:

| Role | critical | standard | poc | sprint |
|---|---|---|---|---|
| Builder subagents | default | default | default | default |
| Code reviewer | **strong** | default | default | default |
| UI reviewer | strong | strong | **none** | strong, at the end pass |
| Subagent effort | **high** | medium | **low** | medium |
| Advice for the main session | **Strongest model, high effort** | His usual | **A faster model or lower effort** | His usual. Raise it for the plan |

**Call.** The first four rows are knobs too (`--builder`, `--code-reviewer`, `--ui-reviewer`,
`--effort`). An override is typed by him, so it is his approval. A reviewer runs at the mode's
subagent effort.

**Call.** The tiers are mapped to model names in one small data file in the plugin, one entry per
provider. That file is the only place a vendor's model name appears. Its first values come with
the PR that adds it, for his approval there.

Approval, as the writer reads ruling 6:

- Setting a mode shows this table for that mode. Choosing the mode approves it for the session.
- Anything above the table, such as a stronger model for one hard task, is asked first. The
  working agreement already says so.
- The mode never changes the main session's model or effort. It names the setting that fits, and
  he picks it.

## Review by another provider

The owner's requirement (2026-12-17):

> the reviewer must be from different provider, for any phase (planning, plan, implementation,
> code etc.) if lets say a work has been done by lets say anthropic agents then review should be
> done by openai agents, and vice versa.

One provider's agents do the work end to end: planning, splitting tasks, writing the plan,
starting subagents and the fix loop. The review of each phase comes from the other provider.
The writer's reading of why, which he has not stated: a reviewer from the same model family
shares the builder's blind spots.

**Ruling 15.** What is reviewed, per mode. Every review in this table is by the other provider.

| Phase | critical | standard | poc | sprint |
|---|---|---|---|---|
| Design doc | Reviewed | Not written | Not written | Not written |
| Plan | Reviewed | Reviewed | Not reviewed | Reviewed, with its cut list |
| Code | Each PR, up to 3 rounds | Each PR, 2 rounds | Once at the end | Each PR, 1 round |

**Calls.**

- A round is one review pass. The builder then fixes, and the next round re-checks the fixes.
  Rounds stop early when a pass is clean.
- `--reviews` sets the rounds for every reviewed artifact: the design doc, the plan and the code.
  `--review-at` applies to code only. An override changes the table.
- A design doc or a plan carries its own review line, because no PR exists yet when it is
  reviewed: `Reviewed by: <provider>, <date>`, with "not cross-reviewed" added on a fallback. PR
  bodies mark only their own code review.

**Ruling 17.** Consent. A review by another provider sends a repo's change and spec to a second
vendor. It runs only in a repo he has allowed. The first time a review is due in a repo, the agent
asks once. The answer is kept per repo on this machine, outside the project. A repo that is not
allowed gets the same-provider reviewer, and its PRs say "not cross-reviewed (repo not allowed)".

**Rulings 13 and 14.** The fallback. When the other provider can't run for any reason (its usage
limit is used up, it is not installed or signed in, it is offline, the run fails), a fresh
same-provider reviewer runs. The PR's skipped list then says "not cross-reviewed", in every mode,
`standard` and `critical` included. Changed on 2026-12-23 for the workflow: when the cause is a usage
or rate limit, he is asked first (O-S2-8 in `docs/architecture/product-direction.md`).

**Calls.**

- Providers in scope: Anthropic and OpenAI. Cursor and Grok Build come later, because there the
  model behind a session can be from any provider.
- The builder's provider fixes the findings. The other provider re-checks, up to the mode's
  number of rounds. All findings reach Khubaib, including the ones not fixed.
- The reviewer only reads. It changes no file.
- The reviewer gets the change and the spec, not the builder's conclusions. This is the existing
  rule of `khubaib:pr-pipeline`, section 5.
- Findings come back with a severity, a place (`file:line`), the evidence and a confidence. The
  exact format is fixed in the runner's PR.
- The first build covers one direction: Claude Code builds and Codex reviews. The other direction
  needs outerkit inside Codex, which is a non-goal of the first build. The runner keeps one
  function for "start the other provider", so that `claude -p` can be added then. Until then
  "and vice versa" is not met.
- The usage rule of the working agreement (ask at 80%) can't be applied to the other provider,
  because its usage can't be read from here. A run that fails on a limit takes the fallback.
- The tier mapping per provider is shown when a mode is set, which is his approval under
  ruling 6.
- `setup doctor` gets a row that says whether the other provider's reviewer can run here.
- The UI reviewer follows the same rule as the code reviewer, if a headless run of the other
  provider can read image files. If it can't, UI review stays with the same provider and is
  marked as a fallback.

**Ruling 16.** How it is run.

- A spike comes first and is thrown away. OpenAI's Codex plugin for Claude Code
  (`openai/codex-plugin-cc`) is run by hand on two or three real PRs that a Claude reviewer
  already passed. The count of what the Codex review finds that the Claude review missed is
  reported to him. He installs the Codex CLI and signs in. Nothing from the spike is kept as code.
- Then outerkit's own runner: one script that starts the other provider headless and read-only
  (`codex exec` or `claude -p`) with outerkit's reviewer brief, and returns findings in outerkit's
  format. The same script serves both directions and both tools.
- If the spike shows no gain worth the usage, he decides again before the runner is built.

Not verified: that Codex runs headless on a ChatGPT plan sign-in, that a headless Codex run can
be held to read-only, and that it can read image files. All three are checked in the spike.

Everything about this section ships together, with the runner: the rule text, the doctor row, the
"not cross-reviewed" mark and its check. Step 1 contains none of it.

## Deadlines

**Ruling 7.**

- `--deadline` takes a length (`48h`) or an end time. The store keeps the end time.
- **Call.** The cut list lives in the plan file, not in the store, so a summarised session can
  read it again. The store keeps the plan file's path, and the mode line shows it.
- The plan in `sprint` is made against the time left and carries a cut list: the parts that go
  first, in order. He approves the plan and the list together.
- When the time left no longer fits what remains, the agent cuts from the list in order, writes
  each cut into the README as future work, and reports the cuts at the next batch.
- Quality knobs are not turned down to save time. He can turn one down himself with an override.
- When the cut list is used up and the time still does not fit, the agent stops and asks. **Call.**
- The mode line on each prompt shows the time left. **Call.**

## How it reaches the agent

- A hook on every prompt and every subagent start adds one line: the mode, its overrides, and for
  `sprint` the time left. With no mode set, the line tells the agent to ask first.
- The line names the knob values as the owner's instruction. Installed method skills (for example
  ones that demand a design doc or a failing test before any code) come second to it. **Call.**
- `khubaib:pr-pipeline`, `khubaib:fe-quality-bar` and `khubaib:adhd-replies` point to one knob
  table. They do not each carry a copy.
- Cost: one more short line per prompt, next to the skill router's. **Call**, not measured.

## Constraints

- Node built-ins only. No new dependencies.
- Reuse PR #41's resolver, its tests and its command (`qa-level.mjs` at `c033cf7`: the knob
  table, presets, validation and overrides). Its project-file store goes. **Ruling 12.** They
  come over in the first PR of step 1, from `main`.
- Fail fast: a store or a flag that can't be read is an error with a message, never a silent
  default.
- No vendor model names in the knob or tier tables.
- The store and the mode line sit behind one function each, so that Codex and Cursor can be added
  without touching the knob logic. Codex has the same two hook events. Cursor can't add context
  at prompt time, so there the mode would be told once at session start.
- The session id that reaches a command, a hook and a subagent's hook must be the same one. The
  2026-12-13 plan marks this as needing a live check. **Call.** That check is the first task of
  the plan. If it fails, the work stops and Khubaib decides. No fallback is designed in advance.

## Approaches considered

| | A. Two steps | B. Text only | C. All at once |
|---|---|---|---|
| What | Step 1: the mode. Step 2: the checks | A skill with the knob table and a command. No store, no hooks, no checks | Everything in one branch before anything ships |
| He feels it | After step 1 | After one PR | After every PR is done |
| Risk | Between the steps the mode is followed, not checked | The mode is lost when a long session is summarised. Subagents never hear it. Nothing checks it | The longest wait and the largest review |

**Ruling 8: A.** Step 1 changes how every task runs, which is the speed he asked for. Step 2 adds
the proof.

**Step 1, the mode**

1. The resolver: four presets, the knobs of both tables, overrides, the deadline. Tests first.
2. `/khubaib:mode` and the per-session store, with the last mode per repo.
3. The hook: the mode line on every prompt and subagent start, the session-start question and its
   fixed brief.
4. The skills and docs read the mode: the knob table in one place, the batch rule, the PR body
   lines, the README, the rule text below.

**Step 2, the checks**

5. A check before a PR opens: the body has the mode line, the skipped list, and the UI evidence
   the mode requires.
6. The evidence branch publisher of the 2026-12-13 plan.
7. The batch rule in the ask hooks, as far as a script can see it.
8. Review by another provider, after its spike: the runner, the rule text, the doctor row, and
   the mark with its check. Until it ships, the same-provider reviewer runs as today and no PR is
   marked for it.
9. A live check in a real session, and the results in the PR body.

The spike of ruling 16 depends on nothing here and can run at any time.

## Rule text that changes

These are changes to standing rules. Each goes in with the step that needs it, quoted in its PR.

| Where | Today | With delivery modes |
|---|---|---|
| `home/CLAUDE.md`, "Who decides" | Anything that needs his input is asked through the question tool | Unchanged in what is asked. In a batch mode the asking waits for the end of the slice, except for the cases listed under "Decisions in a batch mode" |
| `home/CLAUDE.md`, "Cost" | Subagents default to Sonnet, a stronger model on his choice | The mode's tier table is his choice for the session. Anything above it is still asked |
| `home/CLAUDE.md`, "Findings outside the current work" | Ask before each one | In a batch mode they are listed at slice end. Each is still filed only on his yes |
| `khubaib:pr-pipeline`, sections 2 to 5 | One task per PR, mockup first, test first, README per PR, a fresh review per PR | Each step follows its knob |
| `khubaib:pr-pipeline`, section 5 (with step 2, item 8) | A fresh reviewer of the same provider | The reviewer is from the other provider, with the fallback of rulings 13 and 14 |
| `khubaib:adhd-replies`, rule 5 | A full brief before every question | The brief follows its knob, and the session-start question uses the fixed brief |

## Left to the builder

- Flag and value names, and the store's file format.
- How the mode line is worded, within one line.
- How much of the batch rule a hook can check. What it can't see goes in the skill's "Limits".
- The implementation plan: tasks, files, tests, and the live checks. **Call.** Step 1 is planned
  in tasks. Step 2 stays an outline until step 1 is in use, because use may change it. Each
  numbered item above is at least one PR.
- How the runner holds a headless reviewer to read-only in each tool, and how it tells "can't
  run" from "ran and found nothing".

## Known limits

- No timings exist for where delivery time goes today. The knob values are starting values
  (ruling 4). The decision log proposed in the architecture assessment should record a time per
  step, so the values can be tuned from evidence.
- Between step 1 and step 2 nothing checks that a mode was followed.
- Nothing in code carries a mode from a session to one it starts. That is rule text.
- The mode holds per session (ruling 2), so a job that runs over many sessions depends on the
  session-start question each time.
- Whether Codex and Cursor can carry the mode the same way is untested.
- No measurement shows that a reviewer from another provider finds more than a fresh one from the
  same provider. The spike is the first evidence.
- Each cross-provider review spends the other provider's usage. When one provider's limit is used
  up and work moves to the other, the required reviewer is the one that ran out, so the fallback
  will be the common case then.
