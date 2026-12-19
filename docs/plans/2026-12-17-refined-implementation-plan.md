# Outerkit: refined implementation plan

Status: proposed on 2026-12-17. Not approved, not started. It is the record of what changed
against the first draft plan and why. The plan to build from is
`docs/plans/2026-12-17-implementation-plan.md` on `docs/implementation-plan` (draft PR #57),
which was rewritten in full on his ruling and then fixed after a fresh review. Where the two
differ, that file wins: the host edge's contract, the lane order, the cap and the state folder's
uninstall guard were corrected there after the review.

Why each change: the [verification report](../architecture/architecture-verification-report.md),
findings V1 to V30. The target: the [refined architecture](../architecture/outerkit-refined-architecture.md).
Open decisions O1 to O11: [owner decisions](../architecture/owner-decisions.md).

## 0. Update after his answer to O1, 2026-12-17

Khubaib ruled that Claude Code, Codex, OpenCode and Cursor (now Grok Build) are all in, as top
priority, because T3 Code is his immediate place of work and runs them underneath. This changes
the order below in three ways. He then ruled on the order (O2, the same day): "Foundations,
tools, friction beside (Recommended)".

| Change | Detail |
|---|---|
| M2 widens | The T3 Code baseline covers every harness he runs there, not only Claude threads: does the tool load a user's rules text, skills and hooks when T3 Code drives it |
| A new step M2b, rules text and skills in all four | The draft plan's W1-4, widened to OpenCode and moved up. It is links and a doctor row per target, no hooks. Still behind gate G3 (packaging). It is also where a user's own skills reach the other three tools, so it links from one source folder and copies nothing (architecture 4.12) |
| M6 moves up to follow M2b | Hooks tool by tool: Codex, then Grok Build, then OpenCode. The git and CI backstop follows Codex, as he ruled in D3 |

M2b, as he ruled in O12 on 2026-12-17: it links from two source folders, baseline and personal,
following the table of O13 in the decision log. Nothing else of a personal layer is built there.

The order he ruled: M1 (foundations), M2 (baseline), M2b (text in all four), M6 (hooks per tool),
with M3 (delivery mode and the cap) and the friction fixes in a lane beside them, then M4, M5,
M7. Sections 2 and 3 below keep their milestone numbers and are read in this order.

OpenCode's hook step, added to M6: a small JavaScript plugin that turns OpenCode's event into the
host edge's plain object and runs the same Node scripts. Before any code: which of its two plugin
APIs his install uses, and whether T3 Code loads a user's OpenCode plugins at all.

## 1. What changes against the draft plan

| Draft plan | Refined | Finding |
|---|---|---|
| Decision log in Batch 2, item 8 | A minimal log is the third PR | V1 |
| `lib/host.mjs` in Batch 2 | The host edge for one tool is the second PR. New hooks are written on it | V2 |
| "Nobody to ask" is an entrypoint that starts with `sdk` | One `attended()` function: outerkit's own signal first, the `sdk` prefix as a weaker second, otherwise `unknown`. Decided by him as O3 | V3 |
| Task 0.2, the session id check, gates everything | Done by this review on Claude Code 2.1.345. Kept as a fixture, not a gate | V4 |
| Send-back cap with a counter file per hook | One per check per turn, a marker and no counter, as he ruled in O4 | V5 |
| Router: labelled set, then a model call | Labelled set, then a scored word match measured on it, then gate G2 with three sets of numbers | V6, V20 |
| Store files with no version, an unreadable file stops the session | `v: 1`, an older file reads as "not set", old files pruned | V7 |
| T3 Code: "note any send-back seen" | A T3 Code baseline read from the log, as its own milestone | V1, V12 |
| DM-3's live check expects the headless row | It expects it only with the variable set, and uses `--include-hook-events` | V3 |
| `openai` entry in `tiers.json` now | Added with the code that first reads it | V26 |
| `setup uninstall` learns the state folder in Batch 2 | In the PR that creates the folder | V19 |
| Test pins of counts edited by hand | Derived once, in the first PR that would touch them | V22 |

Kept as written: the roles, the lanes, stacked PRs that Khubaib merges, tests first, the review of
every PR, the stop conditions, DM-1, DM-2, DM-4, W1-2, W1-5, W1-6, ADR-0004, D10, R-1, the gates
G3, G5, G6, G7 and G8, and the whole of Batch 2's content.

## 2. Order and dependencies

```
M0  decisions O1, O2 (and the draft plan amended)        no code
M1  foundations:  F1 state  ->  H1 host edge  ->  L1 minimal log
    in parallel, independent of M0 except where noted:
                  W1-1a  W1-2  W1-5  W1-6  D10  ADR-0004  R-1
M2  T3 Code baseline, read from the log; fix what it shows
M2c project setup and guided flow (O15): design interview only, after M2b
M3  delivery mode step 1 and the cap:  DM-1 -> DM-2 -> DM-3 -> DM-4,  W1-3
M4  gates G2 and G3:  W1-1b,  W1-4
M5  proof at release:  doctor --live,  version and approved release
M6  second harness (Codex), then the git and CI backstop, then Grok Build
M7  delivery mode step 2, and the rest of the roadmap
```

What can start before any decision is answered: F1, W1-1a, W1-2, W1-5, W1-6, D10 and R-1. None
depends on scope, order, the cap or the router ruling.

Token and running cost, kept visible: each PR costs one builder and up to two reviewer runs on
Sonnet. M1 to M3 are about 13 PRs. The plan states no estimate of tokens per PR, and neither does
this one: the first three PRs should record theirs, so the rest can be budgeted from a real
number.

## 3. Milestones

### M0. Scope and order decisions

| | |
|---|---|
| Goal | The two decisions that shape everything after are his, in writing |
| Non-goals | Any code |
| Prerequisites | This evaluation |
| Work items | O1 and O2 are answered. Amend the draft plan with the corrections of section 1 that need no ruling. One fresh review of the amended parts |
| Acceptance | O1 and O2 are recorded in `owner-decisions.md` with his words and the date. The amended plan has a new hash in its handoff brief |
| Risks and fallback | He keeps the draft order: then L1 and H1 stay in Batch 2 and the T3 Code baseline is done by hand, as the assessment's criteria A1 to A3 describe |
| Owner decisions | None left here |
| Deferred | O3 to O11, each asked when its milestone is next |

### M1. Foundations: state, host edge, minimal log

| | |
|---|---|
| Goal | The three small pieces every later hook stands on, proven on Claude Code |
| Non-goals | A second tool. Canary prompts. Any change to what a guard decides |
| Prerequisites | O2 for H1 and L1. F1 needs nothing |

Work items:

| Task | What | Files, where verified |
|---|---|---|
| F1 | The draft plan's F1, plus: `v: 1` in every file, folder mode `0700`, `prune(dir, days)`, and `setup uninstall` removing the folder | New `plugins/khubaib/lib/state.mjs` and its test. `setup`, `tests/run.sh` |
| H1 | `lib/host.mjs` for the tool `claude`: `read`, `reply`, the `caps` table, `attended`. The existing scripts call it and stop naming Claude Code's field names themselves. No behaviour changes | New `plugins/khubaib/lib/host.mjs`. Touches `route.mjs`, `summary-block.mjs`, `ask-via-tool.mjs`, `ask-evidence.mjs`, `lib/quality-guard.mjs` |
| L1 | `lib/log.mjs` with `append(entry)`, called once by each plugin hook with its decision. `setup doctor` prints "last seen firing" per hook. The safety guard is installed apart from the plugin, so its first step is to read how it can share the function or carry a copy | New `plugins/khubaib/lib/log.mjs`. `setup`. `agent-guard/` only after that read |

Acceptance:

| # | Criterion | Measure |
|---|---|---|
| M1-a | Nothing that must never break broke | All 463 existing tests pass unchanged on Linux and macOS, plus the new ones |
| M1-b | The edge has a contract test | For `claude`: every field `read` returns and every decision kind `reply` writes, against one hook input per event recorded from a real run |
| M1-c | No script outside `lib/host.mjs` reads `CLAUDE_CODE_ENTRYPOINT` | A test greps for it |
| M1-d | Attended detection follows O3 | Fixtures: the signal set gives unattended with source `outerkit_signal`, whatever the entrypoint. An `sdk` entrypoint alone gives unattended with `sdk_prefix_fallback`. A desktop or `t3-code` entrypoint alone gives `unknown`, and the hooks then act as attended. The source is in the log line and in `setup doctor` |
| M1-e | The log holds no content | After a run with a known prompt and command, a test finds neither string in the file |
| M1-f | A failed log write changes no answer | A read-only log folder: the guard's decision is the same and one line goes to stderr |
| M1-g | Uninstall is clean | The shell suite: after `setup uninstall` the state folder is gone |
| M1-h | Hook cost is known | The PR states the time per hook before and after. Target: no more than 5 ms added |

| | |
|---|---|
| Tests and evidence | Fixtures on every PR. One headless run with `--include-hook-events`, reported in the PR body |
| Risks and fallback | The refactor of H1 touches a never-break script. Fallback: H1 covers only the new hooks, and the existing scripts move one per PR later |
| Owner decisions | O10 (log and state retention). O3 and O3a are decided |
| Deferred | The hook on the `Skill` tool, a time per step, `doctor --live` |

### M1, parallel lane: friction fixes that need no foundation

| Task | Change against the draft plan |
|---|---|
| W1-1a, the labelled set | At least 120 prompts, half held out. At least 5 per tag, a fifth with no tag, ten paraphrase triples, and three cases of text that is not from the owner (an automated notice, a pasted log). It reports precision and recall per tag. Then one more candidate is measured on it: a scored word match with a cap on tags. Needs O5 only for the set's size |
| W1-2, two sizes of brief | Unchanged. It moves off W1-3's branch, since the cap no longer edits the same rule first |
| W1-5, W1-6, D10, ADR-0004, R-1 | Unchanged. `docs/support.md` gains the strength and "last seen firing" columns (O9). ADR-0004 records the host edge contract of the refined architecture, section 4.2 |

Acceptance for W1-1a: the held-out half is never used to tune. The PR body gives, for today's
router and for the scored one: wrong-tag rate, miss rate, the share of prompts with a note when
none was wanted, and the tags drawn by the three known bad cases.

### M2. T3 Code baseline

| | |
|---|---|
| Goal | Know which of the 13 hook entries fire in a T3 Code Claude thread. This is the assessment's criteria A1 to A3, which the draft plan dropped |
| Non-goals | A T3 Code adapter. Codex threads |
| Prerequisites | L1 merged and the plugin updated on his Mac |
| Work items | He opens one T3 Code Claude thread and sends four prompts from a short script: a long answer, a plain-text question, `git push origin main` in a repo with no remote, a read of a dummy `.env`. The log is read afterwards. If hooks are absent, check in this order: Node on the app's `PATH`, T3 Code's `disabledSkills` and per-instance config folder, the `plugins` option it passes |
| Acceptance | A dated note lists, for each of the 13 entries, a log line or "never". `docs/support.md` shows the T3 Code row from that note |
| Tests and evidence | The log. Whether T3 Code's headless CLI can run the same four prompts is tried once and recorded |
| Risks and fallback | Hooks do not fire: fix the cause if it is outerkit's (Node lookup is one small PR). If it is T3 Code's, the row reads `unsupported` with the reason, and the build's coordinator moves to a Claude Code session |
| Owner decisions | None, unless the cause is T3 Code's |
| Deferred | Codex threads in T3 Code, until Codex is added |

### M2c. Project setup and guided flow (O15): design interview first

Added on 2026-12-17 from his product direction (`docs/architecture/product-direction.md`). It
follows M2b. The order of M1 to M7 is unchanged.

| | |
|---|---|
| Goal | Requirements PD1 to PD15: per-project setup with a confirmed profile, per-project skill suggestions, two mock levels, QA scored against acceptance criteria, one guided flow |
| Non-goals | Any code before the design is approved. A marketplace |
| Prerequisites | M1, M2 and M2b merged. O12, O13 and O14 answered |
| Work items | One design interview with him, then a design doc as `proposed`, then its own plan |
| Acceptance | A design doc he approved, and a plan with acceptance criteria per requirement |
| Owner decisions | The four points listed as open in the product direction file |

### M3. Delivery mode step 1, and the cap

| | |
|---|---|
| Goal | One command sets how fast and how deep work runs, and the mode reaches every prompt and subagent |
| Non-goals | Checking that a mode was followed. The review by another provider |
| Prerequisites | F1, H1. PR #56 merged or lane A based on its branch |

Work items, as in the draft plan, with these changes:

| Task | Change |
|---|---|
| DM-1 | None |
| DM-2 | `tiers.json` holds only the provider that is read. The command's pre-approved shell pattern names the one script by its full path. Every mode change is logged |
| DM-3 | Written on `host.read` and `host.reply`. Row 4 uses `attended()`, and `unknown` is asked like an attended session (O3a). An older or unknown store file gives the "not set" row with the reason (O6). The live check sets outerkit's variable for the headless row and uses `--include-hook-events`. The PR states the mode line's byte count. When the question is asked follows O7 |
| W1-3 | As ruled in O4 and clarified on 2026-12-17: one send-back per check per turn. `stop_hook_active` is true after any stop hook, so each check keeps a small marker holding the turn's prompt id. A second send-back by the same check lets the reply stand with a notice that names the rule still broken |
| DM-4 | None. The PR body says what step 1 cannot enforce: that the owner and not the agent set the mode, and that a mode was followed |

Acceptance, added to the draft plan's own:

| # | Criterion | Measure |
|---|---|---|
| M3-a | The mode reaches a subagent | A headless run with `--include-hook-events`: the `SubagentStart` hook output starts `Delivery mode: poc` |
| M3-b | An old store file never stops a session | A fixture with `v: 0` and an unknown knob gives the "not set" row and names the reason |
| M3-c | A headless child is not asked | With outerkit's variable set and an inherited desktop entrypoint, the hook gives the headless row |
| M3-d | No reply hook can loop | A fixture: a second stop in one turn lets the reply stand, in every entrypoint |
| M3-e | The mode is seen in T3 Code | One thread: the log has the mode hook's line for a prompt and for a subagent |
| M3-f | Always-on text did not grow unnoticed | Byte counts of `home/CLAUDE.md` and the skill descriptions before and after, against 9,146 and 4,614 |

| | |
|---|---|
| Risks and fallback | The session-start question costs more attention than it saves. Fallback: O7's later asking point, which is a one-line change in the hook |
| Owner decisions | O4, O6, O7 |
| Deferred | Step 2 of the design |

### M4. The two research gates

| | |
|---|---|
| Goal | The router's next form and the packaging for other tools are ruled on numbers |
| Non-goals | A model call before G2 is answered |
| Prerequisites | W1-1a merged, R-1 and R-2 reported |

R-2 changes: the prompt-type hook is struck from its list, since it cannot add context. The one
route left is a command hook that starts a second headless Claude. This review measured it at
2.7 s and about 45,000 tokens of context per call on his setup. R-2 re-measures on the held-out
set and adds two numbers: how often the scored match is unsure, and the cost if only those
prompts go to a model.

Fixed for W1-1b whatever he rules, added to the draft plan's list: the second Claude never runs
the router again (a variable guards it), it is marked unattended, and it has a 5 s limit after
which the word match answers.

| | |
|---|---|
| Acceptance | G2's brief shows three rows on the held-out set (today, scored, model-ranked): wrong-tag rate, miss rate, added seconds per prompt, added tokens per prompt. The draft plan's bar stands: at most half of today's wrong-tag rate and at most 10% |
| Risks and fallback | The scored match meets the bar: the model call is not needed, and he decides whether D8 still stands. Neither meets it: the cascade |
| Owner decisions | G2 (with O5), G3 |
| Deferred | W1-4 beyond text: no hooks in other tools here |

### M5. Proof at release

The draft plan's Batch 2 items 8 to 10, in the same order, minus the part of the log already
built. Unchanged in content, with two notes:

- The "rules text loaded" check is not built on `InstructionsLoaded` until that event is seen
  firing reliably (V17).
- `doctor --live` starts its headless runs with outerkit's unattended variable set, in a
  throwaway folder.

Acceptance: the assessment's criteria A5 to A8, A13 and A14, as the draft plan carries them.
Owner decisions: O9 (what counts as `verified`), O11 (supported versions), G5.

### M6. Second harness, backstop, third harness

Order as he ruled (D3): Codex hooks, then the git and CI backstop, then Grok Build.

| | |
|---|---|
| Prerequisites | M5's live check works for Claude Code. O1 settled. G8 answered |
| Before any Codex code | A contract test for `codex`, written from hook inputs recorded from a real Codex run. The live tests the assessment lists (U2 to U5, U11), and two more from this review: whether `session_id` survives a resume, and whether hooks run under `codex exec` |
| G8 | D5 chose "Codex's own prompt". No hook can make Codex ask. The choices to bring him: deny with a reason, or a fixed `.rules` list, which is experimental |
| Acceptance | Every behaviour row for Codex in `docs/support.md` has a state, a strength and a source. No row reads `verified` without a dated live result. Where Codex is weaker, the row names the fallback |
| Degraded behaviour | A test per weakened decision: `reply` reports `weakened`, the log has it, and the support table shows it |
| OpenCode | In, by O1. A different kind of work: a JavaScript plugin that starts the Node scripts, in one of two incompatible plugin APIs. See section 0 |
| Owner decisions | O1, O8, G8, ADR 0007, ADR 0010 |

### M7. The rest

Unchanged from the draft plan's roadmap: delivery mode step 2 after its spike, SkillSpector, the
project structure skill after its interviews (G7), the learning loop and the log page once the
log has data.

## 4. Tests and evidence, across milestones

| Kind | Proves | Used in |
|---|---|---|
| Fixture from a recorded real input | A script decides correctly on what the tool really sends | Every PR |
| Contract test per tool | The edge reads and writes that tool's format | H1, M6 |
| Headless run with hook events | The real tool ran the hook | M1, M3, M5 |
| The log, read after a thread | A tool with no usable headless mode ran the hook | M2, M3-e |
| Documentation only | Nothing about outerkit. It only says a tool should be able to | Marked as such in `docs/support.md` |

A row in `docs/support.md` says which of these stands behind it.

## 5. Migration and compatibility

- Nothing in M1 to M3 changes what a Claude Code user of today's install sees, except the mode
  question and the cap.
- H1 changes no decision. Its acceptance is the unchanged test suite.
- The state folder is new, so there is nothing to migrate. The router's cache moves later, with
  a read of the old place for one release.
- The safety guard keeps its own install path. Sharing code with the plugin is decided by L1's
  first step, not assumed.
- Platforms: macOS fully, Linux except the managed install, Windows a stated non-goal. Node 24.

## 6. Owner approval gates

| Gate | Question | When |
|---|---|---|
| O1 | Host scope | Answered 2026-12-17 |
| O2 | The order | Answered 2026-12-17 |
| O3 | Attended detection | Answered 2026-12-17 |
| O3a | Behaviour when unknown: act as attended | Answered 2026-12-17 |
| O15 | Product direction: record now, build after the base | Answered 2026-12-17 |
| O10 | Retention: log 5 MB with one old file, session files 30 days | Answered 2026-12-17 |
| O13 | Baseline or personal, marked part by part | Answered 2026-12-17 |
| O12 | The personal layer: two source folders in M2b, no more | Answered 2026-12-17 |
| O14 | A list outside the tracked inventory: designed in M2c | Answered 2026-12-17 |
| O5 | Router: scored match first, 120 prompts, half held out | Answered 2026-12-17 |
| O4 | The cap: one per check per turn, a small marker per turn | Answered 2026-12-17, clarified the same day |
| O6 | An old store file: read as not set, ask again | Answered 2026-12-17 |
| O7 | The mode is asked before the first change | Answered 2026-12-17 |
| G2, G3 | Router route, packaging | M4 |
| O9 | Evidence bar: a dated live result, plus strength and last seen firing | Answered 2026-12-17 |
| O11 | Floor: macOS and Linux, Claude Code 2.1.345 | Answered 2026-12-17 |
| G5 | PR #38 | M5 |
| O8 | A gate's own fault: agents blocked, he is warned, CI decides | Answered 2026-12-17 |
| G8 | "Ask first" in Codex | M6 |
| G6 | Each ADR | In its PR |

## 7. Deferred, with the reason

| Item | Why it can wait |
|---|---|
| OpenTelemetry export, an MCP server | No use today (D12, confirmed) |
| A capability schema, a manifest language | Three tools fit in a table |
| Outerkit's own task or install ids | The host's ids are enough |
| Windows | A stated non-goal |
| A database or locks for state | Small JSON files and a rename are enough |
