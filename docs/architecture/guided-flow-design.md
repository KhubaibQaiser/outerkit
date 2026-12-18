# Outerkit: layers and the guided flow, design

**Status:** proposed, 2026-12-18. Written by the plan evaluation session from Khubaib's answers
in the design interview of that day. Only he accepts it. Nothing here is built.

**Sources:** his answers, quoted in `product-direction.md` ("Design interview", rows 1 to 14) and
in `owner-decisions.md` (history rows of 2026-12-18). Live tests on his Mac that day, recorded in
the same history. Where a line below is the writer's own choice, it is marked **Call** and is his
to correct.

**What this covers:** the product he described on 2026-12-17: outerkit started per project, his
own rules and skills plugged in on top, and one enforced flow from project setup to his review.
The base it stands on (state folder, host edge, log, guardrails in Claude Code and Grok Build,
delivery mode) is the implementation plan on PR #57.

## 1. The picture

```
                 T3 Code starts a provider (Claude Code, Grok Build)
                                   |
                 provider hook  -> host edge -> gate scripts
                                                  |
        +----------------------+------------------+--------------------+
        |                      |                  |                    |
   layer resolver         stage gate          delivery mode        event log
   (what is in force)   (where the work is)   (how much process)   (what fired)
        |                      |
  baseline < personal < project        setup > design > plan > build > QA > review
  (nearest wins)                       (every stage enforced)
```

## 2. Layers

Three layers. Each can hold rules text, skills, guardrails and one settings file.

| Layer | Where it lives | Who changes it | Ruling |
|---|---|---|---|
| Baseline | Outerkit's repo, installed by `setup` | Outerkit's maintainers, by pull request | O13 |
| Personal | `~/.config/outerkit/personal/` (or under `$XDG_CONFIG_HOME`), with `skills/`, `rules/`, `guardrails/` | He, by adding or removing files. It may be his own git repository | "One folder in ~/.config" |
| Project | `.outerkit/` at the repo root, committed: `profile.json`, `rules/`, `skills.json`, `guardrails.json` | A commit. A gate stops an agent from editing it without his approval | "In the repo, committed" |

- `setup` discovers what the personal folder holds and links it into every provider he uses.
  Removing a file and running `setup` removes it everywhere.
- His current personal parts (per his marking of 2026-12-17) move to the personal folder once.

### Who wins

"Nearest always wins": project over personal over baseline, for rules, skills and guardrails.

"No trust step, narrow ADR 0003": a repository's `.outerkit/` is honoured as soon as the repo is
opened. He chose this after being shown the consequence: **a cloned repository can switch an
outerkit guardrail off.** ADR 0003 and PR #38 are to be reworded so that they claim protection
against other tools' project settings only, not against outerkit's own project layer. That
rewording is a task for PR #38's branch and is not done here.

### Switches

"Settings file, off is announced".

```
.outerkit/guardrails.json            session start line
{                                    Off in this project: block-env-read,
  "block-env-read": "off",             react-one-component-per-file (project layer)
  "react-one-component-per-file": "off"
}
```

- Every guardrail and skill has a fixed id. A layer's `guardrails.json` lists ids as `on` or
  `off`. The nearest layer that names an id decides it.
- The line outerkit adds at the start of a session names every guardrail that is off and the
  layer that turned it off. This is the only notice he gets, so it is never left out.
- `setup show` prints what is in force and the layer each line came from.

**Call.** A switch that names an unknown id is an error with the id and the file, not ignored.

## 3. Project setup

Outerkit is started per project. Setup ends in a confirmed, committed profile.

```
empty repo:     interview  ---------------------------+
                                                      v
existing repo:  script reads declared facts   ->  he confirms each point,   ->  .outerkit/profile.json
                agent fills gaps, with a file     answers clarification         committed
                and line for each statement       questions on every gap
```

- Existing repo, his answer "Option A but follow up with confirmation and clarification
  questions from the user". Step one has no model: a script reads manifests, lock files,
  framework configs, README headings, `docs/` and ADR titles, each with its file position. Step
  two is the agent, for what a script cannot see (rendering per route, auth, data layer): each
  statement carries a file and line, or reads "not found, asking you". A graph tool is used only
  when he names one for the project.
- Confirmation: each point is put to him with the suggested answer pre-selected and a free-text
  override. Every gap or unclear point is asked as its own question before the profile is
  written.
- Where the provider has a question tool, that tool is used. Where it has none: one
  self-contained HTML file per set of questions in outerkit's state folder, with a "Copy answers"
  button whose text he pastes as his next prompt. No server and no port.
- Folder layout: React and Next.js keep the `react-practices` rules. For another stack, the
  first project's setup asks him the layout once, with the framework's documented default
  pre-selected, and saves it to his personal layer for reuse.

### Suggestions

"Trusted pool, plus web candidates to vet". After the profile is confirmed, two lists:

1. Trusted: skills in the three layers and the tracked inventory, plugins installed on the
   machine, MCP servers already configured. Each has a one-line reason that cites a profile line.
2. Found by search, marked not vetted. Choosing one starts `/khubaib:skill-add`, which vets it
   first.

His yes writes a choice to `.outerkit/skills.json`. A suggestion installs nothing.

