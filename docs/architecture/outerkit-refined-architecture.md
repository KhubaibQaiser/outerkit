# Outerkit: refined architecture

Status: proposed on 2026-12-17. Not approved. It refines the design Khubaib ruled on (D1, "Small
design but with a path for new providers integration easily") with the corrections of the
[verification report](architecture-verification-report.md). Open decisions are in
[owner decisions](owner-decisions.md). Nothing here is built.

Finding numbers (V1 and so on) point to the report.

## 1. Product requirements and constraints

From the brief and from his recorded rulings. None is new.

| # | Requirement | Source |
|---|---|---|
| R1 | One consistent engineering workflow wherever he works. Not a new coding agent or IDE | Brief 2.1 |
| R2 | A task stays in the tool it started in. No moving a running task between tools | Brief 2.2, assessment 17.3 |
| R3 | The workflow holds, or is set up again, when the model or agent changes inside a session | Brief 2.3 |
| R4 | Enforce as strongly as the tool allows. Where it can't, say so and offer the weaker form | Brief 2.4, his answer 10 ("Strictest available, shown") |
| R5 | Proof that it works, not config files that exist | Brief 2.5, his answer 4 |
| R6 | The core depends on no single vendor's variables, paths or formats | Brief 2.6, D1 |
| R7 | Cost counts: tokens, latency, upkeep, his attention | Brief 2.7 |
| R8 | MCP is welcome and never required | Brief 2.8, D12 |
| R9 | One maintainer. Node built-ins and bash. No daemon, no database | Assessment 12.4 |
| R10 | Four things never break: the safety guard, install and uninstall, the ask and reply rules, the quality gates | His answer 19 |

## 2. Terms

| Term | Meaning here | Examples |
|---|---|---|
| Coding interface | Where he types | T3 Code, the Claude desktop app, a terminal |
| Harness | What runs the agent and fires hooks | Claude Code, Codex, Grok Build, OpenCode |
| Provider | Who serves the model | Anthropic, OpenAI |
| Model | The model in use | named only in `tiers.json` |
| Mechanism | How outerkit plugs in | hooks, skills, a rules file, a git hook, CI |

Outerkit integrates with **harnesses**. An interface such as T3 Code is supported through the
harness under it and gets a row in the support table, not an adapter. One interface can sit on
several harnesses, which is why "T3 Code works" is two separate claims: its Claude threads, and
its Codex threads.

## 3. The architecture

```mermaid
flowchart TB
  subgraph hosts["Harnesses (each fires its own hook events)"]
    CC["Claude Code<br/>also under T3 Code and the Agent SDK"]
    CX["Codex"]
    GB["Grok Build, was Cursor"]
    OC["OpenCode<br/>through a small JavaScript plugin"]
  end

  subgraph edge["Host edge: lib/host.mjs"]
    READ["read(tool, stdin)<br/>one plain event object"]
    REPLY["reply(tool, event, decision)<br/>the tool's own output, plus what was weakened"]
    CAPS["caps table<br/>what each tool can do, with its source"]
    ATT["attended(env, event)<br/>is anybody there to answer"]
  end

  subgraph core["Decision scripts (today's code, tool-neutral)"]
    GUARD["safety guard"]
    GATES["quality gates and edit checks"]
    RULES["reply and question rules"]
    ROUTER["skill router"]
    MODE["delivery mode"]
  end

  subgraph local["Local files, per machine"]
    STATE["state folder<br/>mode per session, last mode per repo"]
    LOG["events.jsonl<br/>one line per decision, no content"]
  end

  subgraph proof["Proof"]
    DOC["setup doctor<br/>files, then last seen firing, then --live"]
    SUP["docs/support.md<br/>state and strength per tool"]
  end

  BACK["Backstop outside any agent (later)<br/>git hook and CI run the same gates"]

  CC --> READ
  CX -.-> READ
  GB -.-> READ
  OC -.-> READ
  READ --> core
  ATT --> RULES
  ATT --> MODE
  core --> REPLY
  CAPS --> REPLY
  REPLY --> hosts
  core --> LOG
  MODE <--> STATE
  LOG --> DOC
  CAPS --> SUP
  DOC --> SUP
  GATES --> BACK
```

Rules text (`home/CLAUDE.md`) and skill folders are not in the diagram. They are files a harness
reads on its own. Outerkit links them where each harness looks and never copies them.

## 4. Components

For each: what it owns, what it must not own, the smallest useful version, what waits, the simpler
alternative, and why it earns its place.

### 4.1 Core workflow and policy

| | |
|---|---|
| Owns | The working agreement (`home/CLAUDE.md`), the skills, and the delivery mode's knob table in code |
| Problem | One place to change a rule |
| Must not own | A workflow language or a schema. Stage and profile definitions are not owned today. His product direction of 2026-12-17 (O15, `product-direction.md`) asks for a project profile and a staged flow, so this line is reopened in that milestone's design interview |
| Smallest version | Today's files, plus the knob table in `lib/mode.mjs` as the only copy. Skills name knobs and never repeat values |
| Waits | Checking that a mode was followed (delivery mode step 2) |
| Simpler alternative | Text only, no knob table in code. Rejected by his ruling 8: a summarised session loses it and subagents never hear it |
| Worth it because | A test can prove no skill holds a second copy |

Instruction is not enforcement. A rule that exists only as text is shown as `advisory` in the
support table, in every tool.

### 4.2 Host edge and capability reporting

The contract from the assessment was `parse(tool, stdin)`, `format(tool, decision)` and
`appendLog(entry)`. Verdict: the right size, with three changes.

| Change | Why |
|---|---|
| `reply` returns what it weakened, not only the output | In Codex "ask" becomes "deny" (V11). Without this the weakening is silent, against R4 |
| A small `caps` table sits beside it, as data | `reply` reads it to weaken, and `docs/support.md` and `setup doctor` read it to report. One source, so the docs can't claim what the code doesn't do |
| `attended(tool, env, event)` joins it | "Nobody to ask" is a fact about the host and is decided in two scripts today from an undocumented variable (V3) |

Attended detection, as Khubaib decided it (O3, 2026-12-17):

| Step | Rule |
|---|---|
| 1. Outerkit's signal | One environment variable, named in `lib/host.mjs` and nowhere else. When it is set, it decides, in every tool. Source: `outerkit_signal` |
| 2. The host's own hint | Only in the `claude` entry: an entrypoint that starts with `sdk` reads as unattended. Source: `sdk_prefix_fallback`. Other tools have no such hint and skip this step |
| 3. Neither | `unknown`. Never reported as attended. Hooks then act as attended (O3a, 2026-12-17), and the log and `setup doctor` show the source as `unknown` |

Who sets the signal: only outerkit's own launchers, and only to "unattended": `doctor --live`,
the release workflow, the router's second Claude, the review runner. A child process inherits it,
which is right for an unattended parent. Outerkit never sets an "attended" value: a headless
child would inherit it and be wrong. This is this review's reading of O3 and is his to correct.

| Case | State | Source |
|---|---|---|
| Started by an outerkit launcher, and anything it starts | unattended | `outerkit_signal` |
| Headless Claude from a clean shell or CI | unattended | `sdk_prefix_fallback` |
| Desktop app, terminal, T3 Code thread | unknown | `unknown` |
| A headless child that an agent starts itself inside such a session | unknown, because it inherits the parent's entrypoint (live-tested) | `unknown` |
| Codex, Grok Build, OpenCode, without the signal | unknown | `unknown` |
| A resumed session | Decided again from the environment of the process that resumes it. The state is never stored |  |

No more state is needed: no stored flag, no per-session record, no detection framework. The
value and its source go into each log line whose decision used them, and `setup doctor` prints
the source it sees.

`appendLog` is not part of the host edge. It is the log's one function (4.9).

Corrected on 2026-12-17 after a fresh review of the plan: the first form of this contract
returned only stdout and an exit code and carried one text, so it could not write what the
scripts write today (stderr with exit 2 after an edit, a model text plus a separate user notice
on a reply, a notice alone, three fault behaviours). It also had no transcript path, which
`ask-via-tool.mjs` uses. The plan's task H1 fixes the final kinds from a table of every output
the six hook scripts write today.

```
read(tool, stdinText)      -> { tool, event, sessionId, cwd, promptId?, agentId?, model?,
                                toolName?, toolInput?, prompt?, lastMessage?, stopActive?,
                                transcriptPath?, raw }
reply(tool, event, decision) -> { stdout, stderr, exitCode, weakened? }
        decision: { kind: 'allow' | 'context' | 'deny' | 'ask' | 'feedback' | 'sendback'
                          | 'stand' | 'fault', text?, notice?, rule? }
caps[tool]                 -> { ask, rejectEdit, promptContext, sendBack, sendBackCap, source }
attended(tool, env, event) -> { state: 'attended' | 'unattended' | 'unknown',
                                source: 'outerkit_signal' | 'sdk_prefix_fallback' | 'unknown' }
```

| | |
|---|---|
| Owns | Turning one tool's hook input into a plain object, and a decision into that tool's answer |
| Must not own | Any rule. Any state. Any install step. A registry or plugin loader |
| Smallest version | One tool, `claude`. The six hook scripts, `react-practices.mjs` included, keep their logic and stop naming Claude Code's field names themselves. He ruled this full refactor now (2026-12-17), over a smaller edge with the log first. Each hook command names its tool with `--tool`, as the safety guard does |
| Waits | The `codex`, `grok` and `opencode` entries, each with fixtures recorded from the real tool. OpenCode has no command hooks, so its entry is fed by a small JavaScript plugin that turns OpenCode's event into the same plain object and runs the same Node scripts. No rule moves into that plugin |
| Simpler alternative | No host file until the second tool. Rejected: Batch 1 adds three hooks. Writing them on the edge costs nothing extra now and saves a retrofit (V2) |
| Worth it because | Adding a tool becomes one entry and its fixtures, which is D1 in his words |

A capability declaration richer than this table (negotiation, versions per feature, a schema) is
not justified by three tools.

### 4.3 Provider and model identity, and routing of roles

| | |
|---|---|
| Owns | Tier names `default` and `strong`, and one file that maps them to model names per provider |
| Must not own | Choosing the main session's model. Any call to a provider's API |
| Smallest version | `tiers.json` with the one provider that is read today (V26) |
| Waits | A second provider's entry, added with the code that first uses it |
| Simpler alternative | Model names in the skill text. Rejected: the names change, and the text is always on |
| Worth it because | It is one small file and it keeps vendor names out of everything else |

The model in use is known at `Stop` and at tool calls, not at prompt time (report L4). Outerkit
records it in the log and never acts on it.

### 4.4 Skill packaging and projections

| | |
|---|---|
| Owns | One set of skill folders and one rules file, linked into each harness's own location |
| Must not own | Generated copies. A per-tool rewrite of a skill |
| Smallest version | Today's Claude Code plugin |
| Waits | Links for Codex (`.agents/skills`, `AGENTS.md`), after gate G3 |
| Simpler alternative | None simpler than a link |
| Worth it because | A link cannot drift. `setup doctor` can check that it resolves |

What the Agent Skills spec gives: a file format. What it does not: where a skill lives, which copy
wins, or when one loads. Claude Code does not read `.agents/skills`, and Codex leaves descriptions
out of its first list. So "the skill is installed" and "the skill loaded" are separate rows in the
support table.

### 4.5 Hooks, commands and enforcement

| | |
|---|---|
| Owns | The wiring: which script runs on which event, per harness |
| Must not own | Rules (they are in the scripts) |
| Smallest version | Today's `hooks.json`, with the new hooks added |
| Waits | A hooks file per added harness, with a parity test that all name the same scripts |
| Simpler alternative | Rely on Grok Build's import of Claude settings hooks. Worth testing first when that tool is added. It does not cover plugin hooks as far as its docs say |
| Worth it because | It already exists |

Claude Code runs matching hooks in parallel and promises no order. No hook may depend on another
having run first.

### 4.6 MCP and outside tools

| | |
|---|---|
| Owns | Nothing now |
| Must not own | A server. A catalog of other servers |
| Smallest version | A line in the working agreement: add an MCP server only through a reviewed change |
| Waits | A server of outerkit's own, if a later UI must show live state inside a session |
| Why not now | A server cannot see or block a host's other tool calls, so it can be neither the guard nor the proof. An agent recording its own compliance through a tool is self-report |

The four meanings stay separate: outerkit exposing a server (no), outerkit configuring servers
(no), a host's own MCP settings (the host's), and a skill that describes a tool (text only, it
connects nothing).

