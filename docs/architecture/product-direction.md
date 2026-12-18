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

## Open before design

All four points are answered in the design interview above, and gate G7 with them (2026-12-18):

- How a project's confirmed profile is stored, and who may change it: answer 1.
- Whether the flow is enforced by code or advised by text: answers 5, 5b and 5c.
- What a score means and how it is checked: answer 6.
- Whether per-task agent choice replaces or extends the per-mode table: answer 7, neither.

The design that follows from the answers is `guided-flow-design.md`, status `proposed`.
