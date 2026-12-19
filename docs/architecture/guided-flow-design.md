# Outerkit: product design, version 3

**Status:** accepted by Khubaib, 2026-12-19, in his words: "Confirm, and write plans for stages
1 and 2 (Recommended)". Written by the plan evaluation session from his answers. Nothing here is
built. Each roadmap stage gets its own implementation plan, which he approves before anything in
it is built. Lines marked **Call** or **Open** below stay his to correct or decide.

**What it must match:** `intended-direction.md`, his description in his own words. He said: "the
plan needs to match it." Section 11 sets this design against it point by point.

**Version 3 replaces version 2.** Version 2 was read by two fresh reviewers on 2026-12-19. One
checked it against his words: "mostly" matches, 3 must-fix. One checked facts, feasibility and
the roadmap: "not ready to confirm", 6 must-fix. He then ruled on ten points (V1 to V8 in
`product-direction.md`, and two in private), after a live test of T3 Code's workflow engine on
his machine. Version 3 holds those rulings and the reviewers' other findings. He then settled
eight open points (P1 to P8). One fresh reviewer then read version 3: "yes after fixes", 3
must-fix, 16 should-fix, 9 consider. He ruled on three of its points (F1 to F3) and the rest are
fixed in this text. **These last fixes have been read by nobody but their writer.**

**Sources.** His answers, in his words, in `product-direction.md`: the design interview (1 to
14), the workflow interview (W1 to W12), the rulings after the reviews (V1 to V8), the open
points he settled (P1 to P8), the fixes after the scoped review (F1 to F3), the linter rulings (L1, L2), the roles table. His earlier rulings in `owner-decisions.md` and `docs/delivery-mode.md`. Live tests on his
Mac on 2026-12-18 and 2026-12-19, recorded in `owner-decisions.md`.

**How to read the marks.** A line marked **Call** is the writer's own choice and is his to
correct. A line marked **Open** is not decided. A line with neither is his ruling or follows
from one, and names it.

---

## 1. What outerkit is

One set of guardrails, one set of layered rules and skills, and one enforced workflow for
building software with AI agents, run from T3 Code across the providers he has set up there.
Outerkit researches and recommends. He decides at every key step.

```
                                Khubaib
              approves in the T3 Code app ("Needs you")
                                   |
   +---------------------------------------------------------------+
   |  T3 Code workflow engine: runs outerkit's workflow for a      |
   |  piece of work. Orders the stages, holds the stage record,    |
   |  starts each role as a thread, limits agents at once          |
   +---------------------------------------------------------------+
        | role: provider, model            ^ reads the mode's roles
        v                                  |
   threads, each in its own worktree   .outerkit/config.json (roles table)
   Claude Code, Grok Build
        | hook input
        v
   outerkit inside each provider: host edge -> gates (early warning)
        |
        v  commit, pull request
   commit hook + required CI check  <- the gate that decides
        |
        v
   layers (baseline, personal, project) . state folder and log
   dashboard . setup doctor --live . setup eval
```

Three places enforce, by his ruling V2 ("Workflow order + commit/CI decide + hooks warn"):

1. **The workflow's order.** A later stage's step does not start until the earlier one is done
   and, where needed, approved.
2. **Commit and CI decide.** Nothing reaches the shared branch without a commit and a pull
   request. A commit hook and a required CI check compare each change with its stage.
   **How the check knows** (F1, "The workflow turns your app answer into a GitHub approval"):
   when he chooses merge on the PR question in the app, the workflow records an approving review
   on that PR, which branch protection requires, and it attaches the stage record to the PR,
   listing his earlier approvals with their times. The check's own definition is read from the
   main branch, so a PR cannot weaken the check that judges it. **Tested on 2026-12-20:** T3 Code
   workflows have no review action, and agents act with his GitHub login, so every agent PR is his
   own and GitHub refuses his approval on it ("Can not approve your own pull request"). He ruled
   to keep his login for agents (O-approval-identity), so this route is replaced in the rewrite
   (O-X-1).
3. **Hooks in each provider warn early** and block what they can see. They can be bypassed from
   the shell, so nothing rests on them alone.

## 2. Layers

| Layer | Where it lives | Who changes it |
|---|---|---|
| Baseline | Outerkit's repo, installed by `setup` | Outerkit's maintainers, by pull request |
| Personal | `~/.config/outerkit/personal/` (or under `$XDG_CONFIG_HOME`): `skills/`, `rules/`, `guardrails/`, `guardrails.json`, `learned-bypasses.json`, `lessons.md` | He, by adding or removing files. It may be his own git repository (answer 2) |
| Project | `.outerkit/` at the repo root, committed: `profile.json`, `config.json`, `rules/`, `skills.json`, `guardrails.json`, `lessons.md` | A commit. A gate stops an agent from editing it without his approval, in every mode (answer 1) |

- `setup` discovers what the personal folder holds and links it into every provider he uses.
- His current personal parts (his marking of 2026-12-17) move to the personal folder once.
- **Call.** Removing a file from the personal folder and running `setup` removes it from every
  provider.

**Who wins** (answers 3 and 3b). "Nearest always wins": project over personal over baseline.
"No trust step, narrow ADR 0003": a repository's `.outerkit/` is honoured as soon as the repo is
opened. He chose this after being shown the consequence: a cloned repository can switch a
guardrail off.