### 4.7 State, identity and lifecycle

| | |
|---|---|
| Owns | The mode per session, the last mode per repo, and nothing else for now |
| Must not own | A database. Locks. Anything inside a project folder |
| Smallest version | JSON files under one folder (`$OUTERKIT_STATE_DIR`, else the XDG state folder), written through a temp file and a rename, folder mode `0700` |
| Waits | Consent per repo for the cross-provider review |
| Simpler alternative | No store, text only. Rejected by his ruling 8 |
| Worth it because | Three functions, and every tool's hooks can find the same files |

Identity: the harness's own ids are enough. `sessionId` keys the mode. `promptId` and `agentId`
correlate log lines. The repo is keyed by its shared git folder, so worktrees agree. Outerkit
adds no task id or install id of its own: nothing needs one yet.

Rules the store follows (V7, V18, V19):

- Every file has `v: 1`. An unknown version, knob or value reads as "not set" and the mode line
  says why and asks again. It does not stop the session. An unparseable file is treated the same
  way and kept aside under a new name (O6).
- The send-back cap keeps one small marker per check per session, holding the turn's prompt id
  (O4, as he clarified it on 2026-12-17).
- `setup uninstall` removes the folder only when it holds outerkit's marker file, and never `/`
  or the home folder.
- Setting a mode prunes session files older than 30 days.
- `setup uninstall` removes the folder, from the PR that creates it.
- One home: the router's cache moves here when the router is next changed.

