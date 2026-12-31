# Outerkit: product design, version 3

**Status:** accepted by Khubaib, 2026-12-19, and approved with the plans on 2026-12-20 (O-approve-plans). On 2026-12-19, in his words: "Confirm, and write plans for stages
1 and 2 (Recommended)". Written by the plan evaluation session from his answers. Nothing here is
built. Each roadmap stage gets its own implementation plan, which he approves before anything in
it is built. Lines marked **Call** or **Open** below stay his to correct or decide. On
2026-12-20 this text was brought in line with every ruling in `product-direction.md`, after the
live tests of that day (O-X-1). His later rulings O-R1 to O-R22 on the points that text left
open were applied the same day. His rulings O-F1 to O-F8, after the final review, were applied
on 2026-12-20 as well.

**What it must match:** `intended-direction.md`, his description in his own words. He said: "the
plan needs to match it." Section 11 sets this design against it point by point.

**Version 3 replaces version 2.** Version 2 was read by two fresh reviewers on 2026-12-19. One
checked it against his words: "mostly" matches, 3 must-fix. One checked facts, feasibility and
the roadmap: "not ready to confirm", 6 must-fix. He then ruled on ten points (V1 to V8 in
`product-direction.md`, and two in private), after a live test of T3 Code's workflow engine on
his machine. Version 3 holds those rulings and the reviewers' other findings. He then settled
eight open points (P1 to P8). One fresh reviewer then read version 3: "yes after fixes", 3
must-fix, 16 should-fix, 9 consider. He ruled on three of its points (F1 to F3) and the rest are
fixed in this text. He then ruled on the milestone drafts, the lint plugin, the layers, setup,
the modes and the dashboard (the O-rows), and on what the tests of 2026-12-20 showed. **The
rewrite that applies those rulings has been read by nobody but its writer.**

