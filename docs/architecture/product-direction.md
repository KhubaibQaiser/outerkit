# Outerkit: product direction

Status: stated by Khubaib on 2026-12-17 in two chat messages, and recorded on his ruling O15
("Record now, build after base (Recommended)"). Not designed and not built. Each part needs its
own design interview before any code. This file records what he asked for. It decides nothing
about how.

## The goal, in his words

> it is an helper tool that guides you to achieve your goals

> it also doesn't bloat your projects with unnecessarily needed skills or plugins

> OuterKit is there just to help the user with its own research and recommendations. But the
> final call is on the user to choose.

## The flow he described

```
project setup -> skill suggestions -> design -> plan -> build -> QA -> his review
```

He is asked at every key step. Outerkit does the research and recommends. He decides.

## Requirements

| # | Requirement | State on 2026-12-17 |
|---|---|---|
| PD1 | Outerkit is started per project | Missing. It installs once per machine |
| PD2 | Empty repo: it asks about intended behaviour, direction, tech stack and anything else it needs | Missing |
| PD3 | Existing repo: it scans dependencies, tech stack, docs and ADRs, uses a graph tool when one is installed or builds its own picture, and shows its understanding with the source file of each point | Missing |
| PD4 | He confirms or corrects that understanding before anything is set up. Suggested answers are pre-selected and each can be overridden in free text | Missing |
| PD5 | Where a tool has no interactive question prompt: a local page with the same choices and a copy button, whose output he pastes back as a prompt | Missing. The host edge records which tool can ask |
| PD6 | After setup, it suggests the skills, plugins and MCP servers this project needs, each with a reason. Nothing is added without his yes | Missing. The router's list is machine-wide |
| PD7 | His own skills and project-specific preferences sit on top (his example: a project that needs client rendering for some pages and static for others, where the agent assumed server rendering) | Open: O12, O13, O14 |
| PD8 | Modes scale the effort: critical work gets deep design, review and QA, lighter work gets less | Agreed: the delivery mode design |
| PD9 | Two mock levels: a quick rough mock that costs few tokens, and a detailed one for user flows and motion | Missing. The mockup knob has no levels |
| PD10 | Planning starts with brainstorming and an interview, then a plan that assigns work to agents by strength and reasoning level, chosen by how complex or security-critical the work is | Partly. Tiers and effort are set per mode and role, not per task. Nothing makes the brainstorm step happen |
| PD11 | Model tiers map to any provider's models (Anthropic, OpenAI, Gemini) | Designed. Only the provider in use is listed |
| PD12 | QA tracks the acceptance criteria, runs the app with whatever tool fits the project, and reports a score and a confidence figure against those criteria | Missing. QA depth per mode exists, a score does not |
| PD13 | In critical mode: screenshots in the PR, the app run on localhost, and a notice to him to test by hand. Less QA and fewer tokens in each lighter mode, always with a score | Partly. Screenshots and depth are agreed. The notice and the score are missing |
| PD14 | Build by one provider, QA by another, as he chooses | Partly. The other provider reviews the design doc, plan and code. It does not run the app |
| PD15 | He is involved in every critical step: dependencies, architecture, design choices | Agreed as a rule. No staged flow carries it |

## Where it sits in the plan

A milestone "Project setup and guided flow" follows M2b in the refined implementation plan. It
starts with a design interview. The base (state folder, host edge, log, rules text and skills in
every tool) comes first because each step of the flow needs it.

## Design interview, started 2026-12-18

Ruled 2026-12-18, "Design now, build after the base (Recommended)". Answers, in his words, in the
order asked. A design doc as `proposed` follows when the interview ends.