### 4.8 Enforcement and graceful degradation

Five behaviours, taken from his ruling "strictest available, shown":

| Behaviour | When | Shown as |
|---|---|---|
| Block | The tool can block and the rule is a hard one | `blocks` |
| Ask first | The tool can ask | `blocks` (with a prompt) |
| Feedback | The tool can only tell the agent afterwards | `feedback` |
| Advisory | Only rule text reaches the agent | `advisory` |
| Unavailable | The tool has no way at all. The backstop is named | `none` |

A policy violation and a fault inside a guard are different events and are logged as different
decisions (`deny` and `error`).

| Guard | On a violation | On its own fault today | Proposed |
|---|---|---|---|
| Safety guard | Deny, or ask | Ask | Keep. In a tool with no "ask", a fault becomes deny |
| Commit gates | Block the commit | Block the commit | Keep for agents. Owner decision O8 for the later git hook that binds his own commits |
| Edit checks | Reject the edit | Warn, let it through | Keep |
| Reply and question rules | Send the reply back | Warn, let it stand | Keep, with the cap of O4 |
| Router, mode line | Never block | Warn, let the prompt through | Keep |

A fast delivery mode never changes the first two rows. What it relaxes is listed in the PR body.
Until step 2 nothing checks that list, and the support table says so.