**Sources.** His answers, in his words, in `product-direction.md`: the design interview (1 to
14), the workflow interview (W1 to W12), the rulings after the reviews (V1 to V8), the open
points he settled (P1 to P8), the fixes after the scoped review (F1 to F6), the linter rulings
(L1 to L3), the roles table, and the O-rows of the milestone rulings. His earlier rulings in
`owner-decisions.md` and `docs/delivery-mode.md`. Live tests on his Mac on 2026-12-18,
2026-12-19 and 2026-12-20, recorded in `owner-decisions.md`.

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
   request. A commit hook and a required CI check compare each change with its stage. The check
   is outerkit's reusable CI workflow, called by each project at a pinned commit, in a folder
   `gate/` with the check name `outerkit-gate` (O-3-8, O-call-3-1). It runs as two jobs: the gate
   job only reads data, and PR code runs only in a separate read-only job with no secrets
   (O-call-3-2). The local commit hook binds his own commits too, and a fault in the gate blocks
   every commit, his included, with no override (O-3-7). Any local git hook can be skipped with
   `git commit --no-verify`; the safety guard refuses that for agents it can see, and CI with
   branch protection is the check nobody can skip. In another repository of his, the caller
   workflow must run on `pull_request_target`, branch protection must pin the required check to
   GitHub Actions, and a live test PR that edits the caller must fail (O-F3).
   **How his approval is recorded** (O-approval-identity). Agents act on GitHub with his own
   login, so every agent PR is authored by his account. GitHub refuses his approving review on
   it ("Can not approve your own pull request"), and T3 Code workflows have no review action
   (tested 2026-12-20). So branch protection requires the CI checks only. It cannot require an
   approving review, and GitHub cannot prove that he approved a PR. His approval is a workflow
   `ask` answered in the T3 Code app. The workflow attaches the stage record to the PR, listing
   his approvals with their times (the record's home is in section 5). A store key or a signal
   is never a gate for his approval (O-store-gate).
3. **Hooks in each provider warn early** and block what they can see. They can be bypassed from
   the shell, so nothing rests on them alone. Every deterministic check runs both in the local
   lint or pre-commit hook and in CI, whichever provider made the change. A local check can be
   skipped and CI cannot, so CI always repeats it. There is no provider-specific enforcement path
   (O-4-3).

## 2. Layers

| Layer | Where it lives | Who changes it |
|---|---|---|
| Baseline | Outerkit's repo, installed by `setup`; its rules are in `plugins/khubaib/rules/` (O-S2-46). Outerkit has a version number, set before this stage is built (O-call-C6-10) | Outerkit's maintainers, by pull request |
| Personal | `~/.config/outerkit/personal/` (or under `$XDG_CONFIG_HOME`): `skills/`, `rules/`, `guardrails.json`, `lessons.md`. There are no personal hook scripts for now: personal guardrails live as lint rules in his shared config (O-F6). It is a private git repository of his; his personal parts leave outerkit's public repository once it works (O-6-8) | He, by adding or removing files (answer 2) |
| Project | `.outerkit/` at the repo root, committed: `profile.json`, `config.json`, `rules/`, `skills.json`, `guardrails.json`, `lessons.md`, `design/`, `outerkit.lock`. In a monorepo each package may have its own `.outerkit/`; the nearest one by path wins, above the repository root's, and wins for the whole folder (O-7-2, O-R15) | A commit. `outerkit.lock` is written only by `setup` and `outerkit update`. A gate stops an agent from editing the folder without his approval, in every mode (answer 1). One exception: the designer role may write under `.outerkit/design/` (O-R8) |

- `setup` discovers what the personal folder holds and reaches every provider he uses as
  described below.
- His current personal parts (his marking of 2026-12-17) move to the personal folder once. A
  moved skill takes a plain name, and references to it are updated in the same PR (O-R16).
- Removing a file from the personal folder and running `setup` removes it from every
  provider (O-C1).
- Links into the personal folder are created only after his yes at a terminal prompt, and are
  refused from a script or an agent (O-call-C6-12).
- Outerkit's code for layers is flat files in `plugins/khubaib/lib/` (O-call-C6-0).

**How a layer reaches each provider** (O-6-7-result, after the live test of 2026-12-20). Claude
Code loads a skill linked into its user folder, so `setup` links a layer's skills there. Grok
Build ignores linked files but loads plain copies in its user skills and rules folders, so
`setup` copies skills and rules there. A project's `rules/` reach providers the same way as a
layer's: links for Claude Code, copies for Grok Build (O-R16). `outerkit update` rewrites the
copies, and the `setup` check flags a copy that has drifted. Grok Build loaded nothing from a project's own `.cursor`
folders.

**Who wins** (answers 3 and 3b). "Nearest always wins": project over personal over baseline. A
rule file in a nearer layer replaces the file of the same name in a farther layer (O-6-5). "No
trust step, narrow ADR 0003": a repository's `.outerkit/` is honoured as soon as the repo is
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
| The quality guards on edit and on commit: eleven ids are held (O-6-9, O-S2-41, O-S2-191), the lint disable check before an edit among them | A hook after the edit (it reports, it cannot prevent), and the commit hook and CI (they block) |
| Existing tests pass and CI is green before merge | The repository's branch protection (required CI checks), and the workflow's wait for checks |
| Merge needs his word, in every mode except `yolo` (his ruling of 2026-12-19: "Agents merge into main in yolo", O-yolo-merge) | The workflow's question, answered in the app (V7). GitHub cannot prove his answer (O-approval-identity). In `yolo` the workflow merges each slice PR when CI is green, and the one review runs at the end of the run (O-R2) |
| No claim without a check | Text only. No script can check it |
| Review findings are shared with him | Text, and the review step's typed result reaching his question |
| Security findings go to him privately | Text only |
| A workflow agent returns its questions as data (O-S2-83) | A hook on each prompt and subagent start (it instructs, it cannot prevent) |

"A project's own rules win where they are stricter" left the held list, since no script can
judge it (O-6-9).

**Switches** (answer 4). Every guardrail and skill has a fixed id. A layer's `guardrails.json`
lists ids as `on` or `off`, and `skills.json` does the same for skills; the nearest layer that
names an id decides it. The file shape is `{"version": 1, "switches": {"<id>": "on" or "off"}}`
(O-call-C6-1). The line outerkit adds to every prompt names every guardrail that is off and the
layer that turned it off (O-call-5-11). `setup show` and the dashboard show what is in force and
from where. The switch list is rebuilt when the project `.outerkit/` or personal files change on
disk (O-call-C6-6).

- An invalid layer file is ignored: none of its switches apply, the error is shown in the
  session line, and checks fail until it is fixed. Other layers apply (O-call-C6-3).
- Outside a git repository there is no project layer; outerkit says so and continues with the
  other layers (O-call-C6-5).
- A switch that names an unknown id is treated like an invalid file: the file is ignored and
  the error shown, naming the id and the file (O-R13, O-call-C6-3). A project file written for
  another outerkit version may name an id that no longer exists; the error says so.
- **The project lock** (O-project-lock, O-call-C6-4). `.outerkit/outerkit.lock` records the
  outerkit and baseline versions, and every skill, plugin and MCP server the project uses with
  its source and version, and a `declined` list of proposals he refused (O-call-C7-8). CI checks
  switch names against it, and his machine checks that what is installed matches it. There is no
  `tools.json` (O-call-C7-6). Only `setup` and `outerkit update` write it. Agents cannot.
- **A changed baseline** (O-6-1). The lock holds the baseline version the project was set up
  against. The line added to every prompt says when the installed baseline differs, and he adopts
  it with a command after reading the diff. Rule changes come only through `outerkit update`
  (O-8-3).
- The `always` mark on a skill is a key in the existing `skill-inventory.json` (O-6-2).

**Control files** (V4, O-6-6). The safety guard refuses agent writes it can see to the whole
`.outerkit/` folder, to the whole personal folder, to the stage record and to the record of a
work's mode. The one exception is the designer role, which may write under `.outerkit/design/`
(O-R8); the guard knows the thread's role from the marker file (O-F5). Plan-folder `mode` files
are on the guard's protected list. A `mode` file is written before the plan PR merges, and any
later PR that changes it fails CI (O-F2, which rewords O-R7). The denial names the file and says the change is his
(O-call-C6-9). Only the workflow writes the stage record and the mode. Every change to a control file is shown in the
next session's first line and on the dashboard, his own changes included (O-call-C6-8).

**Which copy is in force** (O-6-3/4, which replaces P6). Every project setting, the skill list,
the profile, `rules/` and `lessons.md` is read from the files on disk, never from the main
branch. Builders run in worktrees, so hooks and the workflow read the main checkout's
`.outerkit/`, found through the marker file, whether or not it is committed (O-F7, which
narrows this ruling). Protection rests on the guard over the whole `.outerkit/` folder and on the commit hook
and CI. An agent's shell edit that the guard does not see takes effect at once; he was told this
before he chose. In CI the PR's own files are read, and locally the main checkout's files (O-call-C6-11, O-F7).
The roles table is saved from the dashboard at once, for the rows that only choose how work is
done: planner, designer, task creator, builder, PR handler and agents at once. The reviewer rows
steer the review itself, so a change that weakens review takes effect only after his approval in
the app (F2, "Weakening a reviewer needs your approval; the rest stays free"): lowering a
reviewer's level, setting a reviewer to none, or changing a reviewer to the builder's own
provider. Raising a reviewer needs no approval. Until approved, the last approved reviewer
settings stay in force. The store holds the value only; his answer in the app is the approval
(O-R4, O-store-gate). The first run in a repository asks him once to approve the reviewer rows
(O-call-5-9).

## 3. Modes, roles and model levels

**Modes** (P1, "Ship fast, light on polish; deadline optional"). `critical`, `standard`, `yolo`,
`poc`. `yolo` replaces `sprint`: real, kept code delivered quickly without careful UI, with a
low-end model for mocks, a mid-level UI reviewer, one review round and slices instead of single
tasks. He described it as the mode for a quick feature that agents build overnight with minimal
input from him (O-3-2). In `critical`, `standard` and `poc` he reviews and merges each PR
himself. The deadline and its cut list (his ruling 7) stay as an option of `yolo`. The question
offers four choices: no deadline, 24 hours, 48 hours, or another end time he types
(O-call-5-6). `poc` stays the throwaway experiment.

**The active mode** (V6, "Chosen once per piece of work"). When a workflow run starts it asks
him the mode, with the mode he last used in the repository pre-selected. The answer holds for
every role in that run and is written in the work's plan folder, in the plan PR before it merges (O-F2), in a small JSON file `mode`
that holds the mode and an optional deadline end time. Older readers still accept the bare word
(O-call-5-7). Nothing in the project's config names a default mode. A plain session outside a
workflow is asked at its start, as his ruling 2 of 2026-12-17 says. One `modes.json` in the
repository holds the mode table; it is copied beside the installed workflow, and a CI test fails
if the copies differ (O-5-1). A project with no config file stops the run with a message that
names the file and how to create it (O-call-5-5).

**Roles and levels** (W3). Seven roles and three levels. This table is the starting preset. He
corrected one cell (the builder in `critical`) and called the rest "fine".

| Role | critical | standard | poc | yolo |
|---|---|---|---|---|
| Planner | frontier | frontier | mid | frontier |
| Designer (mocks) | frontier | mid | low | low |
| Task creator | mid | frontier (O-S2-4) | low | mid |
| Builder (one agent per chunk) | frontier | mid | mid | mid |
| UI reviewer | frontier | frontier | none | mid |
| Code reviewer | frontier | mid | mid | mid |
| PR handler | low | low | low | low |

- **Agents at once** (P3, "3, 3, 4, 4"): `critical` 3, `standard` 3, `yolo` 4, `poc` 4 to start.
  A setting per project. Three at once is tested in T3 Code (2026-12-20).
- Every cell is configurable per project, in `.outerkit/config.json` and on the dashboard (W3).
  The old per-mode builder and reviewer settings are removed; the roles table is the one place,
  and `effort` stays (O-call-5-2).
- The mapping from a level to a model lives in one `levels.json`, with an entry per provider
  instance (O-call-5-3), and no model name is written anywhere else (his "No hard coding what
  model"). `/khubaib:mode` prints each role's level and the model it maps to, read from that
  file (O-call-5-10).
- **The provider of the reviewer.** His delivery mode ruling 13: every review is done by a
  different provider than the one that did the work. T3 Code's `--provider` takes an instance id
  (`claudeAgent`, `cursor`), which is not a vendor, and one instance can run models of several
  vendors. So the levels file records the vendor of each model, and "another provider" compares
  vendors (Anthropic, OpenAI, Google and so on), not provider instances (O-call-5-8). The code reviewer in every mode,
  `poc` included, is from another vendor than the builder (O-G1; delivery mode rulings 13 and 15).
- **The level for a retry** is the next level above the builder's, on the same provider. At
  `frontier` there is none (O-call-5-4).

**His delivery mode rulings that version 2 dropped, restored:**

| Ruling | What it says | Here |
|---|---|---|
| 13 | Every review by another provider; fall back to the same provider if the other is not available | Kept. All four modes |
| 14 | On fallback, a fresh same-provider reviewer runs and the PR is marked "not cross-reviewed" | Kept (F4). For a reviewer that fails in any way he is asked first (O-S2-8, O-S2-169) |
| 15 | Which phases are reviewed by the other provider, per mode (the design doc and the plan among them) | Kept. The plan's review by the other provider is a step before his approval |
| 17 | Code goes to the other provider only from a repo he has allowed, asked once per repo | Kept (F4). The workflow asks once per repository and records the answer |

**The rest of the delivery mode design stays as he ruled it.** This design changes only what
section 12 lists. Kept without change: ruling 1 and ruling 5 (how decisions and blockers are
asked in a batch mode), rulings 10 and 11, the settings `--decisions`, `--ui-evidence`, `--docs`,
`--brief`, `--findings`, `--local-checks` and `--review-at`, and the PR body lines "Skipped in
<mode>", which also carry ruling 14's "not cross-reviewed" mark. In a workflow, batched
questions are asked one after another at slice end, each its own entry with a short brief
(O-5-8). Until an evidence publisher exists, no UI evidence images are published and the PR says
"UI evidence: not produced"; the publisher is its own later milestone (O-5-6). The session's
first line lists roles set to none and reviews that ran with the same vendor (O-5-7).

- The review of a plan or a design doc by the other provider (ruling 15) is done by
  the code reviewer role, at that role's level for the mode (O-C2).
- A fixing step (O-C3), after a review finding, a failed check or his "changes needed", runs
  at the Builder row's level. Its limit is the mode's number of review rounds; past it, he is
  asked.

**Who assigns the work.** His words: the builder "picks up the tickets ... and then assign it to
sub-agents". With the workflow engine as coordinator (V1), the assigning is code, not a model:
the workflow reads the chunks and starts one builder agent per chunk, at the Builder row's
level, up to the mode's "agents at once". So the coordinator has no row and no model.

**Which stages each mode runs** (P2, "This table; poc builds first"). The cells are his settings
of 2026-12-17, with `yolo` as ruled in P1 and the O-yolo rows. `poc` keeps "build, then show";
its designer is used only when he asks for a mock.

| Stage | critical | standard | yolo | poc |
|---|---|---|---|---|
| Align | Full | Full | Short | Short |
| Design (mock) | Detailed, approved before code. `design.md` in the plan folder, written by the planner before `plan.md` (O-5-3) | Rough, approved before code; detailed on request | Rough, approved before code | None by default: build, then show. When he asks for a mock it is rough by default, detailed on request (O-call-C8-1) |
| Plan | Design doc, then plan; reviewed by the other provider | Plan; reviewed by the other provider | Short plan, with a cut list when a deadline is set; reviewed | Short plan; not reviewed |
| Tasks | Yes | Yes | Yes | Yes |
| Build | One task per PR | One task per PR | One PR per slice | One PR per slice |
| Tests | Test first, edge cases included | Test first | No new tests; existing tests must still pass (O-yolo-tests) | Only logic that can break |
| Review | UI and code, up to 3 rounds | UI and code, 2 rounds | UI and code, one review over everything at the end of the run; each slice PR merges on green CI before it, and the review's fixes go in a last PR (O-yolo-review, O-R2) | Code only; each slice PR gets one round (O-5-5) |
| His answer | Each PR | Each PR | None per PR: agents merge each slice PR into `main` when CI is green (O-yolo-merge, O-R2) | Each PR |

**What `yolo` sets beyond the table** (the O-yolo rows). Questions are batched and asked at the
end of each slice, with short briefs (O-yolo-decisions, O-yolo-brief). Builders write no new
tests. The writer's reading of that ruling, his to correct: the held rule "existing tests pass
and CI is green before merge" still applies, so tests that already exist must pass
(O-yolo-tests). UI evidence is the main state of each screen, with one pass for viewports and
themes at the end (O-yolo-ui). Local checks before a push cover the touched packages only; CI
checks everything (O-yolo-local). Documentation is written at the end (O-yolo-docs). Findings
outside the task are listed once at the end (O-yolo-findings). Subagent effort is high
(O-yolo-effort).

The roles table above is written in the order `critical`, `standard`, `poc`, `yolo`, as he saw
it when he corrected it.

## 4. Project setup

Outerkit is started per project. Setup ends in a confirmed, committed profile. A workflow
refuses to start in a repository with no confirmed profile (O-9-1/3). Setup creates a
fixed layout (the command that does it is named in its PR, O-R20): `.outerkit/design/` for design tokens and mocks, the evidence screenshots under
the work's plan folder, and the plan folder itself. Nothing about these is asked or searched for
later (O-8-1/4/5). Mocks stay in `.outerkit/design/`; stage 5 creates the folder if setup has
not (O-R8). After setup, the files it wrote go through a PR he merges, and `setup profile
review` compares with the last committed profile (O-R18).

The interview runs in two places on one shared core: as a Claude Code skill and command for
plain sessions, and as a T3 Code workflow inside T3 Code. In the workflow his confirmation is
recorded as given in the app. In a plain session it is not provable (O-7-1). Setup uses the
model of the session it runs in, not a role from the roles table (O-7-4).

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
three were added and accepted. The wording of the twelve questions is as drafted and adjusted in
the PR (O-call-C7-1).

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

- He said it "interviews aggressively", twice. Each topic is followed up until he
  confirms an answer or says himself that it is not decided yet. A topic left "not decided yet"
  is asked again at the next change to the profile (O-call-C7-2).

**Existing repo** (answer 10: "Option A but follow up with confirmation and clarification
questions from the user"). Step one has no model: a script reads manifests, lock files,
framework configs, README headings, `docs/` and ADR titles, with file positions. Its detection
rules are a reviewable data table, starting with the drafted rows (O-call-C7-4). Step two is the
agent, for what a script cannot see: the major flows of the product, rendering per route, auth,
the data layer. Each statement carries a source, or reads "not found, asking you". A source is a
file and line, a commit id, or a log file and line range, never quoted text (O-call-C7-3,
O-7-5/7). A graph tool is used only when he names one for the project. Then he is shown the
understanding, confirms each point with the suggestion pre-selected, and is asked about every
gap before the profile is written.

- **Log files** (P7): the git log and any changelog, and application log files found in the
  repository. Application logs are read for structure only, never quoted, and logs above 5 MB
  are skipped and named with their size (O-call-C7-5), because they can hold secrets or personal
  data.

**From the profile to the project's tools** (W9, "Proposed with reasons, written on your yes").
One list: the skills and the guardrails proposed for the project, each on or off with a one-line
reason that cites a profile line. His yes writes `skills.json` and `guardrails.json`. A later
change to the profile brings the affected lines back. A data table maps profile facts to
proposals with reasons, an agent proposes for gaps, and one validator checks every line
(O-7-3).

- Suggestions cover skills, plugins and MCP servers (answer 11). The trusted pool is: skills in
  the three layers and the tracked inventory, plugins installed on the machine, MCP servers
  already configured. A second list is found by a web search each time and marked not vetted
  (O-8-5).
- His words: "only then proceed with the suggestions and installing the skills and setting up
  the right workflow". Proposals name skills already on the machine. For a new skill, he installs
  it and `skill-add` then vets and records it (O-7-6). For a plugin or an MCP server, outerkit
  shows what to install and why, he installs it himself, and outerkit records it in the project
  lock (P4, O-call-C7-6). A refused proposal is remembered in the lock's `declined` list and not
  offered again unasked (O-call-C7-8).
- "Setting up the right workflow" at setup means writing the project's starting roles table to
  `config.json` for him to confirm. It does not set a mode (V6, O-call-C7-7).
- **Skills that apply everywhere** (P8, "Five process skills, one per stage"). Marked `always` in
  the baseline layer: `superpowers:brainstorming` (Align), `superpowers:writing-plans` (Plan),
  `superpowers:test-driven-development` (Build), `superpowers:systematic-debugging` (when
  something fails), `superpowers:verification-before-completion` (before the PR). Each role's
  instructions name the one for its stage. A layer can still switch one off. They are a third
  party's skills, so `setup doctor` reports a provider where the plugin is missing. Grok Build
  loaded an always-on rule and a skill copied into its user folders (2026-12-20).

**Linters** (L1, L3, O-lint-shape). His words: code quality and anti-patterns "must go through
linters wherever possible". Anything that can be enforced deterministically is enforced by a
linter or in CI, whichever fits, and a skill stays the advice beside it (L3). In the same list as
the skills and guardrails, setup proposes the project's linter and its rules from the stack,
each with a reason, and writes them on his yes. The lint config lines are shown to him and
applied through the flow as a normal reviewed change (O-7-5/7). Outerkit's core stays
language-neutral, and a stack without rules of his gets its standard linter at setup
(O-call-6b-1).

- **The shape** (O-lint-shape, O-call-6b-5, O-call-6b-7). One shared ESLint config package turns
  on existing rules that match his React rules. A small outerkit plugin, published to the npm
  registry with his go for each release (O-6b-2), holds five custom rules
  (O-S2-55): `outerkit/one-component-per-file` (holds the small-component
  allowance), `outerkit/no-unnamed-effect`, `outerkit/effect-needs-outside-system`,
  `outerkit/no-barrel-index` (holds the exceptions) and `outerkit/use-tw-merge` (classes joined
  only through `twMerge` or `cn`, others listed per project). Generic checks such as import
  cycles come from a maintained import plugin, and he picks each package and version (O-6b-1).
  A component file is defined as the existing guard defines it, so the lint rules and the hook
  agree (O-call-6b-6).
- **Where it runs.** The nearest `package.json`'s `lint` script, in the commit hook, in the hook
  after an edit and in the gate's CI job, so branch protection requires it (O-6b-8/9,
  O-call-6b-11). An agent's commit is blocked when lint fails or the hook breaks; after an edit
  it warns (O-call-6b-12). Every ESLint rule fails the build. knip reports dead exports in CI
  without failing (O-call-6b-10). A CI script checks file placement across the repository on
  every PR; it is not shown in the editor (O-6b-5). The plugin's own tests run in a separate
  workflow file, `lint-plugin.yml`, and `ci.yml` is unchanged (O-call-6b-4).
- **Disables.** Nobody may disable a lint rule, him included (O-S2-28). The shared config ignores
  every disable comment, and lint fails on one. The Claude Code and Grok Build edit hooks deny any
  agent edit that adds a disable comment (O-6b-1, O-R5).
- **Existing projects.** The linter reports every violation, old and new. There is no baseline
  and no suppression list. When a project adopts it, he is asked to have the violations fixed
  (O-6b-10).
- **Hooks that stay.** The four React hook checks keep running until a task after stage 7:
  once he confirms every project has the linter, one PR removes the hook checks (O-R12). Until
  then a rule exists in two places and both must give the same verdicts (O-6b-3). The reply and question checks and the skill router stay hooks, since no
  linter or CI can see what an agent says (O-call-6b-3). React rule 8 (form building blocks)
  stays skill advice (O-call-6b-2).
- **`useEffect`** (L2, O-6b-6/7, O-call-6b-8). The lint config fails any `useEffect` or
  `useLayoutEffect` in a file other than a `use-*.ts` hook. Inside a hook file it is allowed
  only when the effect's function has a name that says what outside system it keeps in step with
  (O-S2-29). Known bad shapes (state set from props or other state) come from
  the existing plugin's strict config. The custom rule flags an effect that only calls setters,
  local functions and pure built-ins, by syntax.
- **Database and backend checks** (O-6b-4, second row). Before commit and in CI: squawk
  (migration safety), sqlfluff (SQL style), a secrets scanner, Semgrep and typescript-eslint
  rules for string-built SQL and swallowed errors, run by a pre-commit hook runner. In CI against
  a migrated database: a pgTAP row-security test and Supabase's advisors. Outerkit's "new table
  without row security" rule is kept for commit time. Each package and version is his to pick,
  and the swallowed-error rules have to be written and tested. Setup proposes these checks to
  a project with a database, as proposals he accepts or declines; declined ones go in the
  lock's `declined` list (O-R17).

**Asking him.** The provider's question tool where it has one. Where it has none: a
self-contained HTML file per set of questions in outerkit's state folder, never in the repo,
with no server and no port, and a "Copy answers" button (answer 13). Its text is a header line
and then one line per answer, and a wrong question set is rejected (O-call-C8-9). Inside a
workflow, a question to him is a workflow question in the T3 Code app.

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
| Align | Planner | Brainstorm, gather context, ask until the agent's understanding matches his intent | He approved the alignment note, in the app | The engine's record of his answer. GitHub cannot prove it |
| Design | Designer | A mock at the level the mode sets. Not run in `poc` unless he asks (P2). For work with no UI, the workflow asks him to allow skipping it, as for any stage (answer 5b; the skip question itself is built later, O-3-6) | He approved the mock, in the app | As above |
| Plan | Planner | The plan in the shape below; new dependencies researched; reviewed by the other provider where the mode says | He approved the plan, in the app | The engine's record for the approval. Presence only for the plan's sections and its diagram |
| Tasks | Task creator | The plan broken into small chunks that can be delivered independently, one file each | Each chunk file holds acceptance criteria | Presence only. A script cannot check that chunks are independent |
| Build | Builder, one per chunk, in its own worktree | The agent works and checks itself against the chunk's criteria; retries per V8 | The chunk's acceptance checks pass | Real when CI re-runs them. The agent's own report is not trusted |
| PR | PR handler | A pull request for the chunk (or the slice, by the mode's PR size), from the template | The PR exists with the mode's evidence | Real: the PR and its body |
| Review | UI reviewer, code reviewer | The other provider reviews the PR. Findings go back to a fixing step and are checked again, for the mode's number of rounds | The review's typed result has no open finding, or he was shown what remains | Real for "a review ran and returned"; the judgement is the reviewer's |
| CI | PR handler | Wait for the PR's checks. If they fail, a fixing step runs and the wait starts again | Checks are green | Real: the git host. Tested 2026-12-20 |
| His answer | (he) | The workflow asks him in the app: the PR is green and ready, with its link. Choices: merge, changes needed with his reason, stop (V7). Not asked in `yolo` | His answer, in the app | The engine's record of his answer |
| Merge or fix | PR handler | On merge it merges, acting as his GitHub account. On changes needed it hands his reason to a fixing step and asks again when CI is green. In `yolo` it merges each slice PR when CI is green (O-yolo-merge, O-R2) | | |

**The stage record** (O-3-1). Approvals up to the plan live in a file in the plan folder, merged
to `main` by the plan PR he approved. A chunk PR's own final approval is a marked PR comment
written by the workflow. Field names are as drafted and reviewed in the milestone's PR
(O-call-3-4). The QA report travels as an optional `qa` key in the stage record; CI re-runs its
checks and its results are what count (O-call-C8-10). A `yolo` stage record carries no merge
approval; the gate reads the mode (O-R3).

**What counts as his approval** (V2, V7, O-approval-identity). Only an answer recorded as given
in the T3 Code app. Tested on his machine: an answer in the app is recorded as
`answeredBy: "T3 Code Desktop"` with a session and a time; an answer typed by command is recorded
as `answeredBy: "t3 workflow signal"`. The gate accepts only the first. Agents act with his
GitHub login and have the `t3` command, which they can use for every `t3 workflow` command, so
this record is not treated as proof that no agent answered. A store key or a signal is never a
gate (O-store-gate). The record is not treated as proof that no agent answered (O-approval-identity).

**How a thread is tied to its work** (the second reviewer's point that nothing did this). The
workflow starts each role in its own git worktree on a branch it names for the work and the
role. The work is read from the branch, and each stage has a list of paths it may change: Align
through Tasks may change only the work's plan folder. A build may change anything except
`.outerkit/`, the gate, CI workflows, and other chunks' files (O-3-3), and also dependency
manifests and lock files, environment and secrets files, and the project's lint and test
configuration (O-call-3-3b). The commit hook and CI check those paths. A hook on either provider
knows that a thread belongs to a workflow by a marker file in the worktree's git folder (O-S2-61),
which the workflow step writes with the plan folder's path and the thread's role (O-R11, O-F5);
no marker means the thread is not part of a workflow. The marker file is guarded, so agents
cannot edit it. The marker decides first, and the work's `mode` file, a protected control file,
is then read from the plan folder it names (O-5-4-result).

**Acceptance checks** (O-3-4). Each criterion may carry a `check:` command that CI runs.
Criteria without one are listed as not re-run. The full test suite and lint always run. There is
no second check format (O-call-C8-8).

**Work outside a workflow** (P5, "Every PR needs a stage record or your allowance"). He can work
locally however he likes. The required check on a pull request passes when the PR comes from a
workflow with its stage record, or when he has allowed that PR to skip the flow. In a plain
session, hooks tell the agent that the repository uses the flow and how to start it. The held
rules and all guardrails apply in and out of a workflow. GitHub refuses an author's approval of
his own PR (O-approval-identity), so his approval on GitHub cannot be the allowance (O-3-5).
Outerkit starts a one-question workflow for that PR, and his answer in the app is the allowance
(O-R1).

**Tracking** (O-3-6, O-track, O-F1). Each feature has its own file, `docs/plans/status/<work>.md`,
with its state (planned, in progress, shipped, blocked with the reason) and its PRs. Each chunk
PR updates only its own row, and the file is written on merge, so parallel chunk PRs do not
collide. `docs/plans/STATUS.md` lists every feature and is generated from those files on read by a command the workflow and
the dashboard run, and is never committed (O-G2). Only the workflow writes the status files. The workflow puts the status into each
role's brief, so no agent has to remember to read it. It is built in stage 2, and stage 3's gate
lists the status files as paths only the workflow writes (O-R10, O-F1).

**The plan's shape** (his words): the brief, the problem, the overall scope, functional and
non-functional requirements "following the standard engineering principles", and "what is the
end result going to look like", which is the acceptance criteria. Diagrams are used
"aggressively where they fit": architecture, flow, user journey, class.

- The check (O-C4) is that each section exists and that the plan holds at least one diagram.
  A plan with headings and an empty diagram would pass. It is a presence check, and the
  dashboard labels it so.

**Dependencies** (his words): "go find the right dependencies, and not just one option, but
present 2-3 options ... explain the trade-offs, let the user decide". The planner does the
research in the Plan stage and writes one decision note per new dependency, with two or three
options, the trade-offs of each, and his choice. The note is
`docs/plans/<work>/decisions/NN-<package>.md` and ends with `Chosen: name@version`
(O-call-C8-3).

- A note is needed only for an added package or a changed version (O-call-C8-4). A dependency
  file without such a note is refused at commit and in CI. The dependency-file protection lifts
  for exactly the approved package and version, checked against the note's `Chosen:` line
  (O-R6). A dependency file the check cannot
  read makes the check fail visibly until that kind is supported (O-call-C8-5).
- **Who installs** (P4, O-8-2, O-call-C8-6). When he has approved the choice in the app, the
  safety guard lets an agent add exactly that package at exactly that version, and still denies
  any other. The guard asks T3 Code for his recorded answer, not the note, since a note is a file
  an agent can write. If a test shows a hook cannot read it, this returns to him. A lock-file-only
  change with no new package needs no note.

**The plan folder** (W4, "A plan folder in the repo"). He named the complete plan and its
breakdown. Each entry cites its row:

```
docs/plans/2026-12-20-export-feature/
  plan.md                   the approved plan, with its diagrams          (his)
  tasks/                    one file per chunk: criteria, status, PR      (his)
    01-export-endpoint.md
  alignment.md              what was agreed in Align                      (O-C5)
  design.md                 the design doc, in critical                   (O-5-3)
  decisions/                one note per new dependency                   (O-call-C8-3)
  mode                      JSON: the mode, an optional deadline          (V6, O-call-5-7)
```

Evidence screenshots are kept under the work's plan folder, and design tokens and mocks under
`.outerkit/design/` (O-8-1/4/5, O-R8). Only the workflow hands out chunks, one builder per chunk, so
two agents cannot hold the same one. Version 2 said a chunk was "claimed by a commit"; the second
reviewer showed that does not hold across separate worktrees. With a project tracker, status lives there and
the plan stays here (O-S2-9).

**The per-task loop** (V8, "Two tries, then one level up, then you"). An agent gets two tries at
a chunk. If its criteria are still not met, the workflow runs the chunk once on the next model
level. If that fails, the chunk stops and he is asked, with the criteria that failed and what
was tried. Other chunks go on meanwhile. The numbers are settings per mode. Where the builder is
already at `frontier`, there is no level up: after two tries he is asked.

**Mock levels** (answer 12). Rough: one static HTML file per screen with real labels, copy and
layout, grey boxes, no colours, no design tokens, no motion, the main state only. Detailed: a
clickable flow with the project's design tokens, loading, empty and error states, and the motion
that matters. The loading, empty and error states carry `data-state` attributes that a script
checks (O-call-C8-2). The mode sets the level and he can ask for the other. The Design stage and
the mock levels are built with the modes, in stage 5 (O-5-2).

**The QA report** (answer 6). Criteria passed out of criteria, each pass linked to its evidence.
Confidence is the share checked by something a machine ran; the rest is listed as checked by
reading, or not checked and needing him. It is returned as typed data, so the gate reads fields
and CI re-runs the checks that can be re-run. The code reviewer, from another vendor than the
builder, makes the QA report on each PR; the UI reviewer adds screenshots where the mode has one
(O-8-7). One report per PR (O-C6), made in the Review stage, since his answer is given per
PR. It is what his requirements of 2026-12-17 on QA (PD12 to PD14 in `product-direction.md`)
ask for; in `critical` it comes with screenshots in the PR and a notice to him to test by hand.

**The PR template.** His words: the PR "follows the predefined template. And that template needs
to be evolved as well, but I'll come back to it later." Left open as he said.

**Small work** (answer 5b). It starts strictest: no short path. Where a stage would stop a piece
of work, he may allow the skip for that work, and each allowance is logged; there is no per-kind
count file (O-call-C8-7). Learned bypass rules are not built, locally or in CI, and a kind of
change is not defined (O-8-3, O-8-6). Any change to a rule is made through an outerkit update.

## 6. The coordinator

"T3 Code workflows" (V1), after the live test he ruled.

- Outerkit ships one workflow definition for the flow of a piece of work. `setup` installs it
  as a link in T3 Code's workflows folder to outerkit's shipped copy, with his yes at install (O-R14,
  tested to load on 2026-12-20).
- It reads the roles table from the project's `config.json` and the mode from the work's plan
  folder, and starts each role as a step with that provider instance and model. A workflow step
  writes "role started, level, vendor" to the log before each agent step (O-9-4/5/6).
- Each builder runs in its own git worktree, inside a pool sized by the mode's "agents at once".
- His approvals are workflow questions. A run is held by the T3 Code server, not by an agent
  session.
- **Workflow agents never ask him directly** (O-workflow-ask). In a thread that belongs to a
  workflow run, known from the marker file in the worktree (O-R11, O-F5), the ask-first rule is
  replaced: open questions go in the agent's returned result, and the workflow puts them to him
  through its own `ask` step. The hook that replaces the rule is built in stage 2, with the
  first workflow (O-R9). A live test showed the user-level plugin making a workflow agent stop to ask in a thread
  nobody watched.
- Outside T3 Code there is no orchestrated flow in this version: guardrails and layers still
  work, and the stages are followed by hand.

**Tested on his `t3 v0.1.16`, 2026-12-19:** a planner step on Claude returning typed data; a
stop for his approval and its record; two builders started in the same millisecond, each in its
own worktree and branch; a reviewer on Grok Build that saw both builders' commits; the run held
by the server.

**Tested on 2026-12-20:**

- A failed step pauses the run and goes on after `t3 workflow resume`.
- An agent past its time limit is stopped, and `agent.try` returns that as data.
- Three agents started at once, each in its own worktree.
- A workflow waited on a pull request's checks and merged it, acting as his GitHub account.
- A CI failure was fixed by the agent on the same thread, and the workflow merged only when the
  checks were green.
- He got a desktop notification for a pending question.
- Quitting and reopening T3 Code during an agent step killed the agent's running command. The run
  and the thread survived and the agent carried on in the same thread.
- T3 Code follows a link in its workflows folder.
- A store key set by `t3 workflow store set` let a failed step go on, so a store key is never a
  gate for his approval (O-store-gate).
- A workflow cannot post a review: T3 Code has no review action.
- Agents that T3 Code starts have the `t3` command. An agent listed runs and open questions with
  it, so an agent can use every `t3 workflow` command.
- No consent question per repository appeared. In the test's workflow file both builders were set
  to Claude and the reviewer to Grok Build.

**What it costs to rely on it,** from T3 Code's documentation: workflows are a "Labs" feature
and may change between versions; a workflow file lives in T3 Code's own folder, per machine, not
in the project; runs advance only while T3 Code is running; and he did not find the approval
screen without directions the first time.

## 7. Guardrails in each provider

- One core of gate scripts, behind a host edge that reads each provider's hook input and writes
  its reply in that provider's shape. Input samples for Grok Build live in
  `plugins/khubaib/lib/fixtures/cursor/` (O-call-4-1).
- Claude Code: outerkit's hooks, as today. Grok Build under T3 Code: the Cursor agent, with a
  `cursor` entry in the host edge. Outerkit installs its Grok Build hooks in one committed hooks
  file in each project, in Grok Build's format, reusing the Claude Code scripts. Each entry is
  marked so `setup` adds and removes only its own (O-call-4-2, O-call-4-4). A hook was seen
  blocking a shell command there, and on 2026-12-20 a `preToolUse` hook blocked a file write.
  A hook answering `ask` was not honoured there (the write went through), so Grok Build gates
  deny with the reason (O-4-2).
- A fault in a commit gate blocks. A fault in an edit check or a reply hook warns. CI repeats
  every check (O-call-4-3). The support table is created with Grok Build rows and "not supported
  yet" for the others (O-call-4-5).
- Codex and OpenCode: not used by him in T3 Code now. His stated assumption is that they follow
  the other two; the same live test is each one's first task.
- In Codex a gate never returns "ask": it denies with the reason, unless it can prove Codex's
  own prompt will show (gate G8).
- Proof: a row in the support table reads `verified` only on a `setup doctor --live` result,
  which runs a short T3 Code thread, trips one gate and reads the log.

## 8. Lessons

"In the layers, each approved by you" (W5). When a review, a QA report or a repeated allowance
shows a mistake, a script decides when a lesson is due, a model words it in one sentence, and
he approves it with the place it belongs: the project's rules, his personal rules, or a new
guardrail (O-9-4/5/6). His yes writes it to a `lessons.md` in that layer. A hook adds the file at
session start where the provider allows, and workflow briefs include it. Personal and project
lessons both apply, personal first, each labelled by layer (O-call-C9-7). A project lesson is
written directly after his approval in the app, and the guard and CI protect the file
(O-call-C9-8). A `lessons.md` over 4096 bytes is not added and is named as a problem
(O-call-C9-6). Nothing is written without his yes. A Notion reading copy is future work.

## 9. Dashboard, evals and the log

**Dashboard** (W6 "Local server, page saves directly", narrowed by V5). `setup dashboard` starts
a process on localhost. The page shows: the profile and the tools the project uses; each piece
of work with its stage and chunks, read from the stage record and the status files (O-9-1/3, O-F1); the
modes and the roles table with the model each level maps to; guardrails by layer; lessons; when
each guardrail last fired per provider; the last eval run; and for each stage exit, whether it
is a real check or a presence check.

- The page saves the roles table directly: the level and provider of each role per mode, and
  agents at once.
- Switching a guardrail off is prepared on the page and never takes effect by the save alone
  (V5). A change that needs his approval starts a short approval workflow that asks him in
  "Needs you"; on his answer it applies the change and logs it (O-9-2). Switching a guardrail on
  needs no approval. A held rule cannot be switched at all.
- A project switch change from the page is written directly on his answer in the app, like
  project lessons (O-call-C9-8); it is shown next session, and CI checks the held rules (O-R19).
- Every write is logged and shown in the next session's first line. A section lists every
  change to a control file, from the digests of task 6.6, his own changes included.
- From the second reviewer's list (O-C7): the server binds to localhost only; checks the
  `Host` header; takes its token in a request header; allows no cross-origin requests; validates
  every write with the same code the command line uses; and writes `config.json` with a
  compare-and-set so two writers cannot overwrite each other. The token is made per run, never
  stored or logged, handed over in the URL fragment and then sent in a header (O-call-C9-2). The
  server serves a fixed set of pages with no path lookup, with content built as text only
  (O-call-C9-3). It imports stage 2's plan-folder code and never copies it; if that cannot work,
  the task stops and reports (O-call-C9-1).

**Evals** (W7, "Scenario evals by command, read from the log"). `setup eval` runs a small fixed
set of scenarios through T3 Code. Each is a prompt in a throwaway project, a mode, a provider
and the log lines that must appear. Pass or fail per scenario and provider. It runs when he asks
and before each release. A scenario may start a workflow run, cancelled once the expected lines
appear or time runs out (O-call-C9-5). Evals use each provider's `low` level (O-call-C9-9). CI
keeps the unit and contract tests on every pull request, with no model. No model judges a
result. The first scenarios:

- code before a confirmed profile is stopped;
- a stage out of order is stopped at commit;
- in `poc` the designer role was started at the `low` level;
- a project rule beat a personal rule;
- a project switch that names a held rule was refused and reported;
- a guardrail a layer turned off was named in the session's first line.

**The log.** One line per decision, local, with ids and rule names and never prompt text or
paths. It gains decision values for: a stage refused, an allowance, a switched-off guardrail, a
refused switch, and a role started with its level and vendor. Each line carries a 16-character
repository key, with no path, so one project's lines can be picked out (O-call-C9-4).
With several threads in one run, the allowance counter is keyed by thread and by piece of work
(O-C8). The send-back cap's marker is keyed by thread and turn only (O-S2-200): both reply checks
stand down in workflow threads (O-S2-195).

## 10. Roadmap

"A usable flow first, then the gate" (V3), reordered by F6 ("Three lanes, stages 1 and 2
together") so that first real use comes when stage 2 is done. Each stage gets its own
implementation plan with acceptance criteria, which he approves before it is built.

- **Lane A, hooks:** foundations, then Grok Build guardrails, then layers.
- **Lane B, flow:** the first usable flow, then the gate, then modes and roles.
- **Lane C, lint:** the lint plugin once stage 2 is done (L3).
- Setup, widen and visibility follow when their inputs exist. Stages 1 and 2 run at the same
  time. At most three lanes run at once, and no two lanes edit the same files. Lane A owns the shared
  files (`hooks.json`, `agent-guard/guard.mjs`, the wiring in `plugins/khubaib/lib/`), and other
  lanes hand it their scripts (O-F4).

| Stage | What it delivers | Notes |
|---|---|---|
| 1. Foundations | State folder, host edge, log | Tasks F1, H1 and L1 of the plan of 2026-12-17, as written and reviewed twice. The log's list of decision values grows |
| 2. The flow, unenforced | (F3, "The thinnest end-to-end flow, everything else fixed") In: align, plan, tasks, builders in worktrees, a PR per chunk, review by the other provider, the wait for checks, a fixing step, his answer, merge; his approvals as questions in the app; the plan folder; the retry rule. Fixed: one mode (`standard`); one small roles file shipped with the workflow and edited by hand; the five always-on skills named in the role instructions; the per-feature status files and the generated `docs/plans/STATUS.md` (O-R10, O-F1); the hook that replaces the ask rule in workflow threads (O-R9). Installed by one documented step he approves | His first real use. Left out, each to its own stage: the mode question, the Design stage and mocks, the typed QA report, allowances, the gate, the dashboard. Its first task tests what the trial did not. Several of those were tested on 2026-12-20: the PR wait, a merge, a failed step, three agents at once. Posting a review is settled: T3 Code has none |
| 3. The gate | The commit hook and the required CI check: allowed paths per stage, acceptance checks re-run; the stage record and its marked PR comment. Branch protection requires the CI checks only (O-approval-identity) | The allowance for a PR outside the flow is a one-question workflow answered in the app (O-R1). The status files and the plan-folder `mode` files are paths only the workflow writes (O-R10, O-F1, O-F2). The skip-stage question is built later (O-3-6) |
| 4. Grok Build guardrails | The same gates in Grok Build under T3 Code, from a hooks file in each project | Moved from second to fourth by V3 |
| 5. Config and modes | `config.json`, `modes.json`, `levels.json`, four modes, seven roles on three levels with vendors, agents at once, the mode question per piece of work, the session's first line, the send-back cap, and the Design stage with its mock levels (O-5-2), which creates `.outerkit/design/` if setup has not (O-R8). The gate learns the Design stage here: a `design` stage, a `mock` approval and the rough-mock check | Replaces tasks DM-1 to DM-4 of the plan of 2026-12-17. The second reviewer judged this to be two plans. Workflows by task type are decided after real use (O-5-9) |
| 6. Layers | Outerkit version number first (O-call-C6-10); baseline, personal folder, project folder; nearest wins; switches; held rules fixed; control files guarded; the project lock; `setup show` | |
| 6b. Lint plugin | The shared ESLint config and the plugin of five custom rules; the commit hook and CI run the project's lint command | From L1, L2 and L3. Lane C: right after stage 2 |
| 7. Setup | The interview on twelve topics, the scan, the profile, the proposals; `setup` installs the workflow | A task after this stage removes the React hook checks once he confirms every project has the linter (O-R12) |
| 8. Widen | The typed QA report, dependency notes, the search list, the question page. Learned rules are not built (O-8-3) | The Design stage moved to stage 5 (O-5-2) |
| 9. Visibility and learning | Dashboard, scenario evals, lessons | |
| Beside | The router's measured set; two sizes of brief; `setup doctor --live`; version and release; docs | As in the plan of 2026-12-17. Versioning moves before stage 6 |
| Later | Codex and OpenCode in T3 Code; a Notion copy of lessons; an evidence publisher | |

Names and small numbers (the evidence screenshots folder, the shared ESLint config package and
placement script, the design tokens file, where `outerkit update` lives and what it prints, the
lesson trigger numbers, the profile-refusal log line): the builder proposes each in its PR and
he adjusts in review (O-R20).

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
| R4 | Monorepo or single repo | Yes: asked at setup; one `.outerkit/` per package, nearest wins (O-7-2) | Not built |
| R5 | The CI/CD pipeline | Yes | Not built |
| R6 | The answers decide the skills and hooks | Yes | Not built |
| R7 | Existing repo: tech stack, log files, documents, major flows | Yes | Not built |
| R8 | Do not assume; explain, get corrections, interview again | Yes | Not built |
| R9 | Only then: suggestions, installing the skills, setting up the workflow | Yes: he installs a new skill and then `skill-add` vets it (O-7-6); he installs plugins and MCP servers himself (P4) | Not built |
| R10 | Skills that apply to every project | Yes: five process skills marked `always` (P8) | Grok Build loaded an always-on rule and a skill copied into its user folders (2026-12-20) |
| R11 | Brainstorm, gather context, align | Yes | A planner step ran and returned a plan. Brainstorming and alignment were not run |
| R12 | New dependency: 2-3 options, trade-offs, he decides | Yes: a decision note, then the agent installs exactly what he approved (P4) | Not built |
| R13 | The plan: brief, problem, scope, requirements, acceptance criteria | Yes | Not built |
| R14 | Diagrams, "aggressively where they fit" | Partly: a rule, with a presence check only | Not built |
| R15 | He reviews the plan | Yes | His approval in the app was recorded |
| R16 | An agent makes small tickets, in a plan folder or an external tool | Yes, in the repo | Not built |
| R17 | Builder hands chunks to mid-level sub-agents; no hard-coded model | Partly: the workflow hands out chunks, not a builder model; he said "the builder ... assign it to sub-agents" | Two builders ran at once on Claude |
| R18 | Acceptance criteria per task; try again until met | Yes | Not built |
| R19 | A reviewer from another provider, configurable | Yes: vendors are compared (O-call-5-8), levels in one `levels.json` (O-call-5-3) | A Grok Build reviewer ran after Claude builders |
| R20 | Review depth by mode | Yes | Not built |
| R21 | A PR template that evolves | Partly: left open, as he said he will come back to it | Not built |
| R22 | Wait for green CI, then tell him | Partly: the question is designed; he did not find "Needs you" without directions, and a desktop notification for a pending question arrived (2026-12-20) | A plan question reached him after 18 minutes; a PR-ready question was not run |
| R23 | He signals; the agent merges or fixes | Yes | A workflow merge was tested on 2026-12-20, acting as his GitHub account |
| R24 | Several agents at once, set per mode | Yes: 3, 3, 4, 4 to start (P3) | Three at once tested on 2026-12-20 |
| R25 | Planner and designer on a frontier model, any provider, by mode | Yes, by the table he called "fine": frontier in `critical`, lower in lighter modes | A model per step worked |
| R26 | Mocks by a low-end model in a light mode | Yes | Not built |
| R27 | `sprint` renamed YOLO | Yes (P1) | Not built |
| R28 | A dashboard inside the project with its overall state | Yes | Not built |
| R29 | It shows the modes, the tools, and the model per step per mode | Yes | Not built |
| R30 | The named steps, with task creation and PR handling | Partly: the fixing step is a Call, at the builder's level | Not built |
| R31 | Memory and self-learning, so a mistake is not repeated | Yes: where lessons live (W5), a script triggers, a model words, he approves, a hook adds the file (O-9-4/5/6) | Not built |
| R32 | Enforcement of workflows, modes and precedence | Partly: which of a mode's settings are enforced and which only advised is not written | Not built |
| R33 | Evals of the flows | Partly: the first scenarios test guardrails, modes and precedence; a scenario may start a workflow run (O-call-C9-5), but none tests the flow itself yet | Not built |
| R34 | Telemetry and events | Yes | Not built |
| R35 | Visibility in outerkit or its CI | Yes | Not built |
| R36 | The review "goes into a loop" | Yes: findings go to a fixing step and are checked again | Not built |
| R37 | Sub-agents "do the review and come back" per chunk | Yes: a PR and a review per chunk | Not built |
| R38 | The builder assigns tickets to sub-agents | Yes: the workflow hands out chunks | Two chunks were handed to two agents |
| R39 | "go find the right dependencies" | Yes: the planner researches in the Plan stage | Not built |
| R40 | "I'll come back to it later": which model, flow and provider; the modes; the PR template | Left open, as he said | |
| R41 | PR handling "listen to CI fixes" | Partly: a fixing step exists as a Call | Tested 2026-12-20: CI failed, the agent fixed on the same thread, the workflow merged only when green |
| R42 | A plan "following the standard engineering principles" | Partly: the sections are required; nothing checks the principle | Not built |
| R43 | "Interviews aggressively" as depth | Partly: the follow-up rule is a Call; a topic left "not decided yet" is asked again (O-call-C7-2) | Not built |
| R44 | Code quality and anti-patterns, `useEffect` named, "must go through linters wherever possible" | Yes (L1, L2, O-lint-shape) | Not built |

Count over the 44: 33 designed, 10 partly, 1 left open by his own words. The scoped review of
version 3 read it as about 28, 14 and 1. After the rulings of 2026-12-20, R4, R19 and R31 moved
from partly to designed (O-7-2, O-call-5-3 with O-call-5-8, O-9-4/5/6).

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
| Delivery mode: `poc` is reviewed "once, at the end" | Replaced: each slice PR in `poc` gets one round | O-5-5 |
| The old builder and reviewer settings per mode | Removed; the roles table is the one place; `effort` stays | O-call-5-2 |
| "Held in every mode ... no override changes these" | Kept and made fixed in code; "merge needs his word" has the exception `yolo`; the "stricter" rule left the list | W11, V4, O-yolo-merge, O-6-9 |
| O12 "Two folders in M2b, no more", O14 "Design it in M2c" | Replaced by section 2 | Answers 1 to 4 |
| D3 "Codex hooks first", and the order inside O2 | Replaced by section 10 | V3, F6 |
| "Test Grok now, build it after the base" (2026-12-18) | Grok Build guardrails move from second to fourth | V3 |
| ADR 0003 and PR #38: no repository can weaken outerkit | Narrowed: a project layer can switch off any guardrail that is not held. PR #38's text is not changed yet | Answer 3b, W11, V4 |
| W6 "page saves directly" | Narrowed to the roles table | V5 |
| W11 "his personal layer may relax one" | Removed | V4 |
| P6 "main branch for switches and skills; disk for the roles table" | Replaced: everything is read from disk | O-6-3/4 |
| P6 "disk for the roles table" and V5 "writes the roles table" | Narrowed for the reviewer rows: weakening review needs his approval | F2 |
| V2, V7 and F1: his answer in the app becomes an approving review on GitHub, which branch protection requires | Replaced: branch protection requires the CI checks only; his approval is an `ask` answered in the app | O-approval-identity |
| P5 and O-3-5: his approval on GitHub allows a PR outside the flow | Replaced: GitHub refuses an author's approval of his own PR, so the allowance is a one-question workflow answered in the app | O-approval-identity, O-R1 |
| Answer 5c: a repeated approval becomes a learned rule | Set aside; any change to a rule is made through an outerkit update | O-8-3 |
| O8 of 2026-12-17: the commit hook blocks agents and warns him | Replaced: the hook binds his commits too, with no override | O-3-7 |
| L1: a disable comment needs a reason | Replaced: nobody may disable a lint rule | O-6b-1, O-S2-28 |
| O-6b-1 hybrid lint plugin | Narrowed to one shared config and six custom rules | O-lint-shape, O-call-6b-7 |
| Roadmap stage 8 holds the Design stage | Moved to stage 5 | O-5-2 |
| Roadmap stage 6b after layers | Moved to right after stage 2 | L3, F6 |

## 13. Not decided, and not known

Not decided:

- Which of a mode's settings are enforced and which only advised. Each `yolo` setting was put to
  him one by one (O-call-5-1).
- The PR template, and what he said he would come back to: which model, flow and provider; the
  modes.
- The skip-stage question, which comes later (O-3-6). How he allows a PR made outside a
  workflow is ruled (O-R1).
- Workflows by task type (bug fix, feature, refactor, incident) beside the mode: decided after
  he has used the flow on real work (O-5-9).
- The exit "not decided yet" for a setup topic is ruled (O-call-C7-2). The follow-up rule for
  "interviews aggressively" is the writer's and is his to confirm.

Not known, to be tested:

- Whether T3 Code's notifications reach his devices. A desktop notification arrived.
- Codex and OpenCode under T3 Code.

Tested on 2026-12-20, so no longer unknown: a failed step, a timeout, three agents at once, the
PR wait and the merge, a restart, that a workflow cannot post a review, that agents act with his
login, that an agent can use every `t3 workflow` command, and that Grok Build blocks a file write
from a hook, does not honour `ask`, and loads rules and skills copied into its user folders.

## 14. Risks

**Shown to him before he chose:**

- A cloned repository's `.outerkit/` can switch off any guardrail that is not held, with no
  trust step. The session's first line is the notice (answer 3b).
- T3 Code workflows are a Labs feature and may change; the workflow file is per machine; runs
  need T3 Code running (V1).
- Agents act on GitHub with his login. GitHub cannot prove that he approved a PR, and the record
  in the app is not proof that no agent answered. Branch protection requires CI checks only
  (O-approval-identity).
- An agent's shell edit to a settings file that the guard does not see takes effect at once,
  because settings are read from disk (O-6-3/4).
- In `yolo`, agents merge each slice PR into `main` on green CI without asking him, and the one review runs at the end of the run (O-yolo-merge, O-R2).

**The writer's view, not yet put to him:**

- "Every step enforced" with allowances is the largest part of the product. A wrong stage exit
  blocks honest work until he allows it.
- Several stage exits can only be presence checks. The dashboard says which.
- This is a large product for one maintainer. Stage 2 is where it is first useful, and stages
  5 to 9 can each be stopped or reordered after it.