## 4. The enforced flow

"Every step enforced". A stage record says where a piece of work is, and a hook refuses work that
belongs to a later stage.

| Stage | Exit, a fact a script can check |
|---|---|
| Setup (once per project) | `.outerkit/profile.json` exists and is committed |
| Design | A mock at the level the mode requires exists and he approved it |
| Plan | A plan file exists and he approved it |
| Build | The mode's local checks pass |
| QA | A QA report exists with no failed criterion, and every unchecked criterion named |
| Review | He approved, and the PR holds the evidence the mode asks for |

**Call.** Setup is recorded per project. The other stages are recorded per piece of work, keyed
by its branch. The exits in the table are the writer's reading of his flow; the mode decides
which level of mock, plan and evidence applies.

### Small work

His answer: "Can it be incrementally controlled? Strictest to start but as i allow a change
multiple times it can then be learned and allowed to bypass with logging?" Then: "Propose a rule,
you confirm once".

```
stopped at a stage -> he allows the skip, this work only -> logged with its kind
                                                              |
                       3 allowances of the same kind          v
                       -> outerkit proposes a rule in plain words -> his yes
                       -> ~/.config/outerkit/personal/learned-bypasses.json
                       -> that kind passes from then on, each pass logged
```

- It starts strictest: no short path exists until he has allowed one.
- A kind is made only of facts a script can see: the stage skipped, the file types changed, the
  number of files and lines, whether a dependency file or `.outerkit/` was touched.
- No rule writes itself. He can read, edit or delete the file. `setup show` lists the learned
  rules and how often each was used.

### Mock levels

"Grey-box page, then clickable flow".

| Level | Contains |
|---|---|
| Rough | One static HTML file per screen: real labels, copy and layout, grey boxes, no colours, no design tokens, no motion, the main state only |
| Detailed | A clickable HTML flow across the screens: the project's design tokens, loading, empty and error states, and the motion that matters |

The mode sets the default level. He can ask for the other.

### QA report

"Count with proof, confidence = coverage".

```
QA: 6 of 8 criteria passed
  failed (1):       #5 export keeps filters
  not checked (1):  #8 real payment            -> needs you
  machine-checked:  6 of 8
  #1 login redirects   pass   test: auth.spec.ts:14
  #2 empty state       pass   screenshot: empty.png
```

- The score is criteria passed out of criteria. Each pass links to its evidence.
- Confidence is the share of criteria checked by something a machine ran. The rest is listed as
  checked by reading, or not checked and needing him. There is no model-judged number.

### Agent strength

"Per mode only". Strength and effort stay as the delivery mode sets them per role. A
security-critical piece of work runs in `critical`.

## 5. Build order

"Layers, then a thin flow end to end". After the base in PR #57 (foundations, Grok Build's
guardrails, delivery mode):

| Slice | Contains | Useful by itself because |
|---|---|---|
| A | The three layers, the order, `guardrails.json`, the session line that names what is off, `setup show`, the move of his personal parts | It is plug and play |
| B | A thin flow for one project: setup by interview, the confirmed profile, the stage record with enforcement and allowances, the QA count | One project runs the whole path |
| C | The repo scan, learned bypass rules, suggestions with the web list, the two mock levels, the local page, the layout question per stack | It widens each step of B |

Each slice gets its own implementation plan with acceptance criteria before it is built, and he
approves that plan.

## 6. What the base must provide

Checked against the plan on PR #57 before F1 and H1 start, as he ruled.

| Need | From | State in the plan |
|---|---|---|
| A place for machine state: stage records, allowance counts, the local pages | The state folder (F1) | Planned. Stage records and allowances are new files in it |
| A place for his personal layer | A config folder, not the state folder | **Not in the plan.** F1 covers state only. Slice A adds `configDir`, by the same rule as `stateDir` |
| One way to block, ask and add context in each provider | The host edge (H1), and the `cursor` entry (GB) | Planned for Claude Code; outline for Grok Build |
| Which provider can ask | The host edge's `caps` | Planned. Grok Build's value comes from GB's first task |
| A record of allowances, passes and switches | The log (L1) | Planned. Its fixed `decision` list gains values for an allowance, a learned pass and a switched-off guardrail |
| The session start line | The delivery mode line (DM-3) | Planned. It gains the "off in this project" part in slice A |
| Rules text and skills linked into each provider | M2b | Its shape is now this design's section 2. G3 (packaging) still decides how links are made |

## 7. Not decided, and not known

- How `setup` links a layer into Grok Build: its user rules were said to live in its app, not in
  a file. Not tested under T3 Code.
- Whether Grok Build has a question tool. GB's first task tests it.
- The exact facts that make up a kind of change, and the number 3, are a first proposal.
- Codex and OpenCode under T3 Code: not tested. He does not use them there now.
- How a project layer is read in a monorepo with several projects. Not asked.

## 8. Risks he accepted, stated so they are not rediscovered

- A cloned repository's `.outerkit/` can switch off a guardrail with no trust step. The session
  line that names what is off is the only notice.
- Every stage enforced, with learned bypasses, is the largest piece of code in the product. A
  wrong stage exit blocks honest work until he allows it.
- Suggestions include a web-found list. It is marked not vetted and gated by `skill-add`.