### 4.9 Observability and diagnostics

| | |
|---|---|
| Owns | One append-only file of decisions, and the commands that read it |
| Must not own | Prompt text, command text, file contents, paths outside the repo, anything from a secrets file. An export. A dashboard |
| Smallest version | `append(entry)` called by the plugin's existing hooks, and a `setup doctor` row per hook: "last seen firing" |
| Waits | `doctor --live` with canary prompts, the hook on the `Skill` tool, a time per step, the page |
| Simpler alternative | Read each tool's own event stream. Works for Claude Code only, and only headless |
| Worth it because | It answers "is it really on, here" for every tool, T3 Code included, with no model call and no tokens |

Fields: `ts`, `tool`, `event`, `hook`, `decision`, `rule`, `sessionId`, `promptId`, `agentId`,
`model` when the input has it, `attended` and `attendedSource` where the decision used them,
`launcher` (which program started the tool; Claude Code only, ruled 2026-12-17) and `toolVersion`
where a hook can learn it. `outerkitVersion` is added in M5, when the plugin gets a version.
Rotation by size, at 5 MB, one old file kept.
A failed write returns `false` and prints nothing, because on an edit check or a commit gate
stderr is what the model reads; `setup doctor` reports a log that can't be written. It never
changes a guard's answer. The file is evidence for
debugging and not an audit record: any process running as him can write to it.

