# Outerkit: architecture verification report

Status: evaluation only, written 2026-12-17. Nothing here is decided. Only Khubaib accepts a
decision or an ADR. No source file, config, hook, skill, test or workflow was changed.

| Item | Value |
|---|---|
| Review date | 2026-12-17 |
| Repository revision inspected | `cfbd1bf3414da607a32f9be926aef93578eaac48` (`origin/main`, merge of PR #52) |
| Draft plan evaluated | `docs/plans/2026-12-17-implementation-plan.md` at `e2f4b0a39c16d0a0bec3c5bf3f3c3cbe43582415` on `docs/implementation-plan` (draft PR #57) |
| Design it builds on | `docs/delivery-mode.md` at `dc639bd` on `docs/delivery-mode` (draft PR #56) |
| Previous review | `docs/architecture/outerkit-independent-assessment.md` at `8ccb767` on `docs/architecture-assessment` (draft PR #54). Called "the assessment" below |
| Written by | A Claude Code session, with three Sonnet research agents for the vendor docs |
| Companion documents | [Refined architecture](outerkit-refined-architecture.md), [refined plan](../plans/2026-12-17-refined-implementation-plan.md), [owner decisions](owner-decisions.md) |

Paths: the repo keeps plans in `docs/plans/` and decision records in `docs/adr/`. PR #54 adds
`docs/architecture/`. This report, the architecture and the decision log sit in
`docs/architecture/`, and the refined plan in `docs/plans/`. No file from another branch is
overwritten.

## 1. Verdict in short

The direction is sound: keep today's Node hook scripts as the core, add thin per-tool formats, no
framework. The draft plan is not ready to build as written. It has no blocker that needs a
redesign. It has seven corrections that are cheap now and costly after the code exists
(findings V1 to V7), and one scope question only Khubaib can settle (V8). He settled it on
2026-12-17: Claude Code, Codex, OpenCode and Cursor are all in, as top priority, because T3 Code
runs them. That moves the multi-tool work ahead of where the draft plan has it and makes V1
and V2 more pressing, not less.

## 2. Scope and method

1. Read the brief, the draft plan, the delivery mode design and the assessment in full.
2. Inspected the repository at the revision above in a fresh worktree: every hook script's input
   and output edges, the hook wiring, the router, the installer's test pins, CI.
3. Ran both test suites.
4. Ran a small live probe of the plan's riskiest assumptions with a throwaway plugin in a scratch
   folder (section 5).
5. Re-read the vendor docs through three research agents, each told to re-verify the assessment's
   claims on the live page and report differences (section 6).
6. Searched the repo, the three draft PRs and the earlier sessions' notes for "Option B".

Evidence labels:

| Label | Meaning |
|---|---|
| **Live** | Live-tested by this review on 2026-12-17 |
| **Docs** | Read in the vendor's current documentation or source by a research agent on 2026-12-17. Not run |
| **Repo** | Read in the repository at the inspected revision |
| **Unverified** | Looked for and not found, or it needs a live test nobody has run |

Limits of this review:

- Nothing was tested in T3 Code, Codex, Cursor (now Grok Build) or OpenCode. Every claim about
  them is Docs or Unverified.
- The live probe ran on Claude Code 2.1.345. The newest release on 2026-12-17 was 2.1.351 (Docs).
- The research agents read long pages through a summarising fetch. Where that matters the row
  says so.

## 3. Current state

| Fact | Evidence | Label |
|---|---|---|
| 60 tracked files. 11 plugin hook entries on 5 events, plus 2 safety guard entries in `home/settings.json` | `plugins/khubaib/hooks/hooks.json:3-100`, `home/settings.json` | Repo |
| 463 tests pass: 213 shell, 250 node, on macOS with Node 24.21.0 | `bash tests/run.sh`, `node --test` | Live |
| Claude Code is the only tool `setup` installs for | `setup`, `home/settings.json` | Repo |
| No decision log, no version field, no live check. A merge to `main` is the release | `plugins/khubaib/.claude-plugin/plugin.json` | Repo |
| No build from the draft plan had started when this was written: no state note, no new branch, PR or worktree | `git fetch`, `gh pr list`, notes folder | Live |
| Open PRs: #57, #56, #54, #14 (drafts), #53, #42, #41, #38 | `gh pr list` | Live |

What changed since the assessment: nothing on `main`. The delivery mode design and the plan were
written. Two facts the plan leans on were unknown then and are settled now (section 5): the
session id is shared, and Claude Code caps reply send-backs itself.

## 4. Findings matrix

Severity describes the practical failure, not the size of the fix.

| # | Area | Finding | Verdict | Evidence | Severity | Required action | Needs owner |
|---|---|---|---|---|---|---|---|
| V1 | E. Observability | The decision log is in Batch 2, after 14 PRs of Batch 1. Until then nothing shows whether a hook fired, in Claude Code or in T3 Code. The plan runs its build in a T3 Code thread, where no hook has been seen firing | Confirmed | Plan lines 236, 297-298, 870, 882. Assessment 23.10 | High | Move a minimal log (one append function, called by the existing hooks) to the front. It also settles the T3 Code question in one prompt | Yes. It changes his ruled order (F1) by two small PRs |
| V2 | A. Host independence | Batch 1 writes three new hooks straight in Claude Code's input and output shapes (`mode-hook`, `sendback-cap`, the brief guard change). The shared host file comes later, in Batch 2, and would then be retrofitted under them | Confirmed | Plan lines 529, 564, 697, 870. Today's scripts: `route.mjs:80`, `summary-block.mjs:120-126`, `ask-evidence.mjs:93-103` | Medium | Add the host file first, for one tool, and write the new hooks on it | Yes, with V1 |
| V3 | F. Enforcement | "Nobody to ask" is detected by `CLAUDE_CODE_ENTRYPOINT` starting with `sdk`. The variable is undocumented, and a headless run started from inside a session inherits the parent's value | Confirmed | `summary-block.mjs:106`, `ask-via-tool.mjs:162`, plan line 537. Live: a `claude -p` child of a desktop session reported `claude-desktop`, and `sdk-cli` only with the variable unset. Docs: the name appears on no docs page | High | One function decides "attended". Launchers that outerkit owns set an explicit variable. Plan line 589 ("a `-p` run has an entrypoint that starts with `sdk`") is false in the place the plan runs it, so DM-3's live check would fail as written | Yes |
| V4 | D. Continuity | Session id shared by a command, a prompt hook, a subagent's hook and a resumed run | Already addressed by a live test | Section 5, rows L1 to L3 | none | Task 0.2 can shrink to a regression fixture. Gate G1 is unlikely to open | No |
| V5 | F. Enforcement | The send-back cap (W1-3) adds a state file per hook per session to stop a loop. Claude Code already ends the turn after 8 send-backs in a row | Partially confirmed. The loop risk is real only in tools that are out of the first build | Docs: hooks page, cap of 8, changeable by `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`, since 2.1.143. Cursor's imported `stop` hooks have no limit. Codex documents none | Medium (unneeded state and code now) | Use the stateless form the plan itself names (one send-back per hook per turn, read from `stop_hook_active`), or keep three with the state file. His call | Yes |
| V6 | I. Routing | D8 chose a model-ranked router. The only working route is a command hook that starts a second headless Claude. Measured: 2.7 s and about 45,000 tokens of context per call on his setup. A prompt-type hook cannot add context. `--bare` made no model call on a plan sign-in | Confirmed | Section 5 row L8. Docs: hooks page, prompt hook response is `{ok, reason, impossible}`. Plan lines 836-838 | High (cost and latency on every prompt, if called every time) | Measure a scored word match on the same labelled set before G2, so G2 compares three routers. Fix a recursion guard and a cascade ("only when unsure") into W1-1b | Yes, at G2 |
| V7 | G. State | Store files carry no version. `getSession` throws on an unknown knob or value, and the mode line then tells the agent to stop. The knob values are declared starting values, so they will change, and every older session file would then stop its session. Nothing ever deletes a session or counter file | Confirmed | Plan lines 463-465, 535, 698. Design ruling 4 | Medium | A `v` field. An unknown version or knob reads as "not set, ask again" and says why. Prune files older than 30 days when a mode is set. Folder mode `0700` | Yes, for the fallback behaviour |
| V8 | B. Scope | The brief says an earlier "Option B" covered Claude Code, Codex, OpenCode and T3 Code, and that D2 skips T3 Code and OpenCode | Not confirmed as recorded. No "Option B" exists in the repo, the three PRs or either session's notes. The recorded answers are: tools in use are Claude Code, T3 Code, Codex and Cursor, "OpenCode not added" (assessment answer 1), and D2 "Skip both" | Search of the repo, PR bodies and comments, and both notes folders. Assessment section 2 | High until settled | Asked and answered on 2026-12-17: all of the listed tools, as top priority. See [owner decisions](owner-decisions.md), O1 | Answered |
| V9 | B. Scope | D2 does not drop T3 Code as a place to work. It drops a T3 Code adapter. T3 Code has no rules, skills, hooks or plugins of its own to adapt to | Confirmed | Docs: T3 Code source. It passes its own hooks, an MCP server and a `plugins` option to the Agent SDK | Low | Say it in `docs/support.md` as "supported through the harness under it" | No |
| V10 | B. Scope | T3 Code has more surface than the assessment found: a settings file with `mcpServers` and `disabledSkills`, per-instance `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, and a headless CLI (`t3 thread … --wait --json`) | Newly discovered | Docs: T3 Code source at `e2f49af` and v0.1.16 | Medium | A T3 Code live check may be scriptable, which the assessment ruled out. `disabledSkills` and a per-instance config folder are two more ways outerkit can be absent there | No |
| V11 | B. Scope | D5 chose "Codex's own prompt" for "ask first". No supported way exists for a hook to make Codex ask. A `PreToolUse` answer of `ask` fails and the tool still runs. `PermissionRequest` fires only when Codex would prompt anyway. `.rules` can prompt on fixed patterns and is labelled experimental | Confirmed | Docs: Codex hooks and rules pages | Medium (a ruling that cannot be built as worded) | Gate G8 already re-opens it. Bring these facts to it. The honest choices are deny, or a fixed `.rules` list | Yes, at G8 |
| V12 | K. Portability | Plugin hooks run a bare `node`. A desktop app started from the Finder often has a short `PATH`. If `node` is not found, every plugin hook fails without blocking, and the commit gates block every commit. The safety guard already searches for Node (`agent-guard/run.sh:8-10`). The plugin hooks do not | Unverified. A candidate cause for "it is missing in T3 Code", which has no confirmed cause | `hooks.json:10-95`, `agent-guard/run.sh:8-10`, assessment 23.10 | Medium | The minimal log of V1 shows it at once. `setup doctor` gets a row | No |
| V13 | F. Enforcement | "The owner sets the mode, an agent never picks it" cannot be enforced in step 1. The session-start flow has the agent run `/khubaib:mode` after the answer, and commands are now skills a model can invoke | Confirmed | Design lines 12-13. Plan lines 493-494, 539. Docs: commands are merged into skills | Medium | Log every mode change. State the limit. Tighten the command's pre-approved shell pattern (detail given to the owner directly) | No |
| V14 | F. Enforcement | Every first prompt of every session is answered with the mode question, a read-only question included | Confirmed | Plan lines 539, 556-557 | Medium (friction, against the design's own anti-goal) | Offer the alternative: ask at the first action that changes something | Yes |
| V15 | C. Canonical source | The knob table lives once, in code, and skills point to it. A test stops copies | Confirmed as sound | Plan lines 380-405, 637-640 | none | Keep | No |
| V16 | E. Observability | The four states (D13) cannot say "works, but weaker here" or "seen firing in real use" | Partially confirmed | Assessment 11.1, 9.1 | Low | Keep the four states. Add two columns: strength (blocks, feedback, advisory, none) and last seen firing | Yes, small |
| V17 | E. Observability | `InstructionsLoaded` is planned as proof that the rules text loaded. In the probe it fired zero times in a fresh run and twice in a resumed run, once with a different session id | Newly discovered. One run each, not explained | Section 5 row L7. Plan line 870 | Low | Do not build the "rules text loaded" check on it until it is re-tested | No |
| V18 | G. State | Two state homes: the router's cache stays in `CLAUDE_PLUGIN_DATA`, the new store goes to the neutral folder. The plan's claim that "no hook depends on a variable only one tool sets" is not true for the router | Confirmed | `inventory.mjs:93-96`, plan lines 105-108 | Low | Move the cache when the router is next touched (W1-1b), or state the exception | No |
| V19 | G. State | `setup uninstall` learns about the state folder only in Batch 2 | Confirmed | Plan line 871 | Low | Move it into the PR that creates the folder. Install, backup and uninstall is a never-break item | No |
| V20 | I. Routing | 60 prompts for 19 tags is about 3 per tag. The same agent writes the labels and tunes against them, with no held-out part, no paraphrases and no latency or token numbers | Confirmed | Plan lines 660-678 | Medium | At least 120 prompts, split into a tuning and a held-out half, at least 5 per tag, a fifth with no tag, ten paraphrase triples. Report precision and recall per tag | Yes, small |
| V21 | I. Routing | Live: this review's own task brief drew 7 router tags. Two automated notices later drew 6 and 4, UI skills among them | Confirmed | The router notes this session received | Medium | Supports W1-1a and adds a case: text that is not from the owner | No |
| V22 | K. Tests | Tests pin counts in words and numbers: "exactly eleven commands", "nine commands and ten skills", and the manifest description says "nine commands" | Confirmed | `tests/run.sh:744`, `:749`, `plugin.json` | Low | Derive the counts. Each new hook or command otherwise edits three places, which is why the plan gives one lane the lock | No |
| V23 | K. Tests | No hook input recorded from a real tool is used as a fixture. Real input has fields the hand-written ones lack (`prompt_id`, `effort`, `model`, `permission_mode`) | Confirmed | Test files, section 5 row L4 | Low | Record one real input per event per tool as a fixture, starting with the probe's | No |
| V24 | K. Ownership | Ruling P5 is quoted as "You merge, PRs stacked". The plan says the coordinator never merges and Khubaib merges. The two agree only if "You" is Khubaib | Partially confirmed (ambiguous wording, same intent) | Plan lines 79, 153 | Low | Write it as "Khubaib merges" | No |
| V25 | K. Process | The plan was reviewed once. Its 19 corrections were not reviewed again. The delivery mode design is marked approved while its PR is a draft and lane A's base depends on it | Confirmed | Plan lines 9-10, 26, 198 | Low | Fold this report's corrections in, then one fresh review of the changed parts | No |
| V26 | A. Model names | `tiers.json` gains an `openai` entry that nothing in step 1 reads, with one value the plan calls a guess | Confirmed | Plan lines 472-474 | Low | Add the entry with the code that first reads it | No |
| V27 | J. Security | A project's own settings can switch every user and plugin hook off, and a project value wins over the user's | Confirmed | Docs: hooks page, `disableAllHooks` | Medium, already known | The doctor row the assessment proposed. Unchanged | No |
| V28 | H. MCP | No outerkit MCP server is needed now | Confirmed | Docs: MCP 2026-07-28. A server cannot see or block a host's other tool calls | none | Keep D12 | No |
| V29 | E. Observability | OpenTelemetry export is not justified now | Confirmed | Docs: GenAI conventions are in Development, first release v0.1.0 on 2026-11-21 | none | Keep D12. Keep host ids in the log | No |
| V30 | D. Continuity | The mode line repeats all 16 knobs on every prompt. The design says the cost is not measured | Confirmed | Plan lines 536, 546. Design line 334 | Low | State the line's byte count in the PR. A short line per prompt with the full list at session start is the cheaper form if it matters | No |

## 5. Live tests run by this review

All in a scratch folder with a throwaway plugin of this review's own (one logging script and one
command). Nothing was written to his settings. Total list-price cost about $0.06.

| # | Question | Result | Meaning for the plan |
|---|---|---|---|
| L1 | Do a prompt hook, a `Stop` hook, a `PreToolUse` hook, a `SubagentStart` hook and a hook inside the subagent see one session id? | Yes. 18 of 19 logged lines carried the stream's id. The one that did not is the `InstructionsLoaded` line of L7. Subagent lines add `agent_id` and `agent_type` | Task 0.2 passes on 2.1.345 |
| L2 | Does `${CLAUDE_SESSION_ID}` expand in a plugin command's body? | Yes, to the real id. `${CLAUDE_PLUGIN_ROOT}` expands too | `/khubaib:mode` can pass the id |
| L3 | Does `--resume` keep the id? | Yes. `SessionStart` reports `source: resume` | "Per session" survives a resume |
| L4 | What does the `Stop` input hold? | `session_id`, `stop_hook_active`, `last_assistant_message`, `model`, `effort`, `prompt_id`. `UserPromptSubmit` has `prompt_id` and no `model` | The cap can be stateless. The model is known at `Stop` and at tool calls, not at prompt time |
| L5 | What is `CLAUDE_CODE_ENTRYPOINT` in a `claude -p` run? | `claude-desktop` when started from a desktop session. `sdk-cli` with the variable unset | Finding V3 |
| L6 | Are hook events in the headless stream? | Only `SessionStart` by default. `--include-hook-events` exists | DM-3's live check needs that flag |
| L7 | Does `InstructionsLoaded` fire reliably? | No line in a fresh run. Two in a resumed run, one with another session id | Finding V17 |
| L8 | What does a second headless Claude cost per call? | Three Haiku calls: 2.66 to 2.78 s wall, about 45,000 tokens of context read or written, $0.0037 to $0.0049 at list price. `--bare` returned with no model call | Finding V6 |
| L9 | Do the suites pass at the inspected revision? | 463 of 463 | The baseline is green |

## 6. Documentation research

Read on 2026-12-17. Vendor pages carry no "last updated" stamp, so the product version current
that day is given.

| Topic | What the source says | Source | Label |
|---|---|---|---|
| Claude Code hook events | 35 events. `PreModelSwitch`, `PostModelSwitch`, `PreCompact`, `PostCompact`, `InstructionsLoaded`, `SubagentStart` all exist | https://code.claude.com/docs/en/hooks (2.1.351) | Docs |
| Claude Code send-back cap | After 8 `Stop` send-backs in a row the turn ends. Since 2.1.143 | same, and https://code.claude.com/docs/en/changelog | Docs |
| Claude Code hook order | Matching hooks run in parallel. No order is promised | https://code.claude.com/docs/en/hooks | Docs |
| Claude Code hook types | `command`, `http`, `mcp_tool`, `prompt`, `agent`. A prompt hook cannot add context | same | Docs |
| Claude Code after compaction | Context that hooks added earlier is summarised. `SessionStart` runs again with `source: compact` | https://code.claude.com/docs/en/context-window | Docs |
| Claude Code `model` in hook input | `SessionStart`, tool, permission and `Stop` hooks, since 2.1.345. Not every event | hooks page and changelog | Docs, and Live for `Stop` and `PreToolUse` |
| Claude Code skills folders | `.agents/skills` is not read. `AGENTS.md` is read only when no `CLAUDE.md` exists, since 2.1.277 | https://code.claude.com/docs/en/skills , https://code.claude.com/docs/en/memory | Docs |
| Agent SDK defaults | With `settingSources` omitted, user, project and local settings load, hooks included. `plugins` defaults to empty | https://code.claude.com/docs/en/agent-sdk/typescript | Docs |
| Agent tool model | Takes an alias only (`sonnet`, `opus`, `haiku`, `fable`) | https://code.claude.com/docs/en/sub-agents | Docs |
| Codex hooks | Stable since 0.124.0. `PreToolUse` can deny and cannot ask. `PostToolUse` does not undo. `Stop` can continue, with no documented cap. Hooks are trusted by hash | https://learn.chatgpt.com/docs/hooks (CLI 0.178.0). The old `developers.openai.com/codex` addresses redirect there | Docs |
| Codex hooks under `codex exec` and `app-server` | No docs sentence. Source handles hook events in `exec` | https://github.com/openai/codex (`codex-rs/exec/src/lib.rs`) | Unverified |
| Codex plugins | Reads `.claude-plugin/marketplace.json` as a legacy catalog. Plugin hooks only for plugins installed by hand in the desktop app | https://developers.openai.com/plugins/build/plugins | Docs |
| Codex rules text and skills | `AGENTS.md`, 32 KiB cap, no `CLAUDE.md`. Skills in `.agents/skills`. Descriptions left out of the first list by default since 0.176.0 | https://learn.chatgpt.com/docs/agent-configuration/agents-md , https://learn.chatgpt.com/docs/build-skills | Docs |
| Cursor | `cursor.com/docs/hooks` redirects to Grok Build's docs, and Cursor's changelog page says "Cursor is now Grok Build" | https://docs.grok.com/build/agents-window/hooks (CLI 2.0.13, desktop 3.34) | Docs |
| Grok Build hooks | Imports Claude Code hooks from Claude settings files by default. Nothing on importing from Claude plugins. The prompt hook can only block. Imported `stop` hooks have no loop limit | https://docs.grok.com/build/agents-window/reference/third-party-hooks | Docs |
| T3 Code | An orchestrator. Drives Claude through the Agent SDK, Codex through `app-server`, and others through ACP. Adds its own `Stop` and `SubagentStart` hooks and an MCP server. v0.1.16 of 2026-12-12 | https://github.com/pingdotgg/t3code | Docs |
| T3 Code entrypoint | The value `t3-code` was not found in the adapter file. The owner saw it in a thread on 2026-12-17 | same | Unverified in source, observed by the owner |
| ACP | v2 in preview since 2026-11-20. Standardises the editor-to-agent session. No hooks or rules | https://agentclientprotocol.com | Docs |
| OpenCode | v2.5.1. No command hooks from config. Extending it means a JavaScript plugin, in one of two incompatible plugin APIs. A request for Claude Code hook compatibility was closed as not planned on 2026-11-12 | https://opencode.ai/docs/plugins/ , https://github.com/anomalyco/opencode/issues/12472 | Docs |
| Agent Skills spec | Fixes the file format. Not where skills live, which copy wins, or when one loads. `allowed-tools` is experimental. No version shown | https://agentskills.io/specification | Docs |
| MCP | Revision 2026-07-28, stateless. A server cannot see the conversation or other servers | https://modelcontextprotocol.io/specification/2026-07-28/architecture | Docs |
| MCP security guidance | Names confused deputy, token passthrough, SSRF, session hijacking, local server compromise and scope minimisation | https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices | Docs |
| OpenTelemetry GenAI | Development status. Agent and tool spans are not stable | https://github.com/open-telemetry/semantic-conventions-genai | Docs |

## 7. How accurate was the previous review

| Earlier claim | Class | Why |
|---|---|---|
| Accept the goal, reject the rewrite, shared hook core with thin formats | Confirmed and still relevant | Codex and Grok Build still follow Claude Code's hook contract closely. OpenCode does not, which is why it costs more |
| No T3 Code adapter | Confirmed and still relevant | It has no rules, skills, hooks or plugins of its own (V9) |
| No MCP server, no OpenTelemetry export now | Confirmed and still relevant | V28, V29 |
| Router precision is a measured problem | Confirmed and still relevant | V21 |
| In Codex an "ask" cannot be passed through | Confirmed and still relevant | V11 |
| The session id must be checked live | Confirmed, now addressed | L1 to L3 |
| A reply hook could loop without end (C6, U11) | Partially correct | True for Grok Build's imported hooks. Not for Claude Code, which caps at 8 |
| T3 Code has no headless entry, so test by hand | Not supported by current evidence | V10 |
| T3 Code has no user-facing extension layer | Partially correct | No agent-side layer. It does have settings that switch skills off and add MCP servers |
| The `sdk` entrypoint prefix marks a headless run | Not supported by current evidence | V3. The assessment's first reading of it for T3 Code was already withdrawn in its 23.10 |
| A hook type that runs a model is a route for the router (the plan's R-2) | Not supported by current evidence | V6 |
| `InstructionsLoaded` proves the rules text loaded | Partially correct | The event exists. It did not fire reliably (V17) |
| The log belongs early (milestone 1, step 2, in the assessment's section 20) | Confirmed and still relevant, then lost | Its own "friction first" reorder in 23.7 moved the log to item 8. V1 |
| The T3 Code baseline criteria A1 to A3 | Confirmed and still relevant, then lost | The plan keeps only "note any send-back seen" |
| Bare `node` in plugin hooks under a desktop app | Newly discovered | V12 |
| Store versioning and clean-up | Newly discovered | V7 |
| Cost of a model call from a hook, in numbers | Newly discovered | V6 |

## 8. Risks and contradictions

1. **Building in the one place nothing has been verified.** The coordinator runs in a T3 Code
   thread. The plan's guards (the question guard, the reply rules) are assumed to fire there.
2. **A headless child inside a session is treated as attended.** It gets the mode question and
   the reply rules with nobody to answer (V3).
3. **Two rulings cannot be built as worded**: D5 (V11) and, at an acceptable cost, D8 (V6). Both
   already have a gate. Neither blocks Batch 1.
4. **Scope record**: "Option B" against D2 (V8).
5. **Order**: the owner ruled "friction first". Findings V1 and V2 ask for two small PRs ahead of
   the delivery mode hook. That is a change to his order and is asked, not assumed.

## 9. Decisions to preserve, revisit and defer

| Preserve | Why |
|---|---|
| Today's scripts as the core, no framework, no schema, no daemon (D1) | Every finding above is a correction inside this design |
| The neutral state folder | Right, with V7 and V18 |
| The knob table in one place | V15 |
| Tiers `default` and `strong`, vendor names in one file | Fits the Agent tool's alias-only rule |
| Skip a T3 Code adapter (D2, first half) | V9 |
| No MCP server, no OpenTelemetry export (D12) | V28, V29 |
| The four states (D13) | With two added columns, V16 |
| Tests first, stacked small PRs, Khubaib merges | Unchanged |

| Revisit | With |
|---|---|
| Where the log and the host file sit in the order | V1, V2 |
| How "nobody to ask" is detected | V3 |
| The send-back cap's form | V5 |
| The router's path to G2 | V6, V20 |
| What an unreadable store does | V7 |
| When the mode question is asked | V14 |
| The order of tools against the friction fixes | V8, now O2 |
| "Codex's own prompt" | V11, at G8 |

| Defer, safely | Until |
|---|---|
| Hooks in each further tool | A live baseline of that tool under T3 Code exists. Rules text and skills go first, since they are links |
| `doctor --live`, versions, the approved release | After the minimal log exists |
| The cross-provider review runner | Its spike, as ruled |
| The learning loop and the log page | The log has data |

| Must move earlier | Because |
|---|---|
| A minimal decision log | V1, V12 |
| The host file, for one tool | V2 |
| The attended check | V3. The mode hook and the cap both read it |
| `setup uninstall` for the state folder | V19 |
