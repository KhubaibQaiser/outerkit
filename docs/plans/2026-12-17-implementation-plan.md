# Outerkit implementation plan: friction fixes, delivery mode, and the road after

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` to
> run this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Read Part 2 before
> any task: it says who does what, in which order, and when to stop.

**Status:** proposed on 2026-12-17. Not started. Khubaib reviews it before the build.

**Reviewed by:** a fresh same-provider reviewer (Anthropic), 2026-12-17. Not cross-reviewed
(ruling P2). It raised 5 must-fix and 14 should-fix points. All 19 are corrected in this text.

**Goal:** Ship the ready friction fixes and delivery mode step 1 as small stacked PRs, and carry
every other item of the assessment's order of work as a roadmap whose gates are named.

**Architecture:** The small design Khubaib ruled on (D1): today's Node hook scripts stay the core,
state moves behind one tool-neutral folder function, and every per-tool or per-provider fact sits
in one table so a new one is one entry. No framework, no schema, no daemon.

**Tech stack:** Node 24 built-ins only, `node:test`, bash `tests/run.sh`, git, `gh`. No new
dependencies.

**Specs:**

| Spec | Where | State |
|---|---|---|
| Delivery mode design | `docs/delivery-mode.md` on `docs/delivery-mode` (draft PR #56) | Approved by him 2026-12-17 |
| Assessment report | `docs/architecture/outerkit-independent-assessment.md` on `docs/architecture-assessment` (draft PR #54) | Sections 19, 20 and 23 are the inputs here |
| QA level resolver to reuse | `plugins/khubaib/skills/pr-pipeline/scripts/qa-level.mjs` at `c033cf7` on `feature/qa-level` (PR #41) | Reused, its project-file store dropped |

Read a file on another branch with `git show origin/<branch>:<path>`.

## Global constraints

- Node built-ins only. No new dependencies. Each script keeps the real-path entry check the
  existing scripts use.
- A guard blocks only what is certain. A fault inside a guard prints one line, exits 1 and lets
  the action through. Commit gates fail closed.
- Fail fast everywhere else: a store or a flag that can't be read is an error with a message,
  never a silent default.
- Tests first. A task's first step is its failing test.
- No vendor model name outside `plugins/khubaib/lib/tiers.json`.
- Commit as `khubaibqaiser`, no `Co-Authored-By` trailer, no PR footer. Never push to `main`,
  force-push or skip hooks. Khubaib merges.
- No secrets in code, logs, commits, PR text or notes.
- Do not touch `<main checkout>` beyond `git fetch`, `git worktree add` and
  writing notes in its git-ignored `.agent-notes/` folder. Its `main` is behind and
  `home/settings.json` there has his uncommitted edits. Do not touch his live `~/.claude`,
  `~/.codex` or `~/.t3` settings.
- Always-on text must not grow unnoticed: every PR that edits `home/CLAUDE.md` or a skill's
  `description:` line states the byte count before and after (criterion A12: 9,146 and 4,614).
- If a guard blocks, stop and report its exact message.

## Review focus

Failure modes the specs imply that are most likely to bite. Each has its test in the named task.

1. `${CLAUDE_SESSION_ID}` reaches `/khubaib:mode` unexpanded. The command must refuse and write
   no file named after it. Test in DM-2.
2. A subagent's hook sees a different session id than its parent, so it reads "not set" and asks.
   Checked live in Task 0.2 before any mode code is written.
3. Two hooks send a reply back in the same turn and the count is lost between them. Test in W1-3.
4. A `sprint` deadline passes while a session is open. The mode line must say it passed and the
   next session must not reuse it. Test in DM-1 and DM-3.
5. A short brief is used for a code decision. The guard sends it back when the brief or the
   question holds a `file:line` reference or a code fence. Test in W1-2.

---

## Part 1. Rulings this plan is built on

All from Khubaib on 2026-12-17, through the question tool, in his words.

| # | Decision | His answer |
|---|---|---|
| P1 | What the plan covers | "All of it" |
| P2 | OpenAI reviewer for this build | "No openai review for this one. Use fallback method" |
| P3 | OpenAI reviewer model, on record for later | "gpt-6.3-astra, high (Recommended)" |
| P4 | How gated items are treated | "Rule on the gates now" |
| P5 | Who merges | "You merge, PRs stacked (Recommended)" |
| D1 | Core direction | "Small design but with a path for new providers integration easily e.g. gemini etc. in future" |
| D2 | T3 Code adapter, OpenCode | "Skip both (Recommended)" |
| D3 | Order after the friction fixes | "Codex hooks first" |
| D4 | Gates bind hand-made commits | "Yes, with an ADR (Recommended)" |
| D5 | "Ask first" in Codex | "Codex's own prompt" |
| D6 | Decision log | "Yes, as specified (Recommended)" |
| D7 | Where release live checks run | "GitHub, behind approval (Recommended)" |
| D8 | Router | "Model-ranked router". When it calls a model: "Decide after research" |
| D9 | Brief sizes | "Two sizes (Recommended)" |
| D10 | Dev container, Lima VM, `skills.lock`, `setup update` | "Park all four (Recommended)" |
| D11 | Open PRs | "Fold #38 into the plan" |
| D12 | MCP server, OpenTelemetry export | "Both out for now (Recommended)" |
| D13 | Status states | "Four states (Recommended)" |
| D16 | Packaging for Codex and Cursor | "Research first (Recommended)" |

Three answers differ from the report's recommendation: D3, D5 and D8. The roadmap follows his
answers.

**Call** lines in this plan are the writer's choices and are his to correct. The two that shape
the most code:

- **Call (D1, "path for new providers").** Read as three one-entry tables, and nothing more:
  the hook wire formats in `lib/host.mjs` (Batch 2), the model tiers in `lib/tiers.json` (DM-2),
  and the state folder function in `lib/state.mjs` (F1). Adding a tool or a provider is one entry
  in each, its fixtures and a row in `docs/support.md`. ADR 0004 writes this down as a recipe.
- **Call (state folder).** State lives in one tool-neutral folder, not in Claude Code's plugin
  data folder: `$OUTERKIT_STATE_DIR`, else `$XDG_STATE_HOME/outerkit`, else
  `~/.local/state/outerkit`. Codex and Cursor hooks will find the same files, and no hook depends
  on a variable only one tool sets.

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

### Working folders

- `<main checkout>` is the repo's main checkout, the first path `git worktree list` prints.
  `<worktrees folder>` is where this repo's worktrees are kept. The handoff brief gives both
  paths. They are not written here because this repo is public.
- Each builder gets its own worktree: `git -C <main checkout> worktree add
  <worktrees folder>/<slug> -b <branch> <base>`, after
  `git fetch origin`. `<base>` is the branch named in the task, as `origin/<branch>`.
- Notes go in the main checkout's notes folder (ruling F2):
  `<main checkout>/.agent-notes/`. It is git-ignored. Check with
  `git check-ignore` before the first write.
- The coordinator keeps one state note there, `state-implementation-2026-12-17.md`, and updates
  it at every PR state change: task, branch, PR number, review round, CI, waiting on. A session
  that was summarised reads it first.

### Stacking and merging (P5)

- A stacked PR targets the branch of the PR it builds on. A PR that builds on nothing targets
  `main`. Two PRs may build on the same one (DM-1 and W1-3 both build on F1), so the stack is a
  tree.
- The coordinator never merges. Khubaib merges bottom-up. The repo keeps a branch after its PR
  merges (`delete_branch_on_merge` is off, checked 2026-12-17), so right after a merge the
  coordinator points each PR that was stacked on it at `main` with `gh pr edit <n> --base main`,
  and merges `main` into that branch with a merge commit if needed. Never rebase, never
  force-push. A merged branch is deleted only after every PR stacked on it is retargeted.
- A task that needs another lane's unmerged change waits at a merge checkpoint (see the order
  below). It does not copy the change.
- `tests/run.sh` lines 744 to 749 pin the hook and command counts. Only lane A edits them.
- Shared docs (`README.md`, `docs/SPEC.md`): each PR edits only its own section. A conflict is
  resolved by keeping both sides.

### Asking Khubaib

- Every request for input goes through `AskUserQuestion`, one decision per entry, recommendation
  first and marked "(Recommended)". A brief file comes first and is sent with `SendUserFile`. The
  `ask-evidence` guard enforces it.
- Check plan usage before starting agents. At 80% of any limit, stop and ask.
- A security finding goes to him privately, never into a PR or an issue.
- A defect outside the task is proposed to him as a GitHub issue and filed only on his yes.

### Stop conditions

Stop, write the state note, and ask:

- Task 0.2 fails (the session ids differ).
- A guard blocks an action.
- `main` is red, or a PR can't go green after two fix rounds.
- A task would touch his live settings, or needs a secret.
- The scope of a task changes, or a spec and this plan disagree.

### Lanes and order

```
Step 0   coordinator: Task 0.1 preflight in T3 Code, Task 0.2 session id check
Round 1  A: F1 -> DM-1        B: W1-1a (router eval set)      C: W1-5, W1-6, ADR-0004, D10 (docs)
Round 2  A: DM-2              B: W1-3 -> W1-2                 C: R-1 (packaging research)
Round 3  A: DM-3              B: review fixes                 C: R-2 (model call research)
Checkpoint 1: Khubaib merges what is green. Gates G2 and G3 are asked.
Round 4  A: DM-4              B: W1-1b (router build, after G2)  C: W1-4 (after G3)
Checkpoint 2: Khubaib merges. PR #41 is closed with a link (his ruling 12).
Then Batch 2 (Part 5), in the order of Part 3.
```

| Lane | Chain | Base of the first PR |
|---|---|---|
| A, delivery mode | F1, DM-1, DM-2, DM-3, then DM-4 after checkpoint 1 | `main` if PR #56 is merged, else `docs/delivery-mode` |
| B, friction | W1-1a alone from `main`. W1-3 on F1's branch. W1-2 on W1-3's branch | as stated |
| C, docs and research | Each docs PR alone from `main`. D10 on `docs/spec-manual-sync` if PR #53 is open | as stated |

Why these edges: W1-3 needs `lib/state.mjs` from F1. W1-2 and W1-3 both edit rule 5 of
`adhd-replies/SKILL.md`, so they share a chain. DM-4 edits the same rule and `home/CLAUDE.md`, so
it waits for checkpoint 1.

### Khubaib's own steps

| When | Step |
|---|---|
| Before the build | Review this plan. Mark PR #56 ready and merge it, so lane A starts from `main` |
| At each checkpoint | Merge the green PRs bottom-up |
| After merges | `claude plugin update khubaib@outerkit`. Rule text in `home/` reaches his sessions only when the main checkout `<main checkout>` is pulled, which is his call |
| After DM-1 merges | Close PR #41 with a link to it |
| Any time | The cross-provider spike of ruling 16. It needs `codex` on his PATH and his sign-in. A `codex` binary already sits inside `ChatGPT.app` (0.178.0-alpha.5), not on PATH and not run |

---

## Part 3. Roadmap: all of it

Order follows ruling F1 ("Friction first"), D15 (delivery mode at the head of wave 2) and D3
(Codex hooks before the backstop). "Planned" means tasks are in Part 4.

| # | Item | State | Waits on |
|---|---|---|---|
| 0 | Preflight and session id check | Planned (Task 0) | nothing |
| 1 | Router: labelled set and baseline | Planned (W1-1a) | nothing |
| 1 | Router: model-ranked build | Planned in outline (W1-1b) | G2: route, model and when, after R-2 |
| 2 | Two sizes of brief | Planned (W1-2) | nothing |
| 3 | Send-back cap | Planned (W1-3) | nothing |
| 4 | Rules file and skills in Codex and Cursor, text only | Outline (W1-4) | G3: packaging, after R-1 |
| 5 | One notes home per repo | Planned (W1-5) | nothing |
| 6 | `docs/support.md` | Planned (W1-6) | nothing |
| 12a | Delivery mode step 1 | Planned (F1, DM-1 to DM-4) | Task 0.2 |
| ADR | 0004, the architecture and its non-goals | Planned (ADR-0004) | his acceptance, as for every ADR |
| D10 | Park four items in the SPEC | Planned (D10) | nothing |
| 8 | Decision log | Outline (Part 5, LOG) | ADR 0008 as `proposed` in its PR |
| 9 | `setup doctor --live claude`, four states | Outline (Part 5) | item 8 |
| 10 | Version and approved release, with PR #38's lock | Outline (Part 5) | G5: PR #38 against D10 |
| 11 | SkillSpector in `skill-add` (issue #31) | Outline (Part 5) | a check that it runs on his Mac |
| 7 | Project structure skill and command | Not planned | G7: an interview per stack |
| 12b | Delivery mode step 2 | Not planned | step 1 in use (design), the spike for its item 8 |
| 14 | Codex hooks, then Cursor and Grok Build | Not planned | G8: live tests U2 to U5 and U11, and D5's route |
| 13 | Git hook and CI backstop, with PR #38's `repo-init` | Not planned | ADR 0007 `proposed`, item 14 first (D3) |
| 15 | Learning loop from log counts | Not planned | data from item 8 |
| 16 | A page that shows the log | Not planned | data from item 8 |

### Gates

| Gate | Question for Khubaib | Asked when |
|---|---|---|
| G1 | Task 0.2 failed: how should the mode reach a subagent | Only on failure |
| G2 | D8: which way the hook calls a model, which model, and when | R-2 has reported |
| G3 | D16: links by `setup`, or a manifest folder per tool | R-1 has reported |
| G4 | The calls in this plan | His review of this plan |
| G5 | PR #38 adds `./setup update` and a lock file. D10 parks `setup update`. Which holds | Before item 10 |
| G6 | Each ADR: accept or change. Only he accepts an ADR | In each ADR's PR |
| G7 | His standard layout per stack | Before item 7 |
| G8 | D5 chose Codex's own prompt, which the report calls experimental. Results of the live tests decide the route | Before item 14 |

### ADR numbers

Fixed here so parallel PRs don't collide. `0003` is taken by PR #38.

| ADR | Decides | Written in |
|---|---|---|
| 0004 | Shared hook core, non-goals (D2, D12), four states (D13), how to add a tool or provider (D1) | ADR-0004 |
| 0005 | Two sizes of brief (D9) | W1-2 |
| 0006 | Model-ranked router (D8), replacing "no model call from any hook" for the router | W1-1b |
| 0007 | Gates bind hand-made commits (D4), reversing ruling 3 of 2026-11-30 | item 13 |
| 0008 | Decision log: fields, privacy, retention (D6) | item 8 |
| 0009 | Versions and an approved release step (D7) | item 10 |
| 0010 | Strictest available per tool, with Codex's own prompt for "ask first" (D5) | item 14 |
| 0011 | One rules file linked as `CLAUDE.md` and `AGENTS.md` | W1-4 |

Every ADR is written as `proposed`.

---

## Part 4. Batch 1 tasks

### Task 0: Preflight and the session id check

Coordinator only. No PR. Results go in
`<main checkout>/.agent-notes/finding-preflight-2026-12-17.md`.

**0.1 Preflight in the T3 Code thread**

- [ ] `echo "$CLAUDE_CODE_ENTRYPOINT"`. Expected: `t3-code`.
- [ ] `claude plugin list --json`: `khubaib@outerkit` is enabled, and its version is `main`'s
      head commit, shortened to 12 characters.
- [ ] The router note is in context for this prompt (it starts `Skill router`).
- [ ] The Agent tool exists and accepts `model: sonnet`. Start one subagent that replies "ok".
      If the tool has no model option, stop and ask.
- [ ] `git -C <main checkout> fetch origin` works, and `gh auth status` is fine.
- [ ] Record the Claude Code version (`claude --version`).

Not checked here: whether the two reply hooks fire in T3 Code. Note any send-back seen during the
build in the state note. That is the observation criterion A2 asks for.

**0.2 Session id check (the design's first task)**

The mode store is keyed by session id. A command, a prompt hook and a subagent's hook must see the
same one.

- [ ] In the scratchpad, copy `plugins/khubaib` to a folder named `sidcheck`, and rename the
      plugin in its `plugin.json` to `sidcheck`. In that copy only, add one script that appends
      `{event, session_id, keys}` to a file in the scratchpad, where `keys` is the list of the
      input's top-level field names, wired to `UserPromptSubmit`, `SubagentStart` and `Stop`. Add
      one command `sid.md` whose body is `Print exactly: ${CLAUDE_SESSION_ID}`.
- [ ] Run three headless calls in an empty throwaway folder. The flag names below are from the
      report's own headless run and are not re-run here: confirm them with `claude --help` first.
  1. `claude -p --plugin-dir <copy> --output-format stream-json --verbose "say ok"`. Take the
     session id from the stream's first event.
  2. `claude -p --plugin-dir <copy> --resume <that id> "/sidcheck:sid"`. The slash command is the
     whole prompt, so it runs as a command.
  3. `claude -p --plugin-dir <copy> --resume <that id> --allowedTools Agent "Use the Agent tool to start one subagent that says hi."`
     Allow only that one tool. Never use a bypass mode.
- [ ] Expected: every logged line, the command's printed id and the stream's id are one id, and
      it matches `^[A-Za-z0-9_-]{1,128}$`.
- [ ] Record three more facts for later tasks: whether the id survives `--resume` (if a resumed
      run gets a new id, "per session" means per run, and the note says so), whether the `Stop`
      input holds `session_id` and `stop_hook_active` (W1-3), and the value of
      `CLAUDE_CODE_ENTRYPOINT` in a `-p` run (DM-3's headless row).
- [ ] Delete the copy.

If the ids differ, or the command prints the text `${CLAUDE_SESSION_ID}`: stop. Gate G1. No
fallback is designed in advance (design, "Constraints").

Limit: this proves Claude Code, not a T3 Code thread. A T3 Code thread can't load a plugin copy.
The T3 Code observation comes after DM-3 is merged and the plugin is updated: the mode line shows
in a T3 Code thread and in a subagent there.

### F1: one state folder

**Files:**
- Create: `plugins/khubaib/lib/state.mjs`, `plugins/khubaib/lib/state.test.mjs`

**Interfaces, produced:**
- `stateDir(env = process.env): string`. `env.OUTERKIT_STATE_DIR`, else
  `join(env.XDG_STATE_HOME, 'outerkit')`, else `join(homedir(), '.local', 'state', 'outerkit')`.
- `checkSessionId(id: unknown): string`. Returns the id when it matches `^[A-Za-z0-9_-]{1,128}$`.
  Otherwise throws an `Error` whose message contains `session id`.
- `readJson(file: string): object | null`. `null` only when the file does not exist. A file that
  does not parse throws, with the file name in the message.
- `writeJsonAtomic(file: string, value: object): void`. Temp file in the same folder, then
  rename, as `writeCache` in `skill-router/scripts/inventory.mjs` does.
- `repoKey(cwd: string): string | null`. Runs `git -C <cwd> rev-parse --git-common-dir`, resolves
  the answer against `cwd` (a main checkout answers with the relative `.git`), takes its real
  path, and returns the first 16 hex characters of that path's sha256. Returns `null` only when
  git's stderr matches `/not a git repository/i`, as `qa-level.mjs` does. Any other git failure
  throws.

The repo's own quality guard blocks swallowed errors. `readJson` returns `null` for a missing
file on purpose: check for the file first, or rethrow everything that is not `ENOENT`, with a
one-line comment saying why. If the guard still blocks, stop and report its message.

- [ ] **Step 1: failing tests.** `stateDir` returns each of the three forms in order.
      `checkSessionId('${CLAUDE_SESSION_ID}')` throws matching `/session id/`. `readJson` returns
      `null` for a missing file and throws matching the file name for `{bad`. `writeJsonAtomic`
      then `readJson` round-trips and leaves no `.tmp` file. Two worktrees of one throwaway repo
      give the same `repoKey`. A non-repo folder gives `null`.
- [ ] **Step 2:** `node --test plugins/khubaib/lib/state.test.mjs`. Expected: FAIL, module missing.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the test. Expected: PASS. Run `bash tests/run.sh`. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR.

CI already runs `plugins/khubaib/lib/*.test.mjs`, so `ci.yml` does not change.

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

**Call.** `--deadline` and `--plan-file` are accepted only with `sprint`. With another mode they
fail. `--plan-file` is the plan that holds the cut list (design, "Deadlines").

- [ ] **Step 1: failing tests.**
  - Each of the four presets deep-equals its column above.
  - Every preset sets every knob to a legal value.
  - An override wins and is marked in `formatMode`.
  - `checkValue('reviews', '2')` returns `2`. `checkValue('reviews', '2.5')` and `'0'` throw.
  - An unknown mode, knob or value throws `ModeError` naming the allowed ones.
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

**Files:**
- Create: `plugins/khubaib/lib/mode-store.mjs`, `plugins/khubaib/lib/mode-store.test.mjs`,
  `plugins/khubaib/lib/tiers.json`, `plugins/khubaib/commands/mode.md`
- Modify: `plugins/khubaib/lib/mode.mjs` (add `main`), `plugins/khubaib/lib/mode.test.mjs`,
  `tests/run.sh`, `plugins/khubaib/.claude-plugin/plugin.json`, `README.md`

**Interfaces:**
- Consumes: F1's `stateDir`, `checkSessionId`, `readJson`, `writeJsonAtomic`, `repoKey`. DM-1's
  `resolveMode`, `parseArgs`, `formatMode`, `ModeError`.
- Produces, in `mode-store.mjs`:
  - `type State = { mode: string, overrides: object, deadlineEnd?: string, planFile?: string, setAt: string }`
  - `getSession(dir: string, sessionId: string): State | null`. File:
    `<dir>/mode/sessions/<sessionId>.json`. A file that does not parse, or that names an unknown
    mode, knob or value, throws `ModeError` matching `/does not parse/`.
  - `setSession(dir: string, sessionId: string, state: State, cwd: string): string`. Writes the
    session file. When `repoKey(cwd)` is not `null`, also writes
    `<dir>/mode/repos/<repoKey>.json` with the same state. Returns the session file's path.
  - `lastForRepo(dir: string, cwd: string): State | null`
  - `tierModels(provider: string): { default: string, strong: string }`. Reads `tiers.json`.
    Throws `ModeError` naming the known providers for an unknown one.
- `tiers.json`: `{ "anthropic": { "default": "sonnet", "strong": "opus" }, "openai": { "default": "gpt-6.2-sol", "strong": "gpt-6.3-astra" } }`.
  `strong` for `openai` is ruling P3. **Call:** `default` for `openai` is the writer's guess and
  is flagged for his approval in the PR body. Nothing in step 1 uses the `openai` entry.
- CLI, in `mode.mjs` `main(argv, io)`:
  `mode.mjs --session <id> [--cwd <dir>] [<mode> [--<knob> <value>]... [--deadline <d>] [--plan-file <p>]] [--json]`.
  `--cwd` defaults to `process.cwd()`.
  With no mode: prints `formatMode`, or `Delivery mode: not set` and, when `lastForRepo` has one,
  `Last used in this repo: <mode>`. With a mode: writes it and prints `formatMode`, then the role
  rows with the tier names mapped through `tierModels('anthropic')`.
- `commands/mode.md`: `description`, an `argument-hint` listing the four modes and every flag,
  `allowed-tools: Bash(node *mode.mjs*)`. It runs
  `node "${CLAUDE_PLUGIN_ROOT}/lib/mode.mjs" --session "${CLAUDE_SESSION_ID}" <checked arguments>`.
  It passes no `--cwd`: the script uses `process.cwd()` when the flag is absent. It starts from
  `qa.md` on PR #41 (`git show origin/feature/qa-level:plugins/khubaib/commands/qa.md`) and keeps
  its argument rule, widened for two flags: every word matches
  `^(--)?[A-Za-z0-9][A-Za-z0-9=:.+_/~-]*$`, flags may only be the knob flags, `--deadline` and
  `--plan-file`, and each argument is written inside single quotes. The value of `--plan-file`
  is a path with no spaces that names an existing file, with `~/` allowed, and the script
  refuses anything else. `--session`, `--cwd` and `--json` are never taken from the arguments.
  It tells the agent to stop
  when the session id is empty or still reads `${CLAUDE_SESSION_ID}`. A mode is set at once with
  no question, because he typed it (design, "Models and effort"). It never edits the store by
  hand.

- [ ] **Step 1: failing tests.**
  - `getSession` is `null` with no file. `setSession` then `getSession` round-trips, overrides
    and deadline included.
  - A session id of `${CLAUDE_SESSION_ID}` throws matching `/session id/`, and no file is written.
  - A corrupt session file throws matching `/does not parse/`.
  - Two worktrees of one throwaway repo share `lastForRepo`. Outside a repo it is `null` and
    `setSession` still succeeds.
  - `tierModels('anthropic')` deep-equals the `anthropic` entry read from `tiers.json` by the
    test, so the test file names no model. `tierModels('nope')` throws.
  - CLI with no mode prints `Delivery mode: not set`. CLI with `sprint --deadline 48h --reviews 2`
    prints a first line starting `Delivery mode: sprint (reviews 2)` and writes the file.
  - CLI with a bad value exits non-zero, prints the allowed values and writes nothing.
  - No file under `plugins/khubaib/lib` or `plugins/khubaib/commands`, other than `tiers.json`
    and files ending in `.test.mjs`, holds a vendor model name. The word list is every model
    name in `tiers.json`, read at test time.
  - `--plan-file` with a path that does not exist, or with a space in it, fails and writes
    nothing.
  - `tests/run.sh`: the command list pin (line 749) names ten commands with `mode.md`. `mode.md`
    passes `--session "${CLAUDE_SESSION_ID}"`, has the stop rule, and names no project file.
- [ ] **Step 2:** run both suites. Expected: the new tests FAIL.
- [ ] **Step 3:** implement. Update every place that counts commands: `grep -rn "nine" README.md docs plugins tests`.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The body shows `tiers.json` for his approval.

### DM-3: the mode line and the session-start question

**Files:**
- Create: `plugins/khubaib/lib/mode-hook.mjs`, `plugins/khubaib/lib/mode-hook.test.mjs`,
  `plugins/khubaib/lib/mode-question-brief.md`
- Modify: `plugins/khubaib/hooks/hooks.json`, `tests/run.sh`

**Interfaces:**
- Consumes: `stateDir`, `getSession`, `lastForRepo`, `resolveMode`, `overridesText`, `timeLeft`.
- Produces: `modeNote(input: object, env: object, now: Date): { hookSpecificOutput: { hookEventName: string, additionalContext: string } } | null`.
  `additionalContext` is one line. The first row that applies wins, in this order:

| # | Case | The line |
|---|---|---|
| 1 | `UserPromptSubmit` and the prompt starts with `/` | No line (`null`), as the router does. A slash command, `/khubaib:mode` itself included, is never held up |
| 2 | The store does not parse | `Delivery mode: unreadable (<message>). Stop and tell the owner.` |
| 3 | A mode is set | `Delivery mode: <mode><overrides><deadline><plan>. The owner set these knobs; they come before any installed method skill: <knobs>. Run /khubaib:mode for what each means.` |
| 4 | Not set, and `CLAUDE_CODE_ENTRYPOINT` starts with `sdk`, on either event | `Delivery mode: standard (nobody to ask). Say so in the PR body.` |
| 5 | Not set, `SubagentStart` | `Delivery mode: not set in this session. Tell your parent; do not ask and do not pick one.` |
| 6 | Not set, `UserPromptSubmit` | `Delivery mode: not set. Before any work, ask which mode through AskUserQuestion, naming the brief <absolute path of mode-question-brief.md>. First option: "<first> (Recommended)". Then the other modes. Then run /khubaib:mode <mode>.<last sprint>` |

  The parts of row 3:
  - `<overrides>` is a space and `overridesText(state)` when there are overrides, else nothing.
  - `<deadline>` is `, ` and `timeLeft(...)` when the state has a deadline, else nothing. A
    deadline that has passed reads `, deadline passed`.
  - `<plan>` is `, plan <planFile>` when set, else nothing.
  - `<knobs>` is all 16 knobs as `knob=value`, comma separated, in `KNOBS` order.

  The parts of row 6:
  - `<first>` is the mode last used in this repo, with ` (last used in this repo)` in the
    option's description, not its label. With no last mode it is `standard`. The label must end
    in `(Recommended)`, or the `ask-evidence` guard sends the question back.
  - `<last sprint>` is empty unless the last mode was a `sprint` with a deadline. Time left:
    ` The last sprint has <time left>; offer it with that deadline.` Passed:
    ` The last sprint deadline has passed; offer no deadline.` A deadline is never reused without
    the question.
  - Every prompt that does not start with `/` gets row 6, a bare "yes" included, because no work
    starts before a mode is set.

  A hook input with no usable `session_id` is a fault of the hook, not a store problem: one line
  on stderr and exit 1, and the prompt goes ahead.
- `mode-question-brief.md`: the fixed brief. Its five sections are filled with the four modes,
  what each is for, and where the knob values come from. The existing `ask-evidence` guard
  accepts it with no code change, because it is a real file with the five sections.
- `hooks.json`: append `{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/lib/mode-hook.mjs\"", "timeout": 5 }`
  as the second hook of the one `UserPromptSubmit` group and of the one `SubagentStart` group.
  The router stays first.
- A fault in the hook prints one line to stderr and exits 1. It never exits 2.

- [ ] **Step 1: failing tests.** One per row of the table above, asserting the line's start and
      the named parts, and two for the order: a headless run with no mode gets row 4 on
      `SubagentStart` too, and a set mode wins over a headless entrypoint. Also:
  - A `t3-code` entrypoint with no mode gets row 6, not row 4.
  - A set `sprint` whose deadline has passed holds `, deadline passed`.
  - A set mode with no overrides reads `Delivery mode: standard. The owner` with no double space.
  - Build the question row 6 describes, with the label `<first> (Recommended)` and the fixed
    brief's path, and give it to `briefProblems` from `ask-evidence.mjs`. It returns `[]`, with a
    last mode and without one.
  - A missing `session_id` exits 1 and prints one line.
  - The line never holds a newline.
- [ ] **Step 2:** `node --test plugins/khubaib/lib/mode-hook.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** implement and wire `hooks.json`.
- [ ] **Step 4:** update the pins in `tests/run.sh`: line 744 counts 13 commands and its pattern
      accepts `skills/` and `lib/` paths. The router-shape check on the next lines still passes
      as written, because each event keeps one group whose first hook is the router. Add one run
      of the mode hook through its `hooks.json` command, via a copy and via a link, as the other
      hooks have.
- [ ] **Step 5:** run both suites. Expected: PASS.
- [ ] **Step 6: live check**, headless, with a renamed copy of the plugin in a throwaway folder
      and the three-call method of Task 0.2. A `-p` run has an entrypoint that starts with `sdk`,
      so it can show rows 3 and 4 and never row 6.
  1. First call, any prompt: the hook's output for `UserPromptSubmit` in the stream is row 4.
  2. Second call, resumed, the prompt `/<copy name>:mode poc`: the session's store file exists.
  3. Third call, resumed, a prompt that starts one subagent: the hook's output on
     `UserPromptSubmit` and on `SubagentStart` both start `Delivery mode: poc`.
  Report each result in the PR body. If the stream does not show a hook's output, say so and
  leave that row to the T3 Code observation.
- [ ] Row 6 and the session-start question can't be seen headless. They are observed in a T3
      Code thread after this PR is merged and the plugin is updated. The coordinator records the
      result in the state note.
- [ ] **Step 7:** commit, push, open the PR.

### DM-4: skills and docs follow the mode

Waits for checkpoint 1. Base: `main` once DM-1 to DM-3 are merged. Otherwise DM-3's branch
with `main` merged into the new branch, so it holds W1-2 and W1-3.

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
  the session-start question uses the fixed brief.
- `home/CLAUDE.md`: the three rows of the design's "Rule text that changes" for "Who decides",
  "Cost" and "Findings outside the current work". Quote the old and new text in the PR body.
- `README.md` (a "Delivery mode" section), `docs/SPEC.md` (one bullet),
  `plugins/khubaib/.claude-plugin/plugin.json` (description).

- [ ] **Step 1: failing checks in `tests/run.sh`.** No skill file holds a copy of the knob table:
      none of them contains the phrases `Batch at slice end`, `Only logic that can break` or
      `Touched packages`. `pr-pipeline/SKILL.md` contains `Skipped in`, `Deadlines` and each of
      the 13 knob names listed above. `README.md` names `/khubaib:mode`.
- [ ] **Step 2:** run `bash tests/run.sh`. Expected: the new checks FAIL.
- [ ] **Step 3:** edit the files.
- [ ] **Step 4:** run both suites. Expected: PASS. State the byte counts of `home/CLAUDE.md` and
      of the skills' `description:` lines before and after.
- [ ] **Step 5:** commit, push, open the PR.

Known limit, to say in the PR body: between step 1 and step 2 nothing checks that a mode was
followed (design, "Known limits").

### W1-1a: the router's labelled set and today's wrong-tag rate

**Files:**
- Create: `plugins/khubaib/skills/skill-router/scripts/eval/prompts.jsonl`,
  `plugins/khubaib/skills/skill-router/scripts/router-eval.mjs`,
  `plugins/khubaib/skills/skill-router/scripts/router-eval.test.mjs`
- Modify: `plugins/khubaib/skills/skill-router/scripts/route.mjs` (export `matchedTags`, no
  change in behaviour), `docs/skill-router-verification.md` (the baseline numbers)

**Interfaces, produced:**
- `prompts.jsonl`: at least 60 lines, each `{ "prompt": string, "tags": string[] }`, where `tags`
  are the tags a careful reader would want and may be empty. Written for this file. No text
  copied from his sessions, no names, no paths, no secrets. It includes three cases shaped like
  the known failures: a long task brief that drew 8 tags, a follow-up that drew 9, and a status
  message with no UI work that drew UI skills.
- `evaluate(pick: (prompt: string) => string[], set: object[]): { wrongTagRate: number, missRate: number, worst: object[] }`.
  `wrongTagRate` is returned tags that were not expected, over all returned tags. `missRate` is
  expected tags that were not returned, over all expected tags.
- `matchedTags(prompt: string, inv: object): string[]`, exported from `route.mjs`. It is the
  expression on `route.mjs:49` moved into a function, and `route()` calls it, so there is one
  copy and the eval measures the real router. Every existing router test passes unchanged.

- [ ] **Step 1: failing tests.** `evaluate` on a three-prompt fixture returns the hand-computed
      rates. The set has at least 60 lines, each parses, and every tag exists in
      `skill-inventory.json`. The current router's `wrongTagRate` on the set is not above the
      baseline recorded in the test (a ratchet).
- [ ] **Step 2:** run. Expected: FAIL.
- [ ] **Step 3:** write the set and the code. Record the measured baseline in the test and in
      `docs/skill-router-verification.md`.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The labels are a judgement, so the PR body asks him
      to read the set.

### W1-3: a cap on send-backs

Base: F1's branch.

**Files:**
- Create: `plugins/khubaib/skills/adhd-replies/scripts/sendback-cap.mjs`,
  `plugins/khubaib/skills/adhd-replies/scripts/sendback-cap.test.mjs`
- Modify: `summary-block.mjs`, `ask-via-tool.mjs` and their tests in the same folder,
  `plugins/khubaib/skills/adhd-replies/SKILL.md` (the sentences in rules 3 and 5 that say "every
  time")

**Interfaces:**
- Consumes: `stateDir`, `checkSessionId`, `readJson`, `writeJsonAtomic`.
- Produces: `MAX_SENDBACKS = 3` and
  `sendbackGate(hook: string, input: object, env: object, wants: boolean): { allowed: boolean, count: number }`.
  - One state file per hook: `<stateDir>/sendback/<hook>-<sessionId>.json`, shaped `{ count }`.
    The two Stop hooks run at the same moment, so they never share a file.
  - Each hook calls it on every run, also when it has nothing to send back. When
    `input.stop_hook_active` is not `true`, a new turn has started and this hook's count goes
    back to 0, so a count left from an earlier turn can't carry over.
  - When `wants` is `true` the count goes up by one, and `allowed` is `count <= MAX_SENDBACKS`.
    When `wants` is `false` nothing more is written and `allowed` is `false`.
  - With no usable session id, or a state folder that can't be written, it keeps no count:
    `allowed` is `wants && input.stop_hook_active !== true`, which is one send-back a turn.
- When a hook wants to send back and `allowed` is `false`, it lets the reply stand and returns a
  `systemMessage` that names the hook, the count and the rule that was still broken.
- Both hooks' `check(input, env)` already take `env`. Every test passes an `env` whose
  `OUTERKIT_STATE_DIR` is a temp folder, the existing tests included, so no test writes to the
  real state folder.

**Call.** Three per hook per turn. The simpler choice is one per turn with no state file. Three
keeps today's "send back again" behaviour for a model that gets the fix wrong once.

- [ ] **Step 1: failing tests.** Counts 1, 2, 3 are allowed and 4 is not. A new turn
      (`stop_hook_active` false) resets the count even when the hook wants nothing: hook A at 3,
      then a new turn where A wants nothing, then a repeat stop where A wants a send-back, gives
      count 1. The two hooks write two files. Two processes calling the gate for two hooks at
      once both keep their counts.
      With no session id: allowed when `stop_hook_active` is false, refused when true. In each
      hook's own test: a fourth send-back in a turn returns a `systemMessage` and no
      `hookSpecificOutput`, for a desktop entrypoint and for `t3-code`. An entrypoint starting
      with `sdk` is unchanged (criterion A4).
- [ ] **Step 2:** run the three test files. Expected: FAIL.
- [ ] **Step 3:** implement. Use what Task 0.2 recorded about the `Stop` input.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR.

### W1-2: two sizes of brief

Base: W1-3's branch.

**Files:**
- Modify: `plugins/khubaib/skills/adhd-replies/scripts/ask-evidence.mjs` and its test,
  `plugins/khubaib/skills/adhd-replies/SKILL.md` (rule 5), `README.md`, `docs/SPEC.md`
- Create: `docs/adr/0005-two-sizes-of-brief.md` (`proposed`)

**Call, the short brief's shape.** Nothing written fixes it, so this is the proposal:

- A short brief has two sections, `## Context` and `## Question and recommendation`, both filled
  under the existing filler rule.
- It is for a question of fact or preference: a name, a wording, an order, which of two ready
  options.
- The guard can't judge meaning. It sends a short brief back in two certain cases: the brief or
  the question holds a `file:line` reference to a source file, or the brief holds a code fence.
  Either marks a problem or a code decision, which needs the full brief. The reference pattern
  names the extensions, so `example.com:8080` and `v1.2:3` do not match:
  `[\w./-]+\.(mjs|cjs|js|jsx|ts|tsx|json|sh|py|rb|go|rs|java|kt|swift|sql|css|scss|html|yml|yaml|toml):\d+`.
- A brief with all five sections is a full brief, as today.

**Interfaces, produced:**
- `SHORT_SECTIONS = ['Context', 'Question and recommendation']`
- `briefSize(text: string): 'full' | 'short' | null`. Four sections belong to the full brief
  alone: "Problem and evidence", "Cause in code", "Standard fix and reference" and "Exact
  change". `full` when any of the four is present. `short` when `## Context` is present and none
  of the four are. Otherwise `null`.
- `sections(text)` today recognises only the five full headings (`KEYS`). It must also recognise
  `Context`.
- `briefProblems(question, cwd)` keeps its signature. For a short brief it returns the section
  problems of the two short sections, plus `a short brief can't carry a code decision (found
  <what>): write the full brief` when one of the two certain cases holds.
- The deny text names both sizes.

- [ ] **Step 1: failing tests.** A short brief with both sections filled and a fact question
      passes. A short brief with a `file:line` reference in the brief is sent back, and so is one
      where the reference is in the question. A short brief with a code fence is sent back. A
      short brief with `## Context` saying `n/a` is sent back. A short brief that mentions
      `example.com:8080` passes. A full brief behaves as before:
      every existing test passes unchanged. A file with neither shape reports the five full
      sections as missing, as today (criterion A10).
- [ ] **Step 2:** run. Expected: the new tests FAIL.
- [ ] **Step 3:** implement, then the rule text and the ADR.
- [ ] **Step 4:** run both suites. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR.

### W1-5, W1-6, ADR-0004, D10: four docs PRs

One builder, one PR each, in this order.

**W1-5, one notes home per repo (ruling F2).**
- Modify: `home/CLAUDE.md`, section "Pass context between agents through files". The bullet that
  starts "Put these files in the project's `.agent-notes/`" becomes: notes go in the main
  checkout's `.agent-notes/`, which is the first path `git worktree list` prints, also when the
  work runs in a worktree, so a note outlives the worktree. The same change in the "Usage
  limits" section's parked-log bullet.
- [ ] Check which `tests/run.sh` lines read `home/CLAUDE.md`, run both suites, state the byte
      count before and after, open the PR.

**W1-6, `docs/support.md`.**
- Create: `docs/support.md`. One table: tool, minimum version, last verified version, date, what
  is covered, source. Rows today: Claude Code (needs 2.1.295 or later, with the version Task 0.1
  recorded as last verified), T3 Code 0.1.16 (the plugin loads, entrypoint `t3-code`, hooks not
  yet observed), Codex, Cursor and Grok Build (not supported yet). Use the four states of D13.
- Modify: `README.md` (one link).
- [ ] Run `bash tests/run.sh` (the docs checks), open the PR.

**ADR-0004, the architecture.**
- Create: `docs/adr/0004-shared-hook-core.md`, `proposed`. It records D1 in his words, the writer's
  reading of "path for new providers" as the three one-entry tables and a five-step recipe for
  adding a tool or provider, the non-goals (D2, D12), the four states (D13), the order (D3), and
  what the report rejected and why, with links to its sections.
- [ ] Open the PR. Only he accepts it.

**D10, park four items.**
- Modify: `docs/SPEC.md`, "Build order" and wherever the dev container, the Lima VM,
  `skills.lock` and `setup update` are promised: mark each as parked on 2026-12-17, with his
  answer quoted.
- Base: `docs/spec-manual-sync` while PR #53 is open, because it edits the same file. `main`
  once it is merged.
- [ ] Run `bash tests/run.sh`, open the PR. Say in the body that PR #38 adds a `./setup update`
      and that gate G5 will settle it.

### R-1: packaging research (for gate G3)

No PR. Read only. Output:
`<main checkout>/.agent-notes/finding-packaging-2026-12-17.md`, then a brief and
one question to Khubaib.

- [ ] Read how the installed superpowers plugin packages for Codex and Cursor: its per-tool
      folders and install commands, from its files in `~/.claude/plugins/cache/`.
- [ ] Read the current Codex and Cursor pages on plugins, skills folders and rules files. Record
      the date and version read.
- [ ] Answer, each with its source and a label of read or tried: can one repo be a plugin for
      both tools, where does each tool read a user-level rules file and skills, what does an
      install change on his machine, and what does an uninstall leave.
- [ ] Try nothing in his live `~/.codex` or Cursor settings.
- [ ] Ask gate G3 with both routes and a recommendation.

### R-2: how a hook calls a model (for gate G2)

No PR. Needs W1-1a's set. Output:
`<main checkout>/.agent-notes/finding-router-model-call-2026-12-17.md`, then a
brief and the questions of G2.

- [ ] List the routes that exist today, from the Claude Code hooks page: a hook type that runs a
      model, if one can add context on `UserPromptSubmit`, and a headless `claude -p` on a small
      model started by the hook. Record the page date.
- [ ] For each route that works, run 20 prompts of the labelled set in a throwaway folder with a
      renamed plugin copy. Record the median and the slowest time, the usage per call, the
      wrong-tag rate, and what happens on a timeout.
- [ ] Count how often today's word match is "unsure" on the set: more than two tags, or none on a
      prompt of five words or more. That is the share of prompts a cascade would send to a model.
- [ ] Say what could not be tried, the T3 Code thread among them if so.
- [ ] Ask G2: the route, the model, and when it is called, with numbers.

### W1-1b and W1-4: outlines until their gates clear

**W1-1b, the model-ranked router (after G2).** Fixed whatever the ruling: the hook never blocks
a prompt, a failed or slow model call falls back to the word match and says so in the note, CI
calls no model and runs the labelled set on recorded answers, and ADR 0006 records that D8
replaces "no model call from any hook" for the router. Bars from criterion A9: the wrong-tag rate
is at most half of W1-1a's baseline and at most 10%, and the long task brief draws at most 2
tags. Tasks are written when the route is ruled.

**W1-4, rules and skills in Codex and Cursor, text only (after G3).** Fixed whatever the ruling:
no hooks in this item, one rules file and one set of skill folders with no generated copies, every
target backed up before it is replaced and removed by `setup uninstall`, a `doctor` row per
target, and ADR 0011. Tasks are written when the packaging is ruled.

---

## Part 5. Batch 2 outline

Planned as tasks when Batch 1 is merged. Each entry says what is fixed and what its first task
must find out.

| Item | Fixed by the rulings and the report | First task |
|---|---|---|
| 8, decision log (D6) | One JSON line per decision in `<stateDir>/events.jsonl`, with the fields of report section 11.2. Never prompt text, command text, file contents or a secrets path. Rotation by size. A failed write never changes a guard's answer. `lib/host.mjs` holds `parse(tool, stdin)`, `format(tool, decision)` and `appendLog(entry)`, with one entry per tool. Two logging-only hooks: one on the `Skill` tool, one on `InstructionsLoaded`. Criteria A13 and A14 | Read how `agent-guard/` is installed, to see whether it can import from the plugin's `lib/` or needs its own copy of the append function |
| 9, `setup doctor --live claude` | The nine checks of report section 11.3, the four states (D13), exit non-zero when a row is `failed`. Criteria A5 and A6. `setup uninstall` learns about the state folder here | One headless canary run that reads the log, to prove the method before writing nine |
| 10, version and approved release (D7) | `version` in `plugin.json`, a manually triggered release workflow, a GitHub environment that holds the plan token and needs his approval, a rotation date, the run's cost printed. Criteria A7 and A8. PR #38's release lock is folded in (D11) | Gate G5, then read PR #38's design and say what is reused |
| 11, SkillSpector (issue #31) | Optional, with today's vet as the fallback. Third-party skills only | Check that it runs on his Mac with what is installed. If it needs an install, ask first |

After Batch 2, in this order: item 7 after its interviews (G7), delivery mode step 2 once step 1
is in use, item 14 after its live tests (G8), item 13, then items 15 and 16.

---

## Part 6. What this plan did not check

- No hook has been observed firing in a T3 Code thread. Task 0.1 and the state note cover it.
- `${CLAUDE_SESSION_ID}` in a command body, a shared session id for subagent hooks, and the
  fields of the `Stop` input are assumed from the 2026-12-13 plan and the existing scripts. Task
  0.2 checks all three before any code depends on them.
- Whether a T3 Code Claude thread offers the Agent tool with a model option. Task 0.1 checks it.
- The OpenAI model names come from OpenAI's Codex models page through a summary, and from the
  model caches on his Mac. `gpt-6.3-astra` is not marked as selectable for his account in
  `~/.codex/models_cache.json`.
- The report's claims about Codex and Cursor were not re-tested here.
- Sizes and durations are not estimated. The repo's pace so far was 39 merged PRs in 25 days.