States, as he ruled (D13), with two columns added (V16):

| State | Evidence required |
|---|---|
| `verified` | A live check result with date, tool and version |
| `configured` | Outerkit's files are in place. Not seen working since the tool or outerkit changed |
| `unsupported` | The tool can't do it. The fallback and the source are named |
| `failed` | A check ran and the behaviour was absent |

| Added column | Values | From |
|---|---|---|
| Strength | `blocks`, `feedback`, `advisory`, `none` | The `caps` table |
| Last seen firing | A date, or "never" | The log |

The brief's longer list maps onto these: detected and activated are steps inside `configured` and
`verified`, invoked is "last seen firing", degraded is a strength below `blocks`. A row never
reads `verified` because a file exists.

What stays unobservable: whether a model followed a skill's text, anything a tool does without a
hook event, and what an interface adds to the system prompt.

OpenTelemetry: not now. The GenAI conventions are in Development. The log keeps the host's ids so
an export stays possible.

### 4.10 Security and trust

| Boundary | Rule |
|---|---|
| Rules text and skills | Never counted as enforcement |
| Agent hooks | Guardrails. The vendors say so themselves |
| Hard gates | Outside the agent: branch protection, required CI, the managed guard, each tool's sandbox |
| Project settings | A project can switch hooks off and its value wins. Outerkit cannot override that. `setup doctor` flags it |
| Third-party skills | The trusted inventory and its vet stay. No catalog of MCP servers |
| The log and the store | No content, no secrets, folder mode `0700` |
| Headless runs | Live checks run only in a throwaway folder outerkit creates. A headless run executes a repo's hooks with no trust prompt |
| A second vendor | Code is sent only from a repo he has allowed, asked once per repo (his ruling 17) |
| Commands that pre-approve a shell call | The pattern names the one script by its full path |

Not solved, and said so: prompt injection from repo content, issues and tool output. The guard
blocks a fixed list of actions and the backstop catches what reaches a commit.

### 4.11 Testing and compatibility

| Tier | What | Runs |
|---|---|---|
| Fixtures | The scripts, fed hook inputs recorded from each real tool. A contract test per tool: every `read` field and every `reply` shape | Every PR, Linux and macOS, no model |
| Live checks | The real tool, headless, canary prompts, assertions on the log | Before a release, with his approval |
| Plugin eval | Does a skill trigger on natural phrasing | By hand, when skills or the router change |

Compatibility: macOS fully, Linux except the managed install, Windows a stated non-goal. Node 24
built-ins. Each hook finds Node the way the safety guard already does, so a desktop app with a
short `PATH` does not silently lose every hook (V12). Counts in tests are derived, not typed
(V22).

### 4.12 User-level preferences and personal skills (proposal, evaluated, not approved)

Khubaib asked on 2026-12-17 whether outerkit should separate its baseline from a user's own
preferences and skills, a project's, a team's and third-party ones. Verdict: the need is real for
a second user and mostly met already for the first. No new subsystem is justified now.

Superseded in part on 2026-12-17 (O15): he then stated a product direction with per-project setup
and per-project skill suggestions (`product-direction.md`). "Nothing new now" still holds for the
base milestones. It no longer describes where the product is going.

What exists today:

