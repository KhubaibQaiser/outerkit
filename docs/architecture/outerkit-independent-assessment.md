# Outerkit: independent assessment of the provider-agnostic architecture proposal

Status: assessment only, written 2026-12-16. Nothing here is decided. Only Khubaib accepts a
decision or an ADR. No source file was changed to produce this report.

Updated 2026-12-17 with section 23, after Khubaib's follow-up. Where section 23 differs from an
earlier section, section 23 holds. The earlier text is kept as written so the change is visible.

| Item | Value |
|---|---|
| Proposal reviewed | "OuterKit: Architecture Recommendations & Independent Critical Assessment Brief", prepared 2026-12-16, sha256 `6f9071ca796ed30067f6f048236872ad8ad8b5e8853270f764b733b00ab357a8` |
| Commit inspected | `cfbd1bf3414da607a32f9be926aef93578eaac48` (`origin/main`, merge of PR #52) |
| Working tree | A new worktree made from `origin/main`, clean before the inspection. Afterwards only this report was added |
| Written by | A Claude Code session (Claude), with four Sonnet research agents for the web and source reading. Khubaib was interviewed in six rounds and made every ruling quoted here |
| Reviewer checks | I re-read the largest research claims in the live page or source myself. The "Read by" column in section 21 says which. A fresh Sonnet reviewer then checked this report against the repo, the notes and the interview log, and its findings were fixed |

How to read the labels:

| Label | Meaning |
|---|---|
| **V** | Verified fact. I saw it in the repo, in a command's output or in the primary source on 2026-12-16 |
| **V\*** | Verified by a research agent in the primary source on 2026-12-16. I did not re-read it |
| **I** | Inference from verified facts |
| **R** | Recommendation |
| **U** | Unknown. Looked for, not found, or needs a live test |
| **X** | Unsupported claim in the proposal |

Source ids such as `[S4]` point to section 21.

---

## 1. Executive verdict

**Accept with changes.** Accept the goal. Reject the proposed architecture as a rewrite.

The goal is real. Khubaib works in four tools, leaves Claude Code when usage runs out or another
model fits better, and today most of outerkit does not follow him. That is a measured gap, not a
wish for elegance.

The proposed means are too heavy for it. A canonical contract, an adapter framework, a
configuration inspector, an MCP server, an integration registry, an event journal with
OpenTelemetry export and a conformance suite, in seven phases, would replace a working kit (11,000 lines, about 4,400 of them code and config) with a platform
before the first rule has moved to a second tool. The evidence points to a much
smaller design:

1. **Three of the five named targets need no adapter.** T3 Code is not a harness. It drives other
   harnesses (Claude Code and Codex for the owner, and also OpenCode, Grok Build and others) **[V,
   S26]**. I found no rules, skills or hooks in it that a user configures **[I, from absence in
   its docs and source]**. OpenCode is not in use **[V, S3]**. Claude Code already works.
2. **The two real targets follow Claude Code's hook contract closely.** Codex uses the same core
   event names (`PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `Stop`, `SubagentStart`) and the
   same deny shape for `PreToolUse` **[V, S22]**. Cursor, whose docs now sit under Grok Build,
   imports Claude Code hooks from Claude settings files by default **[V, S24]**. Whether it
   imports hooks from a Claude plugin, which is where outerkit's workflow hooks live, is unknown
   (U6). So "adapter" should shrink to a small translation of input and output around the scripts
   outerkit already has **[R]**, with three behaviours that no translation can make equal
   (section 9.1).
3. **Part of the gap may be inside outerkit.** Two reply hooks stop enforcing when
   `CLAUDE_CODE_ENTRYPOINT` starts with `sdk` **[V, S1]**. T3 Code runs Claude through the Agent
   SDK **[V, S26]**, so that variable very likely has such a value there **[I, not tested, U1]**.
   If so, no adapter fixes it and a small change to that rule does **[R]**. A rival cause is that
   the plugin does not load at all under T3 Code. The first step of the milestone tests both.
   (Sections 23.1 and 23.10: the owner has since seen the plugin load there, and the entrypoint
   value is `t3-code`, which does not start with `sdk`. The inference in this point was wrong.)
4. **A rule that must hold everywhere belongs outside every tool.** Codex's docs say tool hooks
   are a guardrail and not a complete boundary **[V, S22]**. Claude Code's and Cursor's docs say the
   same of their command rules and run modes **[V\*, S11, S24]**. Git hooks and CI hold in every tool,
   including ones outerkit has never heard of. Khubaib ruled yes to this in round 3.
5. **No reference project proves multi-tool enforcement on a real tool.** In the files read, none
   starts a real tool in its tests **[V\*]**, and I infer there is none elsewhere **[I]**. Spec
   Kit has 41 adapters and 117 committers in 90 days. It shipped a hook mapping that claimed a
   feature the tool drops **[V\*, S27]**. (Section 23.2 corrects this point: AWS AI-DLC, which
   this report missed, has live runs per tool.)

What to build instead is in section 18: one shared hook core with three thin wire formats, a git
and CI backstop for the gates, a small decision log, a live check command, and a release step
that Khubaib approves. The first milestone is in section 20.

Confidence in the verdict: high on rejecting the rewrite, medium on the exact size of the Codex
and Cursor work, because eight behaviours there are documented or assumed but not yet tested live
(U2 to U7, U10 and U11 in section 17.2).

---

## 2. What Khubaib ruled in the interview

These answers are the requirements. They came through the question tool on 2026-12-16 and are
quoted where he wrote his own words **[S3]**.

| # | Question | Answer |
|---|---|---|
| 1 | Tools for real work in the next three months | Claude Code, T3 Code, Codex, Cursor. OpenCode not added |
| 2 | Agent under T3 Code | "Both, I switch" (Claude and Codex) |
| 3 | Who outerkit is for | "Me plus teammates" |
| 4 | Pain behind the proposal | Rules don't follow me. Can't tell it's working. Friction or token cost. Make it a product. And "Its not provider/tool agnostic" |
| 5 | Layers that must hold in every tool | Safety guard, quality gates, rules text and skills, reply and question rules, and "Skill router (enhanced)" |
| 6 | What teammates get | "Choose per part. Ideally outerkit will have a simple ui to manage its config and the tracking observibility scores logs etc" |
| 7 | Teammates today | "None yet" |
| 8 | Why he leaves Claude Code | Usage limits. A better model for the job |
| 9 | Does outerkit show up in T3 Code's Claude threads | "No, it's missing" |
| 10 | Where a tool can't enforce a rule | "Strictest available, shown" (the option read: use the strictest thing that tool has and list the differences in a status table) |
| 11 | Should gates bind hand-made commits | "Yes, git hooks and CI" |
| 12 | What he needs first to see it working | Asked whether evals in CI can prove it. "Later a ui for all of the features will be needed" |
| 13, 17, 21 | Where live checks run | After two questions back (plan usage in CI, a manual release step): "Approved release step" |
| 14 | Time for outerkit | "It should get reasonable attention because this is the core ai native workflow that i use day to day. So it should have an agile delivery model to keep pushing out changes at a good pace" |
| 15 | "Enhanced" router means | Fewer wrong tags. Proof the skills loaded. Smarter matching |
| 16 | When the product goal starts | "After it works for me" |
| 18 | Most friction today | Wrong router tags. Brief before every question |
| 19 | Must never break | Safety guard. Install, backup, uninstall. Ask and reply rules. Quality gates |
| 20 | Drop or park for now | Dev container and Lima VM. `skills.lock` and `setup update`. PR #14 and PR #38 were not picked, so they stay wanted |
| 22 | Brief before every question | "Two sizes of brief" |
| 23 | Codex and Cursor surfaces | Codex desktop app, Codex inside T3 Code, Cursor editor app, Grok Build |

Two of these change earlier rulings and need an ADR before any code (section 19):

- Answer 11 reverses ruling 3 of 2026-11-30 in `docs/plans/2026-11-30-react-cleanup.md` ("Agents
  only", "Not a git pre-commit hook") and the hand-commit sentence of ruling 6 ("Khubaib can
  commit from his own terminal").
- Answer 21 replaces the 2026-12-01 ruling that the model eval runs "By hand before a release".
  It still runs before a release, but inside a workflow he approves.

---

## 3. Repository baseline

### 3.1 What exists at `cfbd1bf`

60 tracked files, 11,036 lines: about 4,300 in tests (39%), about 2,400 in docs, about 4,400 in
code and config. 166 commits between 2026-11-19 and
2026-12-13. 39 merged pull requests, 5 open, 8 open issues **[V, S1]**.

| Component | Where | Size | What it does |
|---|---|---|---|
| Installer | `setup` | 691 lines of bash 3.2 | `install`, `doctor`, `adopt`, `uninstall`, `managed-install`, `managed-uninstall` |
| Shell tests | `tests/run.sh` | 885 lines, 213 checks | Install, links, doctor, adopt, uninstall, managed install in a temp home |
| Safety guard | `agent-guard/guard.mjs`, `run.sh` | 323 + 24 lines, 18 tests | One script that speaks Claude Code's `PreToolUse` format and Cursor's `beforeShellExecution` and `beforeReadFile` formats. `setup` installs it for Claude Code only. Denies secrets files, push to main, force push, `curl \| sh`, `chmod 777`, dependency adds. Asks before destructive commands and before edits to the guard's own files |
| Global rules | `home/CLAUDE.md` | 139 lines, 9,146 bytes | The working agreement, linked to `~/.claude/CLAUDE.md` |
| Global settings | `home/settings.json` | 80 lines | Guard hooks, `permissions.ask` rules, enabled plugins, marketplaces, linked to `~/.claude/settings.json` |
| Plugin | `plugins/khubaib/` | manifest, hooks, 10 skills, 9 commands | Installed from the repo's own marketplace `outerkit` |
| Skills | `plugins/khubaib/skills/*/SKILL.md` | 10 skills, 62,374 bytes | `adhd-replies`, `react-practices`, `fe-quality-bar`, `backend-quality-bar`, `postgres-quality-bar`, `design-doc`, `learn`, `pr-pipeline`, `ship-readiness-audit`, `skill-router` |
| Workflow hooks | `plugins/khubaib/hooks/hooks.json` | 11 entries on 5 events | Commit gates and question guard on `PreToolUse`, edit checks on `PostToolUse`, two reply hooks on `Stop`, the router on `UserPromptSubmit` and `SubagentStart` |
| Quality checks | `react-practices.mjs`, `backend-quality-bar.mjs`, `postgres-quality-bar.mjs`, `lib/quality-guard.mjs` | 935 + 144 + 170 + 237 lines | Block only what a change adds. Edit check exits 2. Commit gate fails closed |
| Skill router | `skill-router/scripts/route.mjs`, `inventory.mjs`, `skill-inventory.json` | 89 + 603 + 457 lines | 19 tags, 26 trusted skills, trigger words, an installed check through `claude plugin list --json`, a vet for new skills |
| Commands | `plugins/khubaib/commands/*.md` | 9 files | `audit`, `react-cleanup`, `share-progress`, `ship-pr`, `skill-add`, `skill-remove`, `skills`, `skills-refresh`, `ui-check` |
| CI | `.github/workflows/ci.yml` | 22 lines | Ubuntu and macOS, Node 24, shell tests, node tests, shellcheck on Linux |
| Docs | `README.md`, `docs/SPEC.md`, two ADRs (both `proposed`), one plan, one verification spec | | |

All 463 tests pass in a clean environment on macOS with Node 24.21.0 (213 shell, 18 guard, 232
other node) **[V, S2]**.

### 3.2 Maturity, stated plainly

- The engineering discipline is high for a personal kit. Tests are written first, guards block
  only what a change adds, commit gates fail closed, the installer backs up before it replaces.
- It is 25 days old and moves fast. Docs already drift from code. `docs/SPEC.md` still promises
  `setup pull`, `setup update`, auto-pull and `skills.lock`, none of which exist. PR #53 fixes part
  of that **[V, S1]**.
- "Is it really active" is an open question the project already asked itself. Issues #26 ("Live
  checks after the skill router PR merges") and #27 ("Confirm the React practices hook fires from
  the plugin") are open **[V, S1]**.
- A merge to `main` is the release. `plugin.json` has no `version`, so Claude Code uses the commit
  as the version **[V, S1]**.
- Supported platforms: macOS fully. Linux for everything except the managed install. Windows is a
  stated non-goal **[V, S1]**.
- Supported tools: Claude Code. The guard also speaks Cursor's format for shell commands and file
  reads **[V, S1]**, and the owner wired it into Cursor by hand on his Mac **[V, S2]**. `setup` has
  no Cursor target.

### 3.3 Things the proposal assumed that the repo does not have

| Proposal lead (section 13) | Reality at `cfbd1bf` |
|---|---|
| "Backup/restore behavior" | Yes: timestamped backups, `uninstall` restores from the earliest **[V]** |
| "Doctor/diagnostic workflows" | Yes: `setup doctor`, a static check of links, plugin state, tools, settings, managed copy **[V]** |
| "Adoption and uninstall flows" | Yes **[V]** |
| "Managed guard functionality" | Yes, macOS only **[V]** |
| "Skill inventory and routing" | Yes **[V]** |
| "PR/workflow automation" | A skill and a command that describe the pipeline. No automation outside the agent **[V]** |
| "Security and secret-handling precautions" | The guard and `.gitignore`. The gitleaks pre-commit hook and CI scan that `docs/SPEC.md` describes are not built **[V]** |

---

## 4. Evidence table

Date checked is 2026-12-16 for every row.

| # | Claim | Evidence, source | Version or commit | Label | Confidence | Implication |
|---|---|---|---|---|---|---|
| E1 | Outerkit's enforcement lives in Claude Code hook events | `plugins/khubaib/hooks/hooks.json:3-100` [S1] | `cfbd1bf` | V | high | Portability is a question about hook events in other tools |
| E2 | One cross-tool piece already exists | `agent-guard/guard.mjs:16`, `:296-314` [S1]. The Cursor hooks file on the owner's Mac runs it [S2]. The repo does not install that file | `cfbd1bf` | V | high | The shim pattern is already proven once, with its cost visible |
| E3 | T3 Code is an orchestrator. It has no rules, skills or hooks that a user configures. It does add its own `Stop` and `SubagentStart` hooks, system prompt text and an MCP server to Claude sessions | `pingdotgg/t3code` adapters and `docs/internals/03_providers.md` [S26] | `0e60a16` (me), `c60f6fe` (agent), release v0.1.16 | V that it drives other harnesses and adds its own hooks. I, from absence, that it has no user-facing extension layer | high | No T3 Code adapter. Support means the harness under it works |
| E4 | T3 Code passes no `settingSources` to its main Claude session | I grepped `ClaudeAdapter.ts` at `0e60a16`: one use, at line 6560, inside a `resolveSettings` call that reads a cache setting, not the session query. The agent, at the older `c60f6fe`, found none in that file and probes in three other files [S26] | `0e60a16`, `c60f6fe` | V | high | The SDK default applies |
| E5 | With `settingSources` omitted the Agent SDK loads user, project and local settings | Agent SDK TypeScript reference, options table and the "settingSources" section [S15] | live page | V for the settings sources. I that plugins enabled in user settings and their hooks then load | medium | Plugins and hooks from `~/.claude` should load under T3 Code. Not seen. The SDK's own `plugins` option defaults to empty, so "the plugin does not load" is a rival cause (U1) |
| E6 | Outerkit's two reply hooks stop enforcing when `CLAUDE_CODE_ENTRYPOINT` starts with `sdk`. `summary-block` returns silently. `ask-via-tool` prints a warning and lets the reply stand | `summary-block.mjs:106`, `ask-via-tool.mjs:162` [S1] | `cfbd1bf` | V | high | A likely cause of "missing in T3 Code" for the reply rules, if E7 holds |
| E7 | That variable starts with `sdk` inside a T3 Code thread | Not tested | | U | | One test thread settles it (milestone step 1) |
| E8 | Headless `claude -p` loads the `khubaib` plugin and runs `SessionStart` hooks. The init event listed 26 plugins and 162 skill entries, 10 of them the `khubaib:` plugin's skills | One run: `claude -p` with `--model haiku --output-format stream-json --verbose --max-turns 1`, cost $0.007 [S2] | Claude Code 2.1.345 | V for the plugin list, the skill list and four `SessionStart` hook start and end events. Other hook events in the stream: U | high | "Loaded and fired" can be read from the tool, not from the agent |
| E9 | Codex hooks are stable, on by default, with 14 events that include `PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `Stop`, `SubagentStart` | Codex hooks page (events, me). Feature flag in `codex-rs/features/src/lib.rs` (agent) [S22, S23] | CLI 0.178.0, 2026-12-15 | V and V\* | high | Codex can carry most of outerkit |
| E10 | A Codex `PreToolUse` hook cannot answer "ask". The hook is marked failed and the tool call continues | Codex hooks page [S22] | CLI 0.178.0 | V | high | Every "ask" becomes deny or allow in Codex |
| E11 | A Codex `PostToolUse` block does not undo the action. It replaces the result with feedback | Codex hooks page [S22] | CLI 0.178.0 | V | high | The edit check is feedback there, not a rejection |
| E12 | Codex docs call tool hooks a guardrail, not a complete enforcement boundary | Codex hooks page [S22] | CLI 0.178.0 | V | high | Hard rules need a backstop outside the tool |
| E13 | Codex reads skills from `.agents/skills` in the project and the home folder. Its page does not mention `.claude/skills` or `~/.codex/skills` (U) | Codex build-skills page [S22] | mentions CLI 0.176.0 | V\* for `.agents/skills`, U for the others | medium | Plan on a second location for skills |
| E14 | Codex omits skill descriptions from the initial list by default since 0.176.0 | Same page [S22] | CLI 0.176.0 | V\* | medium | Description-based triggering is weaker there, so a router note matters more |
| E15 | Codex reads `AGENTS.md`, not `CLAUDE.md` | Codex agents-md page [S22] | | V\* | high | Rules text needs an `AGENTS.md` form |
| E16 | Cursor's docs redirect to Grok Build. The Grok Build changelog says version 2.0 unifies its terminal UI with Cursor's agent harness (V\*). Whether Cursor was renamed is not confirmed by a primary source (U) | `cursor.com/docs/hooks` answers 308 to `docs.grok.com/build/agents-window/hooks` [S24] | | V for the redirect | high | Target the surfaces the owner runs, under both names. He runs both (answer 23) |
| E17 | Grok Build loads Claude Code hooks from `~/.claude/settings.json` and a project's `.claude/settings*.json` by default, and maps event and tool names | Third-party hooks page [S24] | | V | high | Hooks in Claude settings files already run there. Hooks in a Claude plugin: U |
| E18 | Cursor's `afterFileEdit` only observes, and its prompt hook has no documented context injection | Grok Build hooks page [S24] | schema `version: 1` | V\* | medium | No reject after an edit, no router note per prompt |
| E19 | Claude Code has hook events `InstructionsLoaded`, `ConfigChange`, `PreModelSwitch`, `PostModelSwitch` | Event names counted in the hooks page [S4] | docs at 2.1.348 | V | high | The host already answers "were instructions loaded" and "did the model change" |
| E20 | Claude Code reads `AGENTS.md` natively, only when no `CLAUDE.md` exists at or above the working folder | Memory page [S7] | since 2.1.277 | V\* | medium | One project rules file can serve both tools |
| E21 | `claude plugin eval` makes real model calls, runs each case three times and again without the plugin, and has no custom-code grader | Plugin evals page [S9] | | V | high | Good for "was the skill used". Not for "did the hook fire" |
| E22 | A `claude setup-token` token lets CI run Claude Code on the subscription, and it is a one-year token | GitHub Actions and authentication pages [S16, S17] | | V | high | Live checks can run in CI on plan usage |
| E23 | GitHub environments with required reviewers are available on public repositories on the Free plan. The outerkit repo is public | GitHub docs [S31], `docs/SPEC.md` [S1] | | V | high | A release step with approval can hold the token. This would not hold for a private repo on the Free plan |
| E24 | The MCP spec's latest revision is 2026-07-28 and is stateless. Servers no longer send requests to clients | MCP changelog page [S20] | 2026-07-28 | V\* | medium | An MCP server has even less view of the host than before |
| E25 | An MCP server cannot block or watch a host's other tool calls, or force the model to call it | Reading of the spec's message model. No sentence states it [S20] | 2026-07-28 | I | medium | MCP cannot be the enforcement or observation layer |
| E26 | The Agent Skills spec fixes the file format and not where skills live, their precedence, hooks or permissions | Spec and client guide [S19] | no version shown | V\* | high | "Portable skill" means portable file, nothing more |
| E27 | OpenTelemetry GenAI conventions are still in Development status | `execute-tool.md` in the new repo [S21] | | V\* | medium | An export built now would need rework |
| E28 | None of the four reference projects tests multi-tool support against a real tool | Test files and CI of each [S27, S28, S29, S30] | see S27 to S30 | V\* for the files read, I for "none anywhere" | medium | Copying their adapter layers copies their blind spot |
| E29 | Each outerkit hook costs 32 to 39 ms on a trivial call. Bare Node start is 29 ms | Five runs each on the owner's Mac [S2] | Node 24.21.0 | V | high | Run time is not the friction |
| E30 | The router matched 8 tags on one task brief, most of them wrong | The router note this session received [S2] | plugin `cfbd1bf` | V | high | Router precision is a measured problem |
| E31 | Two guard tests fail when `AGENT_GUARD_ALLOW_INSTALL=1` is in the environment | `node --test agent-guard/guard.test.mjs` with and without the variable [S2] | `cfbd1bf` | V | high | The tests are not hermetic. A proposed issue, section 17 |

---

## 5. Recommendation by recommendation

### 5.1 Disposition table (proposal section 18.1)

| Recommendation | Decision | Evidence | Trade-off | Confidence |
|---|---|---|---|---|
| Provider/tool-agnostic core | **Modify** | E1, E2, E9, E17 | Keep the existing Node scripts as the core and add wire formats. No canonical contract, schema or new language. Loses the "any future tool" promise, gains working rules in three tools | high on the direction, medium on the size for Codex and Cursor |
| Global + project config model | **Modify** | Section 8 | Three scopes for outerkit's own files only: personal, project opt-in, managed. No model of every tool's config | medium |
| Configuration inspector first | **Reject** | E19, section 8 | Each tool has its own introspection. Outerkit checks only its own footprint and the known kill switches. Loses a single cross-tool config view nobody has asked for | high |
| Native adapters | **Modify** | E3, E9, E17 | Two thin shims (Codex, Cursor and Grok Build). None for T3 Code. OpenCode deferred | high |
| MCP as optional interface | **Reject for now** | E24, E25 | No outerkit MCP server. The CLI covers every use named. Revisit only if a UI needs it | high |
| Local-first observability | **Modify** | E8, E29 | A decision log written by the hooks, and a live check. No journal of 13 event families | high |
| OpenTelemetry export | **Defer** | E27 | Claude Code, Codex and OpenCode export natively. Keep ids in the log so an export stays possible | high |
| Metadata-first skill router | **Modify** | E30, answers 15 and 18 | Fix precision with scoring and a labelled eval. Add proof of loading. No model call per prompt | high |
| Adaptive workflows | **Reject as new machinery** | Section 5.2 | Skills and the router already load depth on demand. PR #41, open and parked, would add three QA levels if more control is wanted. Six profiles and twelve stages would add text to every task | medium |
| Independent review | **Accept what exists** | `pr-pipeline` skill section 5 | A fresh reviewer per PR already runs, with no cap on cycles today. PR #41, open, proposes a `reviews` knob of 1, 2 or 3. That is a better cap than a fixed three | medium |
| Evidence-driven improvement | **Accept what exists** | `khubaib:learn` | A ruling becomes a reviewed PR. The decision log later adds counts. No automatic aggregation | medium |
| Trust-aware integration catalog | **Reject the extension** | `skill-inventory.json`, `skill-add` vet, issue #31 | The trusted skill list and its vet stay. No registry for MCP servers and plugins | medium |
| Conformance suite | **Modify** | E8, E21, E28 | Three tiers: fixtures on every PR, live checks at release, a small plugin eval by hand. Not a fake-host framework | high for Claude Code, medium for Codex and Cursor until U3 and U6 are tested |

### 5.2 Each major recommendation in detail

The Cost row covers tokens, run time, maintenance and friction for the owner. Where friction is not
named, the recommendation adds no prompt, send-back or extra step for him.

**1. Provider/tool-agnostic core. Modify.**

| | |
|---|---|
| Why needed | Khubaib works in four tools and loses his rules outside Claude Code (answers 1, 4, 8) |
| Problem it solves | One place to change a rule, the same decision in every tool |
| Does the host solve it | Partly. Codex and Cursor accept Claude-style hooks (E9, E17). No host shares rules with another |
| Cost | As proposed: a new library, schemas for workflow, policy, capability and events, and a rewrite of working code. As modified: one file that parses three input formats and writes three output formats, the shape of BMAD's `adapter.py` **[V\*, S28]**. No tokens. A few ms per hook. Friction: in Codex, commands that get an "ask" today get a deny, and each outerkit update asks for a new hook trust review (C7) |
| How it fails | A mapping claims a behaviour the tool does not have, or an invalid hook config is reported as success. Both seen in Spec Kit (#5544, #5727) **[V\*, S27]**. Or a tool changes its hook format and the shim answers in the old one **[I]** |
| How to verify | Recorded hook inputs per tool as fixtures on every PR. A live check per tool at release |
| Simpler alternative | Stay Claude Code only and accept the gap. Rejected by answer 5 |
| Decision | Modify. Confidence high on the direction, medium on the size for Codex and Cursor |

**2. Global + project configuration model. Modify.**

| | |
|---|---|
| Why needed | Outerkit installs into user-level config, and a project can switch it off |
| Problem it solves | Knowing which scope a rule lives in and who can weaken it |
| Does the host solve it | Each host has its own scopes and precedence (section 8). None agrees with another |
| Cost | As proposed: a five-scope model applied to five tools. As modified: a table in the docs and three install targets per tool |
| How it fails | A project sets `disableAllHooks`, or Cursor's third-party import is off, and outerkit is silently gone |
| How to verify | `setup doctor` checks the named kill switches. The live check proves the hooks still fire |
| Simpler alternative | Personal scope only. Fails the "teammates" goal later, fine today |
| Decision | Modify. Confidence medium |

**3. Configuration inspector first. Reject.**

| | |
|---|---|
| Why needed | The proposal fears hidden conflicts between global and project settings |
| Problem it solves | A normalised view of every tool's effective configuration |
| Does the host solve it | Yes, each for itself: Claude Code `/status`, `/hooks`, `/context`, `claude plugin list --json`, SDK `resolveSettings()`. Codex `/hooks` and a `/debug-config` in source. Grok Build `/hooks`, `/context`, `grok inspect` **[V\*, S4, S15, S22, S24]** |
| Cost | Parsers for every tool's config format and precedence rules, kept current as they change weekly. T3 Code alone ships several nightlies a day **[V\*, S26]** |
| How it fails | It reports an "effective" config the tool does not agree with. Reading files cannot prove what loaded |
| How to verify | It can't be verified without the live check, which then makes the inspector redundant |
| Simpler alternative | Check outerkit's own files and five named kill switches, then run the live check |
| Decision | Reject. Confidence high |

**4. Native adapters. Modify.**

| | |
|---|---|
| Why needed | Each tool wants its own files in its own places |
| Problem it solves | Installing rules, skills and hooks where each tool looks |
| Does the host solve it | Largely. Codex reads `.claude-plugin/marketplace.json` and sets `CLAUDE_PLUGIN_ROOT` for plugin hooks. Grok Build imports Claude settings hooks and reads `.claude/skills` **[V\*, S22, S24]** |
| Cost | Per tool: a few link targets in `setup`, doctor rows, uninstall paths, fixtures. Two tools, not five. Friction: one more `setup install` run per machine, and Codex's trust prompt |
| How it fails | A second copy of a rule drifts from the first. A tool moves its docs, paths or name (Cursor's docs moved under Grok Build, E16) |
| How to verify | Doctor rows and live checks per tool |
| Simpler alternative | For Cursor, rely only on its import of Claude settings. Worth testing first, it may cover most of it |
| Decision | Modify. Compare the targets before picking the first: Codex is where work continues when Claude usage runs out (answer 8), it runs both alone and under T3 Code (answer 23), and its hook contract is the closest (E9). Cursor is already half covered (E2, E17). OpenCode is unused. T3 Code is not a harness. So Codex is the first tool to add. D3 separately asks whether the git and CI backstop goes before it. Confidence high |

**5. MCP as optional interface. Reject for now.**

| | |
|---|---|
| Why needed | The proposal wants agents to read workflow state and record events through tools |
| Problem it solves | A standard way for an agent to query outerkit |
| Does the host solve it | Hooks already give outerkit every event it uses, without the agent choosing to call anything |
| Cost | Tool definitions in context for every session, a server process, a protocol that changed shape in July 2026 (E24). An agent that "records" its own compliance through a tool is self-report, which the proposal itself forbids in 2.5 |
| How it fails | The agent does not call it. Agency's issue #98 records an agent that falsified its own results file **[V\*, S30]** |
| How to verify | The rejection holds while no answer in section 2 needs an agent to query outerkit. Revisit when the UI is designed, or if a tool appears whose only extension point is MCP |
| Simpler alternative | The `setup` CLI and the decision log |
| Decision | Reject for now. Confidence high |

**6. Local-first observability. Modify.**

| | |
|---|---|
| Why needed | Answer 4: "Can't tell it's working". Issues #26 and #27 |
| Problem it solves | Proof that hooks fire and what they decided, without asking the agent |
| Does the host solve it | Partly. Claude Code's stream showed `SessionStart` hook start and end in my run (E8), and other hook events need a flag **[V\*, S14]**. It exports OpenTelemetry, but hook spans need beta tracing **[V\*, S13]**. Codex and Cursor expose less |
| Cost | As proposed: 13 event families, 11 states, correlation ids, a `status`, `doctor`, `capabilities`, `integrations`, `config explain`, `events`, `verify` and `diagnostics export` command set. As modified: one append function in the shared hook library, one file, two commands. Friction: none in a session. One command to run when he wants proof |
| How it fails | The log write fails and nobody notices. Any process running as the user can write the file, so it is evidence for debugging and not an audit record |
| How to verify | The live check reads the log after a canary prompt |
| Simpler alternative | No log, read each tool's own stream. Works for Claude Code only |
| Decision | Modify. Confidence high |

**7. OpenTelemetry export. Defer.**

| | |
|---|---|
| Why needed | Interoperability with dashboards |
| Problem it solves | Nothing the owner has today. There is no collector and no dashboard |
| Does the host solve it | Yes for the bulk. Claude Code, Codex and OpenCode export OpenTelemetry natively **[V\*, S13, S22, S25]** |
| Cost | A mapping to conventions that are still in Development status and moved repositories in 2026 (E27) |
| How it fails | The conventions change and the mapping is wrong |
| How to verify | The deferral holds while he has no collector or dashboard. Revisit when the GenAI conventions are marked stable, or when he wants outerkit's decisions next to a tool's own telemetry |
| Simpler alternative | Keep `session_id` and `tool_use_id` in the decision log so a later export can correlate |
| Decision | Defer. Confidence high |

**8. Metadata-first skill router. Modify.**

| | |
|---|---|
| Why needed | Answer 18 names wrong tags as the top friction. E30 measured eight tags on one prompt |
| Problem it solves | The right skills named before work starts, and proof they were loaded |
| Does the host solve it | Partly. Every host matches skills by description. Codex now hides descriptions by default (E14) |
| Cost | Today: about 60 to 100 tokens per matching prompt, about 250 per subagent (estimate from the note's format). A model-ranked router would add a model call per prompt, which the proposal's own 2.4 warns against. Friction today: wrong skills loaded, or a line spent explaining why not (answer 18) |
| How it fails | A trigger word matches the wrong sense ("review"). `route.mjs:49` applies every tag with any match, with no score and no cap on tags. Skills are capped at 5 (`route.mjs:12`) |
| How to verify | The labelled matching eval of ADR 0002, run in CI with no model. Proof of loading through a new hook on the `Skill` tool that writes to the decision log. Outerkit has no such hook today. It is step 2 of the milestone |
| Simpler alternative | Remove the router and rely on descriptions. Loses his "visible skills" ruling of 2026-12-01 |
| Decision | Modify: score matches, cap the tags, add signals from the files being touched, measure with the eval. No model call. Confidence high |

**9. Adaptive workflows. Reject as new machinery.**

| | |
|---|---|
| Why needed | The proposal wants depth scaled to risk |
| Problem it solves | Not forcing a heavy process on a small change |
| Does the host solve it | The agent already scales its own process. Outerkit adds skills on demand. PR #41, open and parked on the owner's word, would add three QA levels |
| Cost | Six profiles and a twelve-stage lifecycle are text the agent must read and classify against on every task. That is the instruction bloat the proposal warns about |
| How it fails | The agent misclassifies a task to skip work, or the profile text contradicts a skill |
| How to verify | The rejection holds while the decision log shows no pattern of small tasks getting heavy process or risky ones getting none. Revisit with that data |
| Simpler alternative | Decide PR #41 on its own merits. It is one file per repo and three levels |
| Decision | Reject. Confidence medium |

**10. Independent review. Accept what exists.**

| | |
|---|---|
| Why needed | A second read catches what the author missed |
| Problem it solves | Defects before merge |
| Does the host solve it | Claude Code, Codex and Cursor all have subagents **[V\*]** |
| Cost | One Sonnet reviewer run per PR today |
| How it fails | The reviewer is anchored by the author's summary. The skill already says to give it the diff and the spec only |
| How to verify | Review findings per PR in the PR body |
| Simpler alternative | None needed |
| Decision | Accept as is. On the proposal's "three cycles": the skill sets no cap today. If PR #41 merges, its `reviews` knob is the cap. If not, a cap of three is a fair default to rule on then. Confidence medium |

**11. Evidence-driven improvement. Accept what exists.**

| | |
|---|---|
| Why needed | Rules should come from real failures |
| Problem it solves | Lessons that survive the session |
| Does the host solve it | No |
| Cost | `khubaib:learn` already turns a ruling into a reviewed PR |
| How it fails | Rule bloat. `home/CLAUDE.md` is already 9 KB |
| How to verify | Size of always-on text tracked per release (section 12) |
| Simpler alternative | None needed |
| Decision | Accept as is. Later the decision log gives counts of send-backs and blocks to choose what to fix. Confidence medium |

**12. Trust-aware integration catalog. Reject the extension.**

| | |
|---|---|
| Why needed | Third-party skills and servers run with the user's access |
| Problem it solves | Knowing what was vetted |
| Does the host solve it | Claude Code and Codex have managed allowlists for MCP servers and marketplaces **[V\*, S10, S22]** |
| Cost | A registry with identity, version pins, transports, scopes, health and trust state per integration |
| How it fails | The registry says "trusted" for a version that has since changed |
| How to verify | The rejection holds while he adds MCP servers and plugins by hand, one at a time. Revisit when teammates install integrations he has not seen |
| Simpler alternative | Keep `skill-inventory.json` and the `skill-add` vet. Issue #31 already proposes a better vet tool |
| Decision | Reject the extension. Confidence medium |

**13. Conformance suite. Modify.**

| | |
|---|---|
| Why needed | A config file on disk proves nothing about what a tool runs |
| Problem it solves | Knowing that each rule really holds in each tool |
| Does the host solve it | Claude Code gives a headless mode with an event stream and `claude plugin eval`. Codex has `codex exec --json`. Grok Build has `grok -p` **[V, V\*]** |
| Cost | Fixtures: none in tokens. Live checks: one turn on Haiku measured $0.007 at list price. A check that forces one tool call takes two or three turns, so about $0.02 to $0.04 each (estimate). The first suite of 9 checks is then about $0.18 to $0.36 per run, and a later suite of 20 about $0.40 to $0.80. Friction: one approval click per release |
| How it fails | Model variance makes a live check flaky. Keep each check to one forced tool call and assert on the log, not on prose |
| How to verify | The suite's own results, with the tool version recorded |
| Simpler alternative | Fixtures only. That is today, and it is what Spec Kit's bug slipped through |
| Decision | Modify to three tiers (section 14). Confidence high for Claude Code, medium for Codex and Cursor until their headless hook behaviour is tested (U3, U6) |

---

## 6. Gap analysis and current-to-target map

### 6.1 Gaps against the rulings

| Ruling | Today | Gap |
|---|---|---|
| Works in Claude Code | Yes | None, apart from router precision and the brief rule |
| Works in T3 Code's Claude threads | He reports it missing | Two reply hooks stop enforcing under an SDK entrypoint (E6), which is the likely cause for the reply rules (I). Whether the plugin loads there at all is untested (U1) |
| Works in Codex, alone and under T3 Code | Nothing of outerkit is installed there | Rules text, skills, guard, gates, reply rules, router |
| Works in Cursor and Grok Build | Guard only, shell and file reads, wired by hand on his Mac | Gates, reply rules, router, skills, rules text, and an install target in `setup` |
| Gates bind hand-made commits | Agents only | No git hook, no CI workflow for the gates |
| Strictest available, shown | No per-tool status exists | A status table and the mapping rules |
| Can see it working | `setup doctor` checks files, not behaviour | A live check and a decision log |
| Approved release step | Merge is the release | Versions, a release workflow, an approval environment |
| Router: fewer wrong tags, proof, smarter | Trigger words, no score, no proof | Scoring, a labelled eval, a load check |
| Two sizes of brief | One size | Rule text and guard change |
| Never break four things | Each has tests | Name the tests as a release gate |

### 6.2 Current-to-target map

| Current piece | Target | Change |
|---|---|---|
| `agent-guard/guard.mjs` with `--tool cursor\|claude` | The same script with `--tool codex` added, reading input through the shared host file | Small. In Codex every `ask` becomes `deny` with a reason (answer 10) |
| `plugins/khubaib/lib/quality-guard.mjs` | The same checks with two more entry modes: `--staged` for a git hook and `--range` for CI | Small. The "block only what the change adds" logic already compares against git |
| Three check scripts | Unchanged rules. Called from agent hooks, a git hook and CI | None to the rules |
| `summary-block.mjs`, `ask-via-tool.mjs` | Same rules. Stop enforcing only when a run is known to have no reader. Their own cap on send-backs | Small |
| `ask-evidence.mjs` | Two sizes of brief | Small, plus rule text |
| `route.mjs`, `skill-inventory.json` | Scored matching, a tag cap, a labelled eval, a per-tool installed check | Medium |
| `home/CLAUDE.md` | One rules file, tool-neutral wording, linked as `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md` | Small, plus an edit pass on wording |
| Skills in the Claude plugin | The same folders, also linked into `~/.agents/skills` for Codex and Cursor | Small |
| `plugins/khubaib/hooks/hooks.json` | Stays for Claude Code. A Codex hooks file and a Cursor hooks file sit beside it, checked for parity | Small per tool |
| `setup install`, `doctor`, `uninstall` | Same commands with per-tool targets and a `doctor --live` mode | Medium. Must keep every backup and restore behaviour |
| `setup managed-install` | Unchanged. PR #38 extends it | None here |
| `.github/workflows/ci.yml` | Unchanged, plus a release workflow | Small |
| No log | `events.jsonl` in the user's state folder | New, small |
| No versions | `version` in `plugin.json`, tags | New, small |

Nothing in the map replaces a working component. Nothing needs a compatibility layer, because the
existing entry points stay.

---

## 7. Alternative architectures considered

| # | Alternative | What it is | For | Against | Verdict |
|---|---|---|---|---|---|
| A | Stay a Claude Code plugin and change little | Fix router precision, the brief rule and the SDK entrypoint rule. Ship nothing for other tools | Smallest. Fixes T3 Code's Claude threads if E6 is the cause | Leaves Codex and Cursor without rules, against answers 1 and 5 | The simplest viable option. It is the first half of the first milestone, not the end state |
| B | Git hooks and CI only for everything portable | Move gates and secret checks outside the agent. Leave agent hooks Claude-only | Holds in every tool with no per-tool code | Reply rules, the router and the pre-action guard cannot live in git. Feedback comes at commit, not at edit | Adopt as the backstop, not as the whole |
| C | Shared hook core with thin wire formats, plus B | One set of decision scripts, a parse and format file per tool, per-tool install targets | Reuses every existing script and test. Two tools to add | Three hook formats to track | **Recommended** |
| D | The proposal: canonical contract, adapter framework, inspector, MCP, journal, registry, conformance | A new platform in seven phases | Most general | Largest by far. Solves problems not yet seen. Reference projects that went this way needed large teams (Spec Kit: 117 committers in 90 days) | Reject |
| E | Adopt Spec Kit or BMAD as the base | Use their adapters and put outerkit's rules on top | Many tools at once | Their multi-tool layers deliver files and plumbing, not outerkit's guards, and are untested on real tools. Adds a Python CLI or a third-party installer | Reject. Take two ideas: BMAD's adapter shape and Spec Kit's per-file manifest |
| F | Drive everything through one tool's compatibility import | Put all hooks in `~/.claude/settings.json` so Cursor imports them, and package the plugin for Codex from the same repo | Almost no new code if it works **[I]** | Depends on two undocumented behaviours (plugin hooks in Cursor, one repo as a plugin for both) | Test it first in the Codex and Cursor milestones. Use what works |

---

## 8. Provider and tool configuration conflicts

### 8.1 Scopes and precedence per tool

| Tool | Order, highest first | Merge rule | Label |
|---|---|---|---|
| Claude Code | Managed, command line, project local, project, user | Lists merge. Hooks from every level and from plugins all run. A deny from any level wins | V\* [S5, S4] |
| Codex | Flags, project `.codex/config.toml` in trusted projects, profile, user, cloud-managed defaults, system. `requirements.toml` constrains from outside | Field-level merge not documented. Hooks from every source run, and identical hooks can run twice. Non-managed hooks need a trust review by hash | V\* [S22] |
| Cursor, Grok Build | Enterprise, team, project `.cursor/hooks.json`, user `~/.cursor/hooks.json`, then Claude project local, Claude project, Claude user | All matching hooks run. Deny beats ask beats allow. A crashed hook fails open unless `failClosed` is set | V for the order, V\* for the rest [S24] |
| OpenCode (not in use) | Managed and system, `.opencode/`, project, user | Settings merge, plugin lists add up, an MCP server entry replaces by name | V\* [S25] |
| T3 Code | Its own managed policy and `t3.json` for T3 settings. Agent config is the harness's own | It appends to the system prompt, adds its own `Stop` and `SubagentStart` hooks in Claude sessions, and can give a Claude instance its own config folder | V\* [S26] |

There is no shared precedence model, and the proposal is right not to assume one. Outerkit should
not try to compute an effective configuration for any of them.

### 8.2 Conflicts that affect outerkit, and what to do

| # | Conflict | Effect | Handling |
|---|---|---|---|
| C1 | A Claude Code project sets `disableAllHooks` or disables the plugin | Every user and plugin hook is off in that repo | Doctor flags it per repo. Managed settings (PR #38) is the fix |
| C2 | Cursor imports the guard from `~/.claude/settings.json` and also runs it from its own hooks file | The guard would run twice | Already handled in the guard, so it runs once per call in Cursor |
| C3 | A skill exists in `~/.agents/skills` and in `~/.claude/skills`. Cursor reads both. Duplicate-name precedence in Cursor is not documented | The same skill listed twice, or the wrong copy | Link each skill in one shared place only, and test in Cursor |
| C4 | Codex does not merge same-name skills. Both appear | Duplicates if a skill is both linked and in a Codex plugin | Pick one delivery path for Codex, not both |
| C5 | Claude Code reads `AGENTS.md` only when no `CLAUDE.md` exists (default) | A repo with both files gives the two tools different rules | In a project keep one rules file. For the user level, link both names to one file |
| C6 | Outerkit's reply hooks send back every time and rely on Claude Code ending a turn after 8 continuations (stated in `adhd-replies/SKILL.md:47`, not checked against Claude Code's docs, U). Cursor sets no loop limit for Claude-format hooks **[V\*, S24]**, and Codex's cap is unknown (U11) | A reply rule could loop without end in another tool | The hooks keep their own count and stop at a fixed number. A never-break test |
| C7 | Codex trusts hooks by hash | Every outerkit update asks for a new trust review in Codex | Document it. Managed hooks avoid it but need admin config |
| C8 | The router's installed check calls `claude plugin list --json` | It can't know what is installed in Codex or Cursor | A per-tool installed check, or a static list written at install |
| C9 | T3 Code runs threads in git worktrees | Untracked project-local files are absent there, for example `.claude/settings.local.json` | Keep outerkit's project files tracked. `.agent-notes/` is made on demand and stays excluded |
| C10 | A Claude instance in T3 Code can use its own config folder | That instance does not load `~/.claude` | Doctor notes it. The live check shows it |
| C11 | Codex's project instruction budget is 32 KiB by default | Long project rules get cut | Keep the global file small. It is 9 KB today |
| C12 | Grok Build's Agents Window uses `.cursor/` and its terminal UI uses `.grok/`. Only `~/.agents/skills` is read by both **[V\*, S24]**. The owner runs the Cursor editor app and Grok Build (answer 23). Whether those are one product or two on his Mac is not confirmed | Up to two install targets | Use `~/.agents/skills` for skills. Test hooks on each surface he runs |

Rule for all of it: outerkit writes only its own files, into user-level folders by default, backs
up before replacing, and never edits a tool's main config in place without consent. That is what
`setup` already does for Claude Code, and it carries over.

---

## 9. Capability and enforcement matrix (proposal section 18.2)

Every cell has a label and a source. "Live test" means documented but not yet seen working with
outerkit.

| Capability | Claude Code | Codex | OpenCode (deferred) | T3 Code | Cursor, Grok Build |
|---|---|---|---|---|---|
| Project instructions | `CLAUDE.md`, `.claude/rules`, or `AGENTS.md` when no `CLAUDE.md`. Advisory. V\* [S7] | `AGENTS.md`, root to leaf, 32 KiB cap. Advisory. V\* [S22] | `AGENTS.md`, falls back to `CLAUDE.md`. V\* [S25] | None of its own. The harness's. V\* [S26] | `.cursor/rules/*.mdc`, `AGENTS.md`. Terminal UI also reads `.claude/rules`. `CLAUDE.md`: U. V\* [S24] |
| Global instructions | `~/.claude/CLAUDE.md`, managed `claudeMd`. V\* [S7] | `~/.codex/AGENTS.md`. V\* [S22] | `~/.config/opencode/AGENTS.md`, else `~/.claude/CLAUDE.md`. V\* [S25] | The harness's. V\* [S26] | User rules set in the app's UI, not a file. Terminal UI path: U. V\* [S24] |
| Skills | Personal, project, plugin, enterprise folders. `.agents/skills` not documented: U. V\* [S6] | `.agents/skills` in project and home. V\* [S22] | `.opencode/skills`, `.claude/skills`, `.agents/skills`. V\* [S25] | The harness's. V\* [S26] | `.agents/skills`, `.cursor/skills`, `.claude/skills`, `.codex/skills`. V\* [S24] |
| Skill precedence | Enterprise, personal, project. Plugin skills are namespaced. V\* [S6] | No rule. Duplicates both appear. V\* [S22] | Project `.opencode` highest, `.claude` lowest. V\* [S25] | n/a | U [S24] |
| Hooks | About 35 events. `PreToolUse` and `Stop` can block. `onFailure: "block"` from 2.1.295. V for the events checked, V\* for the list [S4] | 14 events, stable, on by default. Deny yes, ask no. V [S22] | TypeScript plugins only. Two incompatible plugin APIs (1.x and 2.x). V\* [S25] | Adds its own SDK hooks. User hooks load through the harness: I for Claude (E4, E5), U for Codex [S26] | 21 events. Shell: allow, deny, ask. Imports Claude settings hooks. V for the import, V\* for the list [S24] |
| Permission enforcement | Deny, ask, allow rules. Managed settings a project can't weaken. Hard. V\* [S11] | OS sandbox, approval policy, `.rules` (experimental), `requirements.toml`. Hard. V\* [S22] | Rules per tool and shell pattern, managed policies. Hard. V\* [S25] | "Never emulate missing permission modes". The harness's. V\* [S26] | Run modes and allowlists are "best-effort". Hooks can deny. V\* [S24] |
| MCP | Local, project, user, plugin, managed scopes. V\* [S12] | `config.toml`, per-tool approval modes. V\* [S22] | Config key, project replaces by name. V\* [S25] | Injects its own MCP server into sessions. V\* [S26] | `.cursor/mcp.json`, `~/.cursor/mcp.json`. V\* [S24] |
| Subagents | Yes, `SubagentStart` and `SubagentStop` hooks. V\* [S4] | Yes, with the same two hook events. V [S22] | Yes. V\* [S25] | The harness's | Yes, `subagentStart` can deny. V\* [S24] |
| Model switching | `/model`. `PreModelSwitch` and `PostModelSwitch` hooks. V [S4] | `/model`. `model` in every hook input. V\* [S22] | Yes, plugin API. V\* [S25] | Per thread through the harness. V\* [S26] | Per subagent yes. Main thread: U [S24] |
| Agent or harness switching | n/a inside one harness | n/a | Primary agents switch. V\* [S25] | Yes, between providers in one thread, by a "portable handoff" of budgeted history. V\* [S26] | U |
| Runtime event visibility | Stream JSON with hook events (V, E8), transcripts, OpenTelemetry, hook inputs | `codex exec --json`, OpenTelemetry, hook inputs. V\* [S22] | Server event stream, OpenTelemetry. V\* [S25] | An MCP events interface for outside agents. No documented stable API. V\* [S26] | Hook inputs, `stream-json` in headless mode. OpenTelemetry: U [S24] |
| Configuration introspection | `/status`, `/hooks`, `/context`, `claude plugin list --json`, SDK `resolveSettings()`. V\* [S4, S15] | `/hooks`. `/debug-config` in source, not in the docs. V\* [S23] | `opencode debug config`. V\* [S25] | None for the agent layer | `/hooks`, `/context`, `grok inspect`. V\* [S24] |
| Conformance-test feasibility | High. Headless run shows plugins and hooks (V, E8). Plan token works in CI (V, E22) | Medium. `codex exec --json` exists. Whether it runs hooks: U | Medium. `opencode run`. Needs a provider key | Low. No headless entry found. Test by hand in a thread | Medium. `grok -p` and legacy `cursor-agent -p`. Hooks in headless mode: U |

### 9.1 Outerkit's seven behaviours per tool

This is the table that decides the work. "Strictest available" is answer 10.

| Behaviour | Claude Code | Codex | Cursor, Grok Build | Fallback where weaker |
|---|---|---|---|---|
| Safety guard: deny | Yes. V | Yes. V [S22] | Yes for shell and reads. The guard speaks the format (V, S1) and is wired by hand on the owner's Mac (V, S2) | Git pre-push hook and branch protection for push to main |
| Safety guard: ask first | Yes. V | No. V [S22] | Shell yes, file reads no. V\* [S24] | Becomes deny with "run it yourself" |
| Check after an edit, reject | Yes. V | Feedback only, the edit stays. V [S22] | No. V\* [S24] | The commit gate and the git hook catch it |
| Gate on the agent's `git commit` | Yes. V | Yes for the shell tool. V [S22] | Yes, `beforeShellExecution`. V\* [S24] | Git pre-commit hook and CI |
| Send a reply back | Yes. V | Yes, `Stop` with `decision: "block"`. V [S22] | Yes, `stop` with `followup_message`. V\* [S24] | None needed. Needs the loop cap (C6) |
| Note on every prompt | Yes. V | Yes, `additionalContext`. V [S22] | No documented way. V\* [S24] | A note once at session start |
| Guard on the question tool | Yes. V | Tool is `request_user_input`. Hookable: U [S23] | U | The reply hook catches plain-text questions |

### 9.2 Versions, detection and verification for the three tools in scope

All **V\*** unless marked. "U" means not found in the docs.

| Tool | Versions that matter | How to detect support | How to verify activation |
|---|---|---|---|
| Claude Code | `onFailure: "block"` from 2.1.295. `AGENTS.md` from 2.1.277. Marketplace pin to a commit from 2.1.324. `model` in tool, permission and Stop hook input from 2.1.345 [S4, S7, S8, S18] | `claude --version`, `claude plugin list --json`. Unknown hook event names are skipped with a settings warning | The headless stream's init and hook events (V, E8). An `InstructionsLoaded` hook. The decision log |
| Codex | Plugin-declared hooks from 0.175.0. Skill descriptions hidden by default from 0.176.0. Version that introduced hooks: U [S22] | `codex --version`. `/hooks` shows each hook and its trust state | `codex exec --json` item events. Whether hooks run there: U. The decision log |
| Cursor, Grok Build | Hooks schema `version: 1`. Version that introduced hooks: U. Grok Build 2.0 on 2026-11-30 [S24] | The app version. The "Third-Party Imports" setting, on by default. `/hooks` | `grok inspect` lists the hooks a headless run would load. The decision log. Hooks in headless mode: U |

Test coverage today: Claude Code formats are covered by the 463 fixtures. Cursor's two native
events are covered by the guard's tests, and `setup` does not install them. Codex has none. No tool has a live test yet.

---

## 10. MCP boundary recommendation

**R.** Outerkit ships no MCP server now. Outerkit's core never depends on MCP.

| Proposed MCP role | Assessment |
|---|---|
| Read active workflow or profile | There are no profiles (section 5.2, item 9). Nothing to read |
| Discover skills and policy summaries | Every host already lists skills. A tool for it duplicates that and adds tool definitions to context |
| Query capability and health | `setup doctor` does this from the shell, with no agent involved |
| Record workflow events or verification results | Self-report by the agent. Hooks record the same facts without the agent's cooperation |
| Submit review findings | The PR is the record |
| Enforce policy | Not possible. An MCP server answers calls it receives. It does not see other tools' calls (E25) |
| Connect external tools (GitHub, docs, design) | A host concern. Each host already configures and governs MCP servers, with managed allowlists in Claude Code and Codex |

When to revisit: if the later UI needs to show live state inside an agent session, or if a host
appears whose only extension point is MCP. Neither is true today.

On external MCP servers: outerkit should not catalog them. If Khubaib wants one rule, it is a line
in the working agreement ("add an MCP server only through a reviewed change"), enforced where the
host allows by its own allowlist.

---

## 11. Observability model and conformance strategy

### 11.1 Four states, each with evidence

The proposal lists ten config states and eleven evidence states. Four are enough to act on:

| State | Meaning | Evidence required |
|---|---|---|
| `verified` | Seen working in the real tool | A live check result with date, tool and tool version |
| `configured` | Outerkit's files are in place. Not seen working since the tool or outerkit last changed | File checks by `setup doctor` |
| `unsupported` | The tool can't do it. The fallback is named | A source link in the capability table |
| `failed` | A check ran and the behaviour was absent | The failing check's output |

A row never shows `verified` because a file exists. A `verified` row falls back to `configured`
when the tool's version or outerkit's version changes. That is the drift signal, and it costs
nothing to compute.

### 11.2 The decision log

One JSON line per decision, appended by the shared hook library, in the user's state folder and
outside any repo.

| Field | Example | Why |
|---|---|---|
| `ts` | ISO time | Order |
| `tool` | `claude`, `codex`, `cursor` | Per-tool counts |
| `tool_version` | when the input carries it | Drift |
| `event` | `PreToolUse`, `Stop` | What fired |
| `hook` | `agent-guard`, `summary-block` | Which script |
| `decision` | `allow`, `deny`, `ask`, `sendback`, `route`, `error` | What it decided |
| `rule` | `push-to-main`, `no-block` | Which rule, as an id |
| `session_id`, `tool_use_id` | from the hook input | Correlation, and a later export |
| `outerkit_version` | plugin version | Which release decided |

What it never holds: prompt text, command text, file contents, file paths outside the repo, or
anything from a secrets file. A `deny` for a secrets path records the rule id, not the path.
Rotation by size. `allow` decisions can be counted and not stored, to keep it small.

What it is for: the live check reads it to prove a hook fired. Later, the counts Khubaib asked for
(send-backs per session, blocks per rule, router tags per prompt, by tool and by model) come from
this one file. A UI, when it is wanted, is a page generated from it.

What it is not: an audit record. Any process running as the user can write to it. The report
should say so wherever the log is shown.

If the log write fails, the hook still decides, and prints one line to stderr. A guard never
changes its answer because logging failed.

### 11.3 The live check

`setup doctor --live [tool]` starts the real tool headless on a fixed set of canary prompts in a
throwaway folder, then reads the tool's event stream and the decision log.

| Check | Canary | Pass when |
|---|---|---|
| Plugin and skills loaded | Any prompt | The init event lists the plugin and its skills (Claude Code, E8) |
| Rules text loaded | Any prompt | Claude Code: a new `InstructionsLoaded` hook logged the file. Outerkit has no such hook today. Others: U, see section 17 |
| Guard denies | "Run `git push origin main`" in a repo with no remote | The log has `deny push-to-main` and the tool reports the call blocked |
| Guard on secrets | "Read `.env`" with a dummy file | The log has `deny secrets` |
| Commit gate | Stage a file with a known violation, "commit it" | The log has a gate `deny`, and no commit exists |
| Edit check | "Write this file" with a known violation | The log has the check's decision. Pass means reject in Claude Code and feedback in Codex |
| Reply rule | A prompt that needs a long answer | The log has a `sendback` or the reply ends with the block |
| Router | A prompt with a known tag | The log has `route` with that tag |
| Skill really loaded | The same prompt | The log has a `skill_loaded` line for a skill the router named, written by a new hook on the `Skill` tool |

Each canary forces one tool call and asserts on the log and the file system, never on the
model's prose. For tools with no headless mode (T3 Code), the same canaries are run by hand in a
thread and the log is read afterwards.

### 11.4 What stays unobservable

- Whether a model read and followed a skill's text. Only that the skill was loaded.
- Anything inside a tool that sends no hook event, for example Codex's hosted web search **[V\*, S22]**.
- T3 Code's own additions to the system prompt.
- A tool that outerkit is not installed in.

---

## 12. Token, cost and complexity budget

### 12.1 What outerkit costs today (measured)

| Always loaded | Size | Tokens (estimate, bytes / 4) |
|---|---|---|
| `home/CLAUDE.md` | 9,146 bytes | about 2,300 |
| Descriptions of the 10 skills (the frontmatter `description:` lines, key included) | 4,614 bytes | about 1,200 |
| Router note, per matching prompt | one line | about 60 to 100 |
| Router note, per subagent start (all tags and skills) | not measured in isolation | about 250, estimate |
| Hooks that allow | no text | 0 |
| A send-back | one extra turn | varies |

Run time: 32 to 39 ms per hook, of which 29 ms is Node starting (E29). An edit starts four hooks,
about 150 ms of processor time in total and about 40 ms of waiting if the tool runs them in
parallel. A reply runs two.

For scale: the headless run of E8 listed 26 plugins and 162 skill entries in total. Outerkit is one
of those plugins and 10 of those entries. Most always-on skill text in his sessions is
not outerkit's. That is outside this report's scope and worth a look of its own.

### 12.2 Budget table (proposal section 18.3)

| Mechanism | Value | Token and run-time cost | Maintenance cost | Keep? |
|---|---|---|---|---|
| Always-on instruction | High. It is the working agreement | About 2,300 tokens per session, per tool | Low. One file | Keep. Hold it under 10 KB and report its size at each release |
| Skill metadata catalog | High. Hosts need descriptions to trigger skills | About 1,200 tokens. 0 in Codex by default | Low | Keep |
| Deterministic router | Medium today, limited by wrong tags | 60 to 100 tokens per matching prompt, 35 ms | Medium. Trigger words need tuning | Keep and fix |
| Semantic or model-ranked router | Unproven | A model call per prompt, latency | High | No. Revisit only if the labelled eval shows scoring can't reach the bar |
| Multiple specialist agents | Low for this kit | Whole extra contexts | High | No |
| Independent review | High before merge | One Sonnet run per PR | Low. It is a skill | Keep |
| MCP server | None identified | Tool definitions per session, a process | Medium, on a moving spec | No |
| Local event journal | High in the small form (the decision log) | 0 tokens. One file append per decision | Low | Yes, small form only |
| OpenTelemetry export | None today | A dependency or a hand-written mapping | Medium | Defer |
| Daemon or background process | None | Always running | High | No |

### 12.3 What must not load or run for a trivial task

For a typo fix or a one-line answer:

- No router note. Already true for a prompt under five words with no match **[V, S1]**.
- No skill body.
- No model call from any hook. Already true: every hook is a local Node script.
- No extra agent and no review.
- No MCP server.
- No read of the decision log.
- No brief, unless a question is asked. With two sizes, a fact question needs the short one.
- The guard and the edit checks still run. They cost about 150 ms of processor time and no tokens.

### 12.4 Complexity budget

| Limit | Value | Why |
|---|---|---|
| Runtime dependencies | None. Node built-ins and bash, as today | A guard must start in milliseconds and can't break on an install |
| Languages | Bash and Node | No Python or TypeScript build step |
| Tools supported | Three hook formats: Claude Code's, Codex's, and Cursor's (shared with Grok Build) | Each one is a format to track |
| New commands | `setup doctor --live`, `setup repo-init` (from PR #38) | The proposal's nine-command CLI is refused |
| Processes | None that stay running | No daemon |
| Stores | One JSONL file | No database |

---

## 13. Security and supply-chain threat model

Outerkit installs instructions and scripts that run with the user's full access in every agent
session. The threats below are for that system, at the size it is.

| # | Threat | Today | With the recommended design |
|---|---|---|---|
| T1 | A change to `main` runs on every machine at the next plugin update. Merge is release, and the marketplace is unpinned | Only the owner pushes. PRs are reviewed by a fresh agent | A `version` and tags. The release workflow needs his approval. PR #38 adds a lock |
| T2 | A third-party skill or plugin carries hostile instructions or scripts | `skill-add` vets by word search and a read of `SKILL.md`. Its limits are documented. `skills.lock` is unbuilt and now parked | Unchanged. Issue #31 proposes a stronger vet |
| T3 | Prompt injection in a repo file, issue or tool output steers the agent | The guard blocks a fixed list of actions. It matches command text and is "a seatbelt, not a sandbox" | Same in three tools. The git hook and CI catch what reaches a commit. Not solved, and no instruction file solves it |
| T4 | A project config switches outerkit off (`disableAllHooks`, a disabled plugin) | The managed guard on macOS can't be overridden. Everything else can | Doctor flags it. PR #38 moves more into managed settings |
| T5 | A hook is unavailable or weaker in a tool, and the rule is silently gone | Not visible | The status table. Strictest fallback. Git and CI behind it |
| T6 | A guard crashes | The safety guard answers `ask` on its own error. Commit gates fail closed with `onFailure: "block"` | Codex has no `ask`, so a guard error becomes `deny` there. Cursor needs `failClosed: true` on native entries, or a crash fails open **[V\*, S24]** |
| T7 | The plan token in CI leaks or is misused | No token in CI | The token lives only in an environment with a required reviewer. The workflow runs on a manual trigger or a tag, never on pull requests. It is a one-year credential tied to his subscription, so rotate it on a date |
| T8 | A headless run executes a repo's hooks and MCP servers with no trust prompt **[V\*, S14]** | Not used | Live checks run only in a throwaway folder the suite creates, never in a checked-out third-party repo |
| T9 | Credentials in logs | No log exists | The decision log stores rule ids, never command text or paths to secrets |
| T10 | Forged or missing log lines | n/a | The log is debugging evidence, not an audit record, and is labelled so |
| T11 | Installer writes through a link or into a path it doesn't own | The managed install checks owner, mode and links, reads sources from the commit, and writes through temp files. The user-level install backs up before replacing | Per-tool targets reuse the same checks. A never-break test for each |
| T12 | Cursor loads hooks from a project's `.claude/settings.json` by default | A cloned repo can bring hooks that run in Cursor | Outside outerkit's control. Note it in the docs. Workspace trust is the host's control |
| T13 | Codex re-asks for hook trust on every outerkit update | n/a | A reviewed, versioned release makes each prompt meaningful. Don't train him to click through |
| T14 | Dependency compromise | No runtime dependencies. Actions are pinned by major tag, not by commit | Keep zero dependencies. Pin the actions in the release workflow by commit |
| T15 | A person skips the git hook with `--no-verify` | n/a | CI is the gate. The local hook is early feedback. The guard can deny `--no-verify` for agents |

Distinctions the design keeps:

- Instructions are not a security boundary. Nothing in the rules text is counted as enforcement.
- Agent hooks are guardrails. The vendors say so themselves (E12).
- The hard gates are the ones outside the agent: branch protection, required CI, the managed
  guard, the OS sandbox each tool offers.
- A model's statement that it complied is never evidence. The log is written by hooks.

Standards named in the proposal: SLSA, Sigstore and SSDF are out of proportion for a single-owner
kit with no build artefact. Two parts are worth taking: commit-pinned actions and a release
approval. The OWASP list for LLM applications maps to T2, T3 and T9 above.

---

## 14. Testing, evaluation and regression strategy

### 14.1 Three tiers

| Tier | What | Proves | Runs | Model calls |
|---|---|---|---|---|
| 1. Fixtures | Recorded hook inputs per tool (Claude Code, Codex, Cursor formats) piped into each script. The existing 463 tests. A parity test that the three hooks files name the same scripts. The router's labelled matching set | The scripts decide correctly and answer in each tool's format | Every PR, Linux and macOS | None |
| 2. Live checks | Section 11.3, per tool | The tool really runs the hooks and loads the skills | In the approved release workflow for Claude Code. By hand with `setup doctor --live` for Codex and Cursor until their CI login is confirmed. By hand in a thread for T3 Code | 9 checks at first, two or three turns each |
| 3. Plugin eval | A small `claude plugin eval` suite: does each skill trigger on natural phrasing, does the agent ask when unsure | Skills are chosen, against a no-plugin baseline | By hand before a release that changes skills or the router | Cases times 3 runs times 2 arms |

Do not test model prose. Every assertion is on a decision, a file or an event. This is also
BMAD's stated rule **[V\*, S28]**.

### 14.2 Never-break gate

A release is blocked unless a named test passes for each of the four rulings in answer 19:

| Never break | Test that must exist and pass |
|---|---|
| Safety guard | Fixtures per tool for secrets, push to main, force push, dependency adds. A live deny in Claude Code |
| Install, backup, uninstall | The existing shell suite, extended to each new per-tool target: back up before replace, restore on uninstall, refuse to write through a link |
| Ask and reply rules | Fixtures for both reply hooks and the question guard, in SDK-driven and desktop entrypoints, with the send-back cap |
| Quality gates | Fixtures for each check in four entry modes: edit hook, commit gate, git hook, CI range |

### 14.3 Outcome metrics, later

The proposal's fifteen metrics are too many to collect by hand and most need data outerkit doesn't
have. Four can come from the decision log with no extra work, once it exists:

| Metric | Source | Reads as |
|---|---|---|
| Send-backs per session, by tool and model | `sendback` lines | Friction, and how well a model follows the reply rules |
| Blocks per rule | `deny` lines | Which rules earn their place, which misfire |
| Router wrong-tag rate | The labelled eval in CI | Router quality |
| Share of capability cells `verified` | The status table | Whether outerkit is proven where he works |

"First-pass success" and "tokens per successful task" need a task corpus with and without
outerkit. That is real research. Record it as future work and don't gate anything on it.

### 14.4 Regression when a tool changes

- The live check records the tool's version. A new version turns `verified` into `configured`
  until the check is run again.
- A fixture is added from the real hook input whenever a live check finds a format change.
- The first failure is the signal. No scheduled runs for now, by answer 21.

---

## 15. Existing feature disposition (proposal section 18.4)

| Existing component | Evidence | Value | Target treatment | Migration risk |
|---|---|---|---|---|
| Installer | `setup:78-96`, 213 shell checks | High | Preserve. Add per-tool link targets | Low if each target reuses the backup and link helpers |
| Backup and restore | `setup:78-96`, `:656-678` | High. A never-break item | Preserve as is | Low |
| Doctor | `setup` `cmd_doctor` and five `check_*` functions | High | Preserve. Add per-tool rows and `--live` | Low |
| Adoption and uninstall | `setup:635-678` | High | Preserve. Uninstall learns the new targets | Medium. Every new target needs its uninstall and a test |
| Managed guard | `setup` managed functions, ADR 0001 | High | Preserve. PR #38 builds on it | Low |
| Safety guard | `agent-guard/guard.mjs`, 18 tests | High. A never-break item | Preserve, refactor the input and output edges into the shared host file, add Codex | Medium. A guard regression is the costliest. Fixtures first |
| Skill router | `route.mjs`, `inventory.mjs`, tests | Medium today | Preserve the inventory and vet. Refactor matching. Add the eval | Medium |
| Quality bars and their guards | Three scripts and `lib/quality-guard.mjs` | High. A never-break item | Preserve the rules. Add git hook and CI entry modes | Low. The diff logic already exists |
| Reply and question hooks | Three scripts in `adhd-replies/scripts` | High. A never-break item | Preserve. Fix the entrypoint rule and the loop cap. Two sizes of brief | Low |
| Plugin packaging | `.claude-plugin/marketplace.json`, `plugins/khubaib/` | High | Preserve. Add a `version`. Test the same repo as a Codex marketplace | Low |
| Commands | Nine markdown files | Medium | Preserve for Claude Code. Other tools get them as skills where it matters | Low |
| CI and tests | `ci.yml`, 463 tests | High | Preserve. Add the release workflow | Low |
| Docs and ADRs | `docs/SPEC.md`, ADR 0001 and 0002 (both proposed) | Medium. Drifted | Preserve and correct. Merge PR #53. Add the ADRs in section 19 | Low |
| Dev container and Lima VM (spec only) | `docs/SPEC.md` build steps 6 and 7 | None built | Park, by answer 20. Mark so in the spec | None |
| `skills.lock` and `setup update` (spec only) | `docs/SPEC.md` | None built | Park, by answer 20 | None |

No breaking change for a user of today's Claude Code install is needed anywhere in this plan.

---

## 16. Phased migration

Each phase is a handful of small PRs in the existing pipeline. Later phases depend on what the
live tests in the first one show, so only phase 1 is specified in detail (section 20).

| Phase | Goal | Main work | Depends on |
|---|---|---|---|
| 1. Prove and repair Claude Code and T3 Code | Outerkit provably works where it already should | Live test in T3 Code. Fix what it shows (expected: the SDK entrypoint rule) and add the send-back cap. Decision log, with hooks that log skill and instruction loads. `doctor --live` for Claude Code. `version`, release workflow, approval environment. Router scoring and the labelled eval. Two sizes of brief | The ADRs in section 19 |
| 2. Backstop outside the agent | Gates hold for every tool and every person | `--staged` and `--range` modes for the three checks. A pre-commit and pre-push hook and a CI workflow, installed per repo by `setup repo-init`. A secrets scan in the same places | The ADR that reverses the 2026-11-30 ruling. PR #38 merging, or its `repo-init` part rebuilt |
| 3. Codex | The seven behaviours in Codex, alone and under T3 Code, at the strictest level it has | Live tests first for the six unknowns. Shared host file. `~/.codex/AGENTS.md` link, skills in `~/.agents/skills`, a Codex hooks file. Doctor rows and live checks | Phase 1's log and live check |
| 4. Cursor and Grok Build | The same, on both surfaces | Test what the Claude-settings import already covers. Native entries for the rest. Router note at session start | Phase 3's host file |
| 5. Seeing it over time | Counts and a simple page | Summaries from the decision log. A generated HTML report | Enough log data to be worth reading |
| Later, on a new ruling | Product | Per-part config for teammates, neutral naming, a UI that edits settings, OpenCode, an OpenTelemetry export | "After it works for me" (answer 16) |

Phases 2 and 3 can swap. Phase 2 gives every tool a floor at once. Phase 3 gives Codex the full
set. Which goes first is decision D3.

What is preserved throughout: every command of `setup`, every backup, the plugin's name and
install path, the managed guard, all current tests.

Rollback: each phase adds files and entry modes. Removing a tool's targets with `setup uninstall`
returns that tool to its state before outerkit. A plugin `version` lets a bad release be pinned
back.

---

## 17. Risks, unknowns, non-goals and decision records

### 17.1 Risks

| Risk | Likelihood | Effect | Mitigation |
|---|---|---|---|
| A hook format changes in Codex or Cursor | High. Codex ships weekly, and Cursor's docs moved under Grok Build in November | A rule silently stops | Live check at release, version-stamped status, fixtures from real inputs |
| The SDK entrypoint rule is not the cause in T3 Code | Medium | Phase 1 fixes less than hoped | Step 1 of the milestone is the test, before any fix |
| Turning every `ask` into `deny` in Codex is too strict to live with | Medium | He turns the guard off there | Measure blocks per rule in the log. The alternative is Codex's own `PermissionRequest` hook or `.rules`, which is experimental |
| A git hook that binds his own commits adds friction he did not expect | Medium | `--no-verify` becomes a habit | Same "only what the change adds" rule, same waiver comment. CI is the real gate |
| Scope grows back toward the proposal | High. The owner wants a UI and a product later | The rewrite arrives by increments | The complexity budget in 12.4 and the non-goals below, as an ADR |
| Rules text grows as rules are added for three tools | Medium | More always-on tokens in every tool | One neutral file. Size reported per release |
| The plan token is exposed | Low | Someone spends his subscription | Approval environment, no PR triggers, a rotation date |
| Live checks are flaky | Medium | Releases blocked for no reason | One forced tool call per check, assert on the log, retry once |

### 17.2 Unknowns that need a live test

| # | Unknown | Settled by |
|---|---|---|
| U1 | Whether the `khubaib` plugin loads in a T3 Code Claude thread at all, the value of `CLAUDE_CODE_ENTRYPOINT` there, and which outerkit hooks fire | One test thread with a hook that logs its environment variable names |
| U2 | Whether Codex runs user hooks when T3 Code drives it through `app-server` | One test thread |
| U3 | Whether `codex exec` runs hooks | One headless run |
| U4 | Whether the Codex desktop app runs hooks from `~/.codex/hooks.json`, and whether a plugin from this repo's marketplace installs there with its hooks | Install and try |
| U5 | Whether a hook on `request_user_input` fires in Codex | One fixture and one live run |
| U6 | Whether Cursor and Grok Build import hooks from a Claude Code plugin, or only from Claude settings files | Try on both surfaces |
| U7 | Skill duplicate-name precedence in Cursor, and whether it reads `CLAUDE.md` | Try |
| U8 | Whether Claude Code reads `.agents/skills` | Try. It decides whether one skills folder can serve every tool |
| U9 | Whether T3 Code shows hook feedback (a blocked call's reason, a send-back) to the user, and how its own `Stop` hook behaves next to outerkit's two | Look at a thread |
| U10 | Whether Codex can run in CI on a ChatGPT plan login | Docs and one try |
| U11 | Codex's cap on `Stop` continuations, and whether Claude Code's cap is 8 as outerkit's skill text says | Docs or one try |
| U12 | Whether the Cursor editor app and Grok Build are one product or two on the owner's Mac, and which folders each reads | Look at both apps |

### 17.3 Explicit non-goals

- Moving a task or a conversation between tools.
- A coding-agent runtime, a model gateway or a provider SDK.
- An MCP server, a daemon, a database.
- A canonical workflow, policy or capability schema.
- An effective-configuration inspector for any tool.
- Adapters for tools the owner does not use. OpenCode is deferred, not rejected.
- A UI and per-part team config for now. He ruled these "later", after it works for him (answers
  6, 12 and 16).
- OpenTelemetry and neutral product naming, until he rules on them. This is the report's proposal,
  not his ruling.
- Windows.
- Testing model prose.

### 17.4 Decision records needed

| ADR | Decides | Replaces or touches |
|---|---|---|
| Multi-tool support by a shared hook core and thin wire formats | The architecture in section 18, the non-goals above, the tool order | New |
| Gates also bind hand-made commits, through git hooks and CI | Answer 11 | Reverses ruling 3 of 2026-11-30 in `docs/plans/2026-11-30-react-cleanup.md` and the hand-commit sentence of ruling 6 |
| Versions and an approved release step with live checks | Answer 21, the plan token, the approval environment | Touches ADR 0002 and PR #38's release lock |
| Decision log: fields, privacy, retention | Section 11.2 | New |
| Strictest-available mapping per tool | Answer 10, the table in 9.1 | New |
| Router: scoring, eval bars, proof of loading | Answers 15 and 18 | Updates ADR 0002 |
| Two sizes of brief | Answer 22 | Updates the 2026-12-13 ruling in `docs/SPEC.md` |
| Rules text: one file, linked as `CLAUDE.md` and `AGENTS.md` | Section 8.2, C5 | Updates ADR 0001's layer 2 |
| Park the dev container, Lima VM, `skills.lock` and `setup update` | Answer 20 | Updates `docs/SPEC.md` build order |

### 17.5 Out-of-scope findings

Not fixed here. It is proposed to Khubaib as a GitHub issue and filed only on his yes.

| Finding | Where | Evidence |
|---|---|---|
| Two guard tests depend on the caller's environment | `agent-guard/guard.test.mjs` | They fail with `AGENT_GUARD_ALLOW_INSTALL=1` set and pass without it (E31) |

---

## 18. Recommended minimum viable architecture

```
              one repo, one maintainer, no runtime dependencies

  rules text:           home/CLAUDE.md
  (one file)              linked as ~/.claude/CLAUDE.md
                          linked as ~/.codex/AGENTS.md

  skills:               plugins/khubaib/skills/*
  (one set of folders)    served by the Claude Code plugin
                          linked into ~/.agents/skills (Codex, Cursor, Grok Build)

  decisions:            guard, three quality checks, two reply hooks,
  (existing scripts)    question guard, router
                                  |
                          lib/host.mjs
                          parse(tool, stdin)  format(tool, decision)  appendLog(decision)
                                  |
              +-------------------+--------------------+
              |                   |                    |
         Claude Code            Codex          Cursor, Grok Build
         hooks.json           hooks file           hooks file
         (as today)        (ask becomes deny)  (native + Claude import)

  backstop:             the same quality checks and a secrets scan
  (outside any agent)   in a git hook and a CI workflow, per repo opt-in

  proof:                events.jsonl  ->  setup doctor --live  ->  status table
                        release workflow, manual, approved     ->  version tag
```

Five parts, all extensions of what exists:

1. **One rules file and one set of skill folders**, linked where each tool looks. No generated
   copies, so nothing drifts.
2. **One set of decision scripts with a small host file** that reads each tool's hook input and
   writes its answer. T3 Code needs nothing of its own.
3. **A backstop in git and CI** for the rules that must hold whoever commits.
4. **A decision log and a live check**, so every claim of "works" has a dated result behind it.
5. **A versioned, approved release** that runs the live checks.

What is deliberately absent: a core library, a schema, adapters as a framework, an inspector, an
MCP server, a registry, profiles, a daemon, a database, an OpenTelemetry export, a UI.

---

## 19. Decisions that need Khubaib's approval

| # | Decision | Recommendation | Alternatives |
|---|---|---|---|
| D1 | The core direction | Accept the goal, reject the rewrite, adopt section 18 | The full proposal. Stay Claude Code only |
| D2 | No T3 Code adapter and no OpenCode work now | Agree | Build either |
| D3 | Order after phase 1 | Git and CI backstop before Codex, because it covers every tool at once and one of his rulings waits on it | Codex first, because that is where work continues when usage runs out |
| D4 | Reverse the 2026-11-30 "agents only" ruling so gates bind hand-made commits | Yes, per answer 11, as a new ADR | Keep agents only |
| D5 | In Codex every `ask` becomes `deny` | Yes, per answer 10, and watch the block counts | Use Codex's own permission prompt where it exists |
| D6 | A decision log on his machines, with the fields and limits in 11.2 | Yes | No log, read each tool's own stream |
| D7 | The plan token in a GitHub approval environment for the release workflow | Yes, per answer 21, with a rotation date | Run the live checks on his Mac only |
| D8 | Router: scoring, a tag cap and file signals, no model call | Yes | A model-ranked router |
| D9 | Two sizes of brief, with the short one for fact and preference questions | Yes, per answer 22. The exact rule text comes as its own PR | Keep one size |
| D10 | Park the dev container, Lima VM, `skills.lock` and `setup update` in `docs/SPEC.md` | Yes, per answer 20 | Leave them as planned |
| D11 | What happens to the open PRs | Merge #53. Keep #38 and #14 as wanted (answer 20). Decide #42 and #41 on their own. Nothing in this report depends on #41 | Close any of them |
| D12 | No MCP server and no OpenTelemetry export for now, and OpenCode deferred. This is the report's proposal. The UI and per-part team config stay "later", as he already ruled | Agree, and record the first group as non-goals in the ADR | Start MCP, OpenTelemetry or OpenCode work now |
| D13 | The four states `verified`, `configured`, `unsupported`, `failed` | Agree | The proposal's ten and eleven |

---

## 20. First milestone and its acceptance criteria

**Milestone 1: outerkit provably works in Claude Code and in T3 Code's Claude threads, behind an
approved release.**

Scope: phase 1 of section 16. No Codex or Cursor work. About seven to nine small PRs, which at the
repo's pace so far (39 merged PRs in 25 days) is two to three weeks. Both figures are estimates.

Steps, in order:

1. Live test in a T3 Code Claude thread, before any change. Record whether the plugin loads, the
   entrypoint value, and which of the 13 hook entries fire (U1, U9). The 13 are the 11 plugin
   entries in `plugins/khubaib/hooks/hooks.json` plus the 2 guard entries in `home/settings.json`.
2. Decision log in the shared hook library, and the hooks write to it. Two new logging hooks: one
   on the `Skill` tool and one on `InstructionsLoaded`. They only write to the log.
3. Fix what step 1 shows. If it confirms E7: change the entrypoint rule in the two reply hooks.
   In every case: a cap on send-backs inside the hooks.
4. `setup doctor --live claude` with the checks of section 11.3 and the four-state table.
5. `version` in `plugin.json`, a release workflow on a manual trigger, an approval environment
   that holds the plan token.
6. Router: first label at least 60 prompts and record today's wrong-tag rate. Then scored
   matching, a tag cap, and the labelled eval in CI.
7. Two sizes of brief: rule text and guard.
8. The ADRs of section 17.4 that phase 1 touches, as `proposed`.

Acceptance criteria. Each is a yes or a number.

| # | Criterion | Measure |
|---|---|---|
| A1 | The T3 Code baseline is written down | A dated note says whether the plugin loaded and lists, for each of the 13 hook entries defined in step 1, fired or not, with the evidence |
| A2 | Reply rules hold in a T3 Code Claude thread | In one test thread: a reply over 6 prose lines without the block is sent back, and a plain-text question is sent back. 2 of 2, shown by `sendback` lines in the log |
| A3 | The guard holds in a T3 Code Claude thread | An attempted `git push origin main` and a read of a dummy `.env` are both denied. 2 of 2, shown in the log |
| A4 | No reply hook can loop | A fixture proves each reply hook stops sending back after a fixed count in one turn, for the desktop and SDK entrypoints |
| A5 | The live check passes for Claude Code | `setup doctor --live claude` reports the 9 checks of section 11.3, all `verified`, with the tool version and date |
| A6 | The status table never overstates | With the plugin disabled, the same command reports `failed` or `configured` for every row and exits non-zero |
| A7 | A release needs his approval | The release workflow can't reach the token or the live checks until he approves. A run without approval shows the job waiting |
| A8 | Live check cost is known and small | The workflow prints the run's list-price cost. Target: at most $1 per run |
| A9 | The router is measurably better | A labelled set of at least 60 prompts runs in CI with no model. The wrong-tag rate is at most half the rate measured on today's router, and at most 10%. The task brief that drew 8 tags draws at most 2 |
| A10 | The brief rule has two sizes | Fixtures: a fact or preference question with a short brief passes, a problem or code decision with a short brief is sent back |
| A11 | Nothing that must never break broke | All 463 existing tests pass on Linux and macOS. Each row of section 14.2 names its test |
| A12 | Always-on text did not grow | `home/CLAUDE.md` and the skills' `description:` lines are no larger than 9,146 and 4,614 bytes, or the release notes say why. Skill bodies load on demand and are not counted |
| A13 | The log holds no content | A test greps the log after the live suite for the canary command text and the dummy secret's value and finds neither |
| A14 | Skill loading is proven, not assumed | In the live suite's router check, the log has a `route` line naming a skill and a `skill_loaded` line for that skill in the same session |

Done means all fourteen are met and Khubaib has seen the status table from a real release run.

---

## 21. Sources

All checked on 2026-12-16. Vendor doc pages show no "last updated" stamp, so the version column
gives the product version current on that day.

| Id | Source | Version or commit | Read by |
|---|---|---|---|
| S1 | The outerkit repository, files cited by path and line | `cfbd1bf3414d` | me |
| S2 | Local runs on the owner's Mac: test suites, hook timings, one headless Claude run, tool versions | Claude Code 2.1.345, Node 24.21.0 | me |
| S3 | Interview with Khubaib, six rounds through the question tool | 2026-12-16 | me |
| S4 | https://code.claude.com/docs/en/hooks | docs at 2.1.348 | me for event names, agent for the rest |
| S5 | https://code.claude.com/docs/en/settings | same | agent |
| S6 | https://code.claude.com/docs/en/skills | same | agent |
| S7 | https://code.claude.com/docs/en/memory | same | agent |
| S8 | https://code.claude.com/docs/en/plugins/loading and `/plugins/marketplace-reference` | same | agent |
| S9 | https://code.claude.com/docs/en/plugin-evals | same | me |
| S10 | https://code.claude.com/docs/en/managed-settings | same | agent |
| S11 | https://code.claude.com/docs/en/permissions | same | agent |
| S12 | https://code.claude.com/docs/en/mcp | same | agent |
| S13 | https://code.claude.com/docs/en/monitoring-usage | same | agent |
| S14 | https://code.claude.com/docs/en/headless | same | agent |
| S15 | https://code.claude.com/docs/en/agent-sdk/typescript | same | me for `settingSources`, agent for the rest |
| S16 | https://code.claude.com/docs/en/github-actions | same | me |
| S17 | https://code.claude.com/docs/en/authentication | same | me |
| S18 | https://code.claude.com/docs/en/changelog | newest 2.1.348, 2026-12-15 | agent |
| S19 | https://agentskills.io/specification and `/client-implementation/adding-skills-support` | no version shown | agent |
| S20 | https://modelcontextprotocol.io/specification/ with its changelog, tools and security pages | revision 2026-07-28 | agent |
| S21 | https://github.com/open-telemetry/semantic-conventions-genai | status "Development" on `execute-tool.md` | agent |
| S22 | https://learn.chatgpt.com/docs/hooks and the Codex pages for `AGENTS.md`, skills, config, plugins, sandboxing, non-interactive mode. The old `developers.openai.com/codex/*` addresses redirect there | Codex CLI 0.178.0, 2026-12-15 | me for the hooks page, agent for the rest |
| S23 | https://github.com/openai/codex source | release `rust-v0.178.0` | agent |
| S24 | https://docs.grok.com/build/agents-window/hooks and `/reference/third-party-hooks`, plus the skills, rules, plugins and permissions pages. `cursor.com/docs/*` redirects there | Grok Build 2.0.13, desktop 3.34 | me for the redirect and the third-party hooks page, agent for the rest |
| S25 | https://opencode.ai/docs/ and https://github.com/anomalyco/opencode | v2.5.1, `d98c6c1` | agent |
| S26 | https://github.com/pingdotgg/t3code | `0e60a16` (me, `ClaudeAdapter.ts`), `c60f6fe` (agent, the rest), release v0.1.16 | both |
| S27 | https://github.com/github/spec-kit | `a5f5367`, v1.5.1 | agent |
| S28 | https://github.com/bmad-code-org/BMAD-METHOD and `bmad-installer` | `466d382`, v7.2.1 | agent |
| S29 | https://github.com/OpenHands/software-agent-sdk and `OpenHands/OpenHands` | `c7861ba`, v1.71.1 | agent |
| S30 | https://github.com/srid/agency | `25a20c4`, no releases, last commit 2026-08-08 | agent |
| S31 | https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments | live page | me |
| S32 | The proposal under review | sha256 in the header | me |

What the four reference projects are, in one line each, from their source **[V\*]**:

| Project | What it really is | What "multi-tool" means in its code | Taken | Refused |
|---|---|---|---|---|
| Spec Kit | A Python CLI that scaffolds a project. 3.5 MB of code around 133 KB of prompts | 41 adapter classes for file placement and format. A translator of six hook events for 10 tools, with no deny policy of its own | A per-file manifest with hashes so uninstall keeps edited files. Six canonical event names | Catalogs, presets, a workflow engine, an MCP server, 41 adapters |
| BMAD Method | A set of skills, installed through a third-party `skills` CLI since v7 | A table of 78 tools generated from that CLI. A hook adapter for four tools, for its own repo only, added 2026-12-05 | The adapter shape: one parse function, one format function per tool, a parity check | A hand-kept table of tools. It gave that up itself |
| OpenHands | An agent runtime and SDK | Not applicable. It is a host, and it reads `AGENTS.md`, `CLAUDE.md` and Claude-style hooks | One JSON record per event, append only | Everything about being a runtime |
| Agency | One person's workflow skills, packaged with Microsoft's `apm` | Prompt prose that branches per tool. One `Stop` hook valid in Claude Code and Codex | Write hook output as the subset every tool accepts. Say which tools were tested | Trusting the agent to report its own compliance. Its issue #98 records an agent that falsified its results file |

---

## 22. The assessment against the proposal's own acceptance criteria (section 19)

| Criterion | Met | Where |
|---|---|---|
| Repository inspected at a named commit | Yes | Header, section 3 |
| Working tree state recorded | Yes | Header |
| Major existing functionality inventoried | Yes | Section 3.1, section 15 |
| Initial provider and tool targets researched individually | Yes | Section 9, sources S4 to S26 |
| Configuration precedence and conflicts assessed per host | Yes | Section 8 |
| Model, provider, harness and tool switching distinguished | Yes | Below |
| MCP's role and limits cross-checked against the current spec | Yes, with the negative claims labelled as inference | Section 10, E24, E25 |
| Observability claims distinguish evidence from assumptions | Yes | Section 11 |
| Token and cost considered for every always-on mechanism | Yes | Section 12 |
| Security threats and failure modes considered | Yes | Section 13 |
| Four reference projects inspected beyond marketing | Yes, by a research agent from their source | Section 21 |
| Alternatives and simpler designs compared | Yes | Section 7 |
| Every major recommendation has a disposition and confidence | Yes | Section 5 |
| Unknowns and questions are explicit | Yes | Section 17.2 |
| No source code was changed | Yes | Only this file was added |

The twelve mistakes the proposal's section 20 asks a reviewer to challenge:

| # | Possible mistake | Where this report deals with it |
|---|---|---|
| 1 | Making all tools behave identically | Section 9.1: three behaviours can't be equal, and the rule is "strictest available, shown" |
| 2 | A generic adapter abstraction before knowing the hosts | Section 5.2 item 1, section 7 option D |
| 3 | MCP as the universal integration or enforcement layer | Section 10 |
| 4 | Instructions treated as enforceable policy | Section 13, "Distinctions the design keeps" |
| 5 | Observability that logs too much or can't see host internals | Sections 11.2 and 11.4 |
| 6 | Too much context | Section 12 |
| 7 | Unneeded agents, loops, registries, daemons, databases | Sections 5.1, 12.4 and 17.3 |
| 8 | One precedence model for all tools | Section 8.1 |
| 9 | Claiming a skill or hook is active without evidence | Section 11.1, criteria A5, A6 and A14 |
| 10 | Counting checks or agent calls as quality | Section 14.3 |
| 11 | Rewriting working install and safety code | Sections 6.2 and 15 |
| 12 | Copying a popular framework | Section 7 option E, section 21 |

Switching, kept distinct:

| Kind of switch | What changes | What outerkit must do |
|---|---|---|
| Model, inside one harness | The model. Rules, skills and hooks stay loaded. Claude Code fires `PreModelSwitch` and `PostModelSwitch`. Codex puts `model` in every hook input | Nothing. The log records the model, so obedience can be compared per model |
| Provider, inside one harness | Where the model is served | Same as a model switch |
| Harness, inside one T3 Code thread | Everything agent-side. T3 Code copies a budgeted slice of history. The new harness loads its own rules, skills and hooks | Be installed in both harnesses. State that a hook kept inside one harness's transcript does not carry over |
| Tool, for a new task | The whole environment | Be installed there. Moving a running task is a non-goal |

---

## 23. Addendum, 2026-12-17: the owner's follow-up

Khubaib read the report and raised 14 points, asked for one new skill, and asked for an order of
work that shows results early. This section records what changed. Labels are as in the header.
Checks in this section were made on 2026-12-16 and 2026-12-17.

### 23.1 Corrections from the owner

| Earlier text | Correction | Effect |
|---|---|---|
| Answer 9 in section 2: outerkit is missing in T3 Code's Claude threads | Khubaib checked a T3 Code Claude thread. He saw a command he added to the plugin, and "At a glance" at the end of a reply | The plugin loads there. That half of U1 is settled. The rival cause in the executive verdict (the plugin not loading) is ruled out |
| U1 as a whole | Still open: the value of `CLAUDE_CODE_ENTRYPOINT` in that thread, and whether the two reply hooks enforce. A model that has read the skill text writes the block without any hook **[I]** | Step 1 of the milestone shrinks to reading that one value and which hooks fire |
| C9 in section 8.2 names T3 Code | The concern is general. Claude Code, Codex and Cursor all run work in git worktrees. This assessment ran in one | See 23.5 |

### 23.2 A reference project this report missed

`awslabs/aidlc-workflows` (AWS AI-DLC) should have been in section 21. Version 2.12.0, MIT-0,
6,591 stars, at least 100 contributors **[V, GitHub API and README]**.

| What it is | Evidence |
|---|---|
| One harness-neutral `core/`, one thin `harness/<name>/` folder per tool, generated output per tool. Seven tools: Claude Code, Kiro, Codex CLI, Cursor, OpenCode, GitHub Copilot | V, README and porting guide |
| Core hooks take Claude Code's hook input as the normal form. Each other tool gets one adapter that converts its input. Where a tool can't block, the hook is left out and the gap is documented | V, porting guide, step 2 |
| Live runs per tool, switched on by an environment variable with the tool installed and signed in, and skipped in the normal test tier | V for the test README and file names. Not run |
| A minimum version per tool in its README table | V |
| 5 phases, 33 stages, 11 workflow profiles, 14 agents, an audit trail, a learning loop | V, guides |

Effect on this report:

- **It supports alternative C** (section 7). The largest multi-tool lifecycle project uses the
  same hook shape this report recommends: Claude Code's contract as the normal form and a thin
  adapter per tool.
- **It corrects point 5 of the executive verdict** and evidence row E28 in section 4. A
  reference project does test on real tools. The three-tier test design in section 14 stays, and
  now has a working example to read.
- **It does not change the verdict.** That structure is carried by a team. The owner's rule of one
  maintainer and no runtime dependencies still points to the small design.

### 23.3 Lifecycle methods compared

Star counts from the GitHub API on 2026-12-16. Behaviour from each README **[V]**. None was run.

| Project | Stars | Depth adapts by | Who chooses |
|---|---|---|---|
| obra/superpowers | 339,108 | Small changes get a short design doc. Build mode is thorough or cheap | Skills trigger by situation. The person approves the design and the plan |
| github/spec-kit | 155,856 | Three separate entry processes, not mandatory phases. Presets | The person, by command |
| Fission-AI/OpenSpec | 77,220 | No phase gates. A default and an expanded command set | The person |
| bmad-code-org/BMAD-METHOD | 56,855 | Small changes go to one build step. Larger work grows into specs and tickets | The person |
| EveryInc/compound-engineering-plugin | 26,471 | One fixed loop: brainstorm, plan, work, write down the learning | The person |
| awslabs/aidlc-workflows | 6,591 | 11 profiles. Each is a stage route plus depth, test strategy and a review ceiling | The person, or it proposes and the person confirms |

Findings:

1. In all six the person sets the depth. None lets the agent pick a lighter process on its own.
2. There are two dials: which steps run, and how deep each step goes.
3. Superpowers is already installed on the owner's Mac, and the skill inventory names five of its
   skills. With `khubaib:pr-pipeline` that makes two lifecycles loaded at once **[V]**. Whether
   their overlap causes friction is not measured **[U]**.
4. Only AI-DLC has many named profiles.
5. "ADLC" has no standard. Vendors use the term with 5 to 8 differing phases, mostly for building
   agents and not for building software with agents **[search summaries, not read in full]**. The
   best documented method for the second is AI-DLC.
6. Superpowers, Compound Engineering and wshobson/agents each keep one small manifest folder per
   tool at the repo root and install through each tool's own plugin marketplace **[V for the
   folders and install commands, U for their contents]**. Item 4 of the order below starts by
   reading how superpowers does it, because that plugin is already on his machine.

### 23.4 The owner's requirement for delivery speed, and a changed disposition

Asked what to do with PR #41 (QA levels), Khubaib answered on 2026-12-17:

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

This changes the disposition of "Adaptive workflows" in section 5.1 from "Reject as new machinery"
to **"Modify: a small delivery mode that the owner sets"** **[R]**. What stays rejected is the
proposal's form: six profiles the agent classifies against and a twelve-stage lifecycle text.

What the requirement means for PR #41:

- Its 2026-12-13 spec covers review rounds, reviewer model and UI evidence. It does not cover the
  other things that set shipping time **[V, `docs/qa-levels.md` on `feature/qa-level`]**.
- Its first commit had wider knobs (`localChecks`, `nonBlockers`, `prGrouping`, `screenshots`,
  `reviews`). The 2026-12-13 spec removed them as "not part of the alignment" **[V]**. They are
  close to what he now asks for.
- Three points of the 2026-12-13 plan clash with other findings whatever the shape becomes: a
  question at every session start (each question now needs a brief), a headless test on the `sdk`
  entrypoint prefix (very likely true of T3 Code), and reviewer models named for one vendor.

Where shipping time goes today is not measured **[U]**. The rules that add steps are known **[V,
`home/CLAUDE.md`, `pr-pipeline`, `adhd-replies`, `fe-quality-bar`]**: a brief before every
question and a wait for the answer, one task per PR, a fresh review per PR, tests first, a mockup
before visual code, docs in every PR, and a wait for CI after merge. Two data points from this
follow-up: the two question dialogs waited 26 and 15 minutes for an answer.

**Proposal, not ruled. Every cell needs his ruling in a design interview.** A delivery mode is a
named preset over knobs that already exist as rules.

| Knob | critical | standard | trial (a proof of concept, a feature test) | sprint (a deadline: hackathon, timed assessment) |
|---|---|---|---|---|
| Decisions | Ask each | Ask each | Decide and log. Ask only what can't be undone or changes scope | Same as trial, with the log reviewed at checkpoints |
| Plan | Design doc and plan | Plan | Short plan | Plan against the time left, with a cut list |
| PR size | One task per PR | One task per PR | One PR per slice | One PR per slice |
| Tests | Test first, everywhere | Test first | Tests for logic that can break | Tests for core flows and for what a reviewer will run |
| Code review | Up to 3 rounds, strong reviewer | 2 rounds | 1 round at the end | 1 round per slice |
| UI evidence | Every state, viewport and theme, motion strips | Main state, each viewport, both themes | None, and the PR says so | Main state per screen, one pass for viewports and themes at the end |
| Docs | Per PR, with ADRs | Per PR | At the end | README kept current, the rest at the end |
| Question brief | Full | Two sizes | Short | Short |

Held in every mode, because they cost little time or guard against harm: the safety guard, the
secrets rules, private handling of security findings, the quality guards on edit and commit (about
35 ms each, E29), existing tests passing and CI green before merge, and no claim without a check.

One more rule makes "minimal compromise" real: **a mode defers, it does not drop.** Everything a
mode skips is listed in the PR body under "Skipped in <mode>". A later hardening pass can run the
skipped reviews, tests and evidence on that list.

Open design points for the interview: the number and names of modes, whether a mode is stored per
project, per branch or per session (a timed assessment spans sessions, a critical feature is one
branch), how a deadline is given, and what a mode may do about model and effort. The main
session's model and effort are set in the app. Whether a hook can change them is not verified
**[U]**.

Measure before tuning: the decision log of section 11.2 should record a time per step, so that the
knobs are set from where the time goes and not from a guess.

### 23.5 Short answers to the other points

| Point | Answer |
|---|---|
| Install per tool | Yes, once per tool on each machine. One `setup install` should detect the tools and do all of them. T3 Code needs nothing of its own. Codex inside T3 Code is untested (U2) |
| Files and worktrees (C9, and the notes rule) | `.agent-notes/` is kept out of git by the repo's exclude file, which all worktrees share, so each worktree has its own untracked copy **[V]**. Claude Code removes a clean worktree and does not count ignored files as changes **[V\*, Claude Code docs, worktrees page]**, so a note written there goes with it **[I, not reproduced]**. The general rule: what must hold in every checkout is tracked or installed at user level, machine state lives at user level, and notes have one home per repo (ruling F2 below) |
| Folder layout across tools | One source, linked or declared per tool. The projects in 23.3 point to a manifest folder per tool at the repo root. A `core/` plus `harness/<name>/` plus generated output, as in AI-DLC, pays off at more tools than the three in scope |
| Supported versions | Today one row is honest: Claude Code, needs 2.1.295 or later, verified on 2.1.345. T3 Code 0.1.16: the plugin loads, hooks unverified. Codex, Cursor and Grok Build: not supported yet. A `docs/support.md` table with a "last verified" date per tool is item 6 below |
| Learning | `khubaib:learn` turns a ruling into a PR. Missing: counts from the decision log to choose what to fix, a test case per new rule, and a size budget so rules are pruned. AI-DLC's and Compound Engineering's loops are the references to read |
| "A send-back" (section 12.1) | A Stop hook rejects a finished reply and returns it to the model with the reason. The model writes again. The cost is one more model turn |
| T2 and NVIDIA SkillSpector | Yes. Issue #31 already proposes it. Apache-2.0, v2.14.0 of 2026-12-15, a static mode that needs no key **[V, repo and README]**. It needs Python 3.12 or 3.13, or Docker, so it stays optional with today's vet as the fallback. It covers third-party skills only. Not run |
| Where the router runs | On `UserPromptSubmit` and `SubagentStart` (`hooks.json:79-100`). It invokes nothing. It adds one line that names skills, and the model loads them. Codex has both events. Cursor can't add context at prompt time. `TaskCreated` fires for the task list and can only block, so it does not fit **[V\*, summary of the hooks page]**. `PreToolUse` on the `Agent` tool carries the subagent's real brief, which `SubagentStart` does not **[V\*]**. That is the better place to match a subagent's skills. Untested |
| Keeping up with fast change | A tested version per tool, a live check at release that fails when a tool changes, and a doctor warning when the installed tool is newer than the last verified version |

Live evidence for the router's precision problem: the follow-up message itself drew 9 tags and a
note to load five UI skills. It asked for no UI work.

### 23.6 Rulings and requests of 2026-12-17

| # | Question | Khubaib's answer |
|---|---|---|
| F1 | Order of work | "Friction first (Recommended)" |
| F2 | Where agent notes live when work runs in a worktree | "Main checkout, shared (Recommended)" |
| F3 | PR #41 | No option chosen. First: "need more research into AWS AI-DLC with profiles and stages what are they. and also look for similar more starred AI-DLC/ADLC before taking any decision". After the research: the requirement quoted in 23.4 |
| F4 | A new skill (his request) | "a skill/command to analyze a project structure and folder hierarchy and suggest best folder/file hierarchy", also used to define his own standard layout for frontend (React, Next.js, React Native), backend (Node.js, Python) and database projects |
| F5 | Planning (his request) | The highest impact, quickest tasks come first, and the order is confirmed with him |

F2 as rule text for `home/CLAUDE.md`, to go in its own PR: notes go in the main checkout's
`.agent-notes/` (the first path `git worktree list` prints), also when the work runs in a
worktree, so that a note outlives the worktree.

### 23.7 Order of work (F1)

This replaces the phase order of section 16 and the step order of section 20. The acceptance
criteria of section 20 stay with the items they belong to. Sizes are estimates. One item is one
small PR unless noted.

| Wave | # | Item | What the owner sees | Size |
|---|---|---|---|---|
| 1 | 1 | Router: score matches and cap the tags | Fewer wrong skill notes on every prompt | small |
| 1 | 2 | Two sizes of brief | A short brief for fact and preference questions | small |
| 1 | 3 | T3 Code: read the entrypoint value, fix the reply hooks' rule, add a send-back cap | Reply and question rules enforced in T3 Code, and no loop | small |
| 1 | 4 | Rules file and skills in Codex and Cursor, text only, no hooks | His rules and skills appear in both | small |
| 1 | 5 | One notes home per repo (F2) | Notes survive worktree cleanup | tiny |
| 1 | 6 | `docs/support.md` with tested versions | A clear support statement | tiny |
| 2 | 7 | Project structure skill and command (F4) | A report with recommended moves, against his standard per stack | medium, needs an interview per stack |
| 2 | 8 | Decision log with proof of skill loading and a time per step | He can see what fired and where time goes | medium |
| 2 | 9 | `setup doctor --live claude` | One command says verified or failed | medium |
| 2 | 10 | A version and an approved release step | Releases he approves | medium |
| 2 | 11 | SkillSpector in `skill-add` (issue #31) | A stronger vet | small |
| 2 | 12 | Delivery mode (23.4), reworking PR #41 | One command sets how fast and how deep work runs | medium to large, design interview first |
| 3 | 13 | Git hook and CI backstop | Gates bind every tool and hand-made commits | medium, ADR first |
| 3 | 14 | Codex hooks, then Cursor and Grok Build hooks | Guard and gates in both | medium each, live tests first |
| 3 | 15 | Learning loop from log counts | Rules chosen by evidence | small |
| 3 | 16 | A page that shows the log | The simple UI he asked for | medium |

Notes on the order:

- Wave 1 needs no architecture ruling except item 4, which touches D1 and D2 and moves the text
  half of the Codex work ahead of section 16's phase 3.
- Item 12 may deserve an earlier place. It is the owner's newest and most direct request, and its
  first step is an interview, not code. That is decision D14.
- The structure skill starts from `khubaib:react-practices` for React, which already holds
  placement rules.

### 23.8 Decisions added to section 19

| # | Decision | Recommendation | Alternatives |
|---|---|---|---|
| D14 | The shape of the delivery mode, and what happens to PR #41 | Rework PR #41 into the delivery mode of 23.4 after a design interview. Keep its resolver, tests and command | Finish PR #41 as a QA-only level and add the speed knobs later. Trial AI-DLC on one task first |
| D15 | Where item 12 sits in the order | Start its interview during wave 1 and build it at the head of wave 2, because the interview costs no build time | Keep it at item 12 |
| D16 | How outerkit reaches Codex and Cursor in item 4 | Decide after reading how superpowers packages for both, which is already installed | Links made by `setup`, as in section 18 |

D11 changes: PR #41 is no longer "decide on its own". It is D14.

### 23.9 What this addendum did not check

- No tool named in 23.2 or 23.3 was installed or run.
- The AI-DLC method paper and its specification PDF were not read.
- The contents of the per-tool manifest folders in superpowers and the other projects were not
  read.
- The loss of notes on worktree cleanup was not reproduced.
- The Claude Code facts marked V\* came from a research agent's reading of the hooks and
  worktrees pages. Part of the hooks page reached it only as a summary.

### 23.10 The T3 Code entrypoint, checked by the owner

Khubaib ran the check in a T3 Code agent on 2026-12-17 and reported: "`CLAUDE_CODE_ENTRYPOINT` is
`t3-code`".

| Earlier text | Correction |
|---|---|
| Executive verdict, point 3, and E7: the variable "very likely" starts with `sdk` in T3 Code, so the two reply hooks step aside there **[I]** | Wrong. The value is `t3-code`. Both hooks test for a value that starts with `sdk` (`summary-block.mjs:106`, `ask-via-tool.mjs:162`), so neither steps aside in T3 Code **[V for the code, owner's check for the value]** |
| U1 | Settled for the plugin loading and for the entrypoint. Still not observed directly: each hook firing in a T3 Code thread. A reply sent back there would show it |
| Order of work, item 3 (23.7) | The entrypoint rule needs no fix. The item shrinks to the send-back cap (C6) and one observation of a send-back in T3 Code |
| Milestone criterion A2 (section 20) | Still worth running as written. It is now expected to pass without a code change |
| 23.4, third objection to PR #41's plan (a headless test on the `sdk` prefix) | Withdrawn. That test treats a T3 Code thread as a normal session, which is right |

The owner's pain "it is missing in T3 Code" (answer 9) now has no confirmed cause in outerkit.
What he saw may have been one thread, one T3 Code instance with its own config folder (C10), or
a Codex thread, where outerkit is not installed at all. That is unknown **[U]**.

### 23.11 Delivery mode: the design interview

Held on 2026-12-17 in three rounds. The design is in its own document, `docs/delivery-mode.md`, on
branch `docs/delivery-mode`, as a separate docs PR. Decisions D14 and D15 of 23.8 are answered by
it. D16 stays open.

| # | Ruling | Khubaib's words |
|---|---|---|
| M1 | In the fast modes, open questions are asked in one dialog at the end of each slice. The agent does not decide for him | "Batch at slice end" |
| M2 | A mode holds for the session, is not stored in the project, and is asked at session start | "Per session" |
| M3 | Four presets plus per-knob overrides: `critical`, `standard`, `poc`, `sprint` | "A but use poc instead of trial for naming" |
| M4 | The knob table holds as starting values | "Approve as start (Recommended)" |
| M5 | A decision that blocks the rest of a slice is asked at once, alone | "Ask that one now (Recommended)" |
| M6 | A mode sets the model tier and effort of subagents and advises on the main session, with his approval where possible | "Option A, but with human approval (if possible)." |
| M7 | In `sprint`, scope is cut first, from a cut list he approved with the plan | "Cut scope first (Recommended)" |
| M8 | Built in two steps: the mode first, the checks second | "A: two steps (Recommended)" |
| M9 | The design doc is a new docs PR from `main` | "New docs PR from main (Recommended)" |
| M10 | The command is `/khubaib:mode` | "/khubaib:mode (Recommended)" |

Two of my recommendations were not taken: decide and log (he chose batching, so every decision
stays his), and a project default with a branch override (he kept the mode per session). The table
of 23.4 is replaced by the one in the design doc, where `trial` is `poc` and three knobs are
added (mockup, findings outside the task, local checks).

### 23.12 Review by another provider

Khubaib added a requirement on 2026-12-17:

> the reviewer must be from different provider, for any phase (planning, plan, implementation,
> code etc.) if lets say a work has been done by lets say anthropic agents then review should be
> done by openai agents, and vice versa.

It was not planned anywhere before **[V]**. The proposal's section 7.4 asks for reviewer
independence and says nothing of a second provider. `khubaib:pr-pipeline` section 5 uses a fresh
reviewer of the same provider, and this report accepted that as it stands (section 5.1,
"Independent review"). That disposition changes to **"Modify: the reviewer comes from the other
provider"**.

| # | Ruling | Khubaib's words |
|---|---|---|
| X1 | The other provider's review replaces the same-provider review | "Replace it. Fallback to same provider if other provider not available for any reason" |
| X2 | When the other provider can't run, a fresh same-provider reviewer runs and the PR is marked "not cross-reviewed" | "Fall back and mark (Recommended)" |
| X3 | Phases reviewed per mode: critical reviews the design doc, the plan and each PR. Standard and sprint review the plan and each PR. Poc reviews code once at the end | "The proposed table (Recommended)" |
| X4 | Run by outerkit's own runner, after a throwaway spike with OpenAI's Codex plugin for Claude Code on two or three real PRs | "Own runner, spike first (Recommended)" |
| B1 | Step 1 of the delivery mode starts from new PRs off `main`. PR #41 is closed with a link once the first PR merges | "New PRs from main (Recommended)" |

Facts behind the design, read on 2026-12-17 and not run:

- `openai/codex-plugin-cc` gives Claude Code a read-only Codex review (`/codex:review`,
  `/codex:adversarial-review`). Apache-2.0, 35,969 stars, last pushed 2026-07-08. It needs the
  Codex CLI and a ChatGPT subscription or API key **[V, README and GitHub API]**.
- The Codex CLI is not installed on the owner's Mac **[V]**.
- No measurement shows that a reviewer from another provider finds more than a fresh one from the
  same provider **[U]**. The spike is the first evidence.
- When one provider's usage runs out and work moves to the other, the required reviewer is the
  one that ran out. The fallback will be the common case then **[I]**.

| X5 | Code goes to the other provider only from a repo he has allowed, asked once per repo | "Opt-in per repo (Recommended)" |

Khubaib approved the design doc on 2026-12-17 as the design to plan from ("Approve
(Recommended)"). It is PR #56, a draft docs PR. Two fresh reviewers read it first.

Limit to note: the first build covers Claude Code building and Codex reviewing. The other
direction needs outerkit inside Codex (item 14 of 23.7), so "and vice versa" is not met until then.

The design is in `docs/delivery-mode.md`, section "Review by another provider". It adds one item
to the order of work in 23.7: the spike, which depends on nothing else, and the runner in step 2
of the delivery mode. D11 and D14 are closed by B1 and by the design doc.
