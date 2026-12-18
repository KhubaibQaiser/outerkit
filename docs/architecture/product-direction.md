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

## Open before design

Ruled 2026-12-17, "At the M2c design interview (Recommended)": these four, and gate G7, are asked
at M2c's design interview, one at a time, with what the built base shows.

- How a project's confirmed profile is stored, and who may change it.
- Whether the flow is enforced by code or advised by text, per step.
- What a score means and how it is checked, so that it is evidence and not a model's opinion.
- Whether per-task agent choice replaces or extends the per-mode table.