| Layer | Already there | Evidence |
|---|---|---|
| User | Outerkit installs at user level, not per repo, so his rules and skills are present in every repo in Claude Code with no step per repo | `setup` links `home/CLAUDE.md` and enables the plugin in user settings |
| User, private | A skill in his own user skills folder is found by the router when it is listed | `inventory.mjs:249-252` |
| Project | Each tool reads a project's own rules file and skills. The design already says a stricter project rule wins | Delivery mode design, "Held in every mode" |
| Team | Managed settings, on macOS | `setup managed-install`, ADR 0001 |
| Third party | A trusted list with a vet, tags, and selective loading by the router | `skill-inventory.json` (17 of its 26 skills are not outerkit's), `skill-add` |
| Selective loading | Descriptions are always on, bodies load on demand, the router names at most five | `route.mjs:12` |

What is missing:

| Gap | Kind | Where it lands |
|---|---|---|
| The user layer reaches only Claude Code | Implementation | The plan's M2b, already planned: one source, linked into each tool |
| Grok Build keeps user rules in its app, not in a file | The tool's limit | Reported as `unsupported` in the support table |
| Baseline and personal content are one plugin, named after its owner. One personal engineering rule (`react-practices`) is also a commit gate in every repo | Architectural, and only once a second person installs it | O13 now as a table, the split itself with the product goal |
| A routed skill must be in the tracked inventory, which changes only by a PR | Implementation | O14, later |
| No record of whether a personal skill loaded | Implementation | The `Skill` tool hook of M5 |

Recommended shape, all of it conventions on what exists:

- One format: the Agent Skills folder. One personal source folder per user, outside any repo,
  linked by `setup` into each tool's user-level place. No copies, no second config system.
- Three kinds, told apart by how they load and not by a new metadata scheme. Preferences are a
  few always-on lines in the user rules file. Skills load on demand. Enforcement is code in a
  guard, and only what he marks baseline is one.
- Precedence, stated and not computed: guards and gates first, since text cannot switch code off.
  Then the project's rules, then the team's, then the user's, then third-party skills, then tool
  defaults. Tools join rule texts and resolve nothing, so below the first line this order is
  advice to the model, and the docs must say so.
- Privacy: the personal folder is outside every repo, so nothing is committed by accident.
  Carrying it between machines is the user's own repo or sync.

What can be shown, per layer: the link resolves (configured), the tool lists the skill (a live
check), the skill was loaded (the `Skill` hook in the log). That a model followed a preference
cannot be shown, except where a guard checks the same thing.

Not recommended: a registry, import and export commands, a precedence resolver, or a
personalization store. Each tool already owns enable and disable for its own skills.

## 5. Switching, per event

For Claude Code. "Live" is this review's probe, "Docs" the vendor page.

| Event | Detectable | What survives | What outerkit does | Label |
|---|---|---|---|---|
| Model changes, same agent | Yes: `PostModelSwitch`, and `model` in `Stop` and tool hook input | Rules, skills, hooks, session id | Nothing. The log records the model | Docs, Live for `model` |
| Subagent | Yes: `SubagentStart`, then `agentId` on its tool calls | The parent's session id | The mode line and the router note are added at its start | Live |
| Compaction | Yes: `PreCompact`, `PostCompact`, `SessionStart` with `source: compact` | Root rules file, skill descriptions, invoked skill bodies within limits. Context a hook added earlier is summarised | The mode line is added again on each prompt, so nothing is lost | Docs |
| Resume | Yes: `SessionStart` with `source: resume` | The session id, so the mode | A passed `sprint` deadline is shown as passed | Live |
| Worktree or parallel session | It is another session | Nothing is shared except the last mode per repo | Asked again, by his ruling 2 | Docs |
| Host restart | Not as an event | The store's files | Same as resume | Unverified |
| Harness changes inside one T3 Code thread | Not by outerkit | T3 Code copies a budgeted slice of history (16,000 tokens by default). The new harness has its own session id | The mode reads "not set" and is asked again. In a harness where outerkit is not installed, nothing runs, and the support table says so | Docs |

Honest fallback wherever no event exists: outerkit does not assume continuity. A missing store
entry always reads "not set".

For Codex, Grok Build and OpenCode every cell is unverified until a live baseline is run. Whether
any of them runs a user's hooks or plugins when T3 Code drives it is not documented. Known from their
docs: Codex puts the model in hook input, documents no cap on `Stop` continuations and says
nothing on the session id after a resume. Grok Build cannot add context at prompt time, so there
the mode would be told once at session start.

## 6. Capability and degradation, first build

| Behaviour | Claude Code | T3 Code, Claude threads | Codex | Grok Build | OpenCode |
|---|---|---|---|---|---|
| Safety guard | `blocks` | not seen firing | not installed | by hand on his Mac | not installed |
| Commit gates | `blocks` | not seen firing | not installed | not installed | not installed |
| Edit checks | `blocks` | not seen firing | would be `feedback` | would be `none` | not installed |
| Reply and question rules | `blocks` | not seen firing | not installed | not installed | not installed |
| Router note, mode line | `advisory` | not seen firing | not installed | once per session at best | not installed |
| Rules text, skills | `advisory` | loads (his check) | after G3 | after G3 | not installed |

"Not seen firing" is the honest state for T3 Code today. The minimal log turns each of those cells
into a date or a "never".

## 7. First build and later

| In the first build | Later, on evidence or a ruling |
|---|---|
| Host edge for one tool, the `caps` table, `attended` | |
| Minimal log and the "last seen firing" doctor rows | `doctor --live`, the `Skill` hook, a time per step |
| State folder with versions and pruning | Consent store for the second-vendor review |
| Delivery mode step 1 | Step 2: checks, the review runner after its spike |
| Friction fixes: two brief sizes, the cap, one notes home, the router's labelled set | The router's next form, after gate G2 |
| `docs/support.md` | Versions and the approved release |
| A live baseline of Codex, Grok Build and OpenCode under T3 Code, then rules text and skills in each, then hooks tool by tool (O1) | Git hook and CI backstop, the log page, the learning loop |

## 8. The brief's principles, each answered

| Principle | Verdict |
|---|---|
| One canonical workflow with thin projections | Accept. Files and links, no manifest |
| Core logic depends on no provider variable | Accept. Three places break it today (the report's V2, V3, V18) |
| Adapters expose capabilities and evidence | Accept in the small form: a data table. Evidence comes from the log, not the adapter |
| Unsupported capabilities are first-class results | Accept. `unsupported` is a state and `none` a strength |
| Host session identity mapped to outerkit ids | Reject for now. The host's ids are enough. No use needs an outerkit id |
| Deterministic checks before model judgments | Accept. See O5 for the router |
| Skills loaded selectively | Accept. Already true |
| MCP optional to the core | Accept |
| Structured local events are enough at first | Accept |
| Security-sensitive actions have explicit, visible outcomes | Accept. Section 4.8 |
| Useful without a daemon | Accept |

## 9. Alternatives considered

| Alternative | Verdict |
|---|---|
| The draft plan as written | Close. Seven corrections |
| A declarative manifest of workflow, policy and capability | Reject. Three tools do not need a language |
| Host edge only when the second tool arrives | Reject. Three new hooks are written first (V2) |
| Log only in Batch 2 | Reject. It is the cheapest proof there is, and T3 Code needs it now (V1) |
| OpenCode in the first build | In, by his answer to O1 on 2026-12-17. It costs a JavaScript plugin in one of two incompatible plugin APIs. Its rules text and skills are nearly free: OpenCode reads `CLAUDE.md` as a fallback and skills from `.claude/skills` and `.agents/skills` (docs, not run) |
| A model call on every prompt for the router | Not recommended. 2.7 s and about 45,000 tokens each. His call at G2 (O5) |

## 10. Open owner decisions

Listed with recommendations in [owner decisions](owner-decisions.md): O3 to O11. Answered on
2026-12-17: O1 (all four harnesses, as top priority) and O2 (foundations, then the tools, with
the friction fixes beside them).
