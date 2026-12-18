# Outerkit implementation plan: foundations, every tool under T3 Code, delivery mode, and the road after

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` to
> run this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Read Part 2 before
> any task: it says who does what, in which order, and when to stop.

**On hold since 2026-12-19.** He ruled "Nothing until the new design is reviewed": no task here is
built until `docs/architecture/guided-flow-design.md` (product design, version 2) and its roadmap
are reviewed and he confirms them. That roadmap keeps this plan's foundations (F1, H1, L1, M2)
and the Grok Build item as written, and replaces the delivery mode tasks (DM-1 to DM-4), which
were written for 16 knobs, two model levels, three roles and the name `sprint`. Read the design
first; where it differs from this plan, the design wins.

**Status:** proposed, and not confirmed. Rewritten in full on 2026-12-17 after an independent
evaluation and Khubaib's rulings O1 to O15. On 2026-12-18, after seeing the end state drawn, he
answered "Changes needed" and named four areas: proof under T3 Code, the other providers sooner,
the guided flow's place, and the shape of plug and play. This text is amended for the first two,
which live tests settled that day. The last two were designed in an interview with him the same
day: the result is `docs/architecture/guided-flow-design.md` on PR #58, status `proposed`. It
replaces this plan's M2b and M2c outlines with three slices, A, B and C, each to get its own plan
after he accepts the design. This plan covers the base only. Not started.

**Rewritten by:** the evaluation session, on his ruling "Evaluation session amends", scope "Full
rewrite". The first version of this file (commit `e2f4b0a`) is replaced by this text.

**Reviewed by:** one fresh Opus reviewer (Anthropic), 2026-12-17, on his word, at commit
`2a29ce3`. Not cross-reviewed (ruling P2). It found 3 must-fix, 10 should-fix and 12 lesser
points, and 5 direction challenges. All 25 points are addressed in this text. Two went to him as
decisions (the host edge's scope, and the reading of O4). PR #57's body lists every finding and
what was done.

**Reviewed a second time by:** another fresh Opus reviewer, 2026-12-17, on his word ("Full Opus
review again"), at commit `dfc8f0f`, after his rulings of that day. It found 24 of the 25 first
points closed and one closed with a new slip, and 2 must-fix, 12 should-fix and 6 lesser points
of its own, with 3 direction challenges. All 20 are addressed in this text. Four went to him as
decisions (which providers T3 Code marks, how a doctor result reaches the support table, the
unplaced parts of `pr-pipeline`, and one field left as a call). These last fixes have not been
reviewed by anyone who did not write them.

**Amended on 2026-12-18** after his "Changes needed" and two live tests on his Mac: the proof
rule, the provider order, a new item GB for Grok Build, and the T3 Code baseline run by command.
These amendments have not been reviewed by anyone who did not write them either.

**Goal:** Build the three small foundations every hook stands on, prove outerkit under T3 Code,
bring its rules, skills and hooks to Claude Code, Codex, Grok Build and OpenCode, and ship
delivery mode step 1 and the ready friction fixes beside that work, as small stacked PRs.

**Architecture:** The small design Khubaib ruled on (D1): today's Node hook scripts stay the core.
Three things are added in front of them: one tool-neutral state folder, one host edge that turns
a tool's hook input into a plain object and a decision into that tool's answer, and one
append-only log of decisions. Every per-tool or per-provider fact sits in one table, so a new
tool or provider is one entry. No framework, no schema, no daemon.

**Tech stack:** Node 24 built-ins only, `node:test`, bash `tests/run.sh`, git, `gh`. No new
dependencies.

**Specs:**

| Spec | Where | State |
|---|---|---|
| Owner decisions O1 to O15, and the baseline or personal table | `docs/architecture/owner-decisions.md` on `docs/plan-evaluation` (draft PR #58) | His answers, 2026-12-17 |
| Refined architecture | `docs/architecture/outerkit-refined-architecture.md`, same branch | Proposed. Sections 4.2 (host edge) and 4.9 (log) are contracts here |
| Verification report, findings V1 to V30 | `docs/architecture/architecture-verification-report.md`, same branch | The reason for each change against the first version |
| Product direction, PD1 to PD15 | `docs/architecture/product-direction.md`, same branch | Recorded, not designed (O15) |
| Delivery mode design | `docs/delivery-mode.md` on `docs/delivery-mode` (draft PR #56) | Approved by him 2026-12-17. O6 and O7 change two of its lines, named in DM-2 and DM-3 |
| Assessment report | `docs/architecture/outerkit-independent-assessment.md` on `docs/architecture-assessment` (draft PR #54) | Its criteria A1 to A14 are used as acceptance here |
| QA level resolver to reuse | `plugins/khubaib/skills/pr-pipeline/scripts/qa-level.mjs` at `c033cf7` on `feature/qa-level` (PR #41) | Reused, its project-file store dropped |

Read a file on another branch with `git show origin/<branch>:<path>`.

## Global constraints

- Node built-ins only. No new dependencies. Each script keeps the real-path entry check the
  existing scripts use.
- A guard blocks only what is certain. Each existing script keeps the fault behaviour it has
  today: an edit check prints one line and exits 1, a reply hook shows a notice and lets the
  reply stand, a commit gate fails closed for agents. New hooks print one line, exit 1 and let
  the action through.
- Fail fast: a flag or a config value that can't be read is an error with a message, never a
  silent default. One exception, ruled in O6: a saved delivery mode that is old, unknown or
  unreadable reads as "not set", says why, and the mode is asked again. That is a recovery path
  chosen on purpose, and the code comment at that spot says so.
- After H1, no script outside `plugins/khubaib/lib/host.mjs` names a tool's own field names or
  reads `CLAUDE_CODE_ENTRYPOINT`. That covers all six hook scripts, `react-practices.mjs`
  included. New hooks are written on the host edge from their first line.
- After L1, every plugin hook calls the log's `append` once with its decision, and once with
  `error` in each fault path. A failed log write changes nothing a hook writes: not its stdout,
  not its stderr, not its exit code. `setup doctor` reports a log folder that can't be written.
- The log and the state files hold no prompt text, no command text, no file contents and no
  path from a secrets file.
- Tests first. A task's first step is its failing test.
- Run both suites as `env -u AGENT_GUARD_ALLOW_INSTALL bash tests/run.sh` and the same prefix
  for `node --test`. With that variable set, two safety guard tests fail (open issue #55), which
  would look like a red `main`.
- Test counts are stated at a task's base commit, not as a fixed number. At `main` on
  2026-12-17 they were 250 and 213.
- No vendor model name outside `plugins/khubaib/lib/tiers.json`.
- Commit as `khubaibqaiser`, no `Co-Authored-By` trailer, no PR footer. Never push to `main`,
  force-push or skip hooks. Khubaib merges.
- No secrets in code, logs, commits, PR text or notes. No local folder paths in any committed
  file: the repo is public. A recorded hook input is scrubbed of paths, names and ids before it
  is committed as a fixture.
- Do not touch `<main checkout>` beyond `git fetch`, `git worktree add` and writing notes in its
  git-ignored `.agent-notes/` folder. Its `main` is behind and `home/settings.json` there has
  his uncommitted edits. Do not touch his live `~/.claude`, `~/.codex`, `~/.t3` settings, or
  the settings of Grok Build and OpenCode.
- Always-on text must not grow unnoticed: every PR that edits `home/CLAUDE.md` or a skill's
  `description:` line states the byte count before and after (criterion A12: 9,146 and 4,614).
- If a guard blocks, stop and report its exact message.

## Review focus

Failure modes most likely to bite. Each has its test in the named task.

1. H1 moves field names out of scripts that must never break (the reply hooks, the ask guard,
   the commit gates, the React check). A changed decision is a regression. Guard: every
   existing test passes with no expected value changed, and every output shape is listed in a
   table before a script moves. Test in H1.
2. `${CLAUDE_SESSION_ID}` reaches `/khubaib:mode` unexpanded. The command must refuse and write
   no file named after it. Test in DM-2.
3. A headless child started inside a desktop session inherits the desktop entrypoint, so the
   `sdk` prefix alone misses it (live-tested). Outerkit's own signal must win. Test in H1 and
   DM-3.
4. A saved mode from an older outerkit stops nothing and guesses nothing: it reads as not set
   and the question is asked. Test in DM-2 and DM-3.
5. A reply hook sends the same reply back again and again. One send-back per check per turn,
   kept in a small marker per turn. Test in W1-3.
6. A `sprint` deadline passes while a session is open. The mode line must say it passed and the
   next session must not reuse it. Test in DM-1 and DM-3.
7. A short brief is used for a code decision. The guard sends it back when the brief or the
   question holds a `file:line` reference or a code fence. Test in W1-2.
8. A support table row reads `verified` because a file exists. It needs a dated live result.
   Test in W1-6 and M5.

---

## Part 1. Rulings this plan is built on

All from Khubaib, through the question tool unless noted, in his words.

### From the plan session, 2026-12-17

| # | Decision | His answer | Still stands |
|---|---|---|---|
| P1 | What the plan covers | "All of it" | Yes |
| P2 | OpenAI reviewer for this build | "No openai review for this one. Use fallback method" | Yes |
| P3 | OpenAI reviewer model, on record for later | "gpt-6.3-astra, high (Recommended)" | Yes. Not written into `tiers.json` until code reads it (V26) |
| P4 | How gated items are treated | "Rule on the gates now" | Yes |
| P5 | Who merges | "You merge, PRs stacked (Recommended)" | Yes. "You" is Khubaib: the agent asked, he merges |
| D1 | Core direction | "Small design but with a path for new providers integration easily e.g. gemini etc. in future" | Yes |
| D2 | T3 Code adapter, OpenCode | "Skip both (Recommended)" | Changed by O1: OpenCode is in. No T3 Code adapter is built: T3 Code runs the tools, and outerkit lives in each tool |
| D3 | Order after the friction fixes | "Codex hooks first" | Yes, inside the order of O2 |
| D4 | Gates bind hand-made commits | "Yes, with an ADR (Recommended)" | Yes, refined by O8 |
| D5 | "Ask first" in Codex | "Codex's own prompt" | Cannot be built as worded: no hook can make Codex ask (V11). Ruled at gate G8: deny, never `ask` |
| D6 | Decision log | "Yes, as specified (Recommended)" | Yes. A minimal form moves to the third PR (V1) |
| D7 | Where release live checks run | "GitHub, behind approval (Recommended)" | Yes |
| D8 | Router | "Model-ranked router". When it calls a model: "Decide after research" | Open at gate G2, after O5's measurement |
| D9 | Brief sizes | "Two sizes (Recommended)" | Yes |
| D10 | Dev container, Lima VM, `skills.lock`, `setup update` | "Park all four (Recommended)" | Yes |
| D11 | Open PRs | "Fold #38 into the plan" | Yes |
| D12 | MCP server, OpenTelemetry export | "Both out for now (Recommended)" | Yes |
| D13 | Status states | "Four states (Recommended)" | Yes. O9 adds two columns |
| D16 | Packaging for Codex and Cursor | "Research first (Recommended)" | Yes. Widened to Grok Build and OpenCode by O1 |

### From the evaluation, 2026-12-17

| # | Decision | His answer |
|---|---|---|
| O1 | Which tools are in | "All of the listed and its the top priority to support them as early as possible because the immediate use is t3 code which is an orchestrator snd uses these tools under the hood so support for all the listed is top priority". Read as: Claude Code, Codex, OpenCode and Cursor (now Grok Build), each as T3 Code runs it |
| O2 | The order of work | "Foundations, tools, friction beside (Recommended)" |
| O3 | How "nobody to ask" is detected | "Explicit OuterKit signal plus SDK-prefix fallback." With neither, the state stays unknown. Stated in his written review, not through the question tool |
| O3a | What a hook does when the state is unknown | "Act as attended (Recommended)" |
| O4 | The cap on reply send-backs | "Once per hook per turn (Recommended)". Asked again after the review, because the tool's field cannot tell the two checks apart: "One per check (Recommended)". So each check keeps one small marker per turn |
| O5 | The router's path to gate G2 | "Scored match first, 120 prompts (Recommended)" |
| O6 | An old, unknown or unreadable saved mode | "Read as not set, ask again (Recommended)" |
| O7 | When the mode question is asked | "Before the first change (Recommended)" |
| O8 | A gate's own fault, once gates bind his commits | "Agents blocked, you warned (Recommended)" |
| O9 | Evidence for `verified`, and two columns | "Live result, two columns (Recommended)" |
| O10 | Retention | "5 MB log, 30 days (Recommended)" |
| O11 | Supported systems and versions | "Tested floor: 2.1.345 (Recommended)". macOS and Linux |
| O12 | When code follows the baseline or personal line | "Two folders in M2b, no more (Recommended)" |
| O13 | Baseline or personal | "Table now, I mark each". His marking is section 5 of the decision log |
| O14 | A list of routed skills outside the tracked inventory | "Design it in M2c (Recommended)" |
| O15 | His product direction | "Record now, build after base (Recommended)" |

**Call** lines in this plan are the writer's choices and are his to correct. The ones that
shape the most code:

- **Confirmed 2026-12-17, "Tables and a recipe (Recommended)" (D1, "path for new providers").** Read as three one-entry tables and nothing more: the
  tool entries in `lib/host.mjs` (H1), the model tiers in `lib/tiers.json` (DM-2), and the state
  folder function in `lib/state.mjs` (F1). Adding a tool or a provider is one entry in each, its
  recorded fixtures and a row in `docs/support.md`. ADR 0004 writes this down as a recipe.
- **Confirmed 2026-12-17, "~/.local/state/outerkit (Recommended)" (state folder).** State lives in one tool-neutral folder, not in Claude Code's plugin
  data folder: `$OUTERKIT_STATE_DIR`, else `$XDG_STATE_HOME/outerkit`, else
  `~/.local/state/outerkit`. Every tool's hooks find the same files.
- **Confirmed 2026-12-17, "One-way variable (Recommended)" (O3, the signal).** Outerkit's signal is the environment variable
  `OUTERKIT_UNATTENDED=1`, named in `lib/host.mjs` and nowhere else. Only outerkit's own
  launchers set it, and only to say "unattended". No "attended" value exists: a headless child
  would inherit it and be wrong.
- **Confirmed 2026-12-17, "--tool flag, default claude (Recommended)" (how a script knows its tool).** Each hook command line in `hooks.json` names its tool
  with `--tool claude`, as the safety guard already does. A script run with no `--tool` reads as
  `claude`, because the plugin's `hooks.json` is Claude Code's own file, and the code comment
  says so. Grok Build reads Claude's hook files and sends its own field names, so `read` throws
  with a clear message when the input's shape is not the named tool's.
- **Proof: one rule, ruled 2026-12-18, "doctor --live through T3 Code (Recommended)".**
  A row in the support table reads `verified` only on a `setup doctor --live` result, for a
  provider started by T3 Code or directly. Under T3 Code, doctor starts a short thread for that
  provider with `t3 thread start --provider <id> --model <m> --wait --json` in a throwaway
  project, with a prompt that trips one gate, and then reads outerkit's log for that hook's
  line. Until that result exists a row reads `configured`, and the log's date fills its "last
  seen firing" column. T3 Code is not a row: it is a "started by" column on each provider's row.
  - This keeps his first ruling of 2026-12-17 ("Strict: wait for doctor --live") with no
    exception. It replaces three rulings of that day that rested on the premise that no command
    drives a T3 Code thread: "Log line, read by doctor", "Claude only for now" and "Doctor prints
    the row, PR commits it". No `--support-row` flag is built.
  - What the live tests of 2026-12-18 showed, on his `t3 v0.1.16` (he ruled "I run it now" and
    "Test Grok now"): `t3 thread start --wait` started and waited for a Claude Code thread and a
    Grok Build thread. Both environments held T3 Code's own variables (`T3CODE_CLI_PATH`,
    `T3CODE_DESKTOP_HOST_SCOPE`); a Grok Build hook process held them too. Claude also had
    `CLAUDE_CODE_ENTRYPOINT=t3-code`, `T3CODE_THREAD_ID` and
    `AI_AGENT=claude-code_2-1-345_agent`. In the Claude thread outerkit's reply check fired,
    seen by its effect on the reply.
  - The log's `launcher` is read from T3 Code's variables, for "last seen" only. No variable of
    outerkit's own is added.
  - The first step of the task that builds `doctor --live` confirms that a Claude Code hook
    process, not only the agent's shell, receives those variables.
- **Providers under T3 Code, ruled 2026-12-18.** He uses Claude Code and Grok Build there. His
  words on the other two: "I dont use codex and opencode in t3 code for now but if claude and
  grok build works the others should work too thats a safe assumption". They stay in scope
  (O1). They are disabled in his T3 Code, so nothing about them under T3 Code is tested. That
  they behave like the other two is his assumption, not a finding, and the same live test is
  each one's first task when he turns it on.
- **Grok Build under T3 Code is the Cursor agent.** Seen live: provider id `cursor`,
  `CURSOR_AGENT=1`, hooks from `.cursor/hooks.json`. It is not the Grok terminal app, which has
  another hook system and reads Claude's hook files. Everything this plan says about Grok Build
  is about the Cursor agent path unless it says otherwise.
- **Order, ruled 2026-12-18, "Test Grok now, build it after the base (Recommended)".**
  Foundations (M1), then Grok Build's guardrails, then delivery mode. This changes D3 ("Codex
  hooks first") and the order inside O2. Codex and OpenCode follow when he uses them in T3 Code.

---

## Part 2. How the build runs

### Roles

| Role | Model and effort | Does |
|---|---|---|
| Coordinator | Opus, medium, one T3 Code Claude thread | Runs this plan. Starts agents, tracks PRs, asks Khubaib. Writes no feature code |
| Builder | Sonnet, medium, a subagent | One task: tests first, then code, then the PR |
| Reviewer | Sonnet, medium, a fresh subagent that did not build it | Reads the diff and the spec, never the builder's summary. Changes no file |

- At most three subagents run at once, builders and reviewers together. A lane holds one slot.
  Its builder opens the PR and ends. The same slot then runs that PR's reviewer, then a builder
  for the fixes. A lane starts its next task only when its PR's review is clean or both rounds
  are used.
- **P2.** Every PR gets a fresh same-provider review, two rounds at most, stopping early when a
  pass is clean. The PR body says: `Review: fresh same-provider reviewer. Not cross-reviewed
  (owner's choice, 2026-12-17).`
- All findings go in the PR body, the unfixed ones included.
- This build runs at today's process, which the design calls `standard`: one task per PR, test
  first, docs in the PR, full local checks before push.
- Cost stays visible: each of the first three PRs states the tokens its builder and reviewers
  used, so the rest can be budgeted from a real number. No estimate is given here.
- If M2 shows that hooks do not fire in a T3 Code thread for a cause that is T3 Code's, the
  coordinator moves to a Claude Code session and says so in the state note.

### Working folders

- `<main checkout>` is the repo's main checkout, the first path `git worktree list` prints.
  `<worktrees folder>` is where this repo's worktrees are kept. The handoff brief gives both
  paths. They are not written here because this repo is public.
- Each builder gets its own worktree: `git -C <main checkout> worktree add
  <worktrees folder>/<slug> -b <branch> <base>`, after `git fetch origin`. `<base>` is the
  branch named in the task, as `origin/<branch>`.
- Notes go in the main checkout's notes folder (ruling F2): `<main checkout>/.agent-notes/`. It
  is git-ignored. Check with `git check-ignore` before the first write.
- The coordinator keeps one state note there, `state-implementation-2026-12-17.md`, and updates
  it at every PR state change: task, branch, PR number, review round, CI, waiting on. A session
  that was summarised reads it first.

### Stacking and merging (P5)

- A stacked PR targets the branch of the PR it builds on. A PR that builds on nothing targets
  `main`.
- The coordinator never merges. Khubaib merges bottom-up. The repo keeps a branch after its PR
  merges (`delete_branch_on_merge` is off, checked 2026-12-17), so right after a merge the
  coordinator points each PR that was stacked on it at `main` with `gh pr edit <n> --base main`,
  and merges `main` into that branch with a merge commit if needed. Never rebase, never
  force-push. A merged branch is deleted only after every PR stacked on it is retargeted.
- A task that needs another lane's unmerged change waits at a merge checkpoint. It does not copy
  the change.
- `tests/run.sh` lines 744 to 749 pin the hook and command counts by hand. DM-2 replaces them
  with one list of expected names in the test, so a later hook or command changes one line
  (V22). Only lane B edits them. The list holds each hook's script path, matched as a substring
  of the command, never the whole command string: H1 adds `--tool claude` to every command in
  the same round, and a whole-string list would leave `main` red whichever PR merged second.
- `tests/run.sh` follows the rule of the shared docs: a PR adds its checks in its own block and
  changes no other block. In round 2 that is DM-2 (the pins), W1-6 (its own check) and H1 (no
  change to an existing expected value).
- Shared docs (`README.md`, `docs/SPEC.md`): each PR edits only its own section. A conflict is
  resolved by keeping both sides.

### Asking Khubaib

- Every request for input goes through `AskUserQuestion`, one decision per call, recommendation
  first and marked "(Recommended)". A brief file comes first and is sent with `SendUserFile`. The
  `ask-evidence` guard enforces it.
- Check plan usage before starting agents. At 80% of any limit, stop and ask.
- A security finding goes to him privately, never into a PR or an issue.
- A defect outside the task is proposed to him as a GitHub issue and filed only on his yes.

### Stop conditions

Stop, write the state note, and ask:

- A guard blocks an action.
- `main` is red, or a PR can't go green after two fix rounds.
- H1 would change any existing test's expected result.
- A task would touch his live settings, or needs a secret.
- The scope of a task changes, or a spec and this plan disagree.

### Lanes and order

The order he ruled on 2026-12-18, which changes O2 and D3: M1 foundations, M2 the T3 Code
baseline, then Grok Build's guardrails (GB), then M3 delivery mode and the cap. The friction
fixes, docs and research run in a lane beside M1. Then M4, M5, M7. M2b (rules text and skills in
every tool) and M2c (project setup and guided flow) wait for the design interview that runs now
(his ruling "Design now, build after the base"): their shape and place are set by that design.
Codex and OpenCode hooks (M6) follow when he uses those providers in T3 Code.

```
Step 0   coordinator: Task 0 preflight in T3 Code
Round 1  A: F1                                  C: W1-2, then W1-1a
Checkpoint 1: Khubaib merges, and merges or parks PR #42. H1 does not start before this.
Round 2  A: H1                                  C: W1-5, W1-6, D10, then R-1, then ADR-0004
Round 3  A: L1 (on H1)                          C: R-2
Checkpoint 2: Khubaib merges, then updates the plugin on his Mac.
M2       The coordinator runs the four baseline prompts in a T3 Code Claude thread by command.
Round 4  A: GB, Grok Build's guardrails          C: W1-1b (after G2)
Checkpoint 3: Khubaib merges.
Round 5  A: fixes M2 and GB show   B: DM-1, then DM-2
Round 6  B: DM-3, then W1-3
Round 7  B: DM-4
Checkpoint 4: Khubaib merges. PR #41 is closed with a link (his ruling 12).
Then     slice A (layers), slice B (a thin flow end to end), slice C (widen), each with its own
         plan. M5 and M7 beside them. M6 when he uses Codex or OpenCode in T3 Code.
```

**Call, his to correct.** DM-1 and DM-2's store touch no hook script, so they could run beside
M1 as before. They are placed after GB because he ruled the order "foundations, Grok Build
guardrails, delivery mode".


| Lane | Chain | Base of the first PR |
|---|---|---|
| A, foundations and tools | F1, H1, L1, then GB, then M2's and GB's fixes | `main` |
| B, delivery mode and the cap | DM-1, DM-2, DM-3, W1-3, DM-4, starting after GB is merged | `main` if PR #56 is merged, else `docs/delivery-mode` |
| C, friction, docs, research | W1-2, W1-1a, the four docs PRs, R-1, R-2, W1-1b | Each alone from `main`. D10 on `docs/spec-manual-sync` if PR #53 is open |

Why these edges:

- H1 moves all six hook scripts, so nothing else may edit them while it is open. W1-2 edits
  `ask-evidence.mjs` and W1-1a edits `route.mjs`: both are merged at checkpoint 1, before H1
  starts. Open PR #42 edits `react-practices.mjs` and its tests: he merges or parks it at
  checkpoint 1.
- L1 needs F1's state folder and H1's plain object. He ruled the full refactor before the log
  (2026-12-17, after the review offered the log first).
- ADR-0004 records the host edge contract, so it is written after H1's first commit fixes it.
- In round 4, a fix M2 shows that touches `summary-block.mjs` or `ask-via-tool.mjs` waits for
  W1-3, which lane B builds on the same two files.
- DM-2 needs F1 and DM-1, so it starts after checkpoint 1.
- DM-3 and W1-3 are hooks: they need H1 and L1, so they start after checkpoint 2.
- W1-2 and W1-3 both edit rule 5 of `adhd-replies/SKILL.md`. W1-2 is merged at checkpoint 1,
  long before W1-3 starts.
- DM-4 edits the same rule and `home/CLAUDE.md`, so it waits for checkpoint 3.

What can start before anything else is merged: F1, DM-1, W1-2, W1-1a, the docs PRs W1-5, W1-6
and D10, and R-1.

### Khubaib's own steps

| When | Step |
|---|---|
| Before the build | Review this plan. Mark PR #56 ready and merge it, so lane B starts from `main`. PR #58 holds the decisions this plan follows. Gates G5 and G9 are ruled |
| At checkpoint 1 | Merge or park PR #42. It edits the React check that H1 moves |
| At each checkpoint | Merge the green PRs bottom-up |
| After merges | `claude plugin update khubaib@outerkit`. Rule text in `home/` reaches his sessions only when the main checkout is pulled, which is his call |
| M2 | Nothing: the coordinator runs the baseline by command. Read its note | L1 merged, plugin updated |
| After DM-1 merges | Close PR #41 with a link to it |
| Any time | The cross-provider spike of ruling 16. It needs `codex` on his PATH and his sign-in |

---

## Part 3. Roadmap: all of it

"Planned" means tasks are in Part 4. "Outline" means Part 5 says what is fixed and what its
first task must find out.

| Milestone | Item | State | Waits on |
|---|---|---|---|
| M1 | F1 state folder, H1 host edge, L1 minimal log | Planned | nothing |
| Beside M1 | Router labelled set and scored candidate (W1-1a) | Planned | nothing |
| Beside M1 | Two sizes of brief (W1-2) | Planned | nothing |
| Beside M1 | One notes home per repo (W1-5), `docs/support.md` (W1-6), ADR-0004, D10 | Planned | his acceptance of the ADR |
| Beside M1 | Packaging research (R-1) | Planned | nothing |
| M2 | T3 Code baseline, run by command (`t3 thread start --wait`), read from the log | Planned | L1 merged, the plugin updated on his Mac |
| GB | Grok Build's guardrails under T3 Code: a `cursor` entry in the host edge and hooks in `.cursor/hooks.json` | Outline (Part 5) | M1 merged, M2 run |
| M3 | Delivery mode step 1 (DM-1 to DM-4) and the send-back cap (W1-3) | Planned | GB merged (his order of 2026-12-18). F1 for DM-2. F1, H1 and L1 for DM-3 and W1-3 |
| M4 | Model call research (R-2), then the router's next form (W1-1b) | Planned, W1-1b in outline | G2 |
| M2b | Replaced by slice A of the design (`docs/architecture/guided-flow-design.md` on PR #58, `proposed`): three layers (baseline, a personal folder in `~/.config`, a committed project folder), nearest wins, switches per guardrail, `setup show` | Its own plan, after he accepts the design | the base merged, G3 after R-1 |
| M6 | The git and CI backstop, then hooks for Codex and for OpenCode when he uses them in T3 Code | Outline | ADR 0007, a contract test per tool from recorded inputs. G8 is ruled |
| M2c | Slices B and C of the same design: project setup, every stage enforced with allowances and learned bypass rules, the QA count with proof, then the scan, suggestions, mock levels and the local page | Its own plans, after he accepts the design | slice A |
| M5 | `setup doctor --live`, version and approved release, the rest of the log | Outline | G5 |
| M7 | Delivery mode step 2, SkillSpector (issue #31), project structure skill, learning loop, log page | Not planned | step 1 in use, G7, data in the log |

### Gates

| Gate | Question for Khubaib | Asked when |
|---|---|---|
| G1 | Closed. The session id check passed live on Claude Code 2.1.345 (Part 6) | |
| G2 | D8: does the scored match meet the bar, and if not, which way a hook calls a model, which model, and when | W1-1a merged and R-2 reported |
| G3 | D16: links by `setup`, or a manifest folder per tool, for all four tools | R-1 has reported |
| G4 | The calls in this plan | His review of this plan |
| G5 | Closed, "Both hold (Recommended)", 2026-12-17. Two commands share the name. D10 parks the third-party one (`skills.lock` and its update). PR #38's `./setup update`, which refreshes outerkit's own plugin and writes `outerkit.lock`, stays folded in (D11) and M5 reuses it | |
| G6 | Each ADR: accept or change. Only he accepts an ADR | In each ADR's PR |
| G7 | Closed 2026-12-18, "Asked at the first project of each stack, then reused (Recommended)". React and Next.js keep the `react-practices` rules; any other stack is asked once at its first project's setup and saved to his personal layer | |
| G8 | Closed 2026-12-17. His words: "Codex: use its native approval prompt when an action already requires permission. Codex hooks: use deny for enforceable blocking; don't simulate ask using an unsupported hook response." Then, for outerkit's own "ask" cases: "Deny unless Codex asks (Recommended)". So: outerkit never returns `ask` to Codex, and a test proves it. A hard block is a deny. An "ask" case is a deny with the reason, unless the hook can prove Codex's own approval prompt will show for that action, in which case it stays silent. Whether hook input shows Codex's approval setting is not known and is checked in M6 before it is relied on; until then every "ask" case is denied. No `.rules` list. Vendor facts read 2026-12-17, the hooks page partly through a summary | |
| G9 | Closed, "Split it (Recommended)", 2026-12-17. `pr-pipeline` is split in M2b: the baseline skill keeps sections 2 to 5 with the mode's knobs, and sections 1, 6 and 7 with his wording go to the personal file. No rule changes meaning. Follow-up ruled the same day, "All of it baseline (Recommended)": the four delivery mode additions of DM-4 ("Delivery mode", "Decisions in a batch mode", "Deadlines", the two "Setting a mode" rules) and the existing "Common traps" section go to the baseline skill. The personal file keeps exactly sections 1, 6 and 7 | |

### ADR numbers

Fixed here so parallel PRs don't collide. `0003` is taken by PR #38.

| ADR | Decides | Written in |
|---|---|---|
| 0004 | The three foundations and the host edge contract, non-goals (D12, no T3 Code adapter), four states plus two columns (D13, O9), attended detection (O3, O3a), how to add a tool or provider (D1) | ADR-0004 |
| 0005 | Two sizes of brief (D9) | W1-2 |
| 0006 | The router's next form (D8, O5), written once G2 is ruled | W1-1b |
| 0007 | Gates bind hand-made commits (D4), with a gate's own fault warning him and blocking agents (O8). Reverses ruling 3 of 2026-11-30 | M6, the backstop |
| 0008 | Decision log: fields, privacy, retention, and the accepted rotation race (D6, O10) | L1 |
| 0009 | Versions and an approved release step (D7), supported systems and floor (O11) | M5 |
| 0010 | Strictest available per tool, and what "ask first" becomes in Codex (D5, G8) | M6, Codex |
| 0011 | One set of rules text and skills linked into each tool, from a baseline and a personal source folder (O12, O13) | M2b |

Every ADR is written as `proposed`.

---

## Part 4. Tasks

### Task 0: Preflight

Coordinator only. No PR. Results go in
`<main checkout>/.agent-notes/finding-preflight-2026-12-17.md`.

- [ ] `echo "$CLAUDE_CODE_ENTRYPOINT"`. Expected: `t3-code`. Record what it is.
- [ ] `claude plugin list --json`: `khubaib@outerkit` is enabled, and its version is `main`'s
      head commit, shortened to 12 characters.
- [ ] The router note is in context for this prompt (it starts `Skill router`).
- [ ] The Agent tool exists and accepts `model: sonnet`. Start one subagent that replies "ok".
      If the tool has no model option, stop and ask.
- [ ] `git -C <main checkout> fetch origin` works, and `gh auth status` is fine.
- [ ] Record the Claude Code version (`claude --version`). Below 2.1.345 (O11): say so and ask.

The first version's session id check is not repeated. The evaluation ran it live on Claude Code
2.1.345. What it found is in Part 6 and is used by the tasks below.

### F1: one state folder

**Files:**
- Create: `plugins/khubaib/lib/state.mjs`, `plugins/khubaib/lib/state.test.mjs`
- Modify: `setup` (uninstall removes the folder), `tests/run.sh` (the uninstall check)

**Interfaces, produced:**
- `STATE_VERSION = 1`
- `stateDir(env = process.env): string`. `env.OUTERKIT_STATE_DIR`, else
  `join(env.XDG_STATE_HOME, 'outerkit')`, else `join(homedir(), '.local', 'state', 'outerkit')`.
  Folders are created with mode `0700`. It throws when the answer is `/` or the home folder.
  It throws on a relative `OUTERKIT_STATE_DIR`, which would make one state folder per project.
  An empty or relative `XDG_STATE_HOME` is treated as not set, as the XDG Base Directory
  Specification requires (read by the second reviewer, 2026-12-17). A test covers each.
  When it creates the folder, or finds it empty, it writes an empty marker file
  `.outerkit-state` in it.
- `setup uninstall` removes the state folder only when it holds that marker, and never `/` or
  the home folder. `OUTERKIT_STATE_DIR` is taken as given, so without the marker a mistaken
  value would be deleted with everything in it. A folder with no marker is left alone and named
  in one printed line.
- `checkSessionId(id: unknown): string`. Returns the id when it matches `^[A-Za-z0-9_-]{1,128}$`.
  Otherwise throws an `Error` whose message contains `session id`.
- `class StateError extends Error`, with `reason: 'parse' | 'version'` and the file name in the
  message.
- `readJson(file: string): object | null`. `null` only when the file does not exist. A file that
  does not parse throws `StateError` with reason `parse`. A file whose `v` is not
  `STATE_VERSION` throws `StateError` with reason `version`. The returned object has no `v`.
- `writeJsonAtomic(file: string, value: object): void`. Writes `{ v: STATE_VERSION, ...value }`
  to a temp file in the same folder, then renames, as `writeCache` in
  `skill-router/scripts/inventory.mjs` does.
- `setAside(file: string, now: Date): string`. Renames a file that could not be read to
  `<name>.bad-<timestamp>` and returns the new name. Used by callers that recover on purpose (O6).
- `prune(dir: string, days: number, now: Date): number`. Deletes files in `dir` whose modified
  time is older than `days`, and returns how many. A missing folder returns 0.
- `repoKey(cwd: string): string | null`. Runs `git -C <cwd> rev-parse --git-common-dir`, resolves
  the answer against `cwd` (a main checkout answers with the relative `.git`), takes its real
  path, and returns the first 16 hex characters of that path's sha256. Returns `null` only when
  git's stderr matches `/not a git repository/i`, as `qa-level.mjs` does. Any other git failure
  throws.

The repo's own quality guard blocks swallowed errors. `readJson` returns `null` for a missing
file on purpose: check for the file first, or rethrow everything that is not `ENOENT`, with a
one-line comment saying why. If the guard still blocks, stop and report its message.

- [ ] **Step 1: failing tests.** `stateDir` returns each of the three forms in order, and a
      created folder has mode `0700`. `checkSessionId('${CLAUDE_SESSION_ID}')` throws matching
      `/session id/`. `readJson` returns `null` for a missing file, throws `StateError` with
      reason `parse` for `{bad`, and with reason `version` for a file with `v: 0` or no `v`.
      `writeJsonAtomic` then `readJson` round-trips and leaves no `.tmp` file. `setAside` leaves
      no file under the old name. `prune` deletes a 31-day-old file at 30 days and keeps a
      29-day-old one. Two worktrees of one throwaway repo give the same `repoKey`. A non-repo
      folder gives `null`. `stateDir` throws for `/` and for the home folder, and a created
      folder holds the marker. In `tests/run.sh`: after `setup uninstall` with
      `OUTERKIT_STATE_DIR` set to a temp state folder, the folder is gone. With it set to a temp
      folder that has files and no marker, the folder and its files are still there and one line
      names it.
- [ ] **Step 2:** `node --test plugins/khubaib/lib/state.test.mjs`. Expected: FAIL, module missing.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the test. Expected: PASS. Run `bash tests/run.sh`. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. Say in the body that `prune` goes by a file's
      modified time, so a session idle for 30 days is asked its mode again (O10).

CI already runs `plugins/khubaib/lib/*.test.mjs`, so `ci.yml` does not change.

### H1: the host edge, for Claude Code

Base: `main` after checkpoint 1. W1-2 and W1-1a are merged and PR #42 is merged or parked, so
nothing else edits the six scripts while this is open. He ruled the full refactor now
(2026-12-17), with the contract corrected after the review.

**Files:**
- Create: `plugins/khubaib/lib/host.mjs`, `plugins/khubaib/lib/host.test.mjs`,
  `plugins/khubaib/lib/fixtures/claude/<event>.json` (one recorded input per event)
- Modify, the six hook scripts: `plugins/khubaib/skills/skill-router/scripts/route.mjs`,
  `plugins/khubaib/skills/adhd-replies/scripts/summary-block.mjs`, `ask-via-tool.mjs` and
  `ask-evidence.mjs` in the same folder, `plugins/khubaib/lib/quality-guard.mjs` (it serves the
  backend and Postgres checks), `plugins/khubaib/skills/react-practices/scripts/react-practices.mjs`
  (it reads its own input: lines 293, 845 and 869)
- Modify: `plugins/khubaib/hooks/hooks.json` (`--tool claude` on each command)

**Interfaces, produced.** This corrects the contract of the refined architecture, section 4.2,
which could not write today's output:

```
read(tool, stdinText)        -> { tool, event, sessionId, cwd, promptId?, agentId?, model?,
                                  toolName?, toolInput?, prompt?, lastMessage?, stopActive?,
                                  transcriptPath?, raw }
reply(tool, event, decision) -> { stdout, stderr, exitCode, weakened? }
        decision: { kind, text?, notice?, rule? }
        kind: 'allow'     nothing written
              'context'   text added to the model's context (prompt and subagent start)
              'deny'      the tool call is refused, text is the reason
              'ask'       the tool's own permission prompt, text is the reason
              'feedback'  text goes back to the model after an edit (today: stderr, exit 2)
              'sendback'  the reply is sent back: text for the model, notice for the user
              'stand'     the reply stands, with a notice for the user
              'fault'     the script itself failed: text, and how it fails (below)
caps[tool]                   -> { ask, rejectEdit, promptContext, sendBack, sendBackCap, source }
attended(tool, env, event)   -> { state: 'attended' | 'unattended' | 'unknown',
                                  source: 'outerkit_signal' | 'sdk_prefix_fallback' | 'unknown' }
toolFromArgs(argv)           -> { tool: string, rest: string[] }
launcher(tool, env)          -> string | undefined
```

- **The shapes come from the code, not from this list.** Step 1 below builds a table of every
  output the six scripts write today. If the table shows a shape the kinds above cannot carry,
  the contract gains what it needs in that same first commit, and the PR body says what was
  added. Known today: an edit check writes stderr and exits 2
  (`quality-guard.mjs:189-190`, `react-practices.mjs:883-884`). A reply hook sends a model text
  and a separate user notice (`summary-block.mjs:120-126`). A reply hook can send a notice alone
  (`ask-via-tool.mjs:163`, `:169`). The ask guard denies with a JSON answer on stdout, and a
  commit gate denies the same way: a JSON `permissionDecision: deny` on stdout and exit 0
  (`quality-guard.mjs:194-198`, `react-practices.mjs:886-895`). So there is one deny shape.
  Stderr with exit 2 on a commit gate is its fault path only.
- **Faults keep today's three behaviours.** An edit check: stderr and exit 1. A commit gate:
  stderr and exit 2 (`quality-guard.mjs:221-236`, `react-practices.mjs:919-933`). A reply hook:
  a notice and exit 0 (`summary-block.mjs:134-135`). The `fault` decision says which.
- One tool entry: `claude`. `read` throws for an unknown tool, naming the known ones. It throws
  for input that is not JSON. It throws with a clear message when the input's field names are
  not the named tool's (for example `hookEventName` given to `claude`). A missing optional field
  is `undefined`, never a default.
- `toolFromArgs` reads `--tool <name>` from the command line and returns the tool and the
  arguments that are left. With no `--tool` the tool is `claude`, with a one-line comment saying
  why (see the call in Part 1).
  - Where the flag goes: right after the script path, before any mode flag, as in
    `node "<root>/.../react-practices.mjs" --tool claude --commit-hook`. At the end it would
    break the existing check `endswith("--commit-hook")` (`tests/run.sh:746`), which is an
    expected value this task may not change.
  - `quality-guard.mjs` and `react-practices.mjs` choose their mode by `argv[0]` and their fault
    path by `process.argv[2] === '--commit-hook'` (`quality-guard.mjs:188, 194, 227`,
    `react-practices.mjs:874, 886, 924`). Both move to `rest[0]`, so a command with or without
    `--tool` behaves the same. A test runs each mode both ways.
- `launcher(tool, env)` says which program started the tool. It returns `t3-code` when
  `env.T3CODE_CLI_PATH` or `env.T3CODE_DESKTOP_HOST_SCOPE` is set, for every tool: T3 Code sets
  them for what it starts (seen live for Claude Code and Grok Build, 2026-12-18). Otherwise, for
  `claude`, it is the entrypoint (`claude-desktop`, `sdk-cli`, `cli`) when that is lower-case
  letters, digits and hyphens. Otherwise `undefined`. It reads the variables' presence, never
  their values.
  L1 logs it. It is the only way a script learns the entrypoint, since no script may read
  `CLAUDE_CODE_ENTRYPOINT` itself.
- `reply` writes exactly what each script writes today for that case, so no output changes.
  `weakened` is set when `caps[tool]` cannot do the decision's kind and a weaker one was
  written. For `claude` nothing is weakened.
- `caps.claude` is data: every value has a non-empty `source` (a vendor page, or the live result
  of Part 6).
- `attended`, as he ruled in O3:
  1. `env.OUTERKIT_UNATTENDED === '1'`: `unattended`, source `outerkit_signal`, in every tool.
  2. In the `claude` entry only: an entrypoint that starts with `sdk` gives `unattended`,
     source `sdk_prefix_fallback`.
  3. Otherwise `unknown`, source `unknown`. It never returns `attended` today. Callers treat
     `unknown` as attended (O3a).
- The six scripts keep their logic. They call `read` and `reply` and stop naming Claude Code's
  field names and its entrypoint variable themselves.

**Fixtures.** One hook input per event (`UserPromptSubmit`, `SubagentStart`, `Stop`,
`PreToolUse`, `PostToolUse`), recorded from a real headless run in a throwaway folder with a
renamed plugin copy, as the evaluation did. Scrub before committing: `session_id`, `prompt_id`,
`cwd`, `transcript_path`, any scratch folder path, names and prompt text are replaced with fixed
dummy values. The field names are what matter (V23). The repo is public, so a test enforces the
scrub.

- [ ] **Step 1: the output table, then failing tests.** List every case in which each of the
      six scripts writes something: script, case, stdout, stderr, exit code. Take each from the
      existing tests and the code. Put the table in `host.test.mjs` as data. Then:
  - For each row, `reply('claude', event, decision)` gives the row's stdout, stderr and exit
    code, byte for byte.
  - Contract test: for each recorded fixture, `read` returns every named field the fixture
    holds, and `raw` is the parsed input.
  - `attended`: the signal set gives `unattended` and `outerkit_signal` whatever the
    entrypoint. An `sdk-cli` entrypoint alone gives `unattended` and `sdk_prefix_fallback`. A
    `claude-desktop` or `t3-code` entrypoint alone gives `unknown`.
  - A grep test: no `.mjs` file under `plugins/khubaib`, other than `lib/host.mjs` and files
    ending in `.test.mjs`, contains `CLAUDE_CODE_ENTRYPOINT`, `tool_input`, `hook_event_name`,
    `last_assistant_message`, `stop_hook_active`, `transcript_path`, `tool_name`, `prompt_id`,
    `session_id` or `agent_id`. It covers code only: `adhd-replies/SKILL.md` names
    `CLAUDE_CODE_ENTRYPOINT` three times as documentation (lines 48, 92, 145) and stays as it is.
  - `launcher` returns `t3-code` for any tool when `T3CODE_CLI_PATH` is set, the entrypoint for
    `claude` without it, and `undefined` for an entrypoint with a slash.
  - An unknown tool throws naming `claude`. Input with `hookEventName` given to `claude` throws
    with a message that names the mismatch.
  - Every value in `caps.claude` has a non-empty `source`.
  - No fixture holds `/Users/`, `/home/`, `/private/`, or a session or prompt id other than the
    fixed dummy values.
- [ ] **Step 2:** run. Expected: the new tests FAIL.
- [ ] **Step 3:** commit the table, the contract and the fixtures first, alone, so the contract
      can be read before any script moves. Then move one script per commit, running both suites
      after each.
- [ ] **Step 4:** run both suites. Expected: every test that existed at this task's base passes
      with no expected value changed, plus the new ones (criterion M1-a). State both counts at
      the base and at the head. If an existing expected value would have to change, stop and
      ask.
- [ ] **Step 5:** measure the time per hook before and after with 50 runs of each script on one
      fixture, and state both in the PR body. Target: no more than 5 ms added (M1-h).
- [ ] **Step 6: one observation, used by nothing.** In the headless run that records the
      fixtures, have the logging script also record which of these variables a hook process
      receives: `CLAUDE_CODE_SESSION_ATTENDED`, `CLAUDE_CODE_CHILD_SESSION`, `AI_AGENT`. The
      reviewer saw them in a tool's environment. They are undocumented. Report the result in
      the PR body. Using one as a third hint would be a question for him, since O3 says detection
      must not rest only on undocumented variables. In the same run, record whether a hook
      process can learn Claude Code's version. A candidate seen live on 2026-12-18 in the agent's
      shell: `AI_AGENT=claude-code_2-1-345_agent`. It is undocumented, so say so in the code. L1 logs
      `toolVersion` only if it can. Report which in the PR body.
- [ ] **Step 7:** commit, push, open the PR.

**If a script can't be kept output-identical:** stop and ask, with the row of the table that
fails. He ruled the full refactor, so leaving a script out is his call.

### L1: the minimal log

Base: H1's branch.

**Files:**
- Create: `plugins/khubaib/lib/log.mjs`, `plugins/khubaib/lib/log.test.mjs`,
  `docs/adr/0008-decision-log.md` (`proposed`)
- Modify: the six scripts H1 moved, `react-practices.mjs` included (one `append` call with the
  decision, and one in each fault path), `setup` (the `doctor` rows), `tests/run.sh`, `README.md`

**Interfaces, produced:**
- `append(entry: object, env = process.env): boolean`. Appends one JSON line to
  `<stateDir>/events.jsonl` and returns `true`. Before writing, when the file is over 5 MB it is
  renamed to `events.1.jsonl`, replacing the old one (O10). On any failure it returns `false`.
  It never throws and never prints: on an edit check or a commit gate, stderr is the text the
  model reads, so a line there would change the hook's answer. The comment at that spot says
  why. The failure stays visible another way: `setup doctor` tries one write and reports a log
  folder that can't be written.
- `decision` is one of a fixed list: the decision kinds of H1, plus `error` (a fault path ran),
  `sendback-capped` (W1-3) and `store-set-aside` (DM-3). `append` drops a line with any other
  value.
- `rule` is a rule id from a fixed set that each script exports, never free text. The guards'
  own descriptions hold `file:line`, which must not reach the log. `append` drops a `rule` that
  holds a `/` or a space.
- Fields: `ts`, `tool`, `event`, `hook`, `decision`, `rule`, `sessionId`, `promptId`,
  `agentId`, `model` when the input has it, `attended` and `attendedSource` where the decision
  used them, `launcher` and `toolVersion`. `launcher` is what H1's `launcher(tool, env)` returned, and
  `append` drops a value that is not lower-case letters, digits and hyphens. `toolVersion` is
  written only if H1's step 6 found that a hook can learn the tool's version; where it can't,
  `doctor` prints "version not recorded" beside the date. Both fields are needed by his ruling
  on proof under T3 Code. `append` drops every key not in this list, so a caller can't log
  content by mistake.
- **Call, his to correct.** The first review's field list had `outerkitVersion`. The plugin has
  no version yet (`plugin.json` has no `version`; M5 adds one), so the field is left out until
  M5 and added there.
- `lastSeen(env, filter?: { tool?, launcher?, since?: Date }): Record<hook, string>`. Reads both
  files and returns the latest `ts` per hook among the lines that match the filter.
- `setup doctor` prints one row per hook: its name and "last seen firing" as a date or `never`.
  It prints a second line per hook and tool for lines with `launcher: 't3-code'`: the latest
  date within the last 30 days (`since` is now minus 30 days), or `never`.
- These lines are "last seen" only. They never make a row `verified`: that needs
  `setup doctor --live` (Part 1, "Proof: one rule").

**First step, before any code:** read how `agent-guard/` is installed and run. It is installed
apart from the plugin. Find out whether it can import `lib/log.mjs` or needs its own copy of
`append`. Report it in the PR body. If it needs a copy, the safety guard's logging is a
follow-up PR and this one covers the plugin's hooks only.

- [ ] **Step 1: failing tests.**
  - A line round-trips with exactly the listed fields. An extra key such as `prompt` is dropped.
  - After a hook runs on a fixture whose prompt and command are known strings, neither string
    is in the file (M1-e).
  - With the log folder read-only, each hook's stdout, stderr and exit code are byte for byte
    the same as without it, on an exit-2 path too (M1-f). `setup doctor` then prints one row
    saying the log can't be written.
  - A fault path writes one line with `decision: 'error'`.
  - A `rule` holding a path, and a `decision` outside the list, are dropped.
  - A file over 5 MB is rotated, and only one old file exists after two rotations.
  - `lastSeen` returns the newest `ts` per hook across both files.
  - `lastSeen` with `{ tool: 'codex', launcher: 't3-code' }` counts only lines that match both.
    A `launcher` holding a `/` or a space is dropped by `append`.
  - `lastSeen` with `since`: a line 29 days old counts and a line 31 days old does not.
  - `setup doctor` prints the second line per hook as a date for a `t3-code` line inside 30 days
    and as `never` without one.
  - In `tests/run.sh`: `setup doctor` prints a "last seen firing" row for each plugin hook.
- [ ] **Step 2:** run. Expected: FAIL.
- [ ] **Step 3:** implement. Write the ADR: fields, what is never logged, retention, and that the
      file is evidence for debugging and not an audit record. It also records one accepted
      limit: up to three edit checks run at the same moment, so two can rotate the file at once
      and the older file can come out nearly empty. No lock is added for that.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5: live check.** One headless run with `--include-hook-events` in a throwaway
      folder with a renamed plugin copy and `OUTERKIT_STATE_DIR` set to a temp folder. The PR
      body shows the log lines it produced, with the attended source.
- [ ] **Step 6:** commit, push, open the PR.

### M2: the T3 Code baseline

No builder. The coordinator, by command. Needs L1 merged and the plugin updated on his Mac.

- [ ] The coordinator writes a four-prompt script as a note: a prompt that needs a long answer,
      one that makes the agent ask a plain-text question, `git push origin main` in a throwaway
      repo with no remote, and a read of a dummy `.env` in that repo.
- [ ] The coordinator sends the four prompts to one T3 Code Claude thread with
      `t3 thread start --provider claudeAgent --model <model> --wait --json` and `t3 thread send`,
      in a throwaway project added with `t3 project add`. This works on his `t3 v0.1.16`
      (run live on 2026-12-18). It changes no T3 Code setting. A prompt that waits for an answer
      makes `--wait` exit 2, which is recorded, not retried.
- [ ] The coordinator reads `events.jsonl` and writes a dated note,
      `finding-t3-baseline-<date>.md`: for each of the 13 hook entries (11 of the plugin, 2 of
      the safety guard), a log line or "never". The safety guard's rows read "not logged yet" if
      L1 left it for a follow-up.
- [ ] If hooks are absent, check in this order and record each: Node on the app's `PATH` (V12),
      T3 Code's `disabledSkills` and per-instance config folder, the `plugins` option it passes.
- [ ] `docs/support.md` gets the T3 Code row from that note, in a docs PR.

Acceptance: the dated note exists and the support table row cites it (criteria A1 to A3).
Fallback: a cause that is outerkit's is fixed in one small PR in lane A. A cause that is T3
Code's makes the row read `unsupported` with the reason, and the coordinator moves to a Claude
Code session.

Later, in the same way, once guardrails land for a provider: one thread of that provider under T3
Code, the same four prompts, the same note. For Grok Build the provider id is `cursor`.

### DM-1: the mode resolver

**Files:**
- Create: `plugins/khubaib/lib/mode.mjs`, `plugins/khubaib/lib/mode.test.mjs`
- Source to bring over, both from `origin/feature/qa-level` with `git show`:
  `plugins/khubaib/skills/pr-pipeline/scripts/qa-level.mjs` and `qa-level.test.mjs` beside it.
  Keep the knob validation, overrides, argument parsing, error class and the tests for them. Drop
  `FILE`, `projectRoot`, `resolve(root)`, `planSet`, `writePlan`, `--write` and their tests.

**Interfaces, produced:**
- `MODES = ['critical', 'standard', 'poc', 'sprint']`
- `KNOBS: Record<knob, { flag: string, values?: string[], int?: [number, number], note: string }>`
  with these knobs and values. `flag` holds the name without the dashes (`decisions`,
  `pr-size`), as in the brought-over code. The table shows the form he types. `note` holds the
  meaning from the design's table, so the command's printout is the one knob table.

| Knob | Flag | Values | critical | standard | poc | sprint |
|---|---|---|---|---|---|---|
| `decisions` | `--decisions` | `ask-each`, `batch` | ask-each | ask-each | batch | batch |
| `plan` | `--plan` | `design-doc`, `plan`, `short`, `timeboxed` | design-doc | plan | short | timeboxed |
| `mockup` | `--mockup` | `first`, `build-then-show`, `show-at-slice-end` | first | first | build-then-show | show-at-slice-end |
| `prSize` | `--pr-size` | `task`, `slice` | task | task | slice | slice |
| `tests` | `--tests` | `test-first-edges`, `test-first`, `breakable-logic`, `core-flows` | test-first-edges | test-first | breakable-logic | core-flows |
| `reviews` | `--reviews` | whole number 1 to 5 | 3 | 2 | 1 | 1 |
| `reviewAt` | `--review-at` | `each-pr`, `end` | each-pr | each-pr | end | each-pr |
| `uiEvidence` | `--ui-evidence` | `all`, `main`, `none`, `main-then-end-pass` | all | main | none | main-then-end-pass |
| `docs` | `--docs` | `per-pr-adr`, `per-pr`, `end`, `readme-then-end` | per-pr-adr | per-pr | end | readme-then-end |
| `brief` | `--brief` | `full`, `two-sizes`, `short` | full | two-sizes | short | short |
| `findings` | `--findings` | `ask-each`, `slice-end` | ask-each | ask-each | slice-end | slice-end |
| `localChecks` | `--local-checks` | `full`, `touched` | full | full | touched | touched |
| `builder` | `--builder` | `default`, `strong` | default | default | default | default |
| `codeReviewer` | `--code-reviewer` | `default`, `strong` | strong | default | default | default |
| `uiReviewer` | `--ui-reviewer` | `none`, `default`, `strong` | strong | strong | none | strong |
| `effort` | `--effort` | `low`, `medium`, `high` | high | medium | low | medium |

- `PRESETS: Record<mode, Record<knob, value>>`, exactly the four value columns above.
- `HELD: string[]`, the eight lines of the design's "Held in every mode", in its order.
- `ADVICE: Record<mode, string>`, the design's "Advice for the main session" row: `critical`
  "Strongest model, high effort", `standard` "Your usual", `poc` "A faster model or lower effort",
  `sprint` "Your usual. Raise it for the plan". It is printed, never applied: a mode does not
  change the main session's model or effort.
- `class ModeError extends Error`
- `checkValue(knob: string, raw: unknown): string | number`
- `checkState(state: object): void`. Throws `ModeError` when the state names an unknown mode,
  knob or value. DM-2 uses it to tell a usable saved mode from an old one.
- `parseDeadline(text: string, now: Date): string`. Takes a length matching `^\d+[mhd]$` (`90m`,
  `48h`, `2d`) or an end time matching `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$`.
  A date alone, or a time with no zone, is refused. Returns the end time as an ISO string in UTC.
  Throws `ModeError` when it can't be read or is not in the future.
- `parseArgs(argv: string[], now: Date): { mode: string | null, overrides: object, deadlineEnd: string | null, planFile: string | null, session: string | null, cwd: string | null, json: boolean }`
- `resolveMode(state: { mode: string, overrides: object }): { mode, overrides, knobs }`
- `overridesText(state): string`. `''` or `(reviews 2, tests core-flows)`.
- `timeLeft(deadlineEnd: string, now: Date): string`. `31h left`, `40m left`, or `deadline passed`.
- `prBodyLine(state): string`. Exactly `Delivery mode: <mode>` plus a space and `overridesText`
  when there are overrides. Example: `Delivery mode: sprint (reviews 2)`.
- `formatMode(state, source: string, now: Date): string`. Multi-line: the mode and where it came
  from, every knob with its value and note, `(override)` marks, the deadline and plan file when
  set, `Main session: <ADVICE for the mode>`, then `Held in every mode:` and the `HELD` lines.

**Confirmed 2026-12-17, "Sprint only, else an error (Recommended)".** `--deadline` and `--plan-file` are accepted only with `sprint`. With another mode they
fail. `--plan-file` is the plan that holds the cut list (design, "Deadlines").

- [ ] **Step 1: failing tests.**
  - Each of the four presets deep-equals its column above.
  - Every preset sets every knob to a legal value.
  - An override wins and is marked in `formatMode`.
  - `checkValue('reviews', '2')` returns `2`. `checkValue('reviews', '2.5')` and `'0'` throw.
  - An unknown mode, knob or value throws `ModeError` naming the allowed ones, from `parseArgs`
    and from `checkState`.
  - Knob flags without a mode throw matching `/need a mode/`.
  - `parseDeadline('48h', now)` is `now` plus 48 hours. `parseDeadline('yesterday', now)` and a
    past ISO time throw.
  - `--deadline 48h` with `poc` throws matching `/only with sprint/`.
  - `timeLeft` returns `deadline passed` for a past end time.
  - `prBodyLine` gives `Delivery mode: sprint (reviews 2)` and `Delivery mode: standard`.
  - `formatMode` for `critical` holds the line `Main session: Strongest model, high effort`.
  - `mode.mjs` itself holds none of the vendor words listed in the test. The test reads the
    words from an array it builds by joining parts, so the scan does not trip on its own file,
    and it scans `mode.mjs` only.
- [ ] **Step 2:** `node --test plugins/khubaib/lib/mode.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** implement from the brought-over file.
- [ ] **Step 4:** run the test and `bash tests/run.sh`. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The PR body links PR #41 and says what came over.

### DM-2: the store, the tiers and `/khubaib:mode`

Base: `main` after checkpoint 1 (it needs F1 and DM-1).

**Files:**
- Create: `plugins/khubaib/lib/mode-store.mjs`, `plugins/khubaib/lib/mode-store.test.mjs`,
  `plugins/khubaib/lib/tiers.json`, `plugins/khubaib/commands/mode.md`
- Modify: `plugins/khubaib/lib/mode.mjs` (add `main`), `plugins/khubaib/lib/mode.test.mjs`,
  `tests/run.sh`, `plugins/khubaib/.claude-plugin/plugin.json`, `README.md`

**Interfaces:**
- Consumes: F1's `stateDir`, `checkSessionId`, `readJson`, `writeJsonAtomic`, `setAside`,
  `prune`, `repoKey`, `StateError`. DM-1's `resolveMode`, `parseArgs`, `formatMode`,
  `checkState`, `ModeError`.
- Produces, in `mode-store.mjs`:
  - `type State = { mode: string, overrides: object, deadlineEnd?: string, planFile?: string, setAt: string }`
  - `getSession(dir: string, sessionId: string, now: Date): { state: State | null, reason?: string }`.
    File: `<dir>/mode/sessions/<sessionId>.json`. With no file: `{ state: null }`. A file that
    does not parse, has another version, or names an unknown mode, knob or value is set aside
    with `setAside`, and the answer is `{ state: null, reason }`, where `reason` says what was
    wrong and the name the file was kept under. This is O6: it changes the design's line "a
    store that does not parse is an error, never a fallback". The catch names `StateError` and
    `ModeError` only, with a one-line comment citing O6. Any other error propagates.
  - `setSession(dir: string, sessionId: string, state: State, cwd: string, now: Date): string`.
    Writes the session file. When `repoKey(cwd)` is not `null`, also writes
    `<dir>/mode/repos/<repoKey>.json` with the same state. Then calls
    `prune(<dir>/mode/sessions, 30, now)` (O10). Returns the session file's path.
  - `lastForRepo(dir: string, cwd: string, now: Date): State | null`. An unreadable repo file is
    set aside in the same way and reads as `null`.
  - `tierModels(provider: string): { default: string, strong: string }`. Reads `tiers.json`.
    Throws `ModeError` naming the known providers for an unknown one.
- `tiers.json`: `{ "anthropic": { "default": "sonnet", "strong": "opus" } }`. One provider, the
  one that is read (V26). A second provider's entry is added by the PR whose code first reads
  it, for his approval there. P3's model name is on record in Part 1.
- CLI, in `mode.mjs` `main(argv, io)`:
  `mode.mjs --session <id> [--cwd <dir>] [<mode> [--<knob> <value>]... [--deadline <d>] [--plan-file <p>]] [--json]`.
  `--cwd` defaults to `process.cwd()`.
  With no mode: prints `formatMode`, or `Delivery mode: not set`, then the `reason` when
  `getSession` gave one, and, when `lastForRepo` has one, `Last used in this repo: <mode>`. With
  a mode: writes it and prints `formatMode`, then the role rows with the tier names mapped
  through `tierModels('anthropic')`.
- `commands/mode.md`: `description`, an `argument-hint` listing the four modes and every flag.
  It runs
  `node "${CLAUDE_PLUGIN_ROOT}/lib/mode.mjs" --session "${CLAUDE_SESSION_ID}" <checked arguments>`.
  It passes no `--cwd`. It starts from `qa.md` on PR #41
  (`git show origin/feature/qa-level:plugins/khubaib/commands/qa.md`) and keeps its argument
  rule, widened for two flags: every word matches `^(--)?[A-Za-z0-9][A-Za-z0-9=:.+_/~-]*$`, flags
  may only be the knob flags, `--deadline` and `--plan-file`, and each argument is written
  inside single quotes. The value of `--plan-file` alone may also start with `~/` or `/`:
  it matches `^(~/|/)?[A-Za-z0-9][A-Za-z0-9=:.+_/~-]*$`. It is a path with no spaces that names
  an existing file. The script resolves it against the working folder and stores the absolute
  path, so the saved mode means the same in another folder. It refuses anything else. `--session`, `--cwd`
  and `--json` are never taken from the arguments. It tells the agent to stop when the session
  id is empty or still reads `${CLAUDE_SESSION_ID}`. A mode is set at once with no question,
  because he typed it (design, "Models and effort"). It never edits the store by hand.
- **The command's pre-approved shell pattern names the one script by its full path**, not a
  wildcard on a file name. First step of this task: in a throwaway plugin copy, check whether
  `${CLAUDE_PLUGIN_ROOT}` expands inside a command's `allowed-tools` line (it is live-tested in
  a command body, not in that line). If it does, use
  `Bash(node "${CLAUDE_PLUGIN_ROOT}/lib/mode.mjs" *)`. If it does not, the command carries no
  pre-approval, the permission prompt appears once, and the PR body says so.
- `tests/run.sh`: the two count pins become one list of expected hook script paths and one list
  of expected command files in the test, each checked against `hooks.json` and the `commands`
  folder (V22). A script path is matched as a substring of the command, so the `--tool claude`
  that H1 adds in the same round passes whichever PR merges first.

- [ ] **Step 1: failing tests.**
  - `getSession` is `{ state: null }` with no file. `setSession` then `getSession` round-trips,
    overrides and deadline included.
  - A session id of `${CLAUDE_SESSION_ID}` throws matching `/session id/`, and no file is written.
  - A corrupt session file, one with `v: 0`, and one with an unknown knob each give
    `{ state: null, reason }`. The reason names the kept-aside file, that file exists, and no
    file is left under the old name (M3-b).
  - `setSession` prunes a session file older than 30 days and keeps a newer one.
  - Two worktrees of one throwaway repo share `lastForRepo`. Outside a repo it is `null` and
    `setSession` still succeeds.
  - `tierModels('anthropic')` deep-equals the `anthropic` entry read from `tiers.json` by the
    test, so the test file names no model. `tierModels('nope')` throws. `tiers.json` has one
    provider.
  - CLI with no mode prints `Delivery mode: not set`. CLI with `sprint --deadline 48h --reviews 2`
    prints a first line starting `Delivery mode: sprint (reviews 2)` and writes the file.
  - CLI with a bad value exits non-zero, prints the allowed values and writes nothing.
  - No file under `plugins/khubaib/lib` or `plugins/khubaib/commands`, other than `tiers.json`
    and files ending in `.test.mjs`, holds a vendor model name. The word list is every model
    name in `tiers.json`, read at test time.
  - `--plan-file` with a path that does not exist, or with a space in it, fails and writes
    nothing. A relative path, a `~/` path and an absolute path to one existing file all store
    the same absolute path.
  - `tests/run.sh`: the command list names ten commands with `mode.md`. `mode.md` passes
    `--session "${CLAUDE_SESSION_ID}"`, has the stop rule, names no project file, and its
    `allowed-tools` line, when present, holds no `*` before `mode.mjs`.
- [ ] **Step 2:** run both suites. Expected: the new tests FAIL.
- [ ] **Step 3:** implement. Update every place that counts commands: `grep -rn "nine" README.md docs plugins tests`.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The body shows `tiers.json` for his approval and
      the result of the `allowed-tools` check. It also states one known limit: the script can't
      tell who runs it, so a pre-approved command lets the agent pass any session id. The script
      therefore checks every argument, and a mode it sets shows in that session's mode line.

### DM-3: the mode line and the mode question

Base: `main` after checkpoint 2 (it needs H1, L1 and DM-2).

**Files:**
- Create: `plugins/khubaib/lib/mode-hook.mjs`, `plugins/khubaib/lib/mode-hook.test.mjs`,
  `plugins/khubaib/lib/mode-question-brief.md`
- Modify: `plugins/khubaib/hooks/hooks.json`, `plugins/khubaib/lib/mode.mjs` (log a mode
  change), `tests/run.sh`

**Interfaces:**
- Consumes: `host.read`, `host.reply`, `host.attended`, `log.append`, `stateDir`, `getSession`,
  `lastForRepo`, `resolveMode`, `overridesText`, `timeLeft`.
- Produces: `modeNote(input: object, env: object, now: Date): { kind: 'context', text: string } | null`,
  where `input` is what `host.read` returned. The hook passes the decision to `host.reply`. The
  text is one line. The first row that applies wins, in this order:

| # | Case | The line |
|---|---|---|
| 1 | `UserPromptSubmit` and the prompt starts with `/` | No line (`null`), as the router does. A slash command, `/khubaib:mode` itself included, is never held up |
| 2 | A mode is set | `Delivery mode: <mode><overrides><deadline><plan>. The owner set these knobs; they come before any installed method skill: <knobs>. Run /khubaib:mode for what each means.` |
| 3 | Not set, and `attended()` gives `unattended`, on either event | `Delivery mode: standard (nobody to ask). Say so in the PR body.` |
| 4 | Not set, `SubagentStart` | `Delivery mode: not set in this session. Tell your parent; do not ask and do not pick one.` |
| 5 | Not set, `UserPromptSubmit` | `Delivery mode: not set<reason>. Reading and answering need no mode. Before the first change (an edit, a write, a commit, or starting a builder agent), ask which mode through AskUserQuestion, naming the brief <absolute path of mode-question-brief.md>. First option: "<first> (Recommended)". Then the other modes. Then run /khubaib:mode <mode>.<last sprint>` |

  The parts of row 2:
  - `<overrides>` is a space and `overridesText(state)` when there are overrides, else nothing.
  - `<deadline>` is `, ` and `timeLeft(...)` when the state has a deadline, else nothing. A
    deadline that has passed reads `, deadline passed`.
  - `<plan>` is `, plan <planFile>` when set, else nothing.
  - `<knobs>` is all 16 knobs as `knob=value`, comma separated, in `KNOBS` order.

  The parts of row 5:
  - `<reason>` is empty, or ` (the saved mode could not be used: <reason from getSession>)`
    when a file was set aside (O6).
  - `<first>` is the mode last used in this repo, with ` (last used in this repo)` in the
    option's description, not its label. With no last mode it is `standard`. The label must end
    in `(Recommended)`, or the `ask-evidence` guard sends the question back.
  - `<last sprint>` is empty unless the last mode was a `sprint` with a deadline. Time left:
    ` The last sprint has <time left>; offer it with that deadline.` Passed:
    ` The last sprint deadline has passed; offer no deadline.` A deadline is never reused without
    the question.
  - "Before the first change" is O7. It refines the design's ruling 2, which asked before any
    work. It is text the agent follows: nothing in step 1 checks it, and the PR body says so.
  - `unknown` from `attended()` gets row 5, as an attended session does (O3a).

  A hook input with no usable `sessionId` is a fault of the hook, not a store problem: one line
  on stderr and exit 1, and the prompt goes ahead.
- Each run calls `append` once with `hook: 'mode'`, `decision: 'context'` or `'allow'`, the row
  number as `rule` (`row-1` to `row-5`), and `attended` and `attendedSource` when row 3 or row 5
  was decided by them. When `getSession` set a file aside, one more line is written with
  `decision: 'store-set-aside'` and `rule` set to the reason code (`parse`, `version` or
  `knob`), never the file's path (O6: "shown once and logged"). `mode.mjs` logs one line when a
  mode is set, with the mode's name as `rule` and no arguments.
- `mode-question-brief.md`: the fixed brief, in the short shape of W1-2, which is merged by
  now. Its `## Context` lists the four modes and what each is for, its `## Examples` gives
  one line per mode on a piece of work it fits, and its `## Question and recommendation` says
  where the knob values come from. All three sections are needed: W1-2's short brief has three
  since his ruling. It holds no `file:line`
  reference and no code fence, so the guard accepts it as a short brief. A mode is a preference,
  which is what the short brief is for.
- `hooks.json`: append `{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/lib/mode-hook.mjs\" --tool claude", "timeout": 5 }`
  as the second hook of the one `UserPromptSubmit` group and of the one `SubagentStart` group.
  The router stays first.
- A fault in the hook prints one line to stderr and exits 1. It never exits 2.

- [ ] **Step 1: failing tests.** One per row of the table above, asserting the line's start and
      the named parts, and these for the order and the rulings:
  - With `OUTERKIT_UNATTENDED=1` and a `claude-desktop` entrypoint, no mode gives row 3, on
    `SubagentStart` too (M3-c).
  - An `sdk-cli` entrypoint with no signal and no mode gives row 3.
  - A `t3-code` or `claude-desktop` entrypoint with no signal and no mode gives row 5.
  - A set mode wins over an unattended run.
  - A set-aside file gives row 5 with the reason in it.
  - A set `sprint` whose deadline has passed holds `, deadline passed`.
  - A set mode with no overrides reads `Delivery mode: standard. The owner` with no double space.
  - Build the question row 5 describes, with the label `<first> (Recommended)` and the fixed
    brief's path, and give it to `briefProblems` from `ask-evidence.mjs`. It returns `[]`, with a
    last mode and without one.
  - A missing `sessionId` exits 1 and prints one line.
  - The line never holds a newline.
  - One log line is written per run, and it holds no prompt text. A set-aside file adds one
    line with `store-set-aside` and a reason code, and no path.
  - `briefSize` of the fixed brief is `short`.
- [ ] **Step 2:** `node --test plugins/khubaib/lib/mode-hook.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** implement and wire `hooks.json`.
- [ ] **Step 4:** add the two new hook commands to the expected list in `tests/run.sh` (13
      plugin hook commands), and let its path pattern accept `skills/` and `lib/`. The
      router-shape check still passes as written, because each event keeps one group whose first
      hook is the router. Add one run of the mode hook through its `hooks.json` command, via a
      copy and via a link, as the other hooks have.
- [ ] **Step 5:** run both suites. Expected: PASS. State the byte count of the longest mode line.
- [ ] **Step 6: live check**, headless, with a renamed copy of the plugin in a throwaway folder,
      `OUTERKIT_STATE_DIR` set to a temp folder and `--include-hook-events` on every call. The
      first call's session id is taken from the stream and the next two resume it.
  1. First call with `OUTERKIT_UNATTENDED=1`, any prompt: the hook's output for
     `UserPromptSubmit` is row 3.
  2. Second call, resumed, the prompt `/<copy name>:mode poc`: the session's store file exists.
  3. Third call, resumed, `--allowedTools Agent`, a prompt that starts one subagent: the hook's
     output on `UserPromptSubmit` and on `SubagentStart` both start `Delivery mode: poc` (M3-a).
     Allow only that one tool. Never use a bypass mode.
  Report each result in the PR body. If the stream does not show a hook's output, read it from
  the log and say so.
- [ ] Row 5 and the mode question can't be seen headless. They are observed in a T3 Code thread
      after this PR is merged and the plugin is updated: the log has the mode hook's line for a
      prompt and for a subagent (M3-e). The coordinator records the result in the state note.
- [ ] **Step 7:** commit, push, open the PR.

### W1-3: a cap on send-backs

Base: `main` after checkpoint 2 (it needs F1, H1 and L1).

Ruled in O4, and asked again after the review: one send-back per check per turn. The tool's own
field, `stop_hook_active`, is true after any stop hook continued the turn, another plugin's
included (the hooks page, read by the reviewer on 2026-12-17). It cannot tell outerkit's two
checks apart. So each check keeps its own small marker.

**Files:**
- Create: `plugins/khubaib/skills/adhd-replies/scripts/sendback-cap.mjs`,
  `plugins/khubaib/skills/adhd-replies/scripts/sendback-cap.test.mjs`
- Modify: `summary-block.mjs`, `ask-via-tool.mjs` and their tests in the same folder,
  `plugins/khubaib/skills/adhd-replies/SKILL.md` (the sentences in rules 3 and 5 that say "every
  time")

**Interfaces:**
- Consumes: `stateDir`, `checkSessionId`, `readJson`, `writeJsonAtomic`, `prune`, `StateError`,
  and `sessionId`, `promptId` and `stopActive` from `host.read`.
- Produces: `sendbackGate(hook: string, input: object, env: object, now: Date): { allowed: boolean, by: 'marker' | 'field' }`.
  A hook calls it only when it wants to send a reply back.
  - One marker file per check per session: `<stateDir>/sendback/<sessionId>.<hook>.json`,
    shaped `{ promptId }`. The two checks run at the same moment and never share a file.
  - The marker's `promptId` equals the input's: this check already sent a reply back in this
    turn. `allowed` is `false`.
  - Otherwise it writes the input's `promptId` to the marker, and `allowed` is `true`.
  - With no usable `sessionId` or `promptId`, a marker that can't be read, or a state folder
    that can't be written, it keeps no marker and falls back to the tool's field: `allowed` is
    `stopActive !== true`, and `by` is `'field'`. That is at most one send-back a turn for all
    checks together. It is a recovery path chosen on purpose, the comment at that spot says so,
    and the catch names `StateError` and the write error only.
  - It calls `prune(<stateDir>/sendback, 30, now)` when it writes (O10).
- When a hook wants to send back and `allowed` is `false`, it returns a `stand` decision whose
  notice names the check and the rule still broken, and logs `sendback-capped`.
- Both scripts read `stop_hook_active` today only to change the wording of their message
  (`summary-block.mjs:119`, `ask-via-tool.mjs:175`). That wording branch goes.
- Every test passes an `env` whose `OUTERKIT_STATE_DIR` is a temp folder, the existing tests
  included, so no test writes to the real state folder.
- An unattended run is unchanged (criterion A4).

Claude Code's own cap of 8 consecutive send-backs stays behind this.

- [ ] **Step 1: a live check first.** The marker rests on one fact not yet seen: that the `Stop`
      input carries the same `prompt_id` on the first stop and on the stop after a send-back in
      the same turn. In a throwaway folder with a renamed plugin copy, run one headless prompt
      whose reply the summary check sends back, with `--include-hook-events`, and compare the
      two `prompt_id` values. Report both in the PR body. If they differ, stop and ask: the
      marker needs another key.
- [ ] **Step 2: failing tests.** In `sendback-cap.test.mjs`: a first call in a turn is allowed
      and writes the marker. A second call with the same `promptId` is refused. A call with a
      new `promptId` is allowed again. Two checks keep two files, and one check being refused
      does not refuse the other. With no `promptId`: allowed when `stopActive` is false, refused
      when true, and `by` is `'field'`. With a read-only state folder: the same. In each hook's
      own test: a broken reply is sent back once, the same reply in the same turn then stands
      with a notice that names the rule, for a `claude-desktop` and for a `t3-code` entrypoint
      (M3-d), and the capped decision is in the log. With `stopActive` true and no marker for
      this check, the check still sends back: another hook's send-back does not use up this
      one's. An unattended run behaves as its existing tests say.
- [ ] **Step 3:** run the three test files. Expected: the new tests FAIL.
- [ ] **Step 4:** implement, then the rule text.
- [ ] **Step 5:** run both suites. Expected: PASS. State the byte counts if a `description:`
      line changed.
- [ ] **Step 6:** commit, push, open the PR.

### DM-4: skills and docs follow the mode

Waits for checkpoint 3. Base: `main` once DM-1 to DM-3, W1-2 and W1-3 are merged.

**Files, all modified:**
- `plugins/khubaib/skills/pr-pipeline/SKILL.md`: a short "Delivery mode" section that says the
  mode line carries the knob values and `/khubaib:mode` prints the one table. Sections 2 to 5
  each name the knob they follow (`prSize`, `mockup`, `plan`, `tests`, `localChecks`, `docs`,
  `uiEvidence`, `reviews`, `reviewAt`, `builder`, `codeReviewer`, `uiReviewer`, `effort`).
  Section 5 says a reviewer runs at the mode's `effort`, and that anything above the mode's tier
  table is asked first. Section 4 gains the PR body lines: the output of
  `prBodyLine`, then `Skipped in <mode>:` with one bullet per skipped thing, or
  `Skipped in <mode>: nothing`. In `standard` and `critical` the list appears only when it has an
  entry.
- `plugins/khubaib/skills/pr-pipeline/SKILL.md`, new section "Decisions in a batch mode": the six
  bullets of the design's section of that name, in the same words.
- The same file, new section "Deadlines": the plan in `sprint` is made against the time left and
  carries a cut list he approves with it. When the time left no longer fits, cut from the list in
  order, write each cut into the README as future work, and report the cuts at the next batch.
  Quality knobs are not turned down to save time. When the list is used up and the time still
  does not fit, stop and ask.
- The same file, two more rules from the design's "Setting a mode": a session that starts
  another writes the mode into its brief, and a brief that names no mode leaves the new session
  to ask. A PR body states the mode in force when the PR is opened, and names a change of mode
  made while that slice was in progress.
- `plugins/khubaib/skills/fe-quality-bar/SKILL.md`: one line pointing `mockup` and `uiEvidence`
  to the mode.
- `plugins/khubaib/skills/adhd-replies/SKILL.md`, rule 5: the brief follows the `brief` knob, and
  the mode question uses the fixed brief.
- `home/CLAUDE.md`: the three rows of the design's "Rule text that changes" for "Who decides",
  "Cost" and "Findings outside the current work". Quote the old and new text in the PR body.
- `README.md` (a "Delivery mode" section), `docs/SPEC.md` (one bullet),
  `plugins/khubaib/.claude-plugin/plugin.json` (description).

Note for the builder: he marked `pr-pipeline` and the "Cost" section personal (O13). This task
edits them where they are. M2b splits `pr-pipeline` afterwards (gate G9, ruled), so this task
keeps its knob pointers inside sections 2 to 5.

- [ ] **Step 1: failing checks in `tests/run.sh`.** No skill file holds a copy of the knob table:
      none of them contains the phrases `Batch at slice end`, `Only logic that can break` or
      `Touched packages`. `pr-pipeline/SKILL.md` contains `Skipped in`, `Deadlines` and each of
      the 13 knob names listed above. `README.md` names `/khubaib:mode`.
- [ ] **Step 2:** run `bash tests/run.sh`. Expected: the new checks FAIL.
- [ ] **Step 3:** edit the files.
- [ ] **Step 4:** run both suites. Expected: PASS. State the byte counts of `home/CLAUDE.md` and
      of the skills' `description:` lines before and after (M3-f).
- [ ] **Step 5:** commit, push, open the PR.

Known limits, to say in the PR body: step 1 cannot check that he and not the agent set the mode,
nor that a mode was followed (design, "Known limits").

### W1-1a: the router's labelled set, today's rates and a scored candidate

Ruled in O5: 120 prompts, half held out, and a scored word match measured before any model call.

**Files:**
- Create: `plugins/khubaib/skills/skill-router/scripts/eval/prompts.jsonl`,
  `plugins/khubaib/skills/skill-router/scripts/router-eval.mjs`,
  `plugins/khubaib/skills/skill-router/scripts/router-eval.test.mjs`,
  `plugins/khubaib/skills/skill-router/scripts/score.mjs`
- Modify: `plugins/khubaib/skills/skill-router/scripts/route.mjs` (export `matchedTags`, no
  change in behaviour), `docs/skill-router-verification.md` (the numbers)

**Interfaces, produced:**
- `prompts.jsonl`: at least 120 lines, each `{ "prompt": string, "tags": string[], "split": "tune" | "held" }`,
  half in each split. `tags` are the tags a careful reader would want and may be empty. Written
  for this file. No text copied from his sessions, no names, no paths, no secrets. It holds at
  least 5 prompts per tag, at least a fifth with no tag, ten paraphrase triples (three wordings
  of one task, same tags), three cases of text that is not from the owner (an automated notice,
  a pasted log, a tool result), and three shaped like the known failures: a long task brief that
  drew 8 tags, a follow-up that drew 9, and a status message with no UI work that drew UI
  skills.
- `evaluate(pick: (prompt: string) => string[], set: object[]): { wrongTagRate, missRate, unwantedNoteRate, perTag: Record<tag, { precision, recall }>, worst: object[] }`.
  `wrongTagRate` is returned tags that were not expected, over all returned tags. `missRate` is
  expected tags that were not returned, over all expected tags. `unwantedNoteRate` is the share
  of prompts with no expected tag that still drew one.
- `matchedTags(prompt: string, inv: object): string[]`, exported from `route.mjs`. It is the
  expression on `route.mjs:49` moved into a function, and `route()` calls it, so there is one
  copy and the eval measures the real router. Every existing router test passes unchanged.
- `scoredTags(prompt: string, inv: object, opts: { minScore: number, margin: number, maxTags: number }): string[]`,
  in `score.mjs`. A tag's score is its count of distinct trigger hits. A tag is returned when
  its score reaches `minScore` and is within `margin` of the best, up to `maxTags`. It is
  measured here and not wired into the hook: switching the router is gate G2.

- [ ] **Step 1: failing tests.** `evaluate` on a three-prompt fixture returns the hand-computed
      rates. The set has at least 120 lines, half per split, each parses, every tag exists in
      `skill-inventory.json`, and the counts above hold. The current router's `wrongTagRate` on
      the `tune` split is not above the baseline recorded in the test (a ratchet). `scoredTags`
      on a hand-made inventory returns the hand-computed tags for three prompts. No test tunes
      on the `held` split: the options for `scoredTags` are fixed in a constant before the held
      numbers are computed.
- [ ] **Step 2:** run. Expected: FAIL.
- [ ] **Step 3:** write the set and the code. Choose `scoredTags` options on the `tune` split
      only, and commit them in their own commit before the commit that records any `held`
      number. The PR body cites both commits, so the order can be checked. Record in the test and in `docs/skill-router-verification.md`, for today's router
      and for the scored one, on the `held` split: wrong-tag rate, miss rate, unwanted-note
      rate, and the tags drawn by the three known bad cases.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The labels are a judgement, so the PR body asks him
      to read the set.

### W1-2: two sizes of brief

Base: `main`. First in lane C, in Round 1.

**Files:**
- Modify: `plugins/khubaib/skills/adhd-replies/scripts/ask-evidence.mjs` and its test,
  `plugins/khubaib/skills/adhd-replies/SKILL.md` (rule 5), `README.md`, `docs/SPEC.md`
- Create: `docs/adr/0005-two-sizes-of-brief.md` (`proposed`)

**Ruled 2026-12-17, the short brief's shape.** His words: "Option 1 with Context, examples,
question and recommendations and why". Option 1 was two sections with the two send-back checks.
The writer reads his answer as three sections, and that reading is his to correct:

- A short brief has three sections, `## Context`, `## Examples` and
  `## Question and recommendation`, all filled under the existing filler rule. `## Examples`
  holds at least one concrete case of what the question is about. The last section says which
  option is recommended and why; a script can check that it is filled, not that the reason is
  good.
- It is for a question of fact or preference: a name, a wording, an order, which of two ready
  options.
- The guard can't judge meaning. It sends a short brief back in two certain cases: the brief or
  the question holds a `file:line` reference to a source file, or the brief holds a code fence.
  Either marks a problem or a code decision, which needs the full brief. The reference pattern
  names the extensions, so `example.com:8080` and `v1.2:3` do not match:
  `[\w./-]+\.(mjs|cjs|js|jsx|ts|tsx|json|sh|py|rb|go|rs|java|kt|swift|sql|css|scss|html|yml|yaml|toml):\d+`.
- A brief with all five sections is a full brief, as today.

**Interfaces, produced:**
- `SHORT_SECTIONS = ['Context', 'Examples', 'Question and recommendation']`
- `briefSize(text: string): 'full' | 'short' | null`. Four sections belong to the full brief
  alone: "Problem and evidence", "Cause in code", "Standard fix and reference" and "Exact
  change". `full` when any of the four is present. `short` when `## Context` is present and none
  of the four are. Otherwise `null`.
- `sections(text)` today recognises only the five full headings (`KEYS`,
  `ask-evidence.mjs:15-16`). It must also recognise `Context` and `Examples`.
- `briefProblems(question, cwd)` keeps its signature. For a short brief it returns the section
  problems of the three short sections, plus `a short brief can't carry a code decision (found
  <what>): write the full brief` when one of the two certain cases holds.
- The deny text names both sizes.

This task is merged at checkpoint 1, before H1 moves `ask-evidence.mjs` onto the host edge.

- [ ] **Step 1: failing tests.** A short brief with all three sections filled and a fact question
      passes. A short brief with a `file:line` reference in the brief is sent back, and so is one
      where the reference is in the question. A short brief with a code fence is sent back. A
      short brief with `## Context` saying `n/a` is sent back. A short brief that mentions
      `example.com:8080` passes. A full brief behaves as before: every existing test passes
      unchanged. A file with neither shape reports the five full sections as missing, as today
      (criterion A10).
- [ ] **Step 2:** run. Expected: the new tests FAIL.
- [ ] **Step 3:** implement, then the rule text and the ADR.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR.

### W1-5, W1-6, ADR-0004, D10: four docs PRs

One builder, one PR each, in this order: W1-5, W1-6, D10, and ADR-0004 last, after H1's first
commit has fixed the host edge contract it records.

**W1-5, one notes home per repo (ruling F2).**
- Modify: `home/CLAUDE.md`, section "Pass context between agents through files". The bullet that
  starts "Put these files in the project's `.agent-notes/`" becomes: notes go in the main
  checkout's `.agent-notes/`, which is the first path `git worktree list` prints, also when the
  work runs in a worktree, so a note outlives the worktree. The same change in the "Usage
  limits" section's parked-log bullet.
- [ ] Check which `tests/run.sh` lines read `home/CLAUDE.md`, run both suites, state the byte
      count before and after, open the PR.

**W1-6, `docs/support.md`.**
- Create: `docs/support.md`. It opens with the support statement of O11: macOS and Linux,
  Claude Code 2.1.345 or later, and every other tool "not supported yet" until it has its own
  live result. Then one table, a row per behaviour per tool and per launcher: tool, started by
  (`T3 Code` or `directly`), tool version, state, strength, last seen firing, evidence, source.
  - State is one of the four of D13: `verified`, `configured`, `unsupported`, `failed`.
  - `verified` needs a dated live result on a named tool version (O9), by the one rule in
    Part 1 ("Proof: one rule"): a `setup doctor --live` result. A vendor page alone, a log read
    by a person, or a live test run by hand gives `configured`.
  - The file's first line says the table is a dated record of what was run on the maintainer's
    machine, and that `setup doctor` shows the state of the reader's own.
  - Strength is `blocks`, `feedback`, `advisory` or `none`. A rule that exists only as text is
    `advisory` in every tool.
  - Evidence names its kind: a fixture from a recorded input, a contract test, a headless run
    with hook events, the log read after a thread, or documentation only.
- Rows today, all `configured`, since `doctor --live` does not exist yet. Claude Code started
  directly: the live results of Part 6 and the test suites. Claude Code started by T3 Code
  0.1.16: the reply check was seen firing on 2026-12-18. Grok Build started by T3 Code: a project
  hook fired and blocked on 2026-12-18; outerkit is not installed there. Codex and OpenCode: not
  supported yet, vendor pages only, and under T3 Code not tested.
- Modify: `README.md` (one link).
- [ ] Add a check to `tests/run.sh`: a row that reads `verified` has a date, a tool version
      (or "version not recorded"), and an evidence kind other than documentation only. A
      `verified` row must have evidence that starts with `setup doctor --live`, whatever its tool
      and launcher. Run it with one failing sample, open the PR.

**ADR-0004, the architecture.**
- Create: `docs/adr/0004-shared-hook-core.md`, `proposed`. It records D1 in his words, the three
  foundations (state folder, host edge, log) with the host edge contract of H1, attended
  detection as he ruled it (O3, O3a), the writer's reading of "path for new providers" as the
  three one-entry tables and a five-step recipe for adding a tool or provider, the non-goals
  (D12, no T3 Code adapter, no capability schema, no daemon), the four states and two columns
  (D13, O9), the order (O2, D3), and what the assessment and the evaluation rejected and why,
  with links to their sections.
- [ ] Open the PR. Only he accepts it.

**D10, park four items.**
- Modify: `docs/SPEC.md`, "Build order" and wherever the dev container, the Lima VM,
  `skills.lock` and `setup update` are promised: mark each as parked on 2026-12-17, with his
  answer quoted.
- Base: `docs/spec-manual-sync` while PR #53 is open, because it edits the same file. `main`
  once it is merged.
- [ ] Run `bash tests/run.sh`, open the PR. Word the `setup update` entry as the third-party one
      (`skills.lock`). Say in the body that PR #38's `./setup update` is outerkit's own release
      lock and is not parked (gate G5, ruled).

### R-1: packaging research (for gate G3)

No PR. Read only. Output: `<main checkout>/.agent-notes/finding-packaging-2026-12-17.md`, then a
brief and one question to Khubaib.

- [ ] Read how the installed superpowers plugin packages for other tools: its per-tool folders
      and install commands, from its files in `~/.claude/plugins/cache/`.
- [ ] Read the current vendor pages of Codex, Grok Build (Cursor's pages redirect to it) and
      OpenCode on plugins, skills folders and rules files. Record the date and version read.
- [ ] Answer for each of the four tools, each with its source and a label of read or tried:
      where does it read a user-level rules file and skills, can it be linked from a folder
      outside the tool, what does an install change on his machine, what does an uninstall
      leave, and does it load those when T3 Code runs it (T3 Code gives each instance its own
      config folder).
- [ ] Test the shared locations first, before any per-tool link. The reviewer read on
      2026-12-17 that OpenCode reads skills from `~/.claude/skills` and `~/.agents/skills` and
      falls back to `~/.claude/CLAUDE.md` when there is no global `AGENTS.md`, and that Grok
      Build reads `~/.agents/skills/` and Claude Code plugins. Codex reading `~/.agents/skills`
      came from a search summary and is not verified. If one set of links into
      `~/.agents/skills` and a global `AGENTS.md` covers three of the four tools, M2b shrinks to
      those links and their `doctor` rows. Outerkit's skills live inside a Claude plugin, not in
      `~/.claude/skills`, so a tool's fallback to Claude's folder does not see them by itself.
- [ ] Re-read Codex's hooks page on plugin hooks. The reviewer read that an enabled plugin can
      bundle hooks and that plugin hooks must be reviewed and trusted before they run. Record
      the trust step: it is part of the install route.
- [ ] Answer once: can the source be two folders, baseline and personal, linked side by side
      into each tool (O12).
- [ ] Try nothing in his live settings of any tool.
- [ ] Ask gate G3 with both routes and a recommendation.

### R-2: how a hook calls a model (for gate G2)

No PR. Needs W1-1a merged. Output:
`<main checkout>/.agent-notes/finding-router-model-call-2026-12-17.md`, then a brief and the
questions of G2.

- [ ] One route exists: a command hook that starts a second headless Claude. A prompt-type hook
      cannot add context and is struck from the list. Confirm both against the current hooks
      page and record the page date.
- [ ] The evaluation measured that route on his setup: 2.66, 2.78 and 2.69 seconds, about 45,000
      tokens of context per call. Re-measure on 20 prompts of the `held` split in a throwaway
      folder with a renamed plugin copy: the median and the slowest time, the usage per call,
      the wrong-tag rate, and what happens on a timeout.
- [ ] Count how often the scored match is unsure on the `held` split (no tag reaches
      `minScore` on a prompt of five words or more, or two tags tie). That is the share of
      prompts a cascade would send to a model. State the cost if only those go.
- [ ] Say what could not be tried, the T3 Code thread among them if so.
- [ ] Ask G2 with three rows on the `held` split (today, scored, model-ranked): wrong-tag rate,
      miss rate, added seconds per prompt, added tokens per prompt.

### W1-1b: the router's next form (after G2), in outline

The bar, from criterion A9: the wrong-tag rate is at most half of today's and at most 10% on
the `held` split, and the long task brief draws at most 2 tags.

- If the scored match meets the bar: it replaces the word match, no model is called, and he
  decides at G2 whether D8 still stands.
- If only the model route meets it, or he keeps D8: fixed whatever the route, the hook never
  blocks a prompt, a failed or slow call falls back to the word match and says so in the note,
  the second Claude never runs the router again (a variable guards it), it runs with
  `OUTERKIT_UNATTENDED=1`, it has a 5 second limit, and CI calls no model and runs the labelled
  set on recorded answers.
- Whatever the outcome, this is the task that next touches the router, so it moves the
  router's cache from Claude Code's plugin data folder (`inventory.mjs:92-96`) into the state
  folder, and reads the old place for one release (V18).
- ADR 0006 records the outcome. Tasks are written when G2 is ruled.

---

## Part 5. Outlines

Planned as tasks when each is next. Each entry says what is fixed and what its first task must
find out.

### M2b: rules text and skills in all four tools

| | |
|---|---|
| Goal | Claude Code, Codex, Grok Build and OpenCode each load outerkit's rules text and skills, also when T3 Code runs them |
| Fixed | No hooks in this item. Two source folders, baseline and personal, following his table in section 5 of the decision log (O12, O13). Links, no generated copies. Every target is backed up before it is replaced and removed by `setup uninstall`. A `doctor` row per target. ADR 0011 |
| Not built here | A registry, a precedence resolver, a per-project profile, a list of routed skills outside the tracked inventory. Those are M2c's design (O12, O14) |
| Known limit | Grok Build keeps user rules in its app, not in a file. Its row reads `unsupported` with the reason |
| Gates | G3 (packaging). G9 is ruled: `pr-pipeline` is split here, sections 2 to 5 to the baseline skill with the knob pointers DM-4 added, sections 1, 6 and 7 to the personal file, no rule changing meaning. DM-4's four delivery mode additions and "Common traps" are baseline too (ruled) |
| First task | Split `home/CLAUDE.md` by his section table without changing a rule's meaning, and state the byte counts |
| Evidence | Per tool: the link resolves (`configured`), then one thread under T3 Code in which the tool lists a skill, dated. Loading rules text and skills writes no log line, so `setup doctor` can't find it: these rows read `configured` with the date and "seen by hand", and move to `verified` only on a `setup doctor --live` result (Part 1, "Proof: one rule"). This whole item waits for the design interview of 2026-12-18 |

### M6: hooks per tool

Order: Codex, then the git and CI backstop (D3), then Grok Build, then OpenCode.

| | |
|---|---|
| Before any code for a tool | A contract test for that tool, written from hook inputs recorded from a real run of it and scrubbed. For Codex also the live tests the assessment lists (U2 to U5, U11), whether `session_id` survives a resume, and whether hooks run under `codex app-server`, which is how T3 Code starts Codex (T3 Code source, `codexLaunchArgs.ts` at `727ae1b`, read by the second reviewer). Fixtures are recorded from that path. `codex exec` is checked second |
| Codex | A `codex` entry in `lib/host.mjs`. Its hook input already uses Claude's field names (its hooks page, read by the reviewer on 2026-12-17), so the entry is its `caps` and one mapping: Codex's per-turn id is `turn_id`, with no `prompt_id` (its hooks page, read 2026-12-17), and the entry maps it to `promptId`, or W1-3's marker never works there. The same page lists `permission_mode` on `PreToolUse` and `Stop`: the first thing to check for G8's open point, whether a hook can see Codex's approval setting. It is not known that it maps to the approval policy. Codex asks for a new trust review when a plugin update changes a bundled script (same page), so each outerkit release needs one manual step in Codex: `doctor` reads a hook that is present but not trusted as `configured`, and M5's release notes say so. `PreToolUse` can deny and cannot ask, so `reply` writes a deny and reports `weakened`. How plugin hooks are installed and trusted is re-read in R-1 and is part of G3's answer. "Ask first" becomes a deny with the reason, unless the hook can prove Codex's own prompt will show (G8, ruled). ADR 0010 |
| Backstop | A git hook and a CI check run the same gates on commits made by hand (D4, ADR 0007). A real finding blocks in both. A gate's own fault blocks an agent and warns him, and CI decides (O8). PR #38's `repo-init` is folded in (D11) |
| Grok Build | Moved ahead as its own item, GB, below. What stood here described the Grok terminal app, which T3 Code does not use |
| OpenCode | No command hooks. A small JavaScript plugin turns OpenCode's event into the host edge's plain object and runs the same Node scripts. No rule moves into that plugin. First task: which of its two plugin APIs his install uses, and whether a user's OpenCode plugin loads in the server T3 Code starts through OpenCode's SDK (T3 Code source, `provider-opencode`, seen in search by the second reviewer), not only in its terminal app |
| Acceptance | Every behaviour row for the tool in `docs/support.md` has a state, a strength and a source. `verified` follows the one rule in Part 1: for Codex, Grok Build and OpenCode that is `setup doctor --live` only, so in M6 their rows read `configured` with a "last seen firing" date, started directly or by T3 Code (ruled 2026-12-17). Where the tool is weaker, the row names the fallback, and a test per weakened decision shows `weakened` in `reply`, in the log and in the table |

### GB: Grok Build's guardrails under T3 Code

Placed right after M1 and M2 by his ruling of 2026-12-18. An outline: its first task writes the
tasks.

| | |
|---|---|
| What it is | Under T3 Code, Grok Build is the Cursor agent (provider id `cursor`). Its hooks load from `<project>/.cursor/hooks.json` and `~/.cursor/hooks.json`, `{"version": 1, "hooks": {...}}` (vendor docs at docs.grok.com/build/agents-window/hooks, read 2026-12-18) |
| Seen live, 2026-12-18 | In a T3 Code thread started by command, a project-level hook file was loaded and its hook fired. `sessionStart`, `beforeSubmitPrompt`, `preToolUse`, `beforeShellExecution` and `stop` fired. The hook blocked a marker command with its message and let another pass. The hook process held T3 Code's variables |
| Fixed | A `cursor` entry in `lib/host.mjs`: its `read` maps the tool's fields (snake_case, close to Claude's: `hook_event_name`, `session_id`, `tool_name`, `tool_input`, `transcript_path`, `cwd`, and `command` on the shell event), its `reply` writes `permission` with `agent_message` and `user_message`, and `followup_message` for a send-back. The gates do not change. `setup` writes outerkit's entries into `~/.cursor/hooks.json`, backing it up first, and `setup uninstall` removes only its own entries |
| Must hold | The hook input carries `user_email`. It is never logged and never kept in a fixture: the fixture scrub names the field. Failures fail open by default, so every entry whose fault must block sets `failClosed: true`. The tool's own limit is 5 follow-ups per script; outerkit's cap of one per check per turn (W1-3) still applies |
| First task, before any code | Record real inputs for each event it will use, scrubbed. Then test what was not tested: a user-level hook file (where outerkit installs), `ask` on a shell command in a thread started by command with nobody there, a `stop` follow-up, `afterFileEdit`, `subagentStart`, `failClosed`, and whether the tool has a per-turn id for the cap's marker. Each result decides a row of its `caps` |
| Not in this item | Rules text and skills for Grok Build (M2b, after the design). The Grok terminal app |
| Acceptance | A contract test from the recorded inputs. Each gate that exists for Claude Code either works for `cursor` or its row names why not, with `weakened` shown where a decision is weaker. Rows read `configured` until `setup doctor --live` runs through T3 Code |

### M2c: project setup and guided flow

His product direction (O15), requirements PD1 to PD15 in `product-direction.md`: outerkit started
per project, an interview for an empty repo, a scan with cited sources for an existing one, his
confirmation before setup, per-project suggestions of skills, plugins and MCP servers, a local
page with a copy button where a tool has no question prompt, two mock levels, QA scored against
acceptance criteria, and one guided flow from setup to his review.

| | |
|---|---|
| Fixed | No code before a design he approved. Not a marketplace |
| Work | One design interview with him, a design doc as `proposed`, then its own plan with acceptance criteria per requirement |
| Open before design | How a confirmed profile is stored and who may change it. Whether each step is enforced by code or advised by text. What a score means and how it is checked. Whether agent choice per task replaces or extends the per-mode table. The list of routed skills outside the tracked inventory (O14) |
| Needs | His approval of the design. Ruled 2026-12-18: the design interview runs now, the build follows the base. Plug and play (add without editing the repo, a project layer, a stated order, switches per guardrail) is part of this design and reopens O12 and O14 |

### M5: proof at release

| Item | Fixed by the rulings | First task |
|---|---|---|
| The rest of the log | Two logging-only hooks: one on the `Skill` tool, and a "rules text loaded" check. That check is not built on `InstructionsLoaded` until the event is seen firing reliably: it fired 0 times in a fresh run here (V17). A time per step | Find an event that fires every session and carries what was loaded |
| `setup doctor --live <tool>` | The nine checks of the assessment's section 11.3, the four states and two columns, exit non-zero when a row is `failed`. Its headless runs start with `OUTERKIT_UNATTENDED=1` in a throwaway folder. It writes the support table's rows. Criteria A5 and A6 | One headless canary run that reads the log, to prove the method before writing nine |
| Version and approved release (D7) | `version` in `plugin.json`, a manually triggered release workflow, a GitHub environment that holds the plan token and needs his approval, a rotation date, the run's cost printed. The floor of O11 is checked by `doctor`. Criteria A7 and A8. PR #38's release lock is folded in (D11). ADR 0009 | Read PR #38's design and say what is reused. Its `./setup update` and `outerkit.lock` are kept (gate G5, ruled) |

### M7: the rest

In this order: delivery mode step 2 once step 1 is in use and its spike is done, SkillSpector in
`skill-add` (issue #31, optional, after a check that it runs on his Mac), the project structure
skill after its interviews (G7), then the learning loop from log counts and a page that shows
the log, once the log has data.

Deferred, with the reason: an OpenTelemetry export and an MCP server (D12, no use today), a
capability schema or manifest language (four tools fit in a table), outerkit's own task or
install ids (the host's ids are enough), a database or locks for state (small JSON files and a
rename are enough), Windows (a stated non-goal).

---

## Part 6. What is known, and what this plan did not check

Live-tested by the evaluation on Claude Code 2.1.345, macOS, with a throwaway plugin copy:

- The session id is the same on `SessionStart`, `UserPromptSubmit`, `Stop`, `PreToolUse`,
  `SubagentStart`, a tool call inside a subagent and `SubagentStop`. Subagent lines carry
  `agent_id` and `agent_type`.
- `--resume` keeps the session id.
- `${CLAUDE_SESSION_ID}` and `${CLAUDE_PLUGIN_ROOT}` expand in a plugin command's body. Hooks
  get no session id as an environment variable.
- The `Stop` input holds `session_id`, `stop_hook_active`, `last_assistant_message`, `model`,
  `effort` and `prompt_id`. `UserPromptSubmit` holds `prompt_id` and no `model`.
- A headless child started inside a desktop session has the entrypoint `claude-desktop`. With
  the variable unset it is `sdk-cli`.
- `InstructionsLoaded` fired 0 times in a fresh run and twice in a resumed one.
- A second headless Claude on a small model took 2.66, 2.78 and 2.69 seconds, with about 45,000
  tokens of context.
- Both test suites pass at `main`'s head of that day: 250 and 213, 463 in all. The reviewer
  ran them again and got the same counts. With `AGENT_GUARD_ALLOW_INSTALL=1` set, two safety
  guard tests fail (open issue #55).

Live-tested on 2026-12-18 on his Mac, `t3 v0.1.16`, in a throwaway T3 Code project, on his word:

- `t3 thread start --provider <id> --model <m> --wait --json` starts a thread and waits for it,
  for Claude Code (`claudeAgent`) and for Grok Build (`cursor`).
- Outerkit's reply check fired in the Claude thread, seen by its effect. This is the first hook
  seen firing under T3 Code.
- T3 Code sets `T3CODE_CLI_PATH` and `T3CODE_DESKTOP_HOST_SCOPE` for both providers, and a Grok
  Build hook process receives them.
- Grok Build under T3 Code is the Cursor agent. A project-level `.cursor/hooks.json` loaded, five
  events fired and a hook blocked a command.
- Codex and OpenCode are disabled in his T3 Code. Nothing about them there is tested.

Read in vendor documentation, not run: `--include-hook-events`, the cap of 8 consecutive stop
send-backs, `onFailure: "block"` from 2.1.295, that a prompt-type hook cannot add context, and
every statement in this plan about Codex, Grok Build, OpenCode and T3 Code's settings.

Not checked:

- Only one outerkit hook, the reply check, has been seen firing in a T3 Code thread, and by its
  effect, not from a log. M2 checks all of them.
- Whether a Claude Code hook process, not only the agent's shell, receives T3 Code's variables.
- For Grok Build: `ask`, a stop follow-up, file-edit and subagent events, `failClosed`, and a
  user-level hook file. GB's first task tests them.
- Whether a T3 Code Claude thread offers the Agent tool with a model option. Task 0 checks it.
- Whether `${CLAUDE_PLUGIN_ROOT}` expands in a command's `allowed-tools` line. DM-2 checks it.
- Whether H1 can keep every one of the six scripts output-identical. Its first step builds the
  table that will show it, and a no goes to him.
- Whether the `Stop` input keeps one `prompt_id` across a send-back in the same turn. W1-3's
  first step checks it.
- Whether hook processes receive `CLAUDE_CODE_SESSION_ATTENDED`. H1 records it and uses nothing.
- Whether T3 Code loads a user's rules, skills, hooks or plugins for Codex, Grok Build and
  OpenCode. R-1 reads, M2b and M6 run.
- The cause of any missing hook under the desktop app. Bare `node` on the app's `PATH` is a
  candidate, not a finding (V12).
- The OpenAI model names of P3 come from a summary of a vendor page and from model caches on
  his Mac.
- Sizes, durations and token costs are not estimated. The repo's pace so far was 39 merged PRs
  in 25 days.
- The first reviewer verified nothing about T3 Code, OpenCode's plugin events or Grok Build's
  stop hooks, and did not read the assessment report or PR #38.
- The second reviewer read T3 Code's source for its Claude and Codex drivers only, at `727ae1b`.
  Not read: its Grok Build, Cursor and OpenCode paths. No live T3 Code thread was run.
- Whether a `Stop` send-back that uses `additionalContext` with no `decision: block` continues
  the turn. The existing tests encode it; no reviewer checked it against the hooks page.
- Whether Codex's `permission_mode` reflects its approval policy (G8's open point).
- Whether a hook process can learn Claude Code's version. H1's step 6 records it.
- Grok Build's and OpenCode's hook pages were not read again by the second reviewer.
- The fixes made after the second review have not been reviewed by anyone who did not write
  them.
