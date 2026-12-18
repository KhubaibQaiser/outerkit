# Outerkit: product design, version 2

**Status:** proposed, 2026-12-19. Written by the plan evaluation session from Khubaib's answers.
Only he accepts it. Nothing here is built, and by his ruling of 2026-12-19 ("Nothing until the
new design is reviewed") no build starts until this document and its roadmap are reviewed and he
confirms them.

**Conflicts to settle:** section 12. One is settled; the others are for him.

**Version 2 replaces** the design of 2026-12-18 in this file. It adds what he described on
2026-12-19: the setup topics, the workflow for each feature with its roles and model levels,
agents started through T3 Code, the plan folder with chunks, the dashboard, evals and lessons.

**Sources.** His answers, in his words, in `product-direction.md`: the design interview (rows 1
to 14), the workflow interview (rows W1 to W10), the roles table, and the coverage table (R1 to
R35). His earlier rulings in `owner-decisions.md`. Live tests on his Mac on 2026-12-18, recorded
there. A line that is the writer's own choice is marked **Call** and is his to correct.

---

## 1. What outerkit is

One set of guardrails, one set of layered rules and skills, and one enforced workflow for
building software with AI agents, run from T3 Code across the providers he has set up there.
Outerkit researches and recommends. He decides at every key step.

```
                              Khubaib
                                 |  decides at each stage
                                 v
   +---------------------------------------------------------------+
   |  T3 Code: starts a thread per role, any provider              |
   +---------------------------------------------------------------+
        ^ t3 thread start --provider --model         | hook input
        |                                            v
   +-----------+     +--------------------------------------------+
   | outerkit  |     |  outerkit inside each provider             |
   | coordinator|    |  host edge -> gates:                       |
   | (a session)|    |    safety, quality, stage gate             |
   +-----------+     +--------------------------------------------+
        |                       |                 |
        v                       v                 v
   config: modes, roles    layers: baseline,   state folder: stage
   and levels              personal, project   records, log, pages
        |                       |                 |
        +-----------+-----------+-----------------+
                    v
        dashboard (localhost) . setup doctor --live . setup eval
```

## 2. Layers

| Layer | Where it lives | Who changes it |
|---|---|---|
| Baseline | Outerkit's repo, installed by `setup` | Outerkit's maintainers, by pull request |
| Personal | `~/.config/outerkit/personal/` (or under `$XDG_CONFIG_HOME`): `skills/`, `rules/`, `guardrails/`, `guardrails.json`, `learned-bypasses.json`, `lessons.md` | He, by adding or removing files. It may be his own git repository |
| Project | `.outerkit/` at the repo root, committed: `profile.json`, `config.json`, `rules/`, `skills.json`, `guardrails.json` | A commit. A gate stops an agent from editing it without his approval |

- `setup` discovers what the personal folder holds and links it into every provider he uses.
  Removing a file and running `setup` removes it everywhere.
- His current personal parts (his marking of 2026-12-17) move to the personal folder once.

**Who wins.** "Nearest always wins": project over personal over baseline, for rules, skills and
guardrails. "No trust step, narrow ADR 0003": a repository's `.outerkit/` is honoured as soon as
the repo is opened. He chose this after being shown the consequence: a cloned repository can
switch an outerkit guardrail off.

**The held list is the exception.** "Held list stays held, rest follows nearest" (2026-12-19).
The eight rules the delivery mode design holds in every mode cannot be switched off by a project
layer or by a mode: the safety guard and the secrets rules; security findings go to him
privately; the quality guards on edit and on commit; existing tests pass and CI is green before
merge; merge needs his word; no claim without a check; review findings are shared with him; a
project's own rules win where they are stricter. A switch that names one of them in a project
layer is refused and reported. His personal layer may relax one on his own machine. Every other
guardrail and skill follows the nearest layer.

**Switches.** "Settings file, off is announced". Every guardrail and skill has a fixed id. A
layer's `guardrails.json` lists ids as `on` or `off`; the nearest layer that names an id decides
it. The line outerkit adds at the start of a session names every guardrail that is off and the
layer that turned it off. `setup show` and the dashboard show what is in force and from where.

**Call.** A switch that names an unknown id is an error naming the id and the file.

## 3. Modes, roles and model levels

Four modes: `critical`, `standard`, `poc`, `yolo`. `yolo` is the mode the delivery mode design
calls `sprint`, renamed (his words, and the writer's reading of "lets keep poc as is").

Seven roles and three levels. Each provider maps `frontier`, `mid` and `low` to its own models in
one file, and no model name is written anywhere else. This is the starting preset, as he
corrected it:

| Role | critical | standard | poc | yolo |
|---|---|---|---|---|
| Planner | frontier | frontier | mid | frontier |
| Designer (mocks) | frontier | mid | low | low |
| Task creator | mid | mid | low | mid |
| Builder (sub-agents) | frontier | mid | mid | mid |
| UI reviewer | frontier | frontier | none | mid |
| Code reviewer | frontier, other provider | mid, other provider | mid | mid, other provider |
| PR handler | low | low | low | low |
| Agents at once | 2 | 3 | 4 | 4 |

- Every cell is configurable per project, in `.outerkit/config.json` and through the dashboard.
  "Agents at once" is a setting like the rest.
- Each role also has a provider setting: a named provider, or "other than the builder's". The
  code reviewer's preset is "other than the builder's" where the table says so. So "if the
  builder ... is from Anthropic, the reviewer would be OpenAI or Gemini or any other provider"
  is a setting, not code.
- The delivery mode design's other knobs (plan size, tests, reviews per PR, UI evidence, docs,
  briefs, findings, local checks, decisions) stay, and its eight rules "held in every mode" stay,
  except where section 12 names a conflict.
- "Per mode only" (answer 7): a role's level comes from the mode, never from a single task.

## 4. Project setup

Outerkit is started per project. Setup ends in a confirmed, committed profile, and nothing else
in the flow may start before it.

```
new repo:       interview, twelve topics --------------------+
                                                             v
existing repo:  script reads declared facts  ->  he confirms each point  ->  .outerkit/profile.json
                agent reads code for the rest,    and answers clarification      (twelve headings)
                with a file and line each         questions on every gap              |
                                                                                      v
                              one list: skills and guardrails proposed for this project,
                              each on or off with a reason that cites a profile line
                                                                                      |
                                                    his yes -> skills.json, guardrails.json
```

**The twelve topics** ("Twelve topics, each required"). Each ends with his confirmed answer or
his own "not decided yet".

1. Intent and problem: what the product is for, and for whom.
2. Direction.
3. Short-term scope, and long-term scope, kept apart.
4. Repository shape: monorepo or single repo, and its packages.
5. Front end: stack, and how pages render.
6. Backend: is there one, its shape, its stack.
7. Data.
8. CI/CD.
9. Hosting and environments.
10. Auth and other security-sensitive areas.
11. Testing.
12. Conventions already in force.

**Existing repo** (answer 10). Step one has no model: a script reads manifests, lock files,
framework configs, README headings, `docs/` and ADR titles, with file positions. Step two is the
agent, for what a script cannot see: each statement carries a file and line, or reads "not found,
asking you". A graph tool is used only when he names one for the project. Then he confirms each
point, with the suggestion pre-selected, and is asked about every gap. He also named log files as
something to review; they are read in step two when the repo holds any (**Call**).

**From profile to skills, guardrails and workflow** (W9). One list, proposed with reasons,
written on his yes: the skills, the guardrails, and the workflow settings for this project (the
default mode, the roles table, agents at once), which go to `config.json`. A later change to the
profile brings the affected lines back. This is "the suggestions and installing the skills and
setting up the right workflow" of his direction: his yes records each choice, and a skill that is
not yet on the machine is installed through `/khubaib:skill-add`, which vets it first.

**Skills that apply everywhere.** His example is brainstorming: skills that are "general
engineering principles" and apply "irrespective of what kind of project". The baseline layer
marks such skills as `always`. They are in force in every project whatever its profile says, and
a project's list adds to them. A layer can still switch one off, as with any skill.

**Suggestions beyond what he has** (answer 11). A second list found by search, marked not vetted.
Choosing one starts `/khubaib:skill-add`, which vets it first. A suggestion installs nothing by
itself.

**Asking him.** The provider's question tool where it has one. Where it has none: a
self-contained HTML file per set of questions in the state folder, with a "Copy answers" button
(answer 13).

**Folder layout** (answer 14). React and Next.js keep the `react-practices` rules. Another stack
is asked once at its first project and saved to his personal layer.

## 5. The workflow for each piece of work

"Every step enforced" (answer 5). A stage record says where a piece of work is, and a hook
refuses work that belongs to a later stage. The stages below follow his description of
2026-12-19.

```
Align -> Design -> Plan -> Tasks -> Build -> QA -> Review -> PR
  |        |         |        |        |       |       |       |
  |        |         |        |        |       |       |       +- CI green, he is told,
  |        |         |        |        |       |       |          he signals, merge or fix
  |        |         |        |        |       |       +- UI reviewer, and a code reviewer
  |        |         |        |        |       |          from another provider
  |        |         |        |        |       +- count of criteria with proof
  |        |         |        |        +- builder hands chunks to sub-agents,
  |        |         |        |           each loops on its own acceptance criteria
  |        |         |        +- task creator writes independent chunks
  |        |         +- planner writes the plan; he approves
  |        +- designer makes a mock at the mode's level; he approves
  +- brainstorm and questions until the agent's understanding matches his
```

| Stage | Role | What happens | Exit, a fact a script can check |
|---|---|---|---|
| Align | Planner | Brainstorm, gather context, ask until the understanding matches his intent. Skills that apply to every project are used here | An alignment note exists in the work's plan folder and he approved it |
| Design | Designer | A mock at the level the mode sets. Skipped by the mode for work with no UI | A mock at that level exists and he approved it |
| Plan | Planner | The plan, in the fixed shape below, with diagrams | `plan.md` holds every required section and he approved it |
| Tasks | Task creator | The plan is broken into small chunks that can be delivered independently | Each chunk is a file with acceptance criteria |
| Build | Builder and sub-agents | Each sub-agent takes one chunk, works, and checks itself against that chunk's criteria; if not met it tries again | Each chunk's criteria are recorded as met, and the mode's local checks pass |
| QA | (the reviewer roles) | The QA report for the whole piece of work | No failed criterion, and every unchecked one named |
| Review | UI reviewer, code reviewer | Depth by mode. The code reviewer is from another provider than the builder where the mode says so | Findings are recorded and shared with him |
| PR | PR handler | The PR is opened from the template, CI is awaited, he is told, he signals | CI is green and he approved; then merge, or fixes |

**The plan's shape** (his words): the brief, the problem, the overall scope, functional and
non-functional requirements, and "what is the end result going to look like", which is the
acceptance criteria. Diagrams are used "aggressively where they fit": architecture, flow, user
journey, class.

**Call.** The gate checks that the sections exist and that the plan holds at least one diagram.
Whether a diagram fits is a judgement, so the rest is a rule for the planner, not a check.

**Dependencies** (his words): for a new dependency, "not just one option, but present 2-3 options
... explain the trade-offs, let the user decide". **Call:** the gate stops a change to a
dependency file unless the work's plan folder holds a decision note for that dependency with two
or three options, the trade-offs of each, and his choice.

**The plan folder** (W4, "A plan folder in the repo"):

```
docs/plans/2026-12-20-export-feature/
  alignment.md              what was agreed in Align
  plan.md                   the approved plan, with its diagrams
  decisions/                one note per new dependency: options, trade-offs, his choice
  tasks/
    01-export-endpoint.md   acceptance criteria, status, PR
    02-filters-ui.md
  qa.md                     the QA report
```

A chunk is claimed by a commit, so two agents cannot hold one. Linear as a mirror is future work.

**The per-task loop.** Each chunk carries its own acceptance criteria. A sub-agent checks its
work against them and tries again when one is not met. **Call:** after two failed tries it stops
and the coordinator asks him, so a loop cannot run on.

**Mock levels** (answer 12). Rough: one static HTML file per screen with real labels, copy and
layout, grey boxes, no colours, no motion. Detailed: a clickable flow with the project's design
tokens, loading, empty and error states, and the motion that matters. The mode sets the level and
he can ask for the other.

**The QA report** (answer 6). Criteria passed out of criteria, each pass linked to its evidence.
Confidence is the share checked by something a machine ran; the rest is listed as checked by
reading, or not checked and needing him. No model-judged number.

**The PR** (his words): it "follows the predefined template", the template evolves, the agent
waits for CI to be green, he is notified that it is up for review, he signals, and the agent
merges or fixes. **Call:** the template lives in the baseline layer and can be overridden in the
personal and project layers; it changes through lessons (section 8). How he is notified is not
decided (section 13).

**Small work** (answers 5b and 5c). It starts strictest: no short path. A stop at a stage can be
allowed by him for that piece of work, and each allowance is logged with its kind (facts a script
can see: the stage skipped, the file types, the number of files and lines, whether a dependency
file or `.outerkit/` changed). After 3 allowances of one kind, outerkit proposes a rule in plain
words; his yes writes it to `learned-bypasses.json` in his personal layer. No rule writes itself.

## 6. The coordinator

"T3 Code starts them, outerkit says which" (W1).

```
coordinator (one session)                       .outerkit/config.json
  reads the mode and the roles table  <---------  role -> level, per mode
  reads the work's plan folder                    tiers file: level -> model, per provider
  |
  |- t3 thread start --provider P --model M --wait --json   planner
  |- ... designer, task creator
  |- ... builder x N           N = "agents at once" for the mode
  |- ... UI reviewer, code reviewer (another provider)
  '- ... PR handler
```

- Each role runs as a T3 Code thread, so he can open and steer any of them.
- The coordinator starts no more threads at once than the mode's "agents at once".
- Outside T3 Code the flow falls back to one provider's own sub-agents, with no cross-provider
  reviewer.
- Tested on 2026-12-18 on his `t3 v0.1.16`: `t3 thread start --wait` for Claude Code
  (`claudeAgent`) and Grok Build (`cursor`). Not tested: `t3 workflow`, several threads at once,
  and what a thread that waits for an answer does to the coordinator.

## 7. Guardrails in each provider

Unchanged from the plan as amended on 2026-12-18.

- One core of gate scripts, behind a host edge that reads each provider's hook input and writes
  its reply in that provider's shape.
- Claude Code: outerkit's hooks, as today. Grok Build under T3 Code: the Cursor agent, hooks in
  `.cursor/hooks.json`, a `cursor` entry in the host edge. A hook was seen blocking there.
- Codex and OpenCode: not used by him in T3 Code now. His stated assumption is that they follow
  the other two; the same live test is each one's first task.
- In Codex a gate never returns "ask": it denies with the reason, unless it can prove Codex's own
  prompt will show (G8).
- A git hook and a CI check run the same gates on commits made by hand.
- Proof: a row reads `verified` only on a `setup doctor --live` result, which runs a short T3
  Code thread, trips one gate and reads the log.

## 8. Lessons

"In the layers, each approved by you" (W5). When a review, a QA report or a repeated allowance
shows a mistake, outerkit proposes a lesson in one sentence and where it belongs: the project's
rules, his personal rules, or a new guardrail. His yes writes it to `lessons.md` in that layer,
which every agent in every provider reads. Nothing is written without his yes. A Notion reading
copy is future work.

## 9. Dashboard, evals and the log

**Dashboard** ("Local server, page saves directly", W6). `setup dashboard` starts a process on
localhost. The page shows: the profile and the tools the project uses (skills, plugins, MCP servers,
providers); each piece of work with its
stage and chunks; the modes and the roles table with the model each level maps to; guardrails by
layer; learned bypass rules and their use; lessons; when each guardrail last fired per provider;
the last eval run. Changing a control writes `.outerkit/config.json` at once.

**Call.** Because the page can change guardrails and models, the server binds to localhost only,
needs a token it prints when it starts, and checks the request's origin. A change to a guardrail
through the page is logged and shows in the next session's first line.

**Evals** ("Scenario evals by command, read from the log", W7). `setup eval` runs scenarios
through T3 Code threads. Each is a prompt in a throwaway project, a mode, a provider and the log
lines that must appear. Pass or fail per scenario and provider. It runs when he asks and before
each release. CI keeps the unit and contract tests on every pull request, with no model. No model
judges a result.

**The log.** One line per decision, local, with ids and rule names and never prompt text or
paths. It gains decision values for: a stage refused, an allowance, a learned pass, a switched-off
guardrail, a role started with its level and provider. That last one is what lets an eval check
"in `poc` the designer got a low model".

## 10. Coverage of the intended direction

`intended-direction.md` holds his description of 2026-12-19, word for word. He instructed that
the plan must match it. Each point of it (R1 to R35, as numbered in `product-direction.md`) is
set here against this design. "Yes" means designed here, not built.

| # | His point | Met by this design | Where |
|---|---|---|---|
| R1 | New repo: aggressive interview on intent, problem, product, direction | Yes | Section 4, topics 1 and 2 |
| R2 | Short-term against long-term scope | Yes | Topic 3 |
| R3 | Tech stack, front end and back end; is there a backend and its shape | Yes | Topics 5 and 6 |
| R4 | Monorepo or single repo | Yes, asked. How one `.outerkit/` serves several packages is open | Topic 4; section 13 |
| R5 | The CI/CD pipeline | Yes | Topic 8 |
| R6 | The answers decide the skills and hooks | Yes | Section 4, "From profile to skills, guardrails and workflow" |
| R7 | Existing repo: tech stack, log files, documents, major flows | Yes | Section 4, "Existing repo" |
| R8 | Do not assume; explain, get corrections, interview again | Yes | Section 4 |
| R9 | Only then: suggestions, installing the skills, setting up the workflow | Yes | Section 4; installing goes through `skill-add` |
| R10 | Skills that apply to every project | Yes | Section 4, "Skills that apply everywhere" |
| R11 | Brainstorm, gather context, align | Yes | Section 5, stage Align |
| R12 | New dependency: 2-3 options, trade-offs, he decides | Yes | Section 5, "Dependencies" |
| R13 | The plan: brief, problem, scope, functional and non-functional requirements, acceptance criteria | Yes | Section 5, "The plan's shape" |
| R14 | Diagrams, "aggressively where they fit" | Partly | A rule for the planner. The gate checks only that a diagram exists |
| R15 | He reviews the plan | Yes | Stage Plan's exit |
| R16 | An agent makes small tickets, in a plan folder or an external tool | Yes, in the repo. Linear is later | Section 5, "The plan folder" |
| R17 | Builder hands chunks to mid-level sub-agents; no hard-coded model | Yes | Sections 3 and 6 |
| R18 | Acceptance criteria per task; try again until met | Yes | Section 5, "The per-task loop" |
| R19 | A reviewer from another provider, configurable | Yes | Section 3, provider setting per role |
| R20 | Review depth by mode | Yes | Section 3; the delivery mode's review knobs |
| R21 | A PR template that evolves | Yes | Section 5, "The PR"; it changes through lessons |
| R22 | Wait for green CI, then tell him | Partly | The wait is designed. How he is told is not decided |
| R23 | He signals; the agent merges or fixes | Yes | Stage PR |
| R24 | Several agents at once, set per mode | Yes | Section 3, "Agents at once" |
| R25 | Planner and designer on a frontier model, any provider, configurable, by mode | Yes | Section 3 |
| R26 | Mocks by a low-end model in a light mode | Yes | Section 3: designer is `low` in `poc` and `yolo` |
| R27 | `sprint` renamed YOLO | Yes | Section 3 |
| R28 | A dashboard inside the project with its overall state | Yes | Section 9 |
| R29 | It shows the modes, the tools, and the model per step per mode | Yes | Section 9 |
| R30 | The named steps, with task creation and PR handling | Yes | Sections 3 and 5 |
| R31 | Memory and self-learning, so a mistake is not repeated | Yes, in the layers by his answer W5. A Notion copy is later | Section 8 |
| R32 | Enforcement of workflows, modes and precedence | Partly | Workflows: the stage gate. Precedence: the layer order. Modes: the role a mode starts is enforced by the coordinator; which of the mode's other knobs are enforced is not yet written |
| R33 | Evals of the flows | Yes | Section 9 |
| R34 | Telemetry and events | Yes | Section 9, "The log" |
| R35 | Visibility in outerkit or its CI | Yes | Section 9; CI runs the tests that need no model |

Count: 32 met, 3 partly (R14, R22, R32), 0 not met. The three partly points are listed in
section 13 as not decided.

## 11. Roadmap, proposed

By his ruling nothing is built until this is reviewed and confirmed. Each stage then gets its own
implementation plan with acceptance criteria, which he approves before it is built.

| Stage | What it delivers | Carries over from the current plan |
|---|---|---|
| 0. Foundations | State folder, host edge, log; the T3 Code baseline run by command | Tasks F1, H1, L1 and M2 as written and reviewed. The log's decision list grows |
| 1. Grok Build guardrails | The same gates in Grok Build under T3 Code | The GB outline. Placed before modes by his ruling of 2026-12-18 |
| 2. Config and modes | `.outerkit/config.json`; four modes with `yolo`; seven roles on three levels; agents at once; the tiers file per provider; `/khubaib:mode`; the session's first line; the send-back cap | Replaces tasks DM-1 to DM-4, which were written for 16 knobs, two levels, three roles and `sprint` |
| 3. Layers | Baseline, personal folder, project folder; nearest wins; switches; `setup show`; the move of his personal parts | The design's slice A |
| 4. A thin flow, end to end | Setup by interview on the twelve topics; the profile; proposed skills and guardrails; the stage gate with allowances; the plan folder; one builder started through T3 Code; the per-task loop; the QA count; the PR handler | The design's slice B, grown by the coordinator and the plan folder |
| 5. Widen | The repo scan; mock levels; dependency options; several agents at once; the cross-provider code reviewer; learned bypass rules; web suggestions; the question page; the PR template | The design's slice C, and delivery mode's step 2 |
| 6. Visibility and learning | The dashboard; scenario evals; lessons | New |
| Beside | The router's measured set; two sizes of brief; `setup doctor --live`; version and release; docs | As in the current plan |
| Later | Codex and OpenCode in T3 Code; a Linear mirror; a Notion copy of lessons | |

**Call.** The order of stages 2 to 6 is the writer's proposal. Stage 4 is where the product first
does what he described; everything before it is what stage 4 stands on.

## 12. Conflicts between rulings, to be settled by him

Stated so that a reviewer or builder does not have to rediscover them.

1. **"Nearest always wins" against "held in every mode". Settled 2026-12-19:** "Held list stays
   held, rest follows nearest". See section 2.
2. **ADR 0003 and PR #38.** Built so that no repository can weaken outerkit. His ruling "No trust
   step, narrow ADR 0003" narrows them to other tools' project settings. PR #38's text is not
   yet changed.
3. **"Static page" against "local server".** In W3 he called the dashboard an "internal static
   page"; in W6 he chose the local server. This document follows W6.
4. **"A suggestion installs nothing" against "installing the skills".** Answer 11 says a
   suggestion installs nothing; on 2026-12-19 he spoke of "installing the skills and setting up
   the right workflow" after alignment. This document reads it as: his yes records the choice,
   and anything not yet on the machine goes through `skill-add` first.
5. **O12 and O14 of 2026-12-17** ("Two folders in M2b, no more"; "Design it in M2c") are
   replaced by section 2.
6. **D3 and the order in O2** are replaced by the roadmap's stages 0 to 2.

## 13. Not decided, and not known

- How he is notified that a PR is ready for review.
- `t3 workflow`, how many threads run well at once, and how the coordinator handles a thread
  that stops to ask.
- Whether Grok Build has a question tool, honours `ask`, and loads rules text and skills under
  T3 Code. Whether a user-level hook file works there.
- How a layer's rules and skills are linked into each provider (gate G3, after research).
- Monorepos: how one `.outerkit/` serves several packages.
- The facts that make a "kind" of change, and the number 3, are a first proposal.
- Codex and OpenCode under T3 Code.
- The mode's other knobs against the new stages: which knob sets which stage's depth, and which
  knobs are enforced and not only advised (R32), is to be written in stage 2's plan.
- Diagrams (R14): the gate checks that a plan holds a diagram, not that each fitting kind is
  there.

## 14. Risks he accepted

- A cloned repository's `.outerkit/` can switch off any guardrail that is not on the held list,
  with no trust step. The session's first line is the only notice.
- Every stage enforced, with learned bypasses, is the largest piece of code in the product. A
  wrong stage exit blocks honest work until he allows it.
- The dashboard can change guardrails and models directly. Its protection is the localhost bind,
  the token and the origin check.
- Suggestions include a web-found list, marked not vetted and gated by `skill-add`.
