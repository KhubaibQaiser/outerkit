# Outerkit: owner decisions

Status: a log, started 2026-12-17. A decision is marked approved only when Khubaib has confirmed
it, with his words and the date. Everything under "Unresolved" is a proposal.

Sources: the assessment (`docs/architecture/outerkit-independent-assessment.md`, draft PR #54),
the delivery mode design (`docs/delivery-mode.md`, draft PR #56), the draft plan
(`docs/plans/2026-12-17-implementation-plan.md`, draft PR #57), and the
[verification report](architecture-verification-report.md) for finding numbers.

## 1. Confirmed requirements

Stated by Khubaib in the brief for this evaluation, 2026-12-17.

| # | Requirement |
|---|---|
| R1 | A consistent AI-native engineering workflow across the tools he works in. Not a new agent or IDE |
| R2 | A task stays in the tool it started in |
| R3 | The workflow holds when the model or agent changes inside a session, as far as the tool allows |
| R4 | Enforce where possible, report the limit everywhere else. Visibility over blanket fail-closed |
| R5 | Proof that it works, not config that exists |
| R6 | The core depends on no single vendor |
| R7 | Cost-conscious: deterministic first, small context, model calls only when justified |
| R8 | MCP first-class and optional |

Stated by him on 2026-12-17 as the product direction (O15): requirements PD1 to PD15 in
`product-direction.md`. Recorded, not designed. They are built after the base, as milestone M2c.

## 2. Decisions already made

Each was answered by him through the question tool. This log quotes the record. It does not
re-ask them.

### From the assessment interview, 2026-12-16

| Topic | His answer | Record |
|---|---|---|
| Tools for real work in the next three months | Claude Code, T3 Code, Codex, Cursor. OpenCode not added | Assessment section 2, answer 1 |
| Agent under T3 Code | "Both, I switch" | answer 2 |
| Layers that must hold in every tool | Safety guard, quality gates, rules text and skills, reply and question rules, "Skill router (enhanced)" | answer 5 |
| Where a tool can't enforce a rule | "Strictest available, shown" | answer 10 |
| Gates bind hand-made commits | "Yes, git hooks and CI" | answer 11 |
| Must never break | Safety guard. Install, backup, uninstall. Ask and reply rules. Quality gates | answer 19 |
| Product goal | "After it works for me" | answer 16 |

### From the follow-up and the delivery mode design, 2026-12-17

| Topic | His answer | Record |
|---|---|---|
| Order of work | "Friction first (Recommended)" | Assessment 23.6, F1 |
| Notes home | "Main checkout, shared (Recommended)" | F2 |
| Delivery mode: 17 rulings | As listed in the design's "Rulings" table | `docs/delivery-mode.md` |

### From the plan session, 2026-12-17

| # | Decision | His answer | Note from this review |
|---|---|---|---|
| P1 | What the plan covers | "All of it" | |
| P2 | OpenAI reviewer for this build | "No openai review for this one. Use fallback method" | |
| P3 | OpenAI reviewer model, for later | "gpt-6.3-astra, high (Recommended)" | |
| P4 | Gated items | "Rule on the gates now" | |
| P5 | Who merges | "You merge, PRs stacked (Recommended)" | Read as "Khubaib merges". The wording is ambiguous (V24) |
| D1 | Core direction | "Small design but with a path for new providers integration easily e.g. gemini etc. in future" | The refined architecture keeps it |
| D2 | T3 Code adapter, OpenCode | "Skip both (Recommended)" | Replaced for OpenCode by his answer to O1 on 2026-12-17. Still true that T3 Code itself needs no adapter |
| D3 | Order after the friction fixes | "Codex hooks first" | Kept among the tools. By O2 the tools no longer wait for the friction fixes |
| D4 | Gates bind hand-made commits | "Yes, with an ADR (Recommended)" | Kept |
| D5 | "Ask first" in Codex | "Codex's own prompt" | No hook can make Codex ask (V11). Gate G8 re-opens it |
| D6 | Decision log | "Yes, as specified (Recommended)" | Kept. O2 asks only about when |
| D7 | Where release live checks run | "GitHub, behind approval (Recommended)" | Kept |
| D8 | Router | "Model-ranked router". When it calls a model: "Decide after research" | Kept. O5 adds a measured candidate to that research |
| D9 | Brief sizes | "Two sizes (Recommended)" | Kept |
| D10 | Dev container, Lima VM, `skills.lock`, `setup update` | "Park all four (Recommended)" | Kept |
| D11 | Open PRs | "Fold #38 into the plan" | Kept |
| D12 | MCP server, OpenTelemetry export | "Both out for now (Recommended)" | Kept, confirmed by the docs |
| D13 | Status states | "Four states (Recommended)" | Kept. O9 adds two columns |
| D16 | Packaging for Codex and Cursor | "Research first (Recommended)" | Kept |

## 3. Unresolved decisions

None is left from this review's list. O1 to O15 were answered on 2026-12-17 and are in the
history below. Still his to decide later: the draft plan's gates G2, G3, G5, G6, G7 and G8, the
four points listed as open in `product-direction.md`, and the open point under the table of
section 5.

O1, O2 and O3 were answered on 2026-12-17 and are in the history below. O3 goes one step past
this review's recommendation: it adds the state `unknown`. What a hook does in that state is O3a, answered the same day: it acts as attended. O2 refines his earlier
"Friction first" ruling (assessment 23.6, F1): the friction fixes keep their place in time and
share it with the tool work.

On O1: This review's reading of "all of the
listed", which is his to correct: Claude Code, Codex, OpenCode and Cursor (now Grok Build), each also
when T3 Code runs it. His answer went against this review's recommendation (keep D2).

Gates the draft plan already holds, unchanged: G2 (router route), G3 (packaging), G5 (PR #38),
G6 (each ADR), G7 (project structure interviews), G8 ("ask first" in Codex).

## 4. Decision history

| Date | # | Decision | His words | Rationale he gave |
|---|---|---|---|---|
| 2026-12-17 | O1 | Which tools are in the first integrations. Asked because the brief's "Option B" (Claude Code, Codex, OpenCode, T3 Code) has no record, and D2 skipped OpenCode. Options offered: keep D2, D2 plus OpenCode, the brief's Option B | "All of the listed and its the top priority to support them as early as possible because the immediate use is t3 code which is an orchestrator snd uses these tools under the hood so support for all the listed is top priority" | T3 Code is his immediate place of work, and it runs these tools underneath |
| 2026-12-17 | O2 | The order of work, since O1 and the earlier "Friction first" ruling pull against each other. Options offered: foundations then tools with friction beside, tools strictly first, friction first as ruled | "Foundations, tools, friction beside (Recommended)" | None given. The recommendation's reason: the host file and the log are what every tool needs first, and the friction fixes touch different files |
| 2026-12-17 | O3 | How "nobody to ask" is detected. Stated by him in his follow-up review, not through the question tool | "Explicit OuterKit signal plus SDK-prefix fallback." The explicit signal wins. The `sdk` prefix is a weaker second signal. With neither, the state stays unknown "rather than silently assuming the session is attended". The contract stays provider-agnostic, with the host's own detail in its adapter | "OuterKit should have deterministic session information for sessions it launches while retaining compatibility with sessions started through other entry points. It should not depend exclusively on undocumented or inherited host environment variables." |
| 2026-12-17 | O3a | What a hook does when the attended state is `unknown`, which under O3 is every session he opens himself. Options offered: act as attended, act as unattended, add an attended signal | "Act as attended (Recommended)" | None given. The recommendation's reason: it keeps today's behaviour in his daily sessions, and the source is still shown as `unknown` |
| 2026-12-17 | O15 | How his product direction (per-project setup, per-project skill suggestions, design, plan, build, scored QA as one guided flow) goes into the plan. Options offered: record now and build after the base, record now and build before tool hooks, future work only | "Record now, build after base (Recommended)" | None given. The recommendation's reason: every step of the flow needs the base. Recorded in `product-direction.md` as PD1 to PD15, and as milestone M2c. An earlier "Future work only" answer was an accidental click, withdrawn by him |
| 2026-12-17 | O13 | Whether to mark each skill and guard baseline or personal now. Options offered: a table now from this review's marking, a table now marked by him part by part, leave unmarked | "Table now, I mark each" | None given. The table is section 5. Docs only, no code changes |
| 2026-12-17 | O4 | The cap on reply send-backs. Options offered: once per hook per turn with no state file, three per turn with a counter file, no cap of outerkit's own | "Once per hook per turn (Recommended)" | None given. The recommendation's reason: `stop_hook_active` already tells a hook it has sent the reply back this turn, so no counter file is needed. A reply still wrong after one fix goes through and is logged |
| 2026-12-17 | O5 | The router's path to gate G2. Options offered: a scored word match first on 120 labelled prompts with half held out, or the model route now on 60 prompts | "Scored match first, 120 prompts (Recommended)" | None given. The recommendation's reason: a model call per prompt measured 2.7 s and about 45,000 tokens, so the no-model fix is measured first. G2 still decides whether D8 stands |
| 2026-12-17 | O6 | What an old, unknown or unreadable mode store file does. Options offered: read as not set and ask again, or stop the session until fixed | "Read as not set, ask again (Recommended)" | None given. The recommendation's reason: no mode is guessed because the agent asks, and an upgrade does not block open sessions. The reason is shown once and logged, and the bad file is kept aside |
| 2026-12-17 | O7 | When the delivery mode question is asked. Options offered: before the first change, or at the first prompt of every session | "Before the first change (Recommended)" | None given. The recommendation's reason: reading and answering need no mode, so a read-only session costs no dialog. It refines the wording of his ruling 2 and does not change what a mode does |
| 2026-12-17 | O8 | What a gate's own fault (a crash, not a finding) does once gates also run on his hand-made commits. Options offered: agents blocked and he is warned, or block in both | "Agents blocked, you warned (Recommended)" | None given. The recommendation's reason: his requirement R4, visibility over blanket fail-closed. A real finding still blocks in both, and CI runs the same check on the PR |
| 2026-12-17 | O9 | What counts as `verified` in the support table, and whether it gains two columns. Options offered: a dated live result plus "strength" and "last seen firing", or the four states alone | "Live result, two columns (Recommended)" | None given. The recommendation's reason: his requirement R5, proof and not config. A vendor page alone gives `configured`. Both columns are filled by `doctor --live` |
| 2026-12-17 | O10 | Retention of the decision log and the per-session state files. Options offered: 5 MB log with one old file and 30 days, 20 MB and 90 days, no pruning | "5 MB log, 30 days (Recommended)" | None given. The recommendation's reason: enough to debug a recent problem, small enough to forget about. Checked when writing, no background job. `setup uninstall` removes the folder |
| 2026-12-17 | O11 | Supported systems and minimum versions. Options offered: the tested floor of Claude Code 2.1.345, or a lower floor of 2.1.295 | "Tested floor: 2.1.345 (Recommended)" | None given. The recommendation's reason: support what was tested. macOS and Linux. Codex, Grok Build and OpenCode read "not supported yet" until each has its own live result |
| 2026-12-17 | O12 | When code follows the baseline or personal line of O13. Options offered: two source folders in M2b and no more, one source until M2c, the full personal layer now | "Two folders in M2b, no more (Recommended)" | None given. The recommendation's reason: M2b already moves where rules text and skills are linked from. No registry, resolver or profile is built; those wait for the M2c design |
| 2026-12-17 | O14 | When a list of routed skills outside the tracked inventory is added. Options offered: design it in M2c, a user-local list now in M2b, the tracked list only for good | "Design it in M2c (Recommended)" | None given. The recommendation's reason: a user-local list and a per-project list are one mechanism at two levels, designed once with PD6. Until then the tracked list is the only source |
| 2026-12-17 | Amend | Who amends the draft plan on PR #57. Asked by the plan session, which reported his answer to this one. Options it offered: the plan session amends, the evaluation session amends, hold until he reads PR #58 | "Evaluation session amends" | None given |
| 2026-12-17 | Amend scope | The scope of that amend, asked here. Options offered: a targeted amend, a full rewrite, a pointer only | "Full rewrite" | None given |
| 2026-12-17 | Plan review | Whether the rewritten plan gets a fresh review. Options offered: one Sonnet reviewer, none, one Opus reviewer | "one opus reviewer with mandate to go all in. be brutal and honest and no hallucination keeping feedback grounded and logical and feel free to challenge direction or suggestion if it has better alternative (quote the alternates with citation from the sources) from modern (as ai world is ever changing) well agreed upon standards and articles/github/official sources etc." | In his answer |
| 2026-12-17 | H1 scope | How the plan handles the host edge, after the review found its contract could not write today's output and that it missed one hook script. Options offered: the log first and a small edge, or the full refactor now with the contract corrected | "Full refactor now, corrected" | None given. It went against this review's recommendation |
| 2026-12-17 | O4, reading | The review found that the tool's field cannot tell the two reply checks apart, so "once per hook per turn" as built was one per turn for all. Asked again with examples. Options offered: one per check with a small marker per turn, or one in total with no file | "One per check (Recommended)" | None given. This supersedes "no state file" in O4's first answer |
| 2026-12-17 | G9 | `pr-pipeline` is personal (O13) and the delivery mode, which is baseline, changes sections 2 to 5 of it. Options offered: split it, leave it personal, move it all to baseline, write a new generic baseline workflow | "Split it (Recommended)" | None given. The baseline skill keeps sections 2 to 5 (scope, test first, open the PR, independent review) with the mode's knobs. Sections 1, 6 and 7 (branch, merge, clean up) and his wording go to the personal file. No rule changes meaning. Done in M2b; DM-4 edits the file where it is today |
| 2026-12-17 | G5 | D10 parks `setup update`; D11 folds in PR #38, which adds a `./setup update`. Checked in code: two commands share the name. The parked one moves `skills.lock` for third-party skills and is not built. PR #38's refreshes outerkit's own plugin and writes `outerkit.lock`. Options offered: both hold, both hold and name the later command now, D10 wins and both are parked | "Both hold (Recommended)" | None given. D10 parks the third-party part only (`skills.lock` and its update). PR #38's `./setup update` and `outerkit.lock` stay folded in and M5 reuses them. No code changes. The later command's name is not decided |
| 2026-12-17 | G4, state folder | The plan's call, not yet his ruling: where saved state lives. Today the router's cache needs Claude Code's plugin data folder (`inventory.mjs:93`), which the other tools do not have. Options offered: a tool-neutral folder at the XDG path, `~/.outerkit`, Claude Code's plugin folder | "~/.local/state/outerkit (Recommended)" | None given. Order: `$OUTERKIT_STATE_DIR`, then `$XDG_STATE_HOME/outerkit`, then `~/.local/state/outerkit` |
| 2026-12-17 | G4, signal form | O3 ruled that outerkit's own signal is read first; its form was the plan's call. Options offered: a one-way variable, a two-valued variable, one-way plus `CI=true` | "One-way variable (Recommended)" | None given. `OUTERKIT_UNATTENDED=1`, set only by outerkit's own launchers. No "attended" value. `CI` is not read |
| 2026-12-17 | G4, tool flag | How one hook script knows which tool started it. Options offered: a `--tool` flag with default `claude`, a required flag, detection from the input's shape | "--tool flag, default claude (Recommended)" | None given. A mismatch between the named tool and the input throws |
| 2026-12-17 | G4, provider path | What D1's "path for new providers" is in code. Options offered: three small tables and a recipe, the same with the upgrade condition recorded, run-time adapters now | "Tables and a recipe (Recommended)" | None given. A new tool or provider is a pull request: one entry in `lib/host.mjs`, one in `lib/tiers.json`, fixtures and a support row. Nothing loads code at run time |
| 2026-12-17 | G4, proof before `doctor --live` | O2 builds hooks per tool (M6) before `setup doctor --live` exists (M5), and O9 allows `verified` only on a live result. Options offered: a dated log row from a real thread counts, strict, move the live check forward into M6 | "Strict: wait for doctor --live" | He chose against the recommendation. Rows for Codex, Grok Build and OpenCode read `configured` until `doctor --live` gives a result in M5. The log's date fills "last seen firing" meanwhile |
| 2026-12-17 | Proof under T3 Code | Asked first as "how far does strict reach"; he answered: "Not sure what it means. T3 code is not quite a coding tool like claude code or codex or antigravity. Its an orchestration platform that provides a way to switch and use different configured providers and orchestrator agents. Main tool the outerkit need to support is t3 code with cross provider support for outerkit. So plan accordingly." Asked again with an example. Options offered: the hook's log line read by `setup doctor`, strict everywhere, marked by hand | "Log line, read by doctor (Recommended)" | T3 Code is a "started by" column on each provider's row, not a row. Started by T3 Code: `verified` when `setup doctor` finds the hook's own log line with launcher `t3-code`, inside the log's 30 days. Started directly: the strict rule holds. The log gains `launcher` and `toolVersion`. Skill and rules rows of M2b write no log line, so they read `configured` with "seen by hand" until a hook of that tool logs under T3 Code |
| 2026-12-17 | G8 | D5 chose Codex's own prompt where Claude Code would ask. Codex's hooks page, read today (partly through a summary), says `permissionDecision: "ask"` is parsed but not supported and the tool call continues; deny and exit code 2 work. Its Rules page says `.rules` can prompt and "Rules are experimental and may change." Options offered: deny with a reason, deny plus a `.rules` list, allow with a warning | His own answer: "Codex: use its native approval prompt when an action already requires permission. Codex hooks: use deny for enforceable blocking; don't simulate ask using an unsupported hook response." | Outerkit never returns `ask` to Codex. Hard blocks are a deny. No `.rules` list |
| 2026-12-17 | G8, ask cases | His G8 answer left outerkit's own "ask" cases open (example: `git push origin main` with Codex approvals off). Options offered: deny unless Codex is known to ask, always deny, leave it to Codex | "Deny unless Codex asks (Recommended)" | Denied with the reason by default. The hook stays silent only where it can prove Codex's own prompt will show. Whether hook input shows Codex's approval setting is unknown; checked in M6, and until then every such case is denied |
| 2026-12-17 | Second plan review | The 25 review fixes and today's rulings were read by nobody but the writer. Options offered: one scoped Sonnet reviewer, a full Opus review again, no second review | "Full Opus review again" | He chose against the recommendation. Same mandate as the first. Run after the last plan-changing ruling of this interview |
| 2026-12-17 | Deadline flags | The design uses `--deadline` and `--plan-file` only with `sprint` and does not say what another mode does with them. Options offered: `sprint` only and an error otherwise, a deadline in any mode, accept and warn | "Sprint only, else an error (Recommended)" | None given |
| 2026-12-17 | Short brief | The short brief's shape was the plan's proposal. Options offered: two sections with two send-back checks, three sections with `Options`, two sections and no checks | His own answer: "Option 1 with Context, examples, question and recommendations and why" | The writer's reading, his to correct: three sections, `Context`, `Examples`, `Question and recommendation`, the last one saying which option and why; the two send-back checks of option 1 stay. The first attempt at this question used a brief in the short shape and the brief guard refused it, correctly |
| 2026-12-17 | M2c points, timing | Five points are open that wait on no research: the four in `product-direction.md` ("Open before design") and G7 (his standard layout per stack). Options offered: at the M2c design interview, two now and three at M2c, all five now | "At the M2c design interview (Recommended)" | None given. Nothing changes in the plan. Still open and not askable yet: G2 (after the router measurement), G3 (after the packaging research), G6 (in each ADR's PR) |
| 2026-12-17 | Second review, result | The second Opus review (note `review-2026-12-17-plan-rereview-opus.md`, plan commit `dfc8f0f`): not safe to build from as written; 2 must-fix, 12 should-fix, 6 consider, 3 direction challenges; 24 of the first 25 closed. All 20 addressed in the plan. Four went to him, below | | |
| 2026-12-17 | Launcher mark | The review read T3 Code's source (pingdotgg/t3code at `727ae1b`): only its Claude driver sets `CLAUDE_CODE_ENTRYPOINT: "t3-code"`, so no other provider's hook can log "started by T3 Code". Options offered: one variable set on each T3 Code provider instance, Claude only for now, detect the parent process | "Claude only for now" | He chose against the recommendation. Rows for Codex, Grok Build and OpenCode started by T3 Code read `configured`, and the table says why. The per-instance variable is future work in the README |
| 2026-12-17 | Doctor result to the table | `setup doctor` prints on his machine and `docs/support.md` is committed; nothing carried one to the other (S12). Options offered: doctor prints the row and a PR commits it, the table never says `verified`, a command rewrites the table | "Doctor prints the row, PR commits it (Recommended)" | None given. `setup doctor --support-row`; evidence text `setup doctor, <date>`; a test rejects a `verified` T3 Code row without it |
| 2026-12-17 | G9, unplaced parts | The split placed sections 1 to 7 only (S8). Unplaced: DM-4's four delivery mode additions and "Common traps". Options offered: all of it baseline, traps personal, traps in both | "All of it baseline (Recommended)" | None given. The personal file keeps exactly sections 1, 6 and 7 |
| 2026-12-18 | Plan confirmation | He asked for a picture of the end state before confirming; a page with the parts map, one guardrail firing, strength per provider, the layers, his guided flow and the milestones was delivered, and one panel revised on his question "Whats host edge?". Options offered: confirm M1 to M4, a third review first, changes needed, design the guided flow first | "Changes needed" | The plan is not confirmed |
| 2026-12-18 | Which changes | Asked which parts, four areas offered, several could be chosen | "Guided flow's place (Recommended),Other providers sooner,Plug and play shape,Proof under T3 Code" | All four. Each is asked on its own below before the plan is amended |
| 2026-12-18 | Change 1, proof under T3 Code | Offered again: one variable he sets per provider, `setup` writes it, ask T3 Code to mark all | His own answer: "test first. no assumption. tell me if you want me to verify and tell you" | Nothing decided. A live test first |
| 2026-12-18 | Live test | Read-only checks found `t3 v0.1.16` with `t3 thread start --provider --wait`. Asked who runs a short thread per provider | "I run it now (Recommended)" | Run in a throwaway project. Claude Code: started by command, completed, `CLAUDE_CODE_ENTRYPOINT=t3-code` and T3 Code's own `T3CODE_*` variables present, and outerkit's reply check seen firing. Grok Build: started by command, completed, runs as the Cursor agent (provider id `cursor`), T3 Code's variables present, no outerkit hook. Codex and OpenCode: not run, both disabled in his T3 Code. The plan's premise that no command drives a T3 Code thread is wrong, and its Grok Build text describes a path he does not use under T3 Code |
| 2026-12-18 | Codex and OpenCode under T3 Code | Both are disabled in his T3 Code, so the live test could not run for them. Options offered: he enables them and the test is rerun, go on with two tested, he does not use them in T3 Code | His own answer: "I dont use codex and opencode in t3 code for now but if claude and grok build works the others should work too thats a safe assumption" | Under T3 Code the providers in use are Claude Code and Grok Build. Codex and OpenCode stay in scope (O1) and are not tested there. That they behave like the other two is his stated assumption, not a finding; the same live test is each one's first task when he starts using it in T3 Code |
| 2026-12-18 | Change 1, proof rule | Decided on the live test. Options offered: `setup doctor --live` runs through T3 Code, keep both proofs with T3 Code's variables as the mark, the log line now and the live check later | "doctor --live through T3 Code (Recommended)" | `setup doctor --live` starts a short T3 Code thread per provider with `t3 thread start --wait`, trips one gate and reads outerkit's log. `verified` means that result, started by T3 Code or directly. This replaces three rulings of 2026-12-17: "Log line, read by doctor", "Claude only for now" and the passive `--support-row`. The strict rule holds with no exception. No new variable. The log records the launcher from T3 Code's own variables for "last seen" only. First step: confirm a hook process receives those variables |
| 2026-12-18 | Change 2, other providers sooner | Under T3 Code he uses Claude Code and Grok Build, and Grok Build there is the Cursor agent. Whether it fires a hook was not known. Options offered: test Grok Build now and build its guardrails right after the foundations, test now and build beside delivery mode, keep the order and fix the text | "Test Grok now, build it after the base (Recommended)" | Order becomes: foundations (M1), Grok Build guardrails, delivery mode. Codex and OpenCode follow when he uses them in T3 Code. This changes D3 ("Codex hooks first") and the order inside O2. The test: Cursor's hook documentation, then one live check with a hook file inside the throwaway T3 Code project only |
| 2026-12-18 | Grok Build hooks, live | The test he ruled. Vendor docs read (cursor.com/docs redirects to docs.grok.com/build): hooks load from `<project>/.cursor/hooks.json` and `~/.cursor/hooks.json`; the docs do not say whether they run when another program drives the agent. Live, in the throwaway T3 Code project, with a probe hook inside that project only | | Result: a project-level hook file was loaded and its hook fired; `sessionStart`, `beforeSubmitPrompt`, `preToolUse`, `beforeShellExecution` and `stop` fired; the hook blocked a marker command and let a harmless one pass; the hook process received T3 Code's variables. So Grok Build under T3 Code can have enforced guardrails, through a `cursor` entry in the host edge. The hook input carries the user's email, which outerkit must never log or keep in a fixture. Failures fail open unless an entry sets `failClosed`. Not tested: `ask`, a stop follow-up, file-edit events, user-level hooks |
| 2026-12-18 | Change 3, the guided flow's place | The flow (PD1 to PD15) had no design and no tasks and sat after the base. Options offered: design it now and build it after the base, design it now and build a first slice early, keep it late and detail the outline | "Design now, build after the base (Recommended)" | The design interview runs now, one question at a time, and ends in a design doc as `proposed`. The base is checked against it before F1 and H1 start. The flow's build order is decided with the design in hand. This replaces "At the M2c design interview" of 2026-12-17 for timing: the interview is now |
| 2026-12-18 | Change 4, plug and play | The plan gave two source folders inside the repo and no more (O12, O14). Four abilities offered, several could be chosen: add a skill or guardrail without editing the repo, a project layer, a stated order of who wins, switches per guardrail | "Add without editing the repo (Recommended), A project layer, A stated order of who wins, Switches per guardrail" | All four. They are designed in the design interview that change 3 starts now. This reopens O12 ("Two folders in M2b, no more") and O14 ("Design it in M2c"): the shape of M2b waits for that design |
| 2026-12-18 | Design interview | Run on his ruling of change 3. Fourteen answers, in his words, in `product-direction.md` ("Design interview"). The design that follows is `guided-flow-design.md`, status `proposed` | | Not accepted yet. Several of his answers went against the recommendation and are recorded there as such, among them "Nearest always wins", "No trust step, narrow ADR 0003", "Every step enforced", "Per mode only", "All five now", "Trusted pool, plus web candidates to vet" and "Local server, page saves directly" |
| 2026-12-18 | One PR | Asked what next, he answered: "didnt i ask to compile everything into one PR (PR#59)? why are other PRs still opened?" PR #59 had been made by another session; the request had not reached the evaluation session, whose work kept landing on #57 and #58. Options offered: the evaluation session updates #59 and closes the four, the other session keeps #59, leave it until merge | His own answer: "update #59 and close others but ensure nothing is lost in the compilation" | Done the same day: the heads of #57 (`cf96b5f`) and #58 (`f4181b1`) merged into `docs/redesign-compiled` with merge commits; each of the 9 files compared byte for byte with its source PR, 0 differences; every commit of #54, #56, #57 and #58 is an ancestor of the compiled branch; #54, #56, #57 and #58 closed with a link to #59, their branches and descriptions kept. From here this branch is the only place the redesign docs change. Lines in these docs that name "PR #57" or "PR #58" as where a file lives are stale and mean this PR |
| 2026-12-19 | His intended direction, and the workflow interview | He described the product in two long messages and asked whether the plan supports it; it covered 5 of 35 points. He then answered twelve questions (W1 to W12 in `product-direction.md`), ruled "Nothing until the new design is reviewed", and instructed: "save below questions as my intended direction/roadmap for the outerkit and the plan needs to match it." | | His words are in `intended-direction.md`, unchanged. The design is `guided-flow-design.md`, version 2, `proposed`. The plan of 2026-12-17 is on hold. Earlier notes in this file that call G7 or the four design points open are superseded: all are answered in `product-direction.md` |
| 2026-12-19 | Review of design version 2 | Asked who reviews it; "Two reviewers, one of each". Sonnet checked the design against his words; Opus checked facts, feasibility, the roadmap and direction | | Sonnet: mostly matches; 3 must-fix, 15 should-fix, 12 consider; the design's own coverage count (32 met) was too generous, nearer 22 met and 13 partly, and 8 things he asked for were never numbered. Opus: not ready to confirm; 6 must-fix, 10 should-fix, 6 consider, 5 direction challenges. Its main points: no stage exit names an approval record an agent cannot write itself; nothing ties a session to its piece of work and stage; parallel builders are not isolated; per-tool hooks alone cannot enforce every step, so the commit and CI boundary must be the real gate; T3 Code already has a durable workflow engine (`t3 workflow`) that covers most of the coordinator; first real use comes too late in the roadmap. Security points it raised were reported to him directly and are not written here. Nothing in the design is changed yet; each decision goes to him first |
| 2026-12-19 | Review decision 1, the coordinator: test first | The review found the design's coordinator (an agent session calling `t3 thread start`) weak, and that T3 Code ships a workflow engine. Options offered: test `t3 workflow` now and then decide, adopt it on paper, keep the session and fix it | "Test t3 workflow now, then decide (Recommended)", then "I place it, run, and remove it (Recommended)" for the one file T3 Code needs in its own workflows folder, then "Run the probe, then remove the file (Recommended)" | Run on his `t3 v0.1.16` in a throwaway project. Workflows are switched on for him. A planner step ran on Claude and returned typed data. The engine stopped for his approval; he could not find the question in the app at first and found it with step-by-step directions. His answer was recorded as `answeredBy: "T3 Code Desktop"` with a session id and a time. Two builders started in the same millisecond, each in its own git worktree and branch. A reviewer on Grok Build saw both builders' commits. The run was held by the server, not by a session. A second, question-only run answered by command was recorded as `answeredBy: "t3 workflow signal"` with no session, so an answer given in the app can be told apart from one typed by command. Not tested: a failed step, a timeout, a restart during a run, more than two agents, a pull request wait, and whether the app's answer record can be produced by another route. The test file was removed afterwards |
| 2026-12-19 | Rulings after the reviews, and the open points | Ten decisions after the two reviews and eight open points, each asked on its own. His words are in `product-direction.md`, rows V1 to V8 and P1 to P8. Two further decisions concerned security and were put to him privately; their outcomes are recorded there as V4 and V5, without the detail | | Design version 3 (`guided-flow-design.md`) holds them. A private report for T3 Code's maintainers about one test result was drafted for him and not sent |
| 2026-12-19 | Scoped review of design version 3 | "Settle the open points, then a scoped review (Recommended)". One fresh reviewer on the default model read version 3 against his words, his rulings and the two earlier reviews | | Verdict: he can confirm it after fixes. 3 must-fix, 16 should-fix, 9 consider. Must-fix: nothing says how the stage record and his approval reach the commit hook and the CI check; roadmap stage 2 depends on pieces placed in later stages; several delivery mode rulings and settings were dropped without a line. The reviewer reads the coverage as about 28 of 43 designed, not 36. Security points it raised were reported to him directly. Nothing in the design is changed yet |
| 2026-12-19 | Design version 3 accepted | After the scoped review's blocking points were settled (F1 to F3 in `product-direction.md`) and its other findings fixed. Options offered: confirm and write plans for stages 1 and 2, one more scoped review first, changes needed | "Confirm, and write plans for stages 1 and 2 (Recommended)" | `guided-flow-design.md` is the accepted direction. The plan of 2026-12-17 stays on hold; its foundations tasks are reused for stage 1. Next: a plan for stage 1 (foundations) and one for stage 2 (the thinnest end-to-end flow), each reviewed and approved by him before any build |
| 2026-12-19 | Review of the plan for stages 1 and 2 | His point of the same day on linters is recorded as L1 and L2 in `product-direction.md`. The plan `docs/plans/2026-12-19-stages-1-2-plan.md` was read by one fresh Opus reviewer on his word | | Verdict: he can approve it after fixes. 5 must-fix, 14 should-fix, 8 consider. Must-fix: how the plan folder reaches the builders' worktrees and how chunk status is committed; task 2.5 breaks T3 Code's workflow rules (input and output outside a step, `agent` where `agent.try` is needed, step names unique per chunk instead of per run, no `version`); the helper tests do not run in CI; task 2.0 drops checks the design puts there; delivery mode rulings 14 and 17 are neither built nor listed as left out. Security points it raised were reported to him directly. Nothing in the plan is changed yet |

## 5. Baseline or personal (O13)

Marked by him, one part at a time. Baseline is what anyone installing outerkit gets. Personal is
his own preference, opt-in for anyone else. Docs only: no gate or skill changes with this table.

| Part | His marking | His words |
|---|---|---|
| Safety guard (`agent-guard`) | Baseline | "Baseline (Recommended)" |
| `pr-pipeline` | Personal | "Personal" |
| `skill-router` | Baseline | "Baseline (Recommended)" |
| `ship-readiness-audit` | Baseline | "Baseline (Recommended)" |
| `learn` | Baseline | "Baseline (Recommended)" |
| `design-doc` | Baseline | "Baseline (Recommended)" |
| `backend-quality-bar` and its gate | Baseline | "Baseline (Recommended)" |
| `postgres-quality-bar` and its gate | Baseline | "Baseline (Recommended)" |
| `fe-quality-bar` | Baseline | "Baseline (Recommended)" |
| `react-practices` and its gate | Personal | "Personal (Recommended)" |
| `adhd-replies` and its three hooks | Split: the reply format and `summary-block.mjs` are personal. Asking through the question tool (`ask-via-tool.mjs`) with an evidence brief (`ask-evidence.mjs`) is baseline | "Split it (Recommended)" |
| `home/CLAUDE.md` working agreement | Split by section, table below | "it now into its own like categories. What should go in the baseline, what should go in the personal baseline." |

The working agreement, by section. Proposed by this review at his request and accepted by him on
2026-12-17 ("Accept this split (Recommended)"). The file itself is split in M2b.

| Section | Marking | Note |
|---|---|---|
| Who decides | Baseline | His name becomes "the user" |
| Respect the mode he sets | Baseline | |
| Evidence before claims | Baseline | |
| Rulings go into the repo the same turn | Baseline | |
| Scope | Baseline | |
| Findings outside the current work become GitHub issues | Baseline rule, personal setting | The tracker (GitHub) is his choice |
| Cost | Personal | "Subagents default to Sonnet" is his budget choice |
| Usage limits: ask at 80%, park on his word | Baseline rule, personal setting | The 80% and 90% figures are his |
| Secrets | Baseline | |
| Pass context between agents through files | Baseline | |
| Errors: fail fast, never swallow | Baseline | |

Ruled 2026-12-17 (G9, "Split it (Recommended)"): `pr-pipeline` is split in M2b. The baseline skill
keeps sections 2 to 5, which the delivery mode's knobs govern. Sections 1, 6 and 7 and his own
wording go to the personal file. The row above reads "Personal" for that personal part.