| # | Question | His answer | What it fixes |
|---|---|---|---|
| 1 | Where a project's own layer lives | "In the repo, committed (Recommended)" | A `.outerkit/` folder at the repo root holds the profile, the project's rules and its skill list. It changes only by commit. A gate stops an agent from editing it without his approval, in every mode. A private, git-ignored override is future work |
| 2 | Where his personal layer lives | "One folder in ~/.config (Recommended)" | `~/.config/outerkit/personal/` (or under `$XDG_CONFIG_HOME`) with `skills/`, `rules/` and `guardrails/`. `setup` discovers and links what is there into every provider. It may be his own git repository. His current personal parts move there once. Several registered folders are future work |
| 3 | When two layers disagree, who wins | "Nearest always wins" | Project over personal over baseline, for rules, skills and guardrails. He chose this over the recommendation (nearest for preferences, strictest for safety). Open after it: a project layer is a file in a repository, so a cloned repository could switch a guardrail off, and PR #38 was built so that no repo can weaken outerkit. Asked as question 3b |
| 3b | "Nearest always wins" against his ruling of 2026-12-04 that no repo can weaken outerkit (ADR 0003, PR #38) | "No trust step, narrow ADR 0003" | A repository's `.outerkit/` is honoured at once, guardrails included. He chose this over the recommendation (honour it only after he trusts the repo once). ADR 0003 and PR #38 are to be reworded: they protect outerkit against other tools' project settings, not against outerkit's own project layer. Accepted consequence, stated to him before he chose: a cloned repository can switch an outerkit guardrail off |
| 4 | The form of the per-guardrail switch | "Settings file, off is announced (Recommended)" | Each layer may hold `guardrails.json`: guardrail ids, each `on` or `off`. Every guardrail has a fixed id. Nearest layer wins. The line outerkit adds at the start of a session names every guardrail that is off and which layer turned it off. `setup show` prints what is in force and from where. Skills use the same file shape |
| 5 | Which steps of the guided flow are enforced | "Every step enforced" | A stage record says where the work is, and a hook refuses work that belongs to a later stage. He chose this over the recommendation (three hard checks, the rest advice). A hook can check only facts a script can see (a file, a command, a PR body), so each stage needs such a fact as its exit. How small work passes is asked as question 5b |
| 5b | How small work passes an enforced flow | His own answer: "Can it be incrementally controlled? Strictest to start but as i allow a change multiple times it can then be learned and allowed to bypass with logging?" | The flow starts with every stage enforced and no short path. A stop at a stage can be allowed by him for that piece of work, and each allowance is logged with its kind. A kind is made of facts a script can see: the stage skipped, the file types, the number of files and lines, whether a dependency file or `.outerkit/` was touched |
| 5c | How a repeated approval becomes a rule | "Propose a rule, you confirm once (Recommended)" | After 3 allowances of one kind, outerkit proposes the rule in plain words. His yes writes it to `learned-bypasses.json` in his personal layer, which he can read, edit or delete. From then on that kind passes and each pass is logged. `setup show` lists the learned rules and their use counts. No rule writes itself |
| 6 | What the QA score means | "Count with proof, confidence = coverage (Recommended)" | The score is criteria passed out of criteria, each pass linked to its evidence (a test, a screenshot, a command and its output). Confidence is the share of criteria checked by something a machine ran; the rest is listed as checked by reading or "not checked, needs you". The QA stage's exit: no failed criterion, and every unchecked one named for him. No model-judged number |
| 7 | Who picks an agent's strength for a task | "Per mode only" | No per-task choice. Strength and effort stay as the delivery mode sets them per role. He chose this over the recommendation (mode default, raised per task with a reason). PD10 is met by the mode alone: a security-critical piece of work runs in `critical` |
| 8 | What is built first after the base | "Layers, then a thin flow end to end (Recommended)" | Slice A: the three layers with order, switches and `setup show`. Slice B: a thin flow for one project: setup by interview, a confirmed profile, the stage record with enforcement and allowances, the QA count. Slice C: the repo scan with sources, learned bypasses, suggestions, mock levels, the local page |
| 9 | When the five slice C details are settled (repo scan, suggestions, mock levels, local page, folder layouts) | "All five now" | Asked today, one at a time, as questions 10 to 14. He chose this over the recommendation (when slice C is planned) |
| 10 | How outerkit learns an existing repo | His own answer: "Option A but follow up with confirmation and clarification questions from the user" (option A was the first option: a script reads the facts, the agent fills gaps with citations) | Step one, no model: a script reads manifests, lock files, framework configs, README headings, `docs/` and ADR titles, each with its file position. Step two: the agent reads code for the rest and gives a file and line for each statement, or marks it "not found, asking you". A graph tool is used only when he names one for the project. Then outerkit asks him to confirm each point, with suggested answers pre-selected, and asks clarification questions about every gap or unclear point before the profile is written |
| 11 | Where suggested skills, plugins and MCP servers come from | "Trusted pool, plus web candidates to vet" | Two lists. The first is the trusted pool: skills in the three layers and the tracked inventory, plugins installed on the machine, MCP servers already configured, each with a one-line reason that cites a profile line. The second is found by search and marked not vetted; choosing one starts `/khubaib:skill-add`, which vets it first. His yes writes a choice to the project's `skills.json`. A suggestion installs nothing. He chose this over the recommendation (the trusted pool only) |
| 12 | What the two mock levels contain | "Grey-box page, then clickable flow (Recommended)" | Rough: one static HTML file per screen with real labels, copy and layout, grey boxes, no colours, no design tokens, no motion, the main state only. Detailed: a clickable HTML flow across the screens with the project's design tokens, loading, empty and error states, and the motion that matters. The mode sets the default level and he can ask for the other. The design stage exits when he approves a mock at the required level |
| 13 | Asking him where a provider has no question prompt | "Static local page, paste answers back (Recommended)" | One self-contained HTML file per set of questions, written to outerkit's state folder and never to the repo. Each question shows its choices with the suggestion pre-selected and a free-text field. A "Copy answers" button gives a short text he pastes as his next prompt. No server, no port. Used only where the host edge's `caps` say the provider cannot ask; whether Grok Build can is tested in its first task |
| 14 | Where a stack's folder layout comes from (gate G7) | "Asked at the first project of each stack, then reused (Recommended)" | React and Next.js keep what the `react-practices` skill says. For any other stack, the first project's setup interview asks him its layout, with the framework's documented default pre-selected, and saves his answer to his personal layer. Later projects of that stack get it as the suggested answer. No catalogue is written in advance. G7 is closed |

## What he asked for on 2026-12-19, and what the plan and design cover

Before reviewing PR #59 he described the product again in more detail and asked whether the
current plan supports all of it. It does not. The table sets each thing he named against the
base plan (`docs/plans/2026-12-17-implementation-plan.md`) and the design
(`guided-flow-design.md`). Nothing in either is built. He said more is to come on models, modes
and the PR template ("I'll come back to it later"), so the design is not changed until he has
finished.

Part one, setting outerkit up in a repository.

| # | What he asked for, in his words where short | Covered | Where, or what is missing |
|---|---|---|---|
| R1 | In a new repo, "it interviews aggressively": intent, problem, product, direction | Partly | Design section 3 has an interview for an empty repo. It lists no topics |
| R2 | Short-term scope against long-term scope | No | Not a field of the profile |
| R3 | Tech stack, front end and back end; "does it have a backend", and what it looks like | Partly | The profile holds the stack. Backend shape is not named |
| R4 | "monorepo or a single repo" | No | The design lists monorepos under "not decided" |
| R5 | "what is going to be the CI/CD pipeline" | No | Not asked in setup, not in the profile |
| R6 | The answers decide "what skills and hooks are going to be used" | Partly | Skills: suggestions from the profile (answer 11). Hooks: guardrails are switched by hand in `guardrails.json`; nothing derives them from the profile |
| R7 | Existing repo: "Review the tech stack, log files, documents, and major flows" | Partly | Script reads manifests, configs, README, docs, ADRs; the agent reads code for flows (answer 10). Log files are not read |
| R8 | "don't assume that your understanding is correct": explain it, get corrections, "interview aggressively again" | Yes, designed | Answer 10: confirm each point, clarification questions on every gap |
| R9 | Only after alignment: suggestions, "installing the skills and setting up the right workflow" | Partly | Suggestions follow the confirmed profile. The design says a suggestion installs nothing; installing on his yes, and setting up a workflow, are not designed |

Part two, the workflow for each new feature.

| # | What he asked for | Covered | Where, or what is missing |
|---|---|---|---|
| R10 | Global skills that apply to every project (his example: superpowers brainstorming) | Partly | The baseline layer and the skill router carry skills everywhere. No skill is marked as always used |
| R11 | Brainstorm, gather context, align the agent's understanding with his intent before anything else | No | The design's stages start at "Design". There is no alignment stage |
| R12 | New dependencies: find "2-3 options", explain the trade-offs, he decides | No | His working agreement says he decides. No step requires options with trade-offs |
| R13 | A written plan: brief, problem, scope, functional and non-functional requirements, the end result as acceptance criteria | Partly | A plan stage with his approval exists. Its required content is not defined |
| R14 | "use the diagrams aggressively where they fit": architecture, flow, user journey, class | No | Not required anywhere |
| R15 | He reviews the plan before work starts | Yes, designed | Plan stage exit: he approved it |
| R16 | Another agent breaks the plan into small, independently deliverable chunks: tickets in a plan folder in the repo, or an external tool such as Linear | No | No ticket step, no plan folder layout |
| R17 | A builder hands chunks to sub-agents, a mid-level model, "No hard coding what model" | Partly | The delivery mode sets a builder tier per mode, and vendor model names live only in one tiers file. That file has two tiers, `default` and `strong`; he names three levels (frontier, mid-level, low-end) |
| R18 | Each task has its own acceptance criteria; the agent checks against them and tries again until met | Partly | The QA report counts criteria with proof (answer 6), per piece of work. A per-task loop is not designed |
| R19 | Review by another provider than the builder, configurable | Partly | In the delivery mode design as step 2, placed after everything else (M7), with its own spike |
| R20 | Review depth depends on the mode | Yes, in the base plan | Knobs `reviews`, `reviewAt`, `codeReviewer`, `uiReviewer` |
| R21 | A PR follows a template, and the template evolves | Partly | The mode adds fixed lines to the PR body. No template, no way for it to evolve |
| R22 | The agent waits for CI to be green, then tells him the PR is up for review | Partly | The PR skill waits for CI today. Telling him is not built |
| R23 | He signals good or not; the agent merges or fixes | Yes, today | The PR skill, with "ask me first" |
| R24 | Several sub-agents at once, the number "configurable per mode" | No | The plan fixes three for outerkit's own build. No knob |
| R25 | Who plans and who designs is a frontier model, from any provider, configurable, and depends on the mode | Partly | Tiers per mode and role exist for builder, code reviewer and UI reviewer. There is no planner role and no designer role |
| R26 | In a light mode a mock can come from a low-end model | No | No designer role, and no third, low tier |
| R27 | Rename the mode `sprint` to "YOLO" | No | The delivery mode design names it `sprint` (its ruling 3). This is a new ruling to record when he confirms it |

Part three, visibility, learning and proof, from his second message of that day.

| # | What he asked for | Covered | Where, or what is missing |
|---|---|---|---|
| R28 | "an internal dashboard inside the project" that presents the overall state of that project | No | `setup show` prints the layers as text. A page that shows the log is listed under M7, not planned |
| R29 | The dashboard shows the modes, the tools, and for each mode which model is used at each step | Partly | `/khubaib:mode` prints the knob table as text. No view of model per step |
| R30 | Named steps: planner, task creation, subtasks, builder, UI reviewer, code reviewer, PR handling (create PRs, follow CI, fix) | Partly | Roles exist for builder, code reviewer and UI reviewer. Planner, task creation and PR handling are not roles |
| R31 | Memory and self-learning, tracked in Notion or a Google Doc: "learning from the previous mistakes, not doing that mistakes again" | Partly | The `learn` skill turns a ruling into a reviewed change. A learning loop from log counts is under M7, not planned. No Notion or Google Doc |
| R32 | Enforcement of the workflows, the modes and the order of precedence | Partly | Stages are enforced in the design. Most mode knobs are advice; eight rules are held. The order of layers is designed |
| R33 | "evals to test whether all of these flows are being tested" | Partly | A labelled set of 120 prompts measures the skill router. `doctor --live` runs canary prompts. No evals of the workflow |
| R34 | Telemetry: events tracked, to show that workflows, modes and precedence are enforced | Yes, in the base plan | The event log (task L1): one line per hook decision, local. An export was deferred (D12) |
| R35 | Visibility of all this, "either inside AutoKit or it's CI" | Partly | `setup doctor`, the support table, and the git and CI backstop as an outline |

Count over R1 to R35: 5 covered, 19 partly, 11 not covered.

## Workflow interview, started 2026-12-19

He invited it: "if you still have any confusion, go ahead and interview me." Answers in his
words, in the order asked. They extend the design; `guided-flow-design.md` is updated when the
interview ends.

| # | Question | His answer | What it fixes |
|---|---|---|---|
| W1 | What starts and coordinates the agents of the workflow | "T3 Code starts them, outerkit says which (Recommended)" | Outerkit's coordinator starts each role as a T3 Code thread by command (`t3 thread start --provider --model --wait`), with the provider and model taken from outerkit's settings for the mode. Cross-provider review, a model per role and several agents at once use that one mechanism. Outside T3 Code the flow falls back to one provider's own sub-agents. First task: try `t3 workflow`, and measure how many threads can run at once |
| W2 | Which mode becomes "YOLO". He had said "replace the wording sprint with YOLO" and described YOLO as an experiment with cheap mocks, which in the delivery mode design fits `poc`. Options offered: rename `poc` and keep `sprint`, rename `sprint` as said, merge the two | His own answer: "lets keep poc as is" | The writer's reading, his to correct: `poc` keeps its name and meaning, and his earlier words stand, so `sprint` is renamed `yolo`. Modes: `critical`, `standard`, `poc`, `yolo`. Which model level draws mocks in each mode is set in the roles table (W3) |
| W3 | The roles, the model levels, and who gets which in each mode. A table was proposed (below) | His own answer: "First of all of these models that are going to be selected for each of these phases, for each of these modes, are going to be configurable inside AutoKit's internal static page and the config.json or whatever, wherever the config is going to live for that particular project, right? And to start with, critical builder is going to have a frontier model. Standard is fine, POC is fine, YOLO is also fine. And I'm not sure why critical has 2 agents at once. Probably because it's critical, so it needs more careful calibration." | Seven roles and three levels (`frontier`, `mid`, `low`). The table below is each mode's starting preset, with his correction applied: the builder in `critical` is `frontier`. Every cell is configurable per project, in a config file in the project and through outerkit's static page. Each provider maps the three levels to its own models in one file |
| W4 | Where the small chunks of a plan live | "A plan folder in the repo (Recommended)" | Each piece of work gets a folder, for example `docs/plans/<date>-<name>/`: `plan.md` (the approved plan, with its diagrams) and `tasks/NN-<name>.md`, one file per chunk with its acceptance criteria, status and PR. Agents and hooks read them locally. A chunk is claimed by a commit. Linear as a mirror is future work |
| W5 | Where lessons are kept, so a mistake is not made twice. He had named Notion or a Google Doc | "In the layers, each approved by you (Recommended)" | When a review, a QA report or a repeated allowance shows a mistake, outerkit proposes a lesson in one sentence and where it belongs: the project's rules, his personal rules, or a new guardrail. His yes writes it to a `lessons.md` in that layer, which every agent in every provider reads. Nothing is written without his yes. A Notion reading copy is future work |
| W6 | The dashboard, and how a setting is changed from it | "Local server, page saves directly" | `setup dashboard` starts a process on localhost. The page shows the project's profile and skills, each piece of work with its stage and chunks, the modes and the roles table, guardrails by layer, learned bypass rules, lessons, and when each guardrail last fired. Changing a control writes `.outerkit/config.json` at once. He chose this over the recommendation (a static page whose changes are applied by a command). It follows that the server must refuse anything but his own browser: bound to localhost only, with a token and an origin check. He had also said "static page" in W3; the page is served, not a file opened from disk |
| W7 | How the flows, modes and precedence are proven | "Scenario evals by command, read from the log (Recommended)" | `setup eval` runs scenarios through T3 Code threads. Each is a prompt in a throwaway project, a mode, a provider, and the log lines that must appear. It prints pass or fail per scenario and provider, and the dashboard shows the last run. It runs when he asks and before each release. CI keeps the unit and contract tests on every pull request, with no model. No model judges a result |
| W8 | What the setup interview must find out | "Twelve topics, each required (Recommended)" | Intent and problem; direction; short-term scope and long-term scope, kept apart; repository shape (monorepo or single repo, and its packages); front end stack and how pages render; backend (is there one, its shape, its stack); data; CI/CD; hosting and environments; auth and other security-sensitive areas; testing; conventions already in force. Each ends with his confirmed answer or his own "not decided yet". The profile stores them under the same twelve headings. For an existing repo the scan fills what it finds, with the file for each point, and asks him the rest. The first nine are his; the last three were added by the writer and accepted |
| W9 | How the profile becomes the project's skills and guardrails | "Proposed with reasons, written on your yes (Recommended)" | Right after the profile is confirmed, one list: the skills and the guardrails proposed for the project, each on or off with a one-line reason that cites a profile line. His yes writes `skills.json` and `guardrails.json` in `.outerkit/`. Nothing is switched without his yes. A later change to the profile brings the affected lines back |
| W10 | What is built now, given that the product has outgrown the plan | "Nothing until the new design is reviewed" | No build starts. The design document is rewritten to hold answers 1 to 14 and W1 to W9, with a new roadmap that re-cuts everything, delivery mode included. A fresh reviewer reads both, then he confirms. He chose this over the recommendation (build M1 now, replan the rest) |
| W11 | May a project layer switch off a rule the delivery mode design holds in every mode. His rulings of 2026-12-17 ("No knob and no override changes these") and 2026-12-18 ("Nearest always wins", "No trust step") disagreed | "Held list stays held, rest follows nearest (Recommended)" | The eight held rules cannot be switched off by a project layer or a mode; a switch that names one is refused and reported. His personal layer may relax one on his own machine. Every other guardrail and skill follows the nearest layer, with no trust step |
| W12 | Asked who reviews design version 2, he answered instead with an instruction | His own words: "again ask the same questions i asked before, if the new plan/roadmap meets these requirements? save below questions as my intended direction/roadmap for the outerkit and the plan needs to match it." | His two messages of 2026-12-19 are saved word for word in `intended-direction.md`, which is now what the design and every plan are checked against. Design version 2 was checked against each of its 35 points again (its section 10): 32 met, 3 partly (diagrams are a rule with a minimal check; how he is told a PR is ready is not decided; which mode knobs are enforced is not written), 0 not met. Five gaps found by that check were closed in the design the same day: a provider setting per role, workflow settings written at setup, skills marked `always`, "two or three" dependency options, and the tools on the dashboard. Who reviews it is still to be answered |
| V1 | After the two reviews: what the coordinator is. First "Test t3 workflow now, then decide (Recommended)"; the test ran on his machine and passed (see `owner-decisions.md`, 2026-12-19) | "T3 Code workflows (Recommended)" | Outerkit ships one workflow definition for the flow of a piece of work. `setup` installs it into T3 Code's workflows folder, with his yes at install. It reads the mode and the roles table from the project's config and starts each role as a step with that provider and model. His approvals are workflow questions. Builders run in separate worktrees inside a pool sized by "agents at once". Outside T3 Code there is no orchestrated flow: guardrails and layers still work and the stages are followed by hand. Workflows are a Labs feature of T3 Code and may change; the evals watch for that. This replaces the agent-session coordinator of design version 2 and the fallback to one provider's sub-agents |
| V2 | Where "every step enforced" is really enforced. The review showed a provider hook alone can be bypassed from the shell, and that several stage exits were reported by the agent being checked | "Workflow order + commit/CI decide + hooks warn (Recommended)" | Three places. The workflow orders the stages and alone writes the stage record. An approval counts only when recorded as answered in the T3 Code app (`answeredBy: "T3 Code Desktop"`), never as answered by command. A commit hook and a required CI check decide: they compare each change with its stage (allowed paths, approval present) and CI re-runs the acceptance checks instead of reading results an agent wrote. Hooks in each provider warn early and block what they can see. The design states, stage by stage, which exits are real checks and which only check that a file exists |
| V3 | The order of the roadmap. The review found first real use came too late and the "thin flow" stage held about nine parts | "A usable flow first, then the gate (Recommended)" | 1 foundations; 2 the flow, unenforced, as outerkit's workflow for one piece of work with his approvals, a plan folder and a fixed roles table, used by him on a real feature; 3 the gate at commit and CI; 4 Grok Build guardrails; 5 config and modes; 6 layers; 7 setup (the twelve topics, the profile, the proposals); 8 widen; 9 dashboard, evals, lessons. This moves Grok Build guardrails from second to fourth and so changes his ruling of 2026-12-18 on that order |
| V4 | Outerkit's own control files, and who may relax a held rule. Raised by the review as a security point and put to him privately | "Held rules fixed; control files guarded and tamper-evident (Recommended)" | No layer can relax a held rule, his own included: the eight are fixed in outerkit's code and change only by a reviewed pull request to outerkit. This replaces the last sentence of W11 ("His personal layer may relax one"). The safety guard refuses agent writes it can see to the personal layer, to `.outerkit/` settings files and to the stage record; only the workflow writes the stage record. Every change to a control file is shown in the next session's first line and on the dashboard. A learned bypass rule counts only if confirmed through an approval recorded from the T3 Code app. The CI check enforces the held rules that can be checked there |
| V5 | What the dashboard may change. Raised by the review as a security point and put to him privately | "Writes the roles table; switching a guardrail off needs your approval (Recommended)" | The dashboard shows everything. It saves the roles table directly: the level and provider of each role per mode, and agents at once. Switching a guardrail off, or loosening a learned bypass rule, is prepared on the page and takes effect only after an approval recorded from the T3 Code app. Switching a guardrail on needs no approval. Every write is logged and shown in the next session's first line. This narrows W6 ("page saves directly") to the roles table |
| V6 | Where the active mode lives. The design had stored a default mode in the project's config, against his ruling 2 of 2026-12-17 ("A mode holds for the session. It is not stored in the project. It is asked at session start") | "Chosen once per piece of work (Recommended)" | When a workflow run starts it asks him the mode, with the mode he last used in the repository pre-selected. The answer holds for every role in that run and is written in the work's plan folder. Nothing in the project's config names a default mode. A plain session outside a workflow is asked at its start, as ruled. The roles table per mode stays per project in `config.json` (W3) |
| V7 | How he is told a PR is ready, and how he answers | "A workflow question in T3 Code (Recommended)" | When CI is green the workflow asks under "Needs you": the PR is green and ready for his review, with its link and the choices merge, changes needed (with his reason), stop. His answer is the recorded approval. On merge the workflow merges; on changes needed it hands his reason to a fixing step and asks again when CI is green. Whether T3 Code's own notifications carry the question to his devices is checked before it is relied on. He did not find "Needs you" without directions at first |
| V8 | How many times an agent retries a task before he is asked. He had said it "goes back, tries to complete it again" with no limit; the design had added a limit without asking | "Two tries, then one level up, then you (Recommended)" | An agent gets two tries at a chunk. If its criteria are still not met, the workflow runs the chunk once on the next model level. If that fails, the chunk stops and he is asked, with the criteria that failed and what was tried. Other chunks go on meanwhile. The numbers are settings per mode |
| P1 | Open point: what the YOLO mode is. He had said YOLO replaces `sprint`, that `poc` stays, and that YOLO is "an experiment or something that don't need very deliberate or carefully designed UI UX"; `sprint` as designed is the deadline mode with a strong UI reviewer | "Ship fast, light on polish; deadline optional (Recommended)" | `yolo` replaces `sprint`. It is for real, kept code delivered quickly without careful UI: a low-end model for mocks, a mid-level UI reviewer, one review round, slices instead of single tasks. The deadline and its cut list (his ruling 7) stay as an option of `yolo`, used when he races a clock. `poc` stays the throwaway experiment. Four modes: `critical`, `standard`, `yolo`, `poc` |
| P2 | Open point: which stages each mode runs, and how deep. The delivery mode's mockup setting ("None. Build, then show" in `poc`) disagreed with the roles table, which gives `poc` a designer | "This table; poc builds first (Recommended)" | The table in `guided-flow-design.md`, section 3. `poc` keeps "build, then show", and its designer is used only when he asks for a mock. The other cells are his settings of 2026-12-17, with `yolo` as ruled in P1: Align full, full, short, short; Design detailed, rough, rough, none; Plan design doc then plan (reviewed), plan (reviewed), short plan (reviewed), short plan (not reviewed); Build one task per PR, one task per PR, one PR per slice, one PR per slice; Tests test first with edge cases, test first, core flows, only logic that can break; Review UI and code up to 3 rounds, UI and code 2 rounds, UI and code 1 round, code only 1 round; his answer on each PR in every mode. Columns in the order `critical`, `standard`, `yolo`, `poc` |
| P3 | Open point: how many agents run at once in each mode. He had said "3 or 4", configurable per mode; the design's row was the writer's proposal | "3, 3, 4, 4 (Recommended)" | Starting numbers: `critical` 3, `standard` 3, `yolo` 4, `poc` 4. A setting per project. More than two at once is not yet tested in T3 Code |
| P4 | Open point: who installs what he approved. The safety guard today denies any agent adding a dependency ("a human runs them") | "Agent installs an approved dependency; you install plugins and MCP servers (Recommended)" | When a dependency's decision note carries his approval from the app, the guard lets an agent add exactly that package at that version and still denies any other. A lock-file-only change with no new package needs no note. Skills go through `skill-add` as today. For a plugin or an MCP server, outerkit shows what to install and why, he installs it himself, and outerkit records it for the project |
| P5 | Open point: work that does not start in a workflow (a plain session, or his own commit) | "Every PR needs a stage record or your allowance (Recommended)" | He can work locally however he likes. The required check on a pull request passes when the PR comes from a workflow with its stage record, or when he has allowed that PR to skip the flow. His allowance is given in the T3 Code app and logged with its kind, as in answers 5b and 5c, so a kind allowed three times can become a learned rule. In a plain session, hooks tell the agent that the repository uses the flow and how to start it. The held rules and all guardrails apply in and out of a workflow |
| P6 | Open point: which copy of a project's settings is in force (the main branch, the working branch, or uncommitted files on disk) | "Main branch for switches and skills; disk for the roles table (Recommended)" | Guardrail switches, the skill list and the profile are read from the repository's main branch, so a change to them takes effect only after it is merged, which is after his answer on its PR. The roles table carries no safety weight: it is read from the file on disk, the dashboard's save takes effect at once, and he commits it when he wants it kept |
| P7 | Open point: which "log files" the scan of an existing repository reads. Four kinds were offered, several could be chosen: the history of changes, CI results, decision records and notes, application log files | "History of changes (Recommended), Application log files" | The scan reads the git log and any changelog, and application log files found in the repository. Application logs are read for structure only, never quoted, and skipped above a size limit, because they can hold secrets or personal data. CI results are not read as logs. ADRs and other documents are already read as "documents" in step one |
| P8 | Open point: which skills apply to every project. He had named superpowers brainstorming as an example of "general engineering principles" | "Five process skills, one per stage (Recommended)" | Marked `always` in the baseline layer: `superpowers:brainstorming` (Align), `superpowers:writing-plans` (Plan), `superpowers:test-driven-development` (Build), `superpowers:systematic-debugging` (when something fails), `superpowers:verification-before-completion` (before the PR). All five are already in the tracked inventory. Each role's instructions name the one for its stage. A layer can still switch one off. They are a third party's skills: `setup doctor` reports a provider where the plugin is missing, and whether Grok Build under T3 Code loads them is not tested |

### The roles table (W3), as he corrected it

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

"Agents at once" is the writer's proposal; he asked why `critical` has 2 and supposed it is
because critical work needs more care, which was the reason. It is a setting.

## Open before design

All four points are answered in the design interview above, and gate G7 with them (2026-12-18):

- How a project's confirmed profile is stored, and who may change it: answer 1.
- Whether the flow is enforced by code or advised by text: answers 5, 5b and 5c.
- What a score means and how it is checked: answer 6.
- Whether per-task agent choice replaces or extends the per-mode table: answer 7, neither.

The design that follows from the answers is `guided-flow-design.md`, status `proposed`.