**The held rules are the exception, and they are fixed** (W11, then V4: "Held rules fixed;
control files guarded and tamper-evident"). No layer can relax a held rule, his own included.
They are fixed in outerkit's code and change only by a reviewed pull request to outerkit. A
switch that names one is refused and reported.

The second reviewer found that the held list "is not implementable as written": only some
entries are things a switch could touch. So each is named with where it is enforced:

| Held rule (delivery mode design, "Held in every mode") | Enforced by |
|---|---|
| The safety guard | A hook, with a fixed id |
| The secrets rules | A hook, with a fixed id |
| The quality guards on edit and on commit | A hook after the edit (it reports, it cannot prevent), and the commit hook and CI (they block) |
| Existing tests pass and CI is green before merge | The repository's branch protection, and the workflow's wait for checks |
| Merge needs his word, in every mode except `yolo` (his ruling of 2026-12-19: "Agents merge into main in yolo") | The workflow's question, answered in the app (V7); in `yolo` the workflow merges once all checks and reviews pass |
| No claim without a check | Text only. No script can check it |
| Review findings are shared with him | Text, and the review step's typed result reaching his question |
| Security findings go to him privately | Text only |
| A project's own rules win where they are stricter | **Open.** "Stricter" cannot be computed in general. The delivery mode text also says merge needs his word "unless the project says otherwise", which a fixed rule would end |

**Switches** (answer 4). Every guardrail and skill has a fixed id. A layer's `guardrails.json`
lists ids as `on` or `off`, and `skills.json` does the same for skills; the nearest layer that
names an id decides it. The line outerkit adds at the start of a session names every guardrail
that is off and the layer that turned it off. `setup show` and the dashboard show what is in
force and from where.

- **Call.** A switch that names an unknown id is an error naming the id and the file. A project
  file written for another outerkit version may name an id that no longer exists; the error
  says so.

**Control files** (V4). The safety guard refuses agent writes it can see to the personal layer,
to `.outerkit/` settings files, to the stage record and to the record of a work's mode. Only
the workflow writes the stage record and the mode. Every change to a control file is shown in the next session's first line and on the
dashboard. A learned bypass rule counts only if confirmed through an approval recorded from the
T3 Code app.

**Which copy is in force** (P6, "Main branch for switches and skills; disk for the roles table").
Guardrail switches, the skill list and the profile are read from the repository's main branch.
A change to them takes effect only after it is merged, which is after his answer on its PR. The
roles table is read from the file on disk, and the dashboard's save takes effect at once, for
the rows that only choose how work is done: planner, designer, task creator, builder, PR
handler and agents at once. The reviewer rows steer the review itself, so a change that weakens
review takes effect only after his approval in the app (F2, "Weakening a reviewer needs your
approval; the rest stays free"): lowering a reviewer's level, setting a reviewer to none, or
changing a reviewer to the builder's own provider. Raising a reviewer needs no approval. Until
approved, the last approved reviewer settings stay in force.

## 3. Modes, roles and model levels

**Modes** (P1, "Ship fast, light on polish; deadline optional"). `critical`, `standard`, `yolo`,
`poc`. `yolo` replaces `sprint`: real, kept code delivered quickly without careful UI, with a
low-end model for mocks, a mid-level UI reviewer, one review round and slices instead of single
tasks. The deadline and its cut list (his ruling 7) stay as an option of `yolo`. `poc` stays the
throwaway experiment.

**The active mode** (V6, "Chosen once per piece of work"). When a workflow run starts it asks
him the mode, with the mode he last used in the repository pre-selected. The answer holds for
every role in that run and is written in the work's plan folder. Nothing in the project's config
names a default mode. A plain session outside a workflow is asked at its start, as his ruling 2
of 2026-12-17 says.

**Roles and levels** (W3). Seven roles and three levels. This table is the starting preset. He
corrected one cell (the builder in `critical`) and called the rest "fine".

| Role | critical | standard | poc | yolo |
|---|---|---|---|---|
| Planner | frontier | frontier | mid | frontier |
| Designer (mocks) | frontier | mid | low | low |
| Task creator | mid | mid | low | mid |
| Builder (one agent per chunk) | frontier | mid | mid | mid |
| UI reviewer | frontier | frontier | none | mid |
| Code reviewer | frontier | mid | mid | mid |
| PR handler | low | low | low | low |

- **Agents at once** (P3, "3, 3, 4, 4"): `critical` 3, `standard` 3, `yolo` 4, `poc` 4 to start.
  A setting per project. More than two at once is not yet tested in T3 Code.
- Every cell is configurable per project, in `.outerkit/config.json` and on the dashboard (W3).
- The mapping from a level to a model lives in one file per provider, and no model name is
  written anywhere else (his "No hard coding what model").
- **The provider of the reviewer.** His delivery mode ruling 13: every review is done by a
  different provider than the one that did the work. The second reviewer found that T3 Code's
  `--provider` takes an instance id (`claudeAgent`, `cursor`), which is not a vendor. And
  one instance can run models of several vendors (the `cursor` instance runs Grok models and
  could run others). So the levels file records the vendor of each model, and "another provider"
  compares the vendors of the two models. The code
  reviewer in every mode is from another vendor than the builder.

**His delivery mode rulings that version 2 dropped, restored:**

| Ruling | What it says | Here |
|---|---|---|
| 13 | Every review by another provider; fall back to the same provider if the other is not available | Kept. All four modes |
| 14 | On fallback, a fresh same-provider reviewer runs and the PR is marked "not cross-reviewed" | Kept |
| 15 | Which phases are reviewed by the other provider, per mode (the design doc and the plan among them) | Kept. The plan's review by the other provider is a step before his approval |
| 17 | Code goes to the other provider only from a repo he has allowed, asked once per repo | Kept. The workflow asks once per repository and records the answer |

**The rest of the delivery mode design stays as he ruled it.** This design changes only what
section 12 lists. Kept without change: ruling 1 and ruling 5 (how decisions and blockers are
asked in a batch mode), rulings 10 and 11, the settings `--decisions`, `--ui-evidence`, `--docs`,
`--brief`, `--findings`, `--local-checks` and `--review-at`, and the PR body lines "Skipped in
<mode>", which also carry ruling 14's "not cross-reviewed" mark.

- **Call.** The review of a plan or a design doc by the other provider (ruling 15) is done by
  the code reviewer role, at that role's level for the mode.
- **Call.** A fixing step, after a review finding, a failed check or his "changes needed", runs
  at the Builder row's level. Its limit is the mode's number of review rounds; past it, he is
  asked.

**Who assigns the work.** His words: the builder "picks up the tickets ... and then assign it to
sub-agents". With the workflow engine as coordinator (V1), the assigning is code, not a model:
the workflow reads the chunks and starts one builder agent per chunk, at the Builder row's
level, up to the mode's "agents at once". So the coordinator has no row and no model.

**Which stages each mode runs** (P2, "This table; poc builds first"). The cells are his settings
of 2026-12-17, with `yolo` as ruled in P1. `poc` keeps "build, then show"; its designer is used
only when he asks for a mock.

| Stage | critical | standard | yolo | poc |
|---|---|---|---|---|
| Align | Full | Full | Short | Short |
| Design (mock) | Detailed, approved before code | Rough, approved before code; detailed on request | Rough, approved before code | None by default: build, then show |
| Plan | Design doc, then plan; reviewed by the other provider | Plan; reviewed by the other provider | Short plan, with a cut list when a deadline is set; reviewed | Short plan; not reviewed |
| Tasks | Yes | Yes | Yes | Yes |
| Build | One task per PR | One task per PR | One PR per slice | One PR per slice |
| Tests | Test first, edge cases included | Test first | Core flows | Only logic that can break |
| Review | UI and code, up to 3 rounds | UI and code, 2 rounds | UI and code, 1 round | Code only, 1 round |
| His answer | Each PR | Each PR | Each PR | Each PR |

The roles table above is written in the order `critical`, `standard`, `poc`, `yolo`, as he saw
it when he corrected it.

## 4. Project setup

Outerkit is started per project. Setup ends in a confirmed, committed profile.

```
new repo:       interview, twelve topics -------------------+
                                                            v
existing repo:  script reads declared facts  ->  he confirms each point  ->  .outerkit/profile.json
                agent reads the code for the      and answers questions       (twelve headings)
                rest, a file and line each        on every gap                      |
                                                                                    v
                          one list: skills, plugins, MCP servers and guardrails proposed for
                          this project, each with a reason that cites a profile line
                                                                                    |
                                    his yes -> skills.json, guardrails.json, the roles table
```

**The twelve topics** (W8, "Twelve topics, each required"). The first nine are his; the last
three were added and accepted.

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

- He said it "interviews aggressively", twice. **Call:** each topic is followed up until he
  confirms an answer or says himself that it is not decided yet; a topic left "not decided yet"
  comes back at the next change to the profile.

**Existing repo** (answer 10: "Option A but follow up with confirmation and clarification
questions from the user"). Step one has no model: a script reads manifests, lock files,
framework configs, README headings, `docs/` and ADR titles, with file positions. Step two is the
agent, for what a script cannot see: the major flows of the product, rendering per route, auth,
the data layer. Each statement carries a file and line, or reads "not found, asking you". A
graph tool is used only when he names one for the project. Then he is shown the understanding,
confirms each point with the suggestion pre-selected, and is asked about every gap before the
profile is written.

- **Log files** (P7): the git log and any changelog, and application log files found in the
  repository. Application logs are read for structure only, never quoted, and skipped above a
  size limit, because they can hold secrets or personal data.

**From the profile to the project's tools** (W9, "Proposed with reasons, written on your yes").
One list: the skills and the guardrails proposed for the project, each on or off with a one-line
reason that cites a profile line. His yes writes `skills.json` and `guardrails.json`. A later
change to the profile brings the affected lines back.

- Suggestions cover skills, plugins and MCP servers (answer 11). The trusted pool is: skills in
  the three layers and the tracked inventory, plugins installed on the machine, MCP servers
  already configured. A second list, found by search, is marked not vetted.
- His words: "only then proceed with the suggestions and installing the skills and setting up
  the right workflow". A skill not yet on the machine is installed through `/khubaib:skill-add`,
  which vets it first. For a plugin or an MCP server, outerkit shows what to install and why,
  he installs it himself, and outerkit records it for the project (P4).
- **Call.** "Setting up the right workflow" at setup means writing the project's roles table to
  `config.json` for him to confirm. It does not set a mode (V6).
- **Skills that apply everywhere** (P8, "Five process skills, one per stage"). Marked `always` in
  the baseline layer: `superpowers:brainstorming` (Align), `superpowers:writing-plans` (Plan),
  `superpowers:test-driven-development` (Build), `superpowers:systematic-debugging` (when
  something fails), `superpowers:verification-before-completion` (before the PR). Each role's
  instructions name the one for its stage. A layer can still switch one off. They are a third
  party's skills, so `setup doctor` reports a provider where the plugin is missing.

**Linters** (L1, "Lint config proposed at setup, plus outerkit rules as a lint plugin"). His
words: code quality and anti-patterns "must go through linters wherever possible". In the same
list as the skills and guardrails, setup proposes the project's linter and its rules from the
stack, each with a reason, and writes them on his yes. His own code rules become rules of an
outerkit lint plugin: the React structure rules, and the `useEffect` rule below. They run in the
editor, the project's lint command, the commit hook and CI, for anyone who clones the repo. The
commit hook and CI run the project's lint command, which is part of the gate (section 1). Hooks
in each provider run it on the changed file after an edit as early feedback. Outerkit's hook
scripts stay only for what a linter cannot check. A disable comment needs a reason, and the
linter reports unexplained or unused disables.

- **`useEffect`** (L2, "Banned in components; only in a custom hook, with a reason"). The rule
  fails any `useEffect` or `useLayoutEffect` in a component file. Inside a `use-*.ts` hook file
  it is allowed only with a comment on that line saying what outside system it keeps in step
  with. A second rule flags known bad shapes anywhere: state set from props or other state, and
  an effect with no outside system in it.
- **Call.** For a TypeScript and React project the proposed linter is ESLint, since the React
  and React Hooks rule sets and custom rules are written for it. Which linter fits other stacks
  is proposed per stack at setup.
- **Open.** Which of outerkit's current backend and Postgres checks can move into a linter (a SQL
  linter for migrations, for example), and which stay as hook scripts.

**Asking him.** The provider's question tool where it has one. Where it has none: a
self-contained HTML file per set of questions in outerkit's state folder, never in the repo,
with no server and no port, and a "Copy answers" button (answer 13). Inside a workflow, a
question to him is a workflow question in the T3 Code app.

**Folder layout** (answer 14). React and Next.js keep the `react-practices` rules. For another
stack, the first project's setup asks him the layout once, with the framework's documented
default pre-selected, and saves it to his personal layer; later projects of that stack get it as
the suggested answer.

## 5. The workflow for each piece of work

"Every step enforced" (answer 5). The order below follows his words of 2026-12-19: align, plan,
tickets, build, the PR, review by another provider in a loop, CI green, his signal, merge or
fix.

```
Align -> Design -> Plan -> Tasks -> for each chunk, up to "agents at once":
                                      Build -> PR -> Review loop -> CI -> his answer -> merge
  ^        ^         ^
  +--------+---------+-- each ends on his approval, answered in the T3 Code app
```

| Stage | Role | What happens | Exit | Kind of check |
|---|---|---|---|---|
| Align | Planner | Brainstorm, gather context, ask until the agent's understanding matches his intent | He approved the alignment note, in the app | Real: the engine's record of his answer |
| Design | Designer | A mock at the level the mode sets. Not run in `poc` (P2). For work with no UI, the workflow asks him to allow skipping it, as for any stage (answer 5b), and that kind can become a learned rule | He approved the mock, in the app | Real, as above |
| Plan | Planner | The plan in the shape below; new dependencies researched; reviewed by the other provider where the mode says | He approved the plan, in the app | Real for the approval. Presence only for the plan's sections and its diagram |
| Tasks | Task creator | The plan broken into small chunks that can be delivered independently, one file each | Each chunk file holds acceptance criteria | Presence only. A script cannot check that chunks are independent |
| Build | Builder, one per chunk, in its own worktree | The agent works and checks itself against the chunk's criteria; retries per V8 | The chunk's acceptance checks pass | Real when CI re-runs them. The agent's own report is not trusted |
| PR | PR handler | A pull request for the chunk (or the slice, by the mode's PR size), from the template | The PR exists with the mode's evidence | Real: the PR and its body |
| Review | UI reviewer, code reviewer | The other provider reviews the PR. Findings go back to a fixing step and are checked again, for the mode's number of rounds | The review's typed result has no open finding, or he was shown what remains | Real for "a review ran and returned"; the judgement is the reviewer's |
| CI | PR handler | Wait for the PR's checks. If they fail, a fixing step runs and the wait starts again | Checks are green | Real: the git host |
| His answer | (he) | The workflow asks him in the app: the PR is green and ready, with its link. Choices: merge, changes needed with his reason, stop (V7) | His answer, in the app | Real |
| Merge or fix | PR handler | On merge it merges. On changes needed it hands his reason to a fixing step and asks again when CI is green | | |

**What counts as his approval** (V2, V7). Only an answer recorded as given in the T3 Code app.
Tested on his machine: an answer in the app is recorded as `answeredBy: "T3 Code Desktop"` with
a session and a time; an answer typed by command is recorded as
`answeredBy: "t3 workflow signal"`. The gate accepts only the first. Because agents act
with his GitHub login and have the `t3` command (O-approval-identity), this record is not treated
as proof that no agent answered.

**How a thread is tied to its work** (the second reviewer's point that nothing did this). The
workflow starts each role in its own git worktree on a branch it names for the work and the
role. The work is read from the branch, and each stage has a list of paths it may change: Align
through Tasks may change only the work's plan folder. The commit hook and CI check those paths.


**Work outside a workflow** (P5, "Every PR needs a stage record or your allowance"). He can work
locally however he likes. The required check on a pull request passes when the PR comes from a
workflow with its stage record, or when he has allowed that PR to skip the flow. His allowance
is given in the app and logged with its kind, so a kind allowed three times can become a learned
rule. In a plain session, hooks tell the agent that the repository uses the flow and how to
start it. The held rules and all guardrails apply in and out of a workflow.

**The plan's shape** (his words): the brief, the problem, the overall scope, functional and
non-functional requirements "following the standard engineering principles", and "what is the
end result going to look like", which is the acceptance criteria. Diagrams are used
"aggressively where they fit": architecture, flow, user journey, class.

- **Call.** The check is that each section exists and that the plan holds at least one diagram.
  A plan with headings and an empty diagram would pass. It is a presence check, and the
  dashboard labels it so.

**Dependencies** (his words): "go find the right dependencies, and not just one option, but
present 2-3 options ... explain the trade-offs, let the user decide". The planner does the
research in the Plan stage and writes one decision note per new dependency, with two or three
options, the trade-offs of each, and his choice.

- **Call.** A change to a dependency file without such a note is refused at commit and in CI.
- **Who installs** (P4). When he has approved the choice in the app, the safety guard lets an
  agent add exactly that package at that version, and still denies any other. The guard checks
  the workflow engine's record of his answer, not the note, since a note is a file an agent can
  write. A
  lock-file-only change with no new package needs no note.

**The plan folder** (W4, "A plan folder in the repo"). He named the complete plan and its
breakdown. The other entries are the writer's (**Call**):

```
docs/plans/2026-12-20-export-feature/
  plan.md                   the approved plan, with its diagrams          (his)
  tasks/                    one file per chunk: criteria, status, PR      (his)
    01-export-endpoint.md
  alignment.md              what was agreed in Align                      (Call)
  mocks/                    the mock files he approved                    (Call)
  decisions/                one note per new dependency                   (Call)
  mode                      the mode chosen for this work                 (V6)
```

Only the workflow hands out chunks, one builder per chunk, so two agents cannot hold the same
one. Version 2 said a chunk was "claimed by a commit"; the second reviewer showed that does not
hold across separate worktrees. Linear as a mirror is future work.

**The per-task loop** (V8, "Two tries, then one level up, then you"). An agent gets two tries at
a chunk. If its criteria are still not met, the workflow runs the chunk once on the next model
level. If that fails, the chunk stops and he is asked, with the criteria that failed and what
was tried. Other chunks go on meanwhile. The numbers are settings per mode. Where the builder is
already at `frontier`, there is no level up: after two tries he is asked.

**Mock levels** (answer 12). Rough: one static HTML file per screen with real labels, copy and
layout, grey boxes, no colours, no design tokens, no motion, the main state only. Detailed: a
clickable flow with the project's design tokens, loading, empty and error states, and the motion
that matters. The mode sets the level and he can ask for the other.

**The QA report** (answer 6). Criteria passed out of criteria, each pass linked to its evidence.
Confidence is the share checked by something a machine ran; the rest is listed as checked by
reading, or not checked and needing him. It is returned as typed data, so the gate reads fields
and CI re-runs the checks that can be re-run. **Call:** one report per PR, made in the
Review stage, since his answer is given per PR. It is what his requirements of 2026-12-17 on QA
(PD12 to PD14 in `product-direction.md`) ask for; in `critical` it comes with screenshots in the
PR and a notice to him to test by hand.

**The PR template.** His words: the PR "follows the predefined template. And that template needs
to be evolved as well, but I'll come back to it later." Left open as he said.

**Small work** (answers 5b and 5c). It starts strictest: no short path. Where a stage would stop
a piece of work, he may allow the skip for that work, and each allowance is logged with its
kind. After 3 allowances of one kind, outerkit proposes a rule in plain words; his yes, given in
the app, writes it to `learned-bypasses.json` in his personal layer. No rule writes itself.

- **Call.** A kind is made of facts a script can see: the stage skipped, the file types, the
  number of files in buckets (1, 2 to 5, 6 or more), and whether a dependency file or
  `.outerkit/` changed. Allowance counts are kept per repository.

## 6. The coordinator

"T3 Code workflows" (V1), after the live test he ruled.

- Outerkit ships one workflow definition for the flow of a piece of work. `setup` installs it
  into T3 Code's workflows folder, with his yes at install.
- It reads the roles table from the project's `config.json` and the mode from the work's plan
  folder, and starts each role as a step with that provider instance and model.
- Each builder runs in its own git worktree, inside a pool sized by the mode's "agents at once".
- His approvals are workflow questions. A run is held by the T3 Code server, not by an agent
  session.
- Outside T3 Code there is no orchestrated flow in this version: guardrails and layers still
  work, and the stages are followed by hand.

**Tested on his `t3 v0.1.16`, 2026-12-19:** a planner step on Claude returning typed data; a
stop for his approval and its record; two builders started in the same millisecond, each in its
own worktree and branch; a reviewer on Grok Build that saw both builders' commits; the run held
by the server.

**Tested on 2026-12-20:** a failed step pauses the run and goes on after `t3 workflow resume`; an
agent past its time limit is stopped and `agent.try` returns that as data; three agents started at
once, each in its own worktree; a workflow waited on a pull request's checks and merged it. A
store key set by `t3 workflow store set` let a failed step go on, so a store key is never a gate
for his approval (O-store-gate). A workflow's own merge acts as his GitHub account. No consent
question per repository appeared. He got a desktop notification for a pending question. Quitting
and reopening T3 Code during an agent step killed the agent's running command; the run and the
thread survived and the agent carried on in the same thread. A workflow cannot post a review: T3 Code has no review action. In the test's workflow file both builders were set to Claude and the reviewer to
Grok Build. Agents that T3 Code starts have the `t3` command, and on 2026-12-20 an agent listed runs
and open questions with it, so an agent can use every `t3 workflow` command.

**What it costs to rely on it,** from T3 Code's documentation: workflows are a "Labs" feature
and may change between versions; a workflow file lives in T3 Code's own folder, per machine, not
in the project; runs advance only while T3 Code is running; and he did not find the approval
screen without directions the first time.

## 7. Guardrails in each provider

- One core of gate scripts, behind a host edge that reads each provider's hook input and writes
  its reply in that provider's shape.
- Claude Code: outerkit's hooks, as today. Grok Build under T3 Code: the Cursor agent, hooks in
  `.cursor/hooks.json`, a `cursor` entry in the host edge. A hook was seen blocking a shell
  command there, and on 2026-12-20 a `preToolUse` hook blocked a file write. A hook answering
  `ask` was not honoured there (the write went through), so Grok Build gates deny with the reason
  (O-4-2).
- Codex and OpenCode: not used by him in T3 Code now. His stated assumption is that they follow
  the other two; the same live test is each one's first task.
- In Codex a gate never returns "ask": it denies with the reason, unless it can prove Codex's
  own prompt will show (gate G8).
- Proof: a row in the support table reads `verified` only on a `setup doctor --live` result,
  which runs a short T3 Code thread, trips one gate and reads the log.

## 8. Lessons

"In the layers, each approved by you" (W5). When a review, a QA report or a repeated allowance
shows a mistake, outerkit proposes a lesson in one sentence and where it belongs: the project's
rules, his personal rules, or a new guardrail. His yes writes it to `lessons.md` in that layer,
which every agent in every provider reads. Nothing is written without his yes. A Notion reading
copy is future work.

## 9. Dashboard, evals and the log

**Dashboard** (W6 "Local server, page saves directly", narrowed by V5). `setup dashboard` starts
a process on localhost. The page shows: the profile and the tools the project uses; each piece
of work with its stage and chunks; the modes and the roles table with the model each level maps
to; guardrails by layer; learned bypass rules and their use; lessons; when each guardrail last
fired per provider; the last eval run; and for each stage exit, whether it is a real check or a
presence check.

- The page saves the roles table directly: the level and provider of each role per mode, and
  agents at once.
- Switching a guardrail off, or loosening a learned bypass rule, is prepared on the page and
  never takes effect by the save alone (V5). **Call,** to make V5 and P6 agree: a switch in his
  personal layer takes effect after his approval in the app; a switch in a project layer is
  opened as a pull request to that project, and takes effect when it is merged, since project
  switches are read from the main branch. Switching one on follows the same two paths without
  needing an approval. A held rule cannot be switched at all.
- Every write is logged and shown in the next session's first line.
- **Call, from the second reviewer's list.** The server binds to localhost only; checks the
  `Host` header; takes its token in a request header, not in the address; allows no cross-origin
  requests; validates every write with the same code the command line uses; and writes
  `config.json` with a compare-and-set so two writers cannot overwrite each other.

**Evals** (W7, "Scenario evals by command, read from the log"). `setup eval` runs a small fixed
set of scenarios through T3 Code. Each is a prompt in a throwaway project, a mode, a provider
and the log lines that must appear. Pass or fail per scenario and provider. It runs when he asks
and before each release. CI keeps the unit and contract tests on every pull request, with no
model. No model judges a result. The first scenarios:

- code before a confirmed profile is stopped;
- a stage out of order is stopped at commit;
- in `poc` the designer role was started at the `low` level;
- a project rule beat a personal rule;
- a project switch that names a held rule was refused and reported;
- a guardrail a layer turned off was named in the session's first line.

**The log.** One line per decision, local, with ids and rule names and never prompt text or
paths. It gains decision values for: a stage refused, an allowance, a learned pass, a
switched-off guardrail, a refused switch, and a role started with its level and vendor. **Call:**
with several threads in one run, the send-back cap's marker and the allowance counter are keyed
by thread and by piece of work.

## 10. Roadmap

"A usable flow first, then the gate" (V3). Each stage gets its own implementation plan with
acceptance criteria, which he approves before it is built.

| Stage | What it delivers | Notes |
|---|---|---|
| 1. Foundations | State folder, host edge, log | Tasks F1, H1 and L1 of the plan of 2026-12-17, as written and reviewed twice. The log's list of decision values grows |
| 2. The flow, unenforced | (F3, "The thinnest end-to-end flow, everything else fixed") In: align, plan, tasks, builders in worktrees, a PR per chunk, review by the other provider, the wait for checks, a fixing step, his answer, merge; his approvals as questions in the app; the plan folder; the retry rule. Fixed: one mode (`standard`); one small roles file shipped with the workflow and edited by hand; the five always-on skills named in the role instructions. Installed by one documented step he approves | His first real use. Left out, each to its own stage: the mode question, the Design stage and mocks, the typed QA report, allowances, the gate, the dashboard. Its first task tests what the trial did not: a PR, the wait for checks, a merge, posting a review, a failed step, three agents at once |
| 3. The gate | The commit hook and the required CI check: allowed paths per stage, his approval as a review on the PR (F1), acceptance checks re-run; allowances for a PR outside the flow (P5) and for a skipped stage | Its first task: under whose account the workflow posts a review |
| 4. Grok Build guardrails | The same gates in Grok Build under T3 Code | Moved from second to fourth by V3 |
| 5. Config and modes | `config.json`, four modes, seven roles on three levels with vendors, agents at once, the mode question per piece of work, the session's first line, the send-back cap | Replaces tasks DM-1 to DM-4 of the plan of 2026-12-17. The second reviewer judged this to be two plans |
| 6. Layers | Baseline, personal folder, project folder; nearest wins; switches; held rules fixed; control files guarded; `setup show` | |
| 6b. Lint plugin | Outerkit's lint plugin with the React structure rules and the `useEffect` rules; the commit hook and CI run the project's lint command | From L1 and L2. **Call:** placed after layers so the plugin's rules can be switched like any guardrail. It can move earlier, since it does not need the flow |
| 7. Setup | The interview on twelve topics, the scan, the profile, the proposals; `setup` installs the workflow | |
| 8. Widen | The Design stage and mock levels, the typed QA report, dependency notes, learned rules, the search list, the question page | |
| 9. Visibility and learning | Dashboard, scenario evals, lessons | |
| Beside | The router's measured set; two sizes of brief; `setup doctor --live`; version and release; docs | As in the plan of 2026-12-17 |
| Later | Codex and OpenCode in T3 Code; a Linear mirror; a Notion copy of lessons | |

## 11. Coverage of the intended direction

Each point of `intended-direction.md` against this design. R1 to R35 are numbered as in
`product-direction.md`. R36 to R43 are requirements the first reviewer found in his words that
the numbering had missed. R44 is his part four, added on 2026-12-19. "Designed" means written here, not built. "Shown to work" says what a
live test on his machine has proven, so that "Yes" is not read as "will work".

| # | His point | Designed | Shown to work |
|---|---|---|---|
| R1 | New repo: aggressive interview on intent, problem, product, direction | Yes | Not built |
| R2 | Short-term against long-term scope | Yes | Not built |
| R3 | Tech stack, front end and back end; is there a backend, its shape | Yes | Not built |
| R4 | Monorepo or single repo | Partly: asked at setup; how one `.outerkit/` serves several packages is open | Not built |
| R5 | The CI/CD pipeline | Yes | Not built |
| R6 | The answers decide the skills and hooks | Yes | Not built |
| R7 | Existing repo: tech stack, log files, documents, major flows | Yes | Not built |
| R8 | Do not assume; explain, get corrections, interview again | Yes | Not built |
| R9 | Only then: suggestions, installing the skills, setting up the workflow | Yes: skills through `skill-add`; he installs plugins and MCP servers himself (P4) | Not built |
| R10 | Skills that apply to every project | Yes: five process skills marked `always` (P8) | Grok Build loaded an always-on rule and a skill copied into its user folders (2026-12-20) |
| R11 | Brainstorm, gather context, align | Yes | A planner step ran and returned a plan. Brainstorming and alignment were not run |
| R12 | New dependency: 2-3 options, trade-offs, he decides | Yes: a decision note, then the agent installs exactly what he approved (P4) | Not built |
| R13 | The plan: brief, problem, scope, requirements, acceptance criteria | Yes | Not built |
| R14 | Diagrams, "aggressively where they fit" | Partly: a rule, with a presence check only | Not built |
| R15 | He reviews the plan | Yes | His approval in the app was recorded |
| R16 | An agent makes small tickets, in a plan folder or an external tool | Yes, in the repo | Not built |
| R17 | Builder hands chunks to mid-level sub-agents; no hard-coded model | Partly: the workflow hands out chunks, not a builder model; he said "the builder ... assign it to sub-agents" | Two builders ran at once on Claude |
| R18 | Acceptance criteria per task; try again until met | Yes | Not built |
| R19 | A reviewer from another provider, configurable | Partly: vendors are compared per model; how the levels file is written is for the modes stage | A Grok Build reviewer ran after Claude builders |
| R20 | Review depth by mode | Yes | Not built |
| R21 | A PR template that evolves | Partly: left open, as he said he will come back to it | Not built |
| R22 | Wait for green CI, then tell him | Partly: the question is designed; he did not find "Needs you" without directions, and a desktop notification for a pending question arrived (2026-12-20) | A plan question reached him after 18 minutes; a PR-ready question was not run |
| R23 | He signals; the agent merges or fixes | Yes | A workflow merge was tested on 2026-12-20 |
| R24 | Several agents at once, set per mode | Yes: 3, 3, 4, 4 to start (P3) | Three at once tested on 2026-12-20 |
| R25 | Planner and designer on a frontier model, any provider, by mode | Yes, by the table he called "fine": frontier in `critical`, lower in lighter modes | A model per step worked |
| R26 | Mocks by a low-end model in a light mode | Yes | Not built |
| R27 | `sprint` renamed YOLO | Yes (P1) | Not built |
| R28 | A dashboard inside the project with its overall state | Yes | Not built |
| R29 | It shows the modes, the tools, and the model per step per mode | Yes | Not built |
| R30 | The named steps, with task creation and PR handling | Partly: the fixing step is a Call, at the builder's level | Not built |
| R31 | Memory and self-learning, so a mistake is not repeated | Partly: where lessons live is ruled (W5); what proposes a lesson, and how each provider reads the file, are open | Not built |
| R32 | Enforcement of workflows, modes and precedence | Partly: which of a mode's settings are enforced and which only advised is not written | Not built |
| R33 | Evals of the flows | Partly: the first scenarios test guardrails, modes and precedence; none tests the flow itself yet | Not built |
| R34 | Telemetry and events | Yes | Not built |
| R35 | Visibility in outerkit or its CI | Yes | Not built |
| R36 | The review "goes into a loop" | Yes: findings go to a fixing step and are checked again | Not built |
| R37 | Sub-agents "do the review and come back" per chunk | Yes: a PR and a review per chunk | Not built |
| R38 | The builder assigns tickets to sub-agents | Yes: the workflow hands out chunks | Two chunks were handed to two agents |
| R39 | "go find the right dependencies" | Yes: the planner researches in the Plan stage | Not built |
| R40 | "I'll come back to it later": which model, flow and provider; the modes; the PR template | Left open, as he said | |
| R41 | PR handling "listen to CI fixes" | Partly: a fixing step exists as a Call | Tested 2026-12-20: CI failed, the agent fixed on the same thread, the workflow merged only when green |
| R42 | A plan "following the standard engineering principles" | Partly: the sections are required; nothing checks the principle | Not built |
| R43 | "Interviews aggressively" as depth | Partly: the follow-up rule is a Call | Not built |
| R44 | Code quality and anti-patterns, `useEffect` named, "must go through linters wherever possible" | Yes (L1, L2) | Not built |

Count over the 44: 30 designed, 13 partly, 1 left open by his own words. The scoped review of
version 3 read it as about 28, 14 and 1; the rows it called overstated are now marked partly.

## 12. Earlier rulings this design changes

Stated so that nobody has to rediscover them. Each is his to confirm.

| Earlier ruling | What happens to it | By |
|---|---|---|
| Delivery mode ruling 2: the mode is per session, not stored in the project | Kept in intent: chosen once per piece of work, no project default | V6 |
| Delivery mode ruling 3: the fourth mode is named `sprint` | Replaced by `yolo`: ship fast, light on polish, with the deadline and cut list as an option | W2, P1 |
| Delivery mode ruling 4: the `mockup` knob (`poc` builds first, `sprint` shows at slice end) | Kept for `poc` ("build, then show"). `yolo` shows a rough mock before code | P2 |
| Delivery mode ruling 6: two tiers, `default` and `strong` | Replaced by three levels | W3 |
| Delivery mode ruling 16: outerkit's own runner for the other provider | Replaced by T3 Code workflows | W1, V1 |
| Delivery mode rulings 13, 14, 15, 17 | Kept | |
| "Held in every mode ... no override changes these" | Kept and made fixed in code | W11, V4 |
| O12 "Two folders in M2b, no more", O14 "Design it in M2c" | Replaced by section 2 | Answers 1 to 4 |
| D3 "Codex hooks first", and the order inside O2 | Replaced by section 10 | V3 |
| "Test Grok now, build it after the base" (2026-12-18) | Grok Build guardrails move from second to fourth | V3 |
| ADR 0003 and PR #38: no repository can weaken outerkit | Narrowed: a project layer can switch off any guardrail that is not held. PR #38's text is not changed yet | Answer 3b, W11, V4 |
| W6 "page saves directly" | Narrowed to the roles table | V5 |
| W11 "his personal layer may relax one" | Removed | V4 |
| P6 "disk for the roles table" and V5 "writes the roles table" | Narrowed for the reviewer rows: weakening review needs his approval | F2 |
| V7 "your answer is the recorded approval" | Kept, and carried to the git host as an approving review | F1 |

## 13. Not decided, and not known

Not decided:

- Whether "a project's own rules win where they are stricter" stays a held rule, now that the
  nearest layer wins anyway; and the words "unless the project says otherwise" in the rule that
  merge needs his word.
- Which of a mode's settings are enforced and which only advised.
- Monorepos: how one `.outerkit/` serves several packages.
- The PR template, and what he said he would come back to: which model, flow and provider; the
  modes.
- How a layer's rules and skills are linked into each provider (gate G3, after research).
- What proposes a lesson (a model step or a script).
- Workflows by task type (bug fix, feature, refactor, incident) beside the mode: whether a
  task type gets its own stage shape (stage 5) (F5).
- How a project sees and adopts a changed baseline without breaking (stage 6) (F5).
- The exit "not decided yet" for a setup topic, and the follow-up rule for "interviews
  aggressively": both are the writer's and are his to confirm.

Not known, to be tested:

- T3 Code workflows under failure, timeout, restart, more than two agents, the PR wait and the
  merge. Whether its notifications reach his devices.
- Whether the app's record of his answer can be produced by another route.
- Whether the workflow can post an approving review on a PR, and under whose account.
- Whether an agent can start, cancel or withdraw a workflow run or question with the `t3`
  command it has.
- Grok Build under T3 Code: whether a hook can block a file write, whether it has a question
  tool, whether a user-level hook file works, and whether rules text and the `always` skills
  load.
- Codex and OpenCode under T3 Code.

## 14. Risks

**Shown to him before he chose:**

- A cloned repository's `.outerkit/` can switch off any guardrail that is not held, with no
  trust step. The session's first line is the notice (answer 3b).
- T3 Code workflows are a Labs feature and may change; the workflow file is per machine; runs
  need T3 Code running (V1).

**The writer's view, not yet put to him:**

- "Every step enforced" with allowances and learned rules is the largest part of the product.
  A wrong stage exit blocks honest work until he allows it.
- Several stage exits can only be presence checks. The dashboard says which.
- This is a large product for one maintainer. Stage 2 is where it is first useful, and stages
  5 to 9 can each be stopped or reordered after it.
