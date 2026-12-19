# Outerkit implementation plan: roadmap milestones 6b (lint plugin), 3 (the gate), 4 (Grok Build guardrails) and 5 (modes and roles)

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` to
> run this plan task by task. Steps use checkbox (`- [ ]`) syntax. Read "How the build runs" and
> "Lanes, files and overlaps" before any task. A task marked **Blocked on Open** does not start
> until he has ruled on that Open item.

**Status:** proposed, 2026-12-19. Written by a plan-drafting agent from the accepted design and
his rulings. **Read by nobody but its writer.** Khubaib approves it, and rules on each Open item,
before any task starts. Nothing here is built.

**Built from:** `docs/architecture/guided-flow-design.md` (design version 3, accepted by him on
2026-12-19). His words are in `docs/architecture/intended-direction.md` and his rulings in
`docs/architecture/product-direction.md` (answers 1 to 14, W1 to W12, V1 to V8, P1 to P8, F1 to
F6, L1 to L3). The milestones and their acceptance criteria are those of `docs/plans/roadmap.md`,
copied below. Where this plan and the design differ, the design wins and this plan is wrong.

**Reuses:**

- `docs/plans/2026-12-19-stages-1-2-plan.md`: its interfaces are kept as they are (`roles.json`,
  `roles.ts` with `readRoles` and `reviewPlan(roles, consented)`, `plan-folder.ts` with
  `readChunks` and `setChunkStatus`, `retry.ts` with `nextAttempt`, `briefs.ts`, the workflow's
  steps and unique step names, the workflow `store`, the host edge, the log, the state folder).
- `docs/plans/2026-12-17-implementation-plan.md`: DM-1 to DM-4 and W1-3 (milestone 5, changed as
  each task says), the M6 and GB outlines (milestones 3 and 4), and W1-6 (the support table).
  Milestone 5 replaces DM-1 to DM-4, as the design says; each of its tasks names what it reuses.
- `docs/delivery-mode.md`: its rulings and knob table, kept as he ruled them except what section 12
  of the design lists.

A line marked **Call** is the writer's choice and is his to correct. A line marked **Open** is not
decided: no task in this plan picks an option of an Open item. Each Open item is listed in "Open
items" at the end, with its options and a recommendation. A task that depends on one is marked
**Blocked on Open** and says what it would do for the recommended option, so that he can see what
he would be approving; if he picks another option the task is rewritten and read again.

His instruction of 2026-12-19 (F5), which this plan follows: "make sure that no rules are
invented. If there is any confusion, ask me. Don't invent rules or don't override any any rules
silently."

---

## Goal

Four milestones, built in three lanes at the same time (F6), each adding ability he can use:

- **6b, lint plugin (lane C):** his code rules, the `useEffect` rules among them, run as lint
  rules in the editor, the commit hook and CI.
- **3, the gate (lane B):** nothing reaches `main` that skipped a step or lacks his approval.
- **4, Grok Build guardrails (lane A):** the same guardrails hold when an agent runs on Grok Build
  in T3 Code.
- **5, modes and roles (lane B, after 3):** he picks a mode per piece of work and sets which model
  does each role.

## Global constraints

- Node 24 built-ins only in outerkit's own code. The lint plugin cannot work without ESLint, so
  its dependencies are the subject of Open 6b-1 and nothing is installed before he rules.
  No other new dependency without his choice from two or three options (design section 5).
- Every test that exists at a task's base passes with no expected value changed. Several tasks
  below must change the pins in `tests/run.sh` (lines 743 to 749 at the base of this plan: the
  count of hook commands, the shape of each event). Such a task states each old and new value in
  its PR body and waits for his word before it merges. This is the one allowed exception, and only
  with his approval.
- No model name outside the one levels file (milestone 5) and the roles file of stage 2 until then.
- No secrets, personal data or local paths in any committed file. The repository is public. Hook
  inputs from Grok Build carry `user_email`: it is never logged and never kept in a fixture, and
  the fixture scrub names the field.
- Errors fail fast. No empty `catch`, no silent default. A failure is visible in a hook's output,
  a log line, a failed CI check or a workflow step's error.
- Every task with code is test first. Live checks run only in a throwaway project and a throwaway
  repository, never in a repository of his.
- No agent changes his settings. Branch protection on `main`, `~/.cursor/hooks.json` and T3 Code's
  workflows folder change only by his hand or with his yes for that step, and each task says which.
- No `t3` command, thread, workflow run or server is started except where a task says so and he
  has said yes for it.

## How the build runs

- One task per pull request. A fresh reviewer from another provider reviews each PR where one is
  available (delivery mode rulings 13 and 14); otherwise a fresh same-provider reviewer, and the PR
  says "not cross-reviewed".
- He merges. Nothing is merged without his word. Both test suites pass at every merge.
- A task without a PR (a preflight, a live test) writes a dated note in the project's
  `.agent-notes/` and brings failures to him before the next task.
- Within a milestone the order is strictly sequential unless a task says otherwise.

## Lanes, files and overlaps

His ruling F6: three lanes, at most three at once, one builder each, "no two lanes edit the same
files". The roadmap's lane rule is lane A `plugins/khubaib/` and `agent-guard/`, lane B
`workflows/` and CI, lane C a new lint plugin folder. The four milestones here cannot all keep to
it. Each overlap is named, with how it is kept apart.

| Milestone | Lane | Starts after | Merge checkpoint it needs |
|---|---|---|---|
| 6b Lint plugin | C | stage 2 done (L3) | none, except task 3.4's lint step needs task 6b.11 |
| 3 The gate | B | stage 2 done; branch protection on `main` (his setting) | none |
| 4 Grok Build guardrails | A | stage 1 merged (the host edge and its fixtures) | its edit to `agent-guard/` waits for task 2.7 of stage 2 |
| 5 Modes and roles | B | milestone 3 merged | none |

Files each milestone creates or changes:

| File or folder | 6b | 3 | 4 | 5 |
|---|---|---|---|---|
| `lint-plugin/` (new) | creates | | | |
| `.github/workflows/lint-plugin.yml` (new) | creates | | | |
| `gate/` (new), `.github/workflows/gate.yml` (new), `docs/gate.md`, `docs/adr/0007-*.md` (new) | | creates | | |
| `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/*`, `workflows/outerkit-flow.test.mjs`, `docs/workflows.md` | | changes | | changes |
| `workflows/outerkit-allow.ts` (new) | | creates | | |
| `.github/workflows/ci.yml` | | one line | | one line |
| `plugins/khubaib/hooks/hooks.json` | adds lint entries | | | adds the mode hook |
| `plugins/khubaib/hooks/cursor-hooks.json` (new) | | | creates | |
| `plugins/khubaib/lib/host.mjs`, `lib/fixtures/cursor/` | | | changes, creates | |
| `plugins/khubaib/lib/log.mjs` (decision values) | | adds two | | adds three |
| `plugins/khubaib/lib/project-lint.mjs` (new) | creates | | | |
| `plugins/khubaib/lib/mode*.mjs`, `commands/mode.md` (new) | | | | creates |
| `plugins/khubaib/skills/react-practices/`, `backend-quality-bar/`, `postgres-quality-bar/` | changes, per Open 6b-3 and 6b-4 | | | |
| `plugins/khubaib/skills/adhd-replies/scripts/` (send-back cap) | | | | changes |
| `plugins/khubaib/skills/pr-pipeline/SKILL.md`, `fe-quality-bar/SKILL.md`, `home/CLAUDE.md` | | | | changes |
| `agent-guard/guard.mjs` and its test | | | possibly | adds the `mode` file path |
| `setup` | | | changes | |
| `tests/run.sh` | own block, pins | own block | own block | own block, pins |
| `docs/support.md` | | | creates or changes | |
| `README.md` | one link | one link | one link | one section |

Overlaps and how they are kept apart:

1. **`plugins/khubaib/hooks/hooks.json`** (6b in lane C, 5 in lane B, and stage 6 later in lane A).
   Each adds entries in a group of its own and never edits another entry. Whoever merges second
   rebases. The pins in `tests/run.sh` change with every such PR, so each PR states its own change
   to them for his approval.
2. **`agent-guard/guard.mjs`** (stage 2's task 2.7 in lane B, milestone 4 in lane A, milestone 5 in
   lane B). Milestone 4's edit starts only after task 2.7 is merged; milestone 5's task 5.3 starts
   after milestone 4's edit is merged or when milestone 4 has none.
3. **`plugins/khubaib/lib/log.mjs`** (3 and 5, both lane B, sequential). Each adds only its own
   decision values, as stage 1's plan says ("added by the stage that first writes them").
4. **`.github/workflows/ci.yml`** (stage 2, 3, 5). Each changes one `node --test` line. The new
   workflow files (`gate.yml`, `lint-plugin.yml`) exist so that no lane waits on another's CI edit.
5. **`tests/run.sh`**: a PR adds its checks in a block of its own and changes no other block, except
   a pin named in its PR body.
6. **`workflows/outerkit-flow.ts` and `plan-folder.ts`** (3 then 5, both lane B). Sequential by
   the lane order.
7. **Pull request #42** edits `react-practices.mjs`. Task 6b.15 edits the same script. He merges or
   parks #42 before task 6b.15 starts (the same precondition as stage 1's H1).
8. **Cross-lane dependency:** task 3.4 (gate check) has a lint step that calls task 6b.11's runner.
   Until 6b.11 is merged the gate omits the lint step and its docs say so.

## Review focus

The failure modes most likely to bite. Each has its test in the named task.

1. **A PR weakens the check that judges it** (a changed gate script, workflow file or acceptance
   command). Tests 3.4, 3.5 and the live run 3.10.
2. **The gate executes code from the PR with a token that can write.** The gate job never runs PR
   code; the job that re-runs acceptance checks has read-only permission and no secrets. Task 3.4
   and 3.5.
3. **An approval is forged**: an answer given by command, a stage record an agent wrote, a review
   posted with a token an agent can use. Tasks 3.0, 3.2, 3.6.
4. **A disable comment gets around the lint**, including an `eslint-disable-line` on the very line
   the rule reports, a block disable, and inline `/* eslint outerkit/x: off */`. Task 6b.7.
5. **A check is removed from the hooks before its lint rule has the same verdicts**, so coverage
   drops. Task 6b.15 runs every case of the old test file against the new rule first.
6. **Grok Build fails open.** A hook that crashes lets the action through unless `failClosed` is
   set. Tasks 4.3 and 4.11.
7. **`user_email` reaches a log or a fixture.** Tasks 4.1, 4.2.
8. **A mode question asked inside a workflow thread** because a hook did not know it was in one.
   Tasks 5.0, 5.8.
9. **A reviewer is weakened by editing a file on disk** and the weaker setting takes effect
   unasked. Task 5.6.
10. **The mode table exists twice and drifts** (workflow and plugin). Task 5.1.
11. **Two lanes edit one file.** The overlap list above, and each task's Files line.

---

# Milestone 6b: lint plugin (lane C)

**Rulings:** L1 (lint config proposed at setup, plus outerkit rules as a lint plugin; the commit hook
and CI run the project's lint command; provider hooks run it on the changed file after an edit;
outerkit's hook scripts stay only for what a linter cannot check; a disable comment needs a reason
and the linter reports unexplained or unused disables), L2 (`useEffect` banned in components; in a
`use-*.ts` hook only with a comment on that line saying what outside system it keeps in step with;
a second rule flags known bad shapes anywhere; every disable of either rule needs a reason), L3
("for any guardrails, any enforcement that can be done deterministically using linters or in CI,
whichever is more applicable, do that"; the lint plugin comes right after stage 2).

**Accepted when** (copied from `roadmap.md`):

- [ ] An outerkit lint plugin holds his React structure rules and the two `useEffect` rules (none
      in components; in a `use-*.ts` hook only with a reason; known bad shapes flagged anywhere).
- [ ] The commit hook and CI run the project's lint command; a failure blocks.
- [ ] A disable comment without a reason fails the lint.
- [ ] Each rule has tests with passing and failing examples.
- [ ] Which current backend and Postgres checks move into a linter is decided and done.

**Which acceptance criterion each task serves:** 1: tasks 6b.2 to 6b.10. 2: 6b.11 to 6b.14. 3:
6b.7. 4: 6b.1 (a test that fails when a rule lacks a passing and a failing case) and each rule
task. 5: Open 6b-3 and 6b-4, then 6b.15.

**Call 6b-1.** The plugin lives in a new top-level `lint-plugin/` folder as an ESLint plugin named
`eslint-plugin-outerkit` for ESLint's flat config. The design's Call names ESLint for a TypeScript
and React project (section 4, "Linters"); this plan keeps that Call. The roadmap says only "a new
lint plugin folder".

## What the existing checks do, and where they go

His ruling L1 says outerkit's hook scripts "stay only for what a linter cannot check". L3 says what
can be enforced deterministically goes to a linter or CI. Applying both to what exists in
`plugins/khubaib/` today:

| Check today | Runs as | Ruled? | Plan |
|---|---|---|---|
| react-practices `tailwind-arbitrary` (rule 3) | post-edit hook, commit hook | L1: React structure rules become lint rules | Moves. Task 6b.3. When the hook stops: Open 6b-3 |
| react-practices `one-component-per-file` (rule 1) | same | L1 | Moves. Task 6b.2. Open 6b-3 |
| react-practices `logic-hook-in-component` (rule 2) | same | L1 | Moves. Task 6b.4. Open 6b-3 |
| react-practices `barrel-index` (rule 9, barrel part) | same | L1 | Moves. Task 6b.8. Open 6b-3 |
| React rule 6 (`tailwind-merge`), 10 (cycles), 11 (downhill imports), 12 (dead exports), 13 (named exports): advice today, no check | none | L3: deterministic, so lint | New lint rules. Tasks 6b.3, 6b.2, 6b.8. Rule 12 only reports (his words: "Report dead exports, don't delete them") |
| React rules 4, 5, 7, 8 and the lazy-code part of 9: where files sit | none | L3, but one file at a time cannot see them | Open 6b-5 |
| React rule 8 (form building blocks): "judged by who imports it", a judgement | none | L3 applies only to what is deterministic | Stays skill advice. **Call 6b-2** |
| backend `sql-built-from-strings`, `swallowed-error` | post-edit hook, commit hook | none for the move itself | Open 6b-4 |
| postgres seven checks (index not concurrent, constraint without `NOT VALID`, volatile default, `timestamp` without time zone, `serial`, `money`, table without row security) | same | none | Open 6b-4 |
| adhd-replies `ask-evidence`, `ask-via-tool`, `summary-block` | hooks on the agent's question and reply | none | Stay. They judge an agent's reply, which neither a linter nor CI sees. **Call 6b-3** |
| skill router `route.mjs` | hook that adds context | none | Stays. It adds context and checks nothing. **Call 6b-3** |

Agent-guard (the safety guard) is outside `plugins/khubaib/` and outside this milestone. L3 also
applies to it (for example "no push to `main`" is what branch protection enforces in milestone 3);
this plan does not touch it for L3.

## Task 6b.0: preflight and the dependency proof

No PR. **Blocked on Open 6b-1 and Open 6b-2.**

- [ ] Stage 2 is done (its exit is met and he said the flow is usable). `git rev-parse HEAD` and
      `node --version` (24 or later) are recorded.
- [ ] Pull request #42's state is recorded (merged, open or closed): task 6b.15 needs it settled.
- [ ] In the scratchpad (nothing committed), with the dependencies he chose in Open 6b-1: a
      `RuleTester` run under `node --test` (ESLint's `RuleTester.describe` and `RuleTester.it`
      set to `node:test`'s) with the TypeScript parser and JSX on, for one trivial rule. Record the
      ESLint version, the parser's version, whether `eslint --suppress-all` bulk suppressions
      exist in that version (Open 6b-10 uses it), and that the run is red for a failing case.
- [ ] Result: a dated note. If `RuleTester` cannot run under `node --test`, stop and bring it to
      him; the fallback (a test runner other than `node:test`) is a new dependency and is his call.

## Task 6b.1: the plugin skeleton, the case registry and its CI job

Base: `main`. **Blocked on Open 6b-1 and 6b-2.**

**Files:** create `lint-plugin/package.json`, `lint-plugin/package-lock.json`,
`lint-plugin/index.mjs`, `lint-plugin/test/harness.mjs`, `lint-plugin/test/registry.test.mjs`,
`lint-plugin/test/cases/` (empty), `lint-plugin/README.md`, `.github/workflows/lint-plugin.yml`.

**Interfaces, produced:**

- `index.mjs` default-exports `{ meta: { name: 'eslint-plugin-outerkit' }, rules, configs }`.
  `rules` maps a rule name to its ESLint rule. `configs.react` is an array of flat-config objects
  (task 6b.10).
- `test/cases/<rule>.mjs` exports `{ valid: [...], invalid: [...] }`, ESLint `RuleTester` cases.
  `harness.mjs` runs every rule in `rules` over its cases file.
- **Call 6b-4.** The plugin's tests run in `.github/workflows/lint-plugin.yml`, not in `ci.yml`:
  they need `npm ci`, which `ci.yml` does not do, and a file of its own keeps lane C out of lane
  B's CI edits.

- [ ] **Step 1: failing tests.** `registry.test.mjs`: every key of `rules` has a cases file with at
      least one `valid` and one `invalid` case (this is acceptance criterion 4, enforced for every
      later rule); every rule has `meta.docs.description` and `meta.messages`; the plugin's
      `meta.name` is as above. With no rules yet the registry test passes trivially; add one probe
      rule in the test only, with no cases, and see the test fail for it. Remove the probe.
- [ ] **Step 2:** `npm ci --prefix lint-plugin && node --test lint-plugin/test/*.test.mjs`.
      Expected: FAIL (the probe), then PASS once removed.
- [ ] **Step 3:** the workflow runs on pull requests that touch `lint-plugin/**`, on the
      ubuntu runner with Node 24, with `permissions: contents: read`.
- [ ] **Step 4:** commit, push, open the PR.

## Task 6b.2: `one-component-per-file` and `named-exports-only` (rules 1 and 13)

Base: 6b.1.

**Files:** create `lint-plugin/rules/one-component-per-file.mjs`,
`lint-plugin/rules/named-exports-only.mjs`, their cases files.

**Call 6b-5 (rule names).** The rule names are: `outerkit/one-component-per-file`,
`outerkit/named-exports-only`, `outerkit/no-arbitrary-tailwind`, `outerkit/use-tw-merge`,
`outerkit/ui-only-component`, `outerkit/no-effect-in-component`,
`outerkit/effect-needs-outside-system`, `outerkit/no-bad-effect-shapes`,
`outerkit/require-disable-reason`, `outerkit/no-barrel-index`, `outerkit/no-import-cycles`,
`outerkit/imports-downhill`, `outerkit/report-dead-exports`, and for the backend rules (if they
move) `outerkit/no-string-built-sql` and `outerkit/no-swallowed-error`.

**Call 6b-6 (what a component file is).** A file is a component file when it is not a `use-*` file
and it is `.tsx` or `.jsx`, or it declares a component the way the current guard counts one (a
PascalCase function, or a PascalCase `const` holding an arrow function, `memo(...)` or
`forwardRef(...)`, with one capital or a lower-case letter in the name so `MAX` and `API_URL` are not
components). This is the guard's own definition (`COMPONENT_DECL` in `react-practices.mjs`),
restated so the rule and the guard give one verdict.

**Interfaces:**

- `one-component-per-file`: reports each component after the first. Test files, `.d.ts` files
  and `*.config.*` files are never checked (the skill's "When this applies"). An unnamed default
  export is not counted.
- `named-exports-only`: reports `export default` except where the skill's rule 13 lists a
  required default (Next's `page`, `layout`, `loading`, `error`, `not-found`, `forbidden`,
  `unauthorized`, `global-error`, `template`, `default`, its metadata files, `middleware`, the
  listed config files and Storybook stories). The allow-list is the skill's list and a rule option
  can extend it.

- [ ] **Step 1: failing tests.** Every case of `findMultipleComponents` and every default-export
      case in `react-practices.test.mjs` (the file at this task's base) is a case here, so the rule
      and the guard give the same verdict. Add cases for each framework default in the list.
- [ ] **Step 2:** run the plugin tests. Expected: FAIL.
- [ ] **Step 3:** implement. **Step 4:** run. Expected: PASS.
- [ ] **Step 5:** commit, push, open the PR. The body lists which guard cases became lint cases.

## Task 6b.3: `no-arbitrary-tailwind` and `use-tw-merge` (rules 3 and 6)

Base: 6b.2.

**Files:** create `lint-plugin/rules/no-arbitrary-tailwind.mjs`, `use-tw-merge.mjs`, cases.

- `no-arbitrary-tailwind`: the guard's own logic, ported: class-like tokens in strings, template
  literals and JSX text, where a bracket group stays whole; arbitrary values (`text-[11px]`) and
  arbitrary properties (`[content-visibility:auto]`) are reported; arbitrary variants
  (`data-[state=open]:`, `aria-[current=page]:`, `has-[[aria-invalid=true]]:`) pass. Text that is
  not shaped like a class (`items[0]`, a regex literal) is ignored.
- `use-tw-merge`: reports a `className` built by string concatenation or a template literal with
  an expression, and passes `twMerge(...)` and a configured helper. Option `helpers`, default
  `['twMerge', 'cn']` (his words: "or the repo's `cn` helper where one wraps it"). **Call 6b-7.**
  Rule 6 has no check today ("Rule 6 has no check yet" in the skill's Limits), so this is new.

- [ ] **Step 1: failing tests**, from the guard's `findArbitraryClasses` cases and the skill's
      examples (`"px-4 " + (isActive ? "bg-primary" : "")` fails, `twMerge("px-4", isActive &&
      "bg-primary")` passes).
- [ ] **Steps 2 to 5** as task 6b.2.

## Task 6b.4: `ui-only-component` (rule 2)

Base: 6b.3.

**Files:** create `lint-plugin/rules/ui-only-component.mjs`, cases.

- In a component file, reports any hook call other than `useState`, `useId`, `useContext` and
  `useRef`, and other than a hook imported from a module whose file name starts with `use-`.
  A "very small component" may call up to two other hooks itself: the file has 40 non-blank lines
  or fewer, comments included. These are the guard's own numbers (`SMALL_COMPONENT_LINES`,
  `SMALL_COMPONENT_HOOKS`, ruled by him on 2026-11-27).
- `useEffect` and `useLayoutEffect` are not reported here: tasks 6b.5 and 6b.6 own them, so one line
  never gets two messages. Test: a component file with an effect gets exactly one report, from
  `no-effect-in-component`.

- [ ] **Step 1: failing tests** from the guard's `logic-hook-in-component` cases, including the
      boundary (an edit that takes a file from 40 to 41 lines).
- [ ] **Steps 2 to 5** as task 6b.2.

## Task 6b.5: `no-effect-in-component` and `effect-needs-outside-system` (L2)

Base: 6b.4.

**Files:** create the two rules and their cases.

- `no-effect-in-component`: reports any `useEffect` or `useLayoutEffect` (also `React.useEffect`)
  in a component file (Call 6b-6).
- `effect-needs-outside-system`: in a `use-*.ts` file, reports a `useEffect` or `useLayoutEffect`
  call that has no comment on its line. The comment's text is not judged, only that it is there
  and not empty. His words: "with a comment on that line saying what outside system it keeps in
  step with". **Open 6b-6:** whether the line above also counts, and **Open 6b-7:** what happens to
  an effect in a file that is neither a component file nor a `use-*.ts` file. Until he rules, the
  rule reports only what L2 states: components fail, `use-*.ts` files need the comment, and
  other files are left to `no-bad-effect-shapes`.
- This rule's own requirement is not a disable comment. The two rules still obey task 6b.7: every
  disable of either needs a reason.

- [ ] **Step 1: failing tests**, one case per sentence of L2: an effect in a `.tsx` component fails;
      the same in `use-contact-list.ts` without a comment fails and with a trailing comment passes;
      `React.useEffect` and `useLayoutEffect` count; a custom hook that is not an effect does not.
- [ ] **Steps 2 to 5** as task 6b.2.

## Task 6b.6: `no-bad-effect-shapes` (L2, second rule)

Base: 6b.5.

**Files:** create `lint-plugin/rules/no-bad-effect-shapes.mjs`, cases.

His words: "A second rule flags known bad shapes anywhere: state set from props or other state, an
effect with no outside system in it." Only these two shapes. Further shapes are not built here.

**Call 6b-8 (how each shape is detected).** Both tests are syntactic, so the rule is deterministic
and the rest of this call is his to correct:

1. **State set from props or other state:** the effect callback's body consists only of calls to
   state setters (the second element of a `useState` pair declared in the same function) and the
   arguments of those calls use only identifiers that appear in the dependency array.
2. **An effect with no outside system in it:** the callback's body has no call except state setters
   and a fixed list of pure built-ins (`Math.*`, `JSON.*`, `Object.keys/values/entries`, array
   methods, string methods), no `await`, no `new`, no reference to a name that is a global object
   (`window`, `document`, `navigator`, `localStorage`, `sessionStorage`, `globalThis`), no call to
   an imported function, and returns no cleanup.

It runs in every file, effects in components included, with `no-effect-in-component` reporting
first (one message per line: the first rule wins and this one skips a line already reported).

- [ ] **Step 1: failing tests:** the two shapes, each with a passing near-miss (an effect that
      subscribes to a browser event and sets state in its handler passes; one that fetches passes;
      one that only sets state from a prop fails).
- [ ] **Steps 2 to 5** as task 6b.2. State in the PR body what the two tests do not catch.

## Task 6b.7: every disable needs a reason

Base: 6b.6.

**Files:** create `lint-plugin/rules/require-disable-reason.mjs`, cases; modify
`lint-plugin/index.mjs` (the `linterOptions` of `configs.react`).

- `require-disable-reason`: reports an `eslint-disable`, `eslint-disable-line`,
  `eslint-disable-next-line` or block `eslint-disable` comment that has no description after
  `--`. **Call 6b-9:** a reason is non-empty text after `--`; its quality is not judged, which
  `require-disable-reason` cannot do deterministically.
- `configs.react` sets `linterOptions.reportUnusedDisableDirectives` to `"error"`, so an unused
  disable fails too (L1: "the linter reports unexplained or unused disables").
- **The traps, each a test:** (1) `// eslint-disable-line` with no reason must fail even though it
  disables the line it sits on (the report is on the comment's own line); (2) a disable that names
  `outerkit/require-disable-reason` itself, or all rules, without a reason; (3) a block
  `/* eslint-disable */` and its end; (4) inline `/* eslint outerkit/no-effect-in-component: off */`
  (a rule switched off by an inline config comment) fails the same way; (5) a reason on
  a disable of a rule from another plugin still counts, since L1 says "a disable comment needs a
  reason" without limiting it to outerkit's rules.
- Not covered, stated in the README: `noInlineConfig`, a rule set to `off` in the project's own
  config file (that is the project's layer, "nearest wins"), and a config file that `ignores`
  the folder.

- [ ] **Step 1: failing tests** for each trap. **Step 2:** run, expected FAIL. **Step 3:**
      implement. **Step 4:** run, expected PASS. **Step 5:** commit, push, open the PR.

## Task 6b.8: the rules across files: barrel, cycles, downhill imports, dead exports

Base: 6b.7. **Blocked on Open 6b-1** (own implementation, or a maintained import plugin as a peer
dependency).

**Files:** create `lint-plugin/rules/no-barrel-index.mjs`, `no-import-cycles.mjs`,
`imports-downhill.mjs`, `report-dead-exports.mjs`, cases. (With the recommended option the last
three are configured from a maintained plugin and only `no-barrel-index` is written.)

- `no-barrel-index` (rule 9): reports a file named `index.ts`, `.tsx`, `.js` or `.jsx` that
  re-exports (`export ... from`) and is not a package's public entry (the file `main`, `module`,
  `types`, `typings`, `browser` or `exports` of the nearest `package.json` names, with the skill's
  mapping of `dist/`, `lib/`, `build/`, `out/`, `esm/` and `cjs/` to `src/`). The existing
  `INDEX_FILE` and `RE_EXPORT` logic and its tests are the cases. An existing index stays reported
  by the linter (see Open 6b-10 for old code).
- `no-import-cycles` (rule 10), a cycle that only imports types counts too.
- `imports-downhill` (rule 11): the default chain `app -> features -> components -> hooks -> lib
  -> utils`, nothing imports upward; an option states the repo's own chain, which wins ("A repo
  states its own chain in its docs, and that wins").
- `report-dead-exports` (rule 12): severity `warn` in the preset. **Call 6b-10:** every rule is
  `error` except this one, since his words are "Report dead exports, don't delete them" and
  "Khubaib decides whether it goes".

- [ ] **Steps 1 to 5** as task 6b.2, with fixtures as small throwaway folders under
      `lint-plugin/test/fixtures/` (a cycle of two files, a type-only cycle, an upward import).

## Task 6b.9: the placement rules (rules 4, 5, 7, 8-lazy)

Base: 6b.8. **Blocked on Open 6b-5.**

The skill's rules 4 (a unit with more than one file is a folder), 5 (a hook lives with its users), 7
(place a file by who uses it) and the lazy-code part of 9 decide where a file sits from who imports
it. A rule that sees one file cannot decide them. If he rules that they are lint rules, this task
builds one rule that builds an import index of the project once per lint run. If he rules they
stay advice or become a CI script, this task is rewritten or dropped. Steps for the recommended
option are written when he rules.

## Task 6b.10: the preset and the adoption docs

Base: 6b.9 (or 6b.8 if 6b.9 is dropped).

**Files:** modify `lint-plugin/index.mjs`; create `lint-plugin/docs/adopting.md`; modify
`lint-plugin/README.md`.

- `configs.react`: every rule at `error` except `report-dead-exports` (`warn`); `linterOptions`
  from task 6b.7; an option `framework: 'next'` that enables Next's required-default allow-list.
- The docs show one `eslint.config` snippet, how a project turns a rule off in its own config
  ("nearest wins", L1), and that a disable needs a reason.
- Test: loading `configs.react` in ESLint's `Linter` against the fixture project reports the
  expected rules; a config with an unknown rule name fails the registry test.

## Task 6b.11: the project's lint runner

Base: `main`. **Blocked on Open 6b-8.**

**Files:** create `plugins/khubaib/lib/project-lint.mjs`, `plugins/khubaib/lib/project-lint.test.mjs`.

**Interfaces, produced** (Node built-ins only):

- `findLint(cwd): { command: string[], root: string } | null`. For the recommended option of
  Open 6b-8: the `lint` script of the nearest `package.json` from `cwd` up to the git root, run as
  `npm run lint --`.
- `runLint(cwd, files?): { ok: boolean, output: string }`. Runs the command with the changed files
  appended where the script accepts them. A command that cannot start, or exits with a code other
  than the linter's "violations found", is a fault and throws with the command named. It never
  returns `ok: true` for a fault.
- A project with no lint command: `findLint` returns `null`; callers decide (hooks stay silent
  outside a project that uses a linter, as the React guard stays silent outside React).
  **Call 6b-11:** this runner is shared by the commit hook (6b.12), the post-edit hook (6b.13) and
  the gate's CI step (3.4), so there is one place that decides what "the project's lint command"
  is.

- [ ] **Step 1: failing tests** with throwaway folders: no `package.json` (null); a `lint` script
      that fails (`ok: false`, output kept); one that passes; a missing `node_modules` (a fault that
      names the cause, not a pass); a monorepo folder (the nearest package wins, per Open 6b-8).
- [ ] **Steps 2 to 5.** The PR body states the time one run adds to a commit.

## Task 6b.12: the commit hook runs the project's lint

Base: 6b.11 and 6b.1. Touches the shared hooks file (overlap 1).

**Files:** modify `plugins/khubaib/hooks/hooks.json` (a new `PreToolUse` Bash entry with
`"if": "Bash(git *)"` and `"onFailure": "block"`, as the other commit gates have), create
`plugins/khubaib/lib/lint-commit-hook.mjs` and its test; modify `tests/run.sh` (the pins).

- The hook uses the host edge's `read` and `reply` (stage 1) and the existing commit finder of
  `quality-guard.mjs` to find a `git commit`, then runs `runLint` on the files the commit holds.
  A violation is a deny with the lint output; the hook's own fault blocks the commit for an agent
  and prints the cause, as the other commit gates do ("fails closed"). **Call 6b-12:** the
  existing commit-gate conventions are reused unchanged; he can correct them.
- Not covered, as for the other gates: `--no-verify` is not what skips this (it is a provider
  hook, not a git hook), but a commit made by a script or from his terminal is never seen. CI is
  what decides (task 6b.14, and the gate in milestone 3).
- **Pins:** `hooks.json` gains one entry, so the pins at `tests/run.sh` lines 743 to 749 change
  (the count of commands, the shape of `PreToolUse`). The PR body quotes each old and new value
  and asks for his approval.

- [ ] **Step 1: failing tests** (a commit with a violating file is denied with the file and rule
      named; a clean commit passes; a lint fault blocks and names the cause; a repo with no lint
      command is silent). **Steps 2 to 5.**

## Task 6b.13: lint feedback after an edit

Base: 6b.12.

**Files:** modify `hooks.json` (a `PostToolUse` `Edit|Write` entry), create
`plugins/khubaib/lib/lint-edit-hook.mjs` and its test.

- L1: "provider hooks run it on the changed file after an edit as early feedback". The hook runs
  `runLint` on the one file and, if there are violations, gives them back to the model the way the
  other post-edit checks do (stderr, exit 2). Its own fault is one line and exit 1, which shows to
  him and blocks nothing (the same two behaviours as the existing post-edit checks, Call 6b-12).
- Timeout: the other post-edit hooks use 10 seconds; the PR body states the measured time of a lint
  run on the fixture project and whether 10 seconds is enough.

- [ ] **Steps 1 to 5** as task 6b.12, with the pins changed again and named.

## Task 6b.14: CI runs the project's lint command

Base: 6b.11. **Blocked on Open 6b-9.**

**Files:** depends on the option. For the recommended option, none in this milestone: the lint
step is part of the gate's check (task 3.4), which calls `project-lint.mjs`; this task is then the
live proof in the throwaway repository that a lint failure fails the required check. For the other
options, a reusable workflow `.github/workflows/outerkit-lint.yml` (`workflow_call`) or a
documented snippet.

- [ ] A throwaway repository with one rule violated: the PR's check fails with the rule named; the
      violation is fixed: the check passes. Dated note.

## Task 6b.15: move the existing checks he decides to move

Base: `main`. **Blocked on Open 6b-3 and Open 6b-4**, and on pull request #42 being merged or
parked. Touches the shared hooks file (overlap 1).

For each check he rules should move:

- [ ] **Parity first.** Every case of the old check's test file runs against the new lint rule
      (one `node --test` file in `lint-plugin/test/`, reading the old cases from the old test file
      at this task's base). A case with a different verdict is listed, not changed.
- [ ] Remove the check's entries from `hooks.json`, its script (or the moved part of it), its
      tests, and the matching text in the skill's `SKILL.md` ("How the guard enforces it",
      "Limits"), and point the skill at the lint rule. The skill's rules stay as advice for what is
      not lintable.
- [ ] **Waivers.** The guard's waiver comment `allow <rule>: <why>` is not understood by ESLint.
      Search the repo and, for each waiver, the matching `eslint-disable-next-line outerkit/<rule>
      -- <why>`. A project that carries old waivers gets the list.
- [ ] **Pins:** quote each old and new value in `tests/run.sh` and wait for his approval.
- [ ] `bash tests/run.sh` and every `node --test` line of CI pass.

## Task 6b.16: live acceptance

No PR. In a throwaway project with ESLint, the plugin installed as Open 6b-2 rules, and a
throwaway repository for CI:

- [ ] The commit hook denies a commit with a violation of each moved rule and of the `useEffect`
      rules, and lets a clean commit through. The post-edit hook gives feedback on the same files.
- [ ] A disable comment without a reason fails the lint, in the editor's command and in CI.
- [ ] CI fails a PR with a violation and passes the fixed one.
- [ ] A dated note with each result and the time a lint run adds to a commit and to an edit.

**Not verified at the base of this milestone:** that ESLint's `RuleTester` runs under `node:test`
(task 6b.0 tests it); that bulk suppressions exist in the ESLint version he uses; that a flat
config plugin loads in the project's editor (the editor integration is not tested by any task here).

**Open items of milestone 6b:** 6b-1 dependencies and reuse; 6b-2 how a project gets the plugin;
6b-3 when the React hook checks stop; 6b-4 the backend and Postgres checks; 6b-5 the placement
rules; 6b-6 the comment position for a `use-*.ts` effect, and 6b-7 effects in other files (one
decision, asked as one entry); 6b-8 how the lint command is found; 6b-9 where CI's lint step lives;
6b-10 existing violations in old code. Each is in "Open items" below.

---

# Milestone 3: the gate (lane B)

**Rulings:** V2 (workflow order, commit and CI decide, hooks warn), F1 (the workflow turns his app
answer into a GitHub approval; first task tests that it can post the review and under whose
account; if it posts as a bot or with a token an agent could use, he approves on the git host
himself), P5 (every PR needs a stage record or his allowance, given in the app and logged with its
kind), P6 (settings read from the main branch), V4 (control files guarded; the check enforces the
held rules that can be checked there), answer 1 (a gate stops an agent from editing `.outerkit/`
without his approval, in every mode), answers 5b and 5c (an allowance is logged with a kind made
of facts a script can see).

**Accepted when** (copied from `roadmap.md`):

- [ ] Branch protection on `main` requires the gate's check and an approving review.
- [ ] His "merge" answer in the app becomes an approving review on the PR, under an account an
      agent cannot use; if that cannot be done, he approves on GitHub himself and the docs say so.
- [ ] The check fails a PR that changes files outside its stage's allowed paths, and one with no
      stage record and no allowance from him.
- [ ] CI re-runs each chunk's acceptance checks instead of reading results an agent wrote.
- [ ] The check's own definition is read from `main`, so a PR cannot weaken the check that
      judges it.
- [ ] A PR made outside a workflow passes only with his allowance, given in the app and logged.

**Which acceptance criterion each task serves:** 1: 3.9. 2: 3.0, 3.6. 3: 3.1 to 3.4. 4: 3.5. 5: 3.4
and the live run 3.10. 6: 3.7. The local commit hook (3.8) is named in the design and the roadmap's
"He gets", not in the list above.

**What exists at this milestone's base** (stage 2's plan): the workflow, its plan folder
(`docs/plans/<yyyy-mm-dd>-<slug>/` with `mode`, `alignment.md`, `plan.md`, `tasks/NN-<slug>.md`),
the plan PR from branch `work/<slug>` merged on his answer, a chunk PR per chunk, his answers as
workflow questions recorded as `answeredBy: "T3 Code Desktop"`, and `t3 workflow show <run> --json`.
**There is no stage record yet** (stage 2 kept chunk states in the run, not in files), no check on
the git host, and no branch protection.

**Call 3-1.** The gate's code is Node built-ins in a new top-level `gate/` folder
(`gate/gate.mjs`, `gate/gate.test.mjs`); CI runs it with `node gate/gate.mjs`. The check is named
`outerkit-gate`. Both names are the writer's.

**Call 3-2.** The gate job never runs code from the PR. It reads the PR's file list and the files it
needs as data. The job that re-runs a chunk's acceptance checks (task 3.5) does run the PR's code,
so it is a separate job with `permissions: contents: read` and no secrets. This is what keeps "a
PR cannot weaken the check that judges it" true.

## Task 3.0: can the workflow post a review, and as whom (F1)

No PR. His yes is needed for the throwaway repository and the workflow file placed in T3 Code's
folder, as in stage 2's task 2.0. Stage 2's task 2.0 already recorded whether `pullRequests.act`
has an approve action (the guide lists none); this task goes on from that note.

In a throwaway repository with a PR opened by an agent step:

- [ ] Which GitHub account does a workflow `step` act as when it runs `gh`? Record the login and
      whether it is the same login the agents' shell uses.
- [ ] Does `gh pr review --approve` from a step succeed on a PR that the same login opened? (GitHub
      does not let an author approve their own PR, from general knowledge, **not verified**: the
      test shows it.) Does it succeed from a second account or an app token?
- [ ] Can an agent thread that T3 Code started reach the credential the step used: `gh auth
      status`, `gh auth token`, a token in an environment variable, a keychain item? Record each.
      Everything runs as his own operating-system user on his machine, so a token stored where his
      user can read it is reachable by an agent unless a test shows otherwise.
- [ ] Does a branch protection rule that requires one approving review count the review that was
      posted?
- [ ] Result: a dated note ending in one of two outcomes, using his F1 wording. **Outcome A:** the
      review is posted under an account and a token no agent can use. **Outcome B:** it would post
      as a bot or with a token an agent could use; then F1's fallback applies, he approves on GitHub
      himself, and task 3.6 builds the fallback instead (task 3.6 says what each outcome builds).
      **Open 3-2** asks about the one case between: a separate bot account whose token no agent can
      reach.

## Task 3.1: allowed paths per stage

Base: stage 2 done.

**Files:** create `gate/paths.mjs`, `gate/paths.test.mjs`.

**Interfaces, produced:**

- `allowedPaths(stage, planFolder): { allow: string[], deny: string[] }` for a stage of the stage
  record (`align`, `plan`, `tasks`, `build`).
- `checkPaths(stage, planFolder, files): { ok: boolean, outside: string[] }`.
- Align, Plan and Tasks: only files under the work's plan folder. This is in the design ("Align
  through Tasks may change only the work's plan folder").
- Build: **Blocked on Open 3-3.** For the recommended option: anything except a deny list, and a
  chunk PR may change its own chunk file only on the status line.
- **Call 3-3 (the deny list, for every stage).** `.outerkit/` (answer 1: "A gate stops an agent from
  editing it without his approval, in every mode"), plus `.github/workflows/` and `gate/`, so that a
  PR cannot change the check that judges it. A PR to outerkit's own repository that must change
  `gate/` (including the PRs that build this milestone) is therefore a PR "outside the flow" and
  needs his allowance, task 3.7.

- [ ] **Step 1: failing tests:** a plan-stage change to `src/app.ts` is outside; to the plan folder
      is inside; a chunk PR that edits another chunk's file is outside; a change to
      `.github/workflows/gate.yml`, `gate/gate.mjs` or `.outerkit/config.json` is outside in every
      stage; a path with `..` or a symlink that escapes the repo is outside (paths come from the
      git host's file list and are checked as given, never resolved on the runner's disk).
- [ ] **Steps 2 to 5:** `node --test gate/paths.test.mjs` FAIL, implement, PASS, PR.

## Task 3.2: the stage record

Base: 3.1. **Blocked on Open 3-1.**

**Files:** create `gate/record.mjs`, `gate/record.test.mjs`; modify the workflow
(`workflows/outerkit-flow.ts`) and `workflows/outerkit-flow/plan-folder.ts`.

**Interfaces, produced** (the content is fixed by the design; where it is kept is Open 3-1):

```
StageRecord = {
  v: 1,
  work: "<yyyy-mm-dd>-<slug>",
  kind: "plan" | "chunk",
  chunk?: "NN-<slug>",
  stage: "align" | "plan" | "tasks" | "build",
  approvals: [{ what: "alignment" | "plan" | "chunks" | "merge", answeredBy: string, at: string }],
  run: "<workflow run id>"
}
validateRecord(record): { ok, problems: string[] }
```

- The design says only that the record "lists his earlier approvals with their times". The field
  names above are the writer's (**Call 3-4**); the content (stage, approvals with times, answered
  in the app) is the design's.
- `validateRecord` fails a record whose approvals are not all `answeredBy: "T3 Code Desktop"`, one
  missing an approval that its stage needs (an `align` and a `plan` approval before `tasks`), and
  one for another work than the PR's plan folder.
- The workflow writes the record in a `step` from `t3 workflow show <run> --json`, so each
  approval's `answeredBy` is copied from the engine's record, not from an agent's report.

- [ ] **Step 1: failing tests** for each failure above. **Steps 2 to 5.** The PR body states, for
      the chosen option of Open 3-1, who can forge the record and what stops that.

## Task 3.3: the gate check

Base: 3.2.

**Files:** create `gate/gate.mjs`, `gate/gate.test.mjs`, `gate/fixtures/` (PR descriptions as JSON:
file list, record, review, allowance).

**Interfaces, produced:**

```
gate check --pr <json file>        reads PR data, prints one line per failure, exits 1 on any failure,
                                   0 on pass, 2 when the gate itself failed (never a pass)
checkPr({ files, record, allowance, base }) -> { ok, failures: [{ rule, detail }] }
rules: no-record-no-allowance, path-outside-stage, record-invalid, approval-not-from-app,
       control-path-touched, acceptance-check-failed (task 3.5)
```

- A PR with a valid record whose files are inside its stage's allowed paths passes. A PR with no
  record and no allowance fails with `no-record-no-allowance`. A PR with a record and a file outside
  fails with `path-outside-stage` and names the file.
- The gate's own failure (unreadable input, an exception) exits 2 and fails the required check; it
  is never read as a pass.
- Each decision writes one log line with `decision: 'stage-refused'`, the rule name
  and the work id, never a path (the log's rule). That value is new in `log.mjs`; this task adds
  `stage-refused` and `allowance` (task 3.7 uses it) to the list, nothing else.

- [ ] **Step 1: failing tests** over the fixtures, each rule once, and one fixture per way a PR could
      try to look in order: a record for another work, a record with an approval answered by
      command, an allowance for another PR number.
- [ ] **Steps 2 to 5.**

## Task 3.4: the required CI check, read from `main`

Base: 3.3. The lint step needs task 6b.11 merged (overlap 8); until then the step is left out.

**Files:** create `.github/workflows/gate.yml`, `docs/gate.md`; modify `.github/workflows/ci.yml`
(one line: `node --test gate/*.test.mjs`).

- **How "read from `main`" is done.** The gate workflow triggers on `pull_request_target` (and
  `pull_request_review`, so an allowance given as a review re-runs it, **Call 3-5**). That event
  runs the workflow file and the script from the base branch, so a PR cannot change them. The job
  checks out `main`, fetches the PR's head as data (`git fetch` of the head ref, `git diff
  --name-only`), and never builds or runs anything from it (Call 3-2). The job's token has
  `contents: read` and `pull-requests: read`.
- **Lint step:** after 6b.11, the job runs `project-lint.mjs` for the project's lint command. That
  command runs code of the project, so it belongs in the second job of task 3.5 (PR code, no
  secrets), not in the gate job. Task 3.5 holds it.
- **Other repositories** get the gate by Open 3-8; this task makes it work in outerkit's own
  repository and in the throwaway repository.
- `docs/gate.md`: what the check refuses and why, how an allowance is given, and what it does not
  cover: a PR can still change what the acceptance checks do by editing the tests they run, and
  an agent with his `gh` login could still merge until branch protection is on.

- [ ] **Step 1: failing tests.** A workflow cannot be run on a developer's machine, so the tests
      are `gate.test.mjs` cases that read `gate.yml` as text and assert it triggers only on
      `pull_request_target` and `pull_request_review`, has no `actions/checkout` of the head ref
      with `ref:` set to the PR head, has `permissions` read-only, and runs no `npm`, `node` or
      `bash` command from a path that is inside the PR's checkout.
- [ ] **Step 2:** `node --test gate/*.test.mjs`. Expected: FAIL, then PASS.
- [ ] **Step 3: live**, in the throwaway repository: a PR that edits `gate/gate.mjs` to always pass
      still fails the check (the base's copy ran). Dated note.
- [ ] **Step 4:** commit, push, open the PR.

## Task 3.5: acceptance checks are re-run in CI

Base: 3.4. **Blocked on Open 3-4.**

**Files:** modify `workflows/outerkit-flow/plan-folder.ts` (the chunk file's checks) and its tests,
`workflows/outerkit-flow/briefs.ts`; create `gate/checks.mjs`, `gate/checks.test.mjs`; modify
`.github/workflows/gate.yml` (a second job).

For the recommended option of Open 3-4:

- A chunk file's `## Acceptance criteria` items may each carry a command on a line that starts
  `check:`. `readChunks` returns the commands. The task creator's brief says to write one for each
  criterion a script can check, and to leave the rest without one; criteria without a command are
  listed, not re-run.
- The second job of `gate.yml` runs on `pull_request` (the PR's code), with `permissions: contents:
  read` and no secrets. It reads the chunk file **from the base branch**, never from the PR (the
  chunk PR itself changes the file's status line, and a PR must not choose its own checks), runs each
  `check:` command, and fails when one fails. It also runs the project's lint command (task 6b.11)
  here.
- The PR body and the check's output list each criterion as re-run (with its result) or not re-run.
- **Not covered:** a PR can change a test that a `check:` command runs. The limit is stated in
  `docs/gate.md` and in the PR body.

- [ ] **Step 1: failing tests:** `readChunks` returns the commands; a chunk file whose `check:` line
      is empty throws naming the file; the second job's text contains no `secrets.` and reads
      the chunk file from the base ref; a failing command fails the job (the test runs the runner
      against a fixture with `true` and `false`).
- [ ] **Steps 2 to 5.** Stage 2's helper tests still pass with no expected value changed: the new
      field is optional.

## Task 3.6: his app answer becomes an approving review (F1)

Base: 3.5 and 3.0's note. **Blocked on the outcome of task 3.0.**

**Files:** modify `workflows/outerkit-flow.ts`, `docs/workflows.md`, `docs/gate.md`.

- **If outcome A:** after his "merge" answer, a `step` posts an approving review on the PR with the
  credential task 3.0 found no agent can use, with a body that names the run and lists his approvals
  from the stage record; then `pullRequests.act(..., "merge")` as stage 2 does. A review post that
  fails stops the chunk and is reported to him; it is never skipped.
- **If outcome B:** no review is posted. The workflow's question changes to "approve it on GitHub,
  then answer here"; after his answer the step waits for the PR to be mergeable (an approving review
  from a person who is not an agent's account) and then merges. `docs/gate.md` and
  `docs/workflows.md` say plainly that he approves on GitHub himself and why.
- Either way, the workflow still refuses to merge unless every approval in the run is recorded
  `answeredBy: "T3 Code Desktop"` (stage 2, step 6).

- [ ] **Step 1: failing tests:** the helper that builds the review body is tested (it holds no
      path or secret); the decision function `reviewPlan`-style helper `approvalRoute(outcome)`
      returns `post` or `github` and throws on anything else.
- [ ] **Steps 2 to 5.** The live proof is task 3.10.

## Task 3.7: an allowance for a PR outside the flow (P5)

Base: 3.6. **Blocked on Open 3-5 and Open 3-6.**

**Files:** create `workflows/outerkit-allow.ts`, `workflows/outerkit-flow/allowance.ts` and tests,
`gate/allowance.mjs` and tests; modify `plugins/khubaib/lib/log.mjs` (the `allowance` value, if
task 3.3 did not add it).

For the recommended option of Open 3-5:

- He starts a small workflow, `outerkit-allow`, with a PR number. It shows him the PR's size and
  the **kind** (below), asks "allow this PR to skip the flow?" in the app, and on yes posts the
  allowance in a form the gate can read from the git host (a review whose body carries a fixed
  marker line and the kind, by the route of task 3.6's outcome), and logs `decision: 'allowance'`
  with the kind. On no or on timeout nothing is posted. A question that times out is never an
  allowance.
- **The kind** (the design's Call, kept): the stage skipped, the file types, the number of files in
  buckets (1, 2 to 5, 6 or more), and whether a dependency file or `.outerkit/` changed. All are
  facts a script can see. `allowanceKind(files)` is a pure function with tests. Counts are kept per
  repository for stage 8's proposal after three allowances; this task only writes them to the log.
- The gate treats an allowance as valid only for the PR number and the head commit it names.
  A later commit invalidates it, so an allowed PR cannot be changed afterwards.
- **Control paths** (Call 3-3) need an allowance too, and the allowance's kind says so.

- [ ] **Step 1: failing tests:** the kind of each fixture diff; an allowance for another PR or an
      older commit does not count; a marker line posted by anyone but the route's account does not
      count; a timed-out question posts nothing.
- [ ] **Steps 2 to 5.**

## Task 3.8: the commit hook and ADR 0007

Base: 3.3. **Blocked on Open 3-7.**

**Files:** create `docs/adr/0007-gates-bind-hand-made-commits.md` (`proposed`, the number fixed in
the 2026-12-17 plan; only he accepts it) and, for the recommended option, `gate/pre-commit.sh`
and its test.

For the recommended option of Open 3-7: a git `pre-commit` script that runs `gate/gate.mjs
check --local` on the staged files against the work's allowed paths when the branch is a work
branch, and runs the project's lint (task 6b.11). On a fault of the gate itself, an agent is
blocked and he is warned (his ruling O8 of 2026-12-17, "Agents blocked, you warned"). How the
script tells an agent from him is Open 3-7. The hook is installed per repository by his command;
`setup` installing it is stage 7.

- [ ] **Step 1: failing tests** in a throwaway repository: a commit outside the stage's paths is
      refused with the file named; a clean commit passes; a gate fault blocks when the agent signal
      is set and warns when it is not. **Steps 2 to 5.** The PR body says what `--no-verify` and a
      commit from another tool skip, and that CI decides.

## Task 3.9: branch protection on `main`

No agent changes it: it is his repository setting (stage plan precondition 3). This task is a PR of
docs and a dated note.

- [ ] `docs/gate.md` gives the exact settings and one command for him to run: require a pull request
      before merging, require one approving review, require the status check `outerkit-gate` (and
      the existing `ci` check) to pass, require the branch to be up to date, no direct pushes, no
      bypass by administrators unless he chooses. (The setting is his; the command is shown, not run.)
- [ ] After he has set it, a read-only call (`gh api repos/<owner>/<repo>/branches/main/protection`)
      is run by the builder and its relevant fields (required checks, required review count) are
      recorded in a dated note. Acceptance criterion 1 reads that note.
- [ ] Not covered, stated: an administrator who can bypass the rule, and a protection that is turned
      off later (no check watches for that; **future work**).

## Task 3.10: live acceptance in a throwaway repository

No PR. A throwaway repository with branch protection set as task 3.9 shows, the workflow installed
as in stage 2 with his yes. Dated note with each result:

- [ ] A chunk PR from the workflow, his approval given in the app: the review (or his GitHub
      approval, by task 3.0's outcome) and the check pass; merge.
- [ ] A PR made by hand with no record: the check fails with `no-record-no-allowance`.
- [ ] A PR with a record that changes a file outside the stage: fails with `path-outside-stage`.
- [ ] A PR that edits the gate's script or `gate.yml` to pass: still fails (the base's copy ran).
- [ ] A PR whose `check:` command is edited in the PR's copy of the chunk file: the base's command
      runs and fails.
- [ ] An answer given by command (`t3 workflow signal`): the workflow stops the chunk (stage 2) and
      the gate rejects a record that lists it.
- [ ] A hand-made PR with his allowance given in the app: passes, one log line with the kind.
- [ ] An allowance for an older commit: fails once a new commit is pushed.

**Not verified at the base of this milestone:** that the workflow can post a review and as whom
(task 3.0); that `pull_request_target` and `pull_request_review` behave as described for a PR from a
branch of the same repository (task 3.4's live step); whether the app's record of an answer can be
produced by another route (the design lists it as not tested); whether an agent can start, cancel or
withdraw a run or a question with its `t3` command.

**Open items of milestone 3:** 3-1 the stage record; 3-2 a bot account for the review; 3-3 what a
build stage may change; 3-4 the form of acceptance checks; 3-5 how an allowance is given for a PR
with no run; 3-6 the skipped-stage allowance; 3-7 the commit hook's kind, and how it tells an agent
from him; 3-8 how other repositories get the gate.

---

# Milestone 4: Grok Build guardrails (lane A)

**Rulings:** the design (section 7): under T3 Code, Grok Build is the Cursor agent, with hooks in
`.cursor/hooks.json` and a `cursor` entry in the host edge; failures fail open unless the entry sets
`failClosed`; the hook input carries `user_email`; "the same gates in Grok Build under T3 Code";
his proof rule of 2026-12-18 (a support row reads `verified` only on a `setup doctor --live` result;
until then `configured` with a date). His V3: moved from second to fourth.

**What is known** (the dated note of 2026-12-18, a live run on his machine with a project-level hook
file): the project's `.cursor/hooks.json` loaded with no trust prompt; `sessionStart`,
`beforeSubmitPrompt`, `preToolUse`, `beforeShellExecution` and `stop` fired; a hook refused a shell
command with its message; the hook process received T3 Code's variables; the input fields are
snake_case (`hook_event_name`, `session_id`, `tool_name`, `tool_input`, `transcript_path`, `cwd`,
`conversation_id`, `generation_id`, `workspace_roots`, `cursor_version`, and `command` and `sandbox` on
the shell event) and carry `user_email`. The reply shape differs (`permission`, `agent_message`,
`user_message`, `followup_message`). Exit code 2 blocks; other exit codes let the action proceed;
invalid JSON blocks; the follow-up limit is 5 per script (vendor documentation).

**Accepted when** (copied from `roadmap.md`):

- [ ] A `cursor` entry in the host edge, with a contract test from recorded real inputs (no email
      or other personal data kept in fixtures).
- [ ] Each guardrail that exists for Claude Code either works under Grok Build or its row names why
      not.
- [ ] Tested live under T3 Code: a hook blocks a shell command and a file write; a user-level hook
      file works; whether "ask" works.
- [ ] Every entry whose fault must block sets `failClosed`.

**Which acceptance criterion each task serves:** 1: 4.1, 4.2. 2: 4.5 to 4.10. 3: 4.1 and 4.11. 4: 4.3.

**Guardrails that exist for Claude Code** (the list the second criterion runs over):

| Guardrail | Claude Code event | Grok Build event it would use |
|---|---|---|
| Commit gates: React, backend, Postgres (`--commit-hook`, deny) | `PreToolUse` Bash | `beforeShellExecution` |
| Post-edit checks: React, backend, Postgres (feedback) | `PostToolUse` Edit and Write | `afterFileEdit` |
| Reply checks: `summary-block`, `ask-via-tool` (send back) | `Stop` | `stop` with `followup_message` |
| Question guard: `ask-evidence` | `PreToolUse` `AskUserQuestion` | none known: whether Grok Build has a question tool is tested |
| Skill router (adds context) | `UserPromptSubmit`, `SubagentStart` | `beforeSubmitPrompt`, `subagentStart`, or `sessionStart` |
| Safety guard (`agent-guard`: secrets, force-push, push to `main`, installs, guard files) | `PreToolUse` Bash and the file tools | `beforeShellExecution`, `preToolUse` |
| Lint hooks (milestone 6b), if merged by then | `PreToolUse` Bash, `PostToolUse` | as the commit gates and post-edit checks |

## Task 4.0: preflight

No PR.

- [ ] Stage 1 is merged (the host edge with `read`, `reply`, `caps`, `attended`, `launcher`,
      `toolFromArgs`, the fixtures folder, the log). `git rev-parse HEAD`, `t3 --version` (0.1.16
      or later) and the version of Grok Build as `cursor_version` shows it are recorded.
- [ ] `docs/support.md` exists or does not (the old plan's W1-6 creates it; stage 1 and 2 plans do
      not schedule it): recorded, since task 4.10 depends on it.
- [ ] The throwaway T3 Code project of the 2026-12-18 test exists, or a new one is added with
      `t3 project add`. It has no outerkit code in it.
- [ ] Task 2.7 of stage 2 is merged or its branch is known, since both edit `agent-guard/guard.mjs`.

## Task 4.1: record real inputs and test what is listed untested (first task)

No PR for the live part; a PR for the fixtures. His yes is needed for each live step that touches
`~/.cursor/hooks.json` (Open 4-1 decides how).

**Files:** create `plugins/khubaib/lib/fixtures/cursor/<event>.json` (one scrubbed input per event
used), a dated note.

**Call 4-1 (where fixtures go).** Beside stage 1's, in `plugins/khubaib/lib/fixtures/cursor/`.

A probe hook (a throwaway script in the throwaway project's own `.cursor/`) records its stdin for
each event below and answers as each step needs. Each result is a row of the `cursor` entry's `caps`.

- [ ] Record one input per event: `sessionStart`, `beforeSubmitPrompt`, `preToolUse`,
      `postToolUse`, `beforeShellExecution`, `afterFileEdit`, `subagentStart`, `stop`. Scrub:
      `user_email` is deleted (not replaced by a dummy that looks real), and `session_id`,
      `conversation_id`, `generation_id`, `cwd`, `workspace_roots`, `transcript_path` and any path or
      name become fixed dummy values. A test fails on a fixture that holds `@`, `/Users/`, `/home/`
      or `/private/`.
- [ ] **Can a hook block a file write?** (the design's first check: "the vendor page and outerkit's
      own safety guard notes disagree".) A `preToolUse` hook that denies a write tool call, and
      an `afterFileEdit` hook that returns non-zero: does the file change? Record both.
- [ ] **`ask` on a shell command** in a thread started by `t3 thread start --provider cursor --model
      <model> --wait --json` with nobody there: does it wait, deny, allow or fail the thread?
- [ ] **`stop` with `followup_message`:** does it continue the turn, how many times, and does the
      next `stop` input carry the same per-turn id (the send-back cap of milestone 5 needs one)?
- [ ] **`afterFileEdit`** and **`subagentStart`:** do they fire, with what input, and can their
      output reach the model?
- [ ] **Context at prompt time:** can `beforeSubmitPrompt` or `sessionStart` add text to the model's
      context? (The delivery mode design says Cursor "can't add context at prompt time".)
- [ ] **`failClosed`:** a hook that crashes with and without `"failClosed": true`: which blocks?
- [ ] **A question tool:** does a Grok Build thread offer one, under what tool name, and does
      `preToolUse` see it?
- [ ] **A user-level hook file** (`~/.cursor/hooks.json`, where outerkit would install): does it
      load, does it fire alongside the project-level one, which wins on a clash? **Open 4-1.**
- [ ] **His existing safety guard:** if his `~/.cursor/hooks.json` already wires `agent-guard`
      (its README says it is wired from there), does it fire in a T3 Code thread? Only a read of the
      file is allowed without his yes.
- [ ] Result: a dated note with a row per check, which fixtures were committed, and any check whose
      result is a reason to stop. If a check shows that a hook cannot block a file write, say so; it
      changes tasks 4.6 and 4.9 and Open 4-3.

## Task 4.2: the `cursor` entry in the host edge

Base: 4.1 merged. Lane A's own file.

**Files:** modify `plugins/khubaib/lib/host.mjs`, `plugins/khubaib/lib/host.test.mjs`.

**Interfaces, extended** (stage 1's contract, no change to the `claude` entry):

- `read('cursor', stdinText)` maps the fixture's fields to the plain object: `hook_event_name` to
  `event`, `session_id`, `cwd`, `tool_name`, `tool_input`, `transcript_path`, `command` of the shell
  event, `cursor_version` to `toolVersion`, `conversation_id` and `generation_id` kept in `raw` only.
  It throws on input that is not JSON and on input whose field names are not Cursor's (as the
  Claude entry does for others'). `user_email` is not mapped and is removed from `raw`.
- `reply('cursor', event, decision)` writes what each decision kind needs: `deny` as exit code 2
  or `permission: "deny"` with `agent_message` and `user_message`; `ask` as `permission: "ask"`
  where 4.1 showed `ask` works, else the weaker kind with `weakened` set; `context` per 4.1;
  `sendback` as `followup_message`; `feedback` per 4.1; `fault` per task 4.3's table.
- `caps.cursor`: `{ ask, rejectEdit, promptContext, sendBack, sendBackCap: 5, source }`, every value
  with a non-empty `source` (the note of task 4.1 or the vendor page).
- `launcher('cursor', env)` returns `t3-code` when `T3CODE_CLI_PATH` or `T3CODE_DESKTOP_HOST_SCOPE`
  is set (already for every tool); otherwise `cursor` when `CURSOR_AGENT` is `1`, else `undefined`.
- `attended('cursor', env, event)` returns `unknown` unless `OUTERKIT_UNATTENDED=1` (the
  `sdk`-prefix fallback is Claude's only).

- [ ] **Step 1: failing tests:** every fixture reads to the named fields; an input with `hookEventName`
      (Claude's shape) given to `cursor` throws; `user_email` never appears in `read`'s result or in
      any fixture; every `caps.cursor` value has a source; the grep test of stage 1 (no hook script
      names a tool's own field) still passes.
- [ ] **Steps 2 to 5:** FAIL, implement, `bash tests/run.sh` and `node --test plugins/khubaib/lib/*.test.mjs`
      PASS with no expected value changed, PR.

## Task 4.3: the hook entries for Grok Build, and which ones fail closed

Base: 4.2.

**Files:** create `plugins/khubaib/hooks/cursor-hooks.json` and `plugins/khubaib/lib/cursor-hooks.test.mjs`.

**Call 4-2 (file and shape).** One committed file in the plugin, in Grok Build's own format
(`{"version": 1, "hooks": {...}}`), each entry with a command that runs the same script as Claude
Code's with `--tool cursor`, and a marker so `setup` can tell its own entries (task 4.4).

**Which entries set `failClosed: true`** (**Call 4-3**, from the three fault behaviours stage 1's H1
keeps): an entry whose fault must block today. That is every commit gate (a fault blocks the commit
for an agent). An edit check's fault shows to him and blocks nothing, so it does not. A reply hook's
fault is a notice and the reply stands, so it does not. The safety guard answers its own fault with
`ask`, so its entries do not set `failClosed` but the script itself must emit that answer; if 4.1
showed `ask` does not work, its fault answer becomes a deny and Open 4-2 applies.

- [ ] **Step 1: failing tests:** the file parses; every entry's command names a script that exists;
      every commit-gate entry has `failClosed: true`; no entry that must not block has it; every
      entry carries the marker; a test lists the events used and fails when one is not an event
      that 4.1 saw firing.
- [ ] **Steps 2 to 5.**

## Task 4.4: `setup` installs, uninstalls and checks the Grok Build hooks

Base: 4.3. Lane A's file `setup`.

**Files:** modify `setup`, `tests/run.sh` (a block of its own).

- `setup install` merges the entries of `cursor-hooks.json` into `~/.cursor/hooks.json`, backing the
  file up first, keeping everything he has there; `setup uninstall` removes only entries that carry
  the marker and, if nothing else is left, leaves the file as it found it. Idempotent: install twice
  gives one set. **Call 4-4:** install target is the user-level file, since the design says "which is
  where outerkit would install" and the acceptance names a user-level hook file; a project-level
  install is not built.
- `setup doctor` gets one row per Grok Build hook: its name and when it last fired from the log with
  `tool: cursor`, or `never`; a second line for `launcher: t3-code`. It never marks a row `verified`.
- The managed install is not touched.

- [ ] **Step 1: failing tests** in `tests/run.sh` with a throwaway HOME: a missing file is created; an
      existing file with his own entries keeps them and gains ours; uninstall leaves his entries and
      the backup; running install twice changes nothing; a file that is not valid JSON stops with a
      message and is not overwritten.
- [ ] **Steps 2 to 5.** `shellcheck setup tests/run.sh` passes. The test never reads the real home.

## Task 4.5: the commit gates under Grok Build

Base: 4.4. **Shape depends on 4.1** (the shell event's reply).

**Files:** modify `plugins/khubaib/lib/quality-guard.mjs` and the React commit gate only through the
host edge (no script names a Cursor field itself); tests.

- The three commit gates run on `beforeShellExecution`: the same `git commit` finder reads the
  event's `command`, and a violation is a deny with the same message.
- A gate's own fault blocks (task 4.3's `failClosed` and the script's exit 2).

- [ ] **Step 1: failing tests** from the recorded shell fixture: a commit with a violation is denied
      with the rule named; a clean commit and a non-commit command pass; a crash blocks.
- [ ] **Steps 2 to 5.** If 4.1 showed the shell event cannot carry a deny message to the model, the
      row for this guardrail says so and the task ends there (acceptance criterion 2 allows it).

## Task 4.6: the post-edit checks under Grok Build

Base: 4.5. **Shape depends on 4.1** (`afterFileEdit` and whether its output reaches the model).

- If `afterFileEdit` fires and can give feedback: wire the three post-edit checks and the lint
  feedback hook (if merged) to it, with the same "only violations the edit adds" rule where the
  event carries the file before and after, else the file's current text. **Open 4-3** if the event
  carries no "before".
- If it cannot give feedback to the model: the row says "feedback not possible: <why>", the
  commit gate (4.5) is the enforcement, and the task ends.

- [ ] Steps as 4.5, with the recorded `afterFileEdit` fixture.

## Task 4.7: the reply checks and the question guard under Grok Build

Base: 4.6. **Shape depends on 4.1** (`stop`, `followup_message`, a per-turn id, a question tool).

- `summary-block` and `ask-via-tool` run on `stop` and send back with `followup_message`. Grok
  Build's own cap is 5 follow-ups per script; outerkit's cap of one per check per turn arrives with
  milestone 5. Until it does, the row says the cap is the tool's own.
- `ask-evidence` runs only if 4.1 found a question tool, on `preToolUse` for that tool name; otherwise
  its row reads "no question tool: not applicable" and the local-page fallback (stage 8) is named.

- [ ] Steps as 4.5.

## Task 4.8: the skill router under Grok Build

Base: 4.7. **Shape depends on 4.1** (context at prompt time).

- If an event can add context (`beforeSubmitPrompt`, `sessionStart` or `subagentStart`): the router
  runs on it. If only `sessionStart` can, the router's note is added once at session start, as the
  delivery mode design says for Cursor, and the row says "once per session, not per prompt".
- If none can: the row says so, and **Open 4-3** names the options.

- [ ] Steps as 4.5.

## Task 4.9: the safety guard under Grok Build

Base: 4.8 and task 2.7 merged. Edits `agent-guard/guard.mjs` (overlap 2).

- `agent-guard/guard.mjs` already has a `--tool cursor` path for `beforeShellExecution` (its first
  lines say it serves Cursor hooks), and its README says Cursor runs no hook before its own file
  edits. Task 4.1 tested whether `preToolUse` blocks a file write. If it does: the guard gains the
  file-write path for `cursor` (secrets files, the guard's own files, `.cursor/hooks.json` and the
  `.claude` and `.cursor` folders), with tests. If it does not: the row for file writes reads "shell
  writes only", as the README says today, and the commit gate and branch protection (milestone 3)
  are what decide.
- The entries are wired by `setup` (4.4): the guard's `~/.cursor/hooks.json` entries are his own and
  outerkit does not duplicate them if they exist (a test with his entry present).

- [ ] Steps as 4.5, with `node --test agent-guard/guard.test.mjs`.

## Task 4.10: the support table

Base: 4.9.

**Files:** create or modify `docs/support.md`; modify `README.md` (one link); add a check to
`tests/run.sh` (its own block).

**Call 4-5.** The table is the one the old plan's W1-6 specifies (one row per behaviour per tool and
per launcher: tool, started by, tool version, state, strength, last seen firing, evidence, source;
state one of `verified`, `configured`, `unsupported`, `failed`; strength one of `blocks`, `feedback`,
`advisory`, `none`). If W1-6 is not merged, this task creates the file with that format and the
Grok Build rows only, and does not write rows for Codex or OpenCode beyond "not supported yet".

- One row for each guardrail of the list above under Grok Build started by T3 Code. Every row reads
  `configured` with the date of task 4.1's note and its evidence kind ("a fixture from a recorded
  input", "a headless run", "the log read after a thread"), because `verified` needs
  `setup doctor --live` (his rule of 2026-12-18). A guardrail that does not work names why.
- A weaker row says `weakened` and what it does instead. Acceptance criterion 2 is read off this
  table.
- **Test:** a row that reads `verified` must have evidence that starts with `setup doctor --live`
  (W1-6's check, added if absent).

## Task 4.11: live acceptance under T3 Code

No PR. His yes and his own step: `./setup install` on his machine (it changes his
`~/.cursor/hooks.json`, with the backup of task 4.4). Then the coordinator, by command, in the
throwaway project:

- [ ] A `cursor` thread (`t3 thread start --provider cursor --model <model> --wait --json`) with a
      prompt that makes it run a `git commit` that violates a commit gate: the gate denies it.
- [ ] A prompt that makes it write a secrets-like file in the throwaway project: a hook blocks the
      write, or the note says it cannot (task 4.1).
- [ ] A prompt that edits a file against a post-edit check: feedback arrives, or the note says why not.
- [ ] A reply that breaks the reply check: it is sent back, once.
- [ ] A hook that crashes on purpose in a throwaway copy of the entry: a commit-gate entry blocks
      (`failClosed`), an edit-check entry does not.
- [ ] Whether `ask` works (task 4.1's result confirmed with the installed entries).
- [ ] The log has a line for each hook that fired, with `tool: cursor`, `launcher: t3-code` and no
      email or path; `setup doctor` shows the dates.
- [ ] A dated note. The support table's dates are updated from it.

**Not verified at the base of this milestone:** every item of task 4.1, which is the point of the
task; whether T3 Code starts Grok Build with the user-level file read at all (the 2026-12-18 test
used a project file); whether rules text and the five `always` skills load in Grok Build (not in this
milestone: layers, stage 6).

**Open items of milestone 4:** 4-1 how the user-level hook file is tested without touching his real
one; 4-2 what to do if `ask` hangs or is not honoured; 4-3 what to do with a guardrail Grok Build
cannot enforce.

---

# Milestone 5: modes and roles (lane B, after milestone 3)

**Rulings:** W2, P1 (four modes `critical`, `standard`, `yolo`, `poc`), P2 (the stage table), P3
(agents at once 3, 3, 4, 4), W3 (seven roles, three levels, his corrected table), V6 (the mode
chosen once per piece of work, written in the plan folder, no default in the config), V5 and F2
(the roles table saved from the dashboard or edited on disk; weakening a reviewer needs his approval
in the app; raising does not), V8 (the retry rule, kept from stage 2), W1-3 of the 2026-12-17 plan
(the send-back cap, O4: one per check per turn), delivery mode rulings 1, 5, 7, 10, 11, 13, 14, 15,
17 and its knob table (kept as he ruled), design section 12 (what changes).

**Accepted when** (copied from `roadmap.md`):

- [ ] Four modes, each running the stage table he ruled (P2); `yolo` with an optional deadline and
      cut list.
- [ ] Seven roles on three levels, each with provider and vendor; the starting table as he
      corrected it; agents at once 3, 3, 4, 4.
- [ ] The mode is asked once per piece of work and recorded where only the workflow can write it.
- [ ] A change that weakens a reviewer takes effect only after his approval in the app.
- [ ] The session's first line states the mode and anything switched off.
- [ ] The send-back cap holds once per check per turn.
- [ ] The rest of the delivery mode's settings (decisions, UI evidence, docs, brief, findings, local
      checks, review timing, the PR body's "Skipped in" lines) work as he ruled.

**Which acceptance criterion each task serves:** 1: 5.1, 5.4, 5.5, 5.11. 2: 5.2. 3: 5.3. 4: 5.6.
5: 5.7, 5.8. 6: 5.9. 7: 5.10. Task 5.0 is the preflight; 5.11 is the live proof.

**What exists at this milestone's base:** stage 2's workflow with one fixed mode (`standard`), one
roles file `roles.json` shipped with the workflow, the helper interfaces named under "Reuses", the
`mode` file in the plan folder holding the word `standard`; milestone 3's stage record, gate and
allowance; stage 1's state folder (with `checkSessionId`, `setAside`, `prune`, `repoKey`, built in
stage 1 "though their first user is stage 5"), host edge and log.

## The tables this milestone implements

**The stage table** (P2, in `guided-flow-design.md` section 3), copied:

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

**The roles table** (W3, as he corrected it; columns in the order he saw them):

| Role | critical | standard | poc | yolo |
|---|---|---|---|---|
| Planner | frontier | frontier | mid | frontier |
| Designer (mocks) | frontier | mid | low | low |
| Task creator | mid | mid | low | mid |
| Builder (one agent per chunk) | frontier | mid | mid | mid |
| UI reviewer | frontier | frontier | none | mid |
| Code reviewer | frontier | mid | mid | mid |
| PR handler | low | low | low | low |
| Agents at once (P3) | 3 | 3 | 4 | 4 |

His table of W3 marks the code reviewer "other provider" in `critical`, `standard` and `yolo` and
not in `poc`; the design (section 3) says "The code reviewer in every mode is from another vendor
than the builder" and rulings 13 and 15 apply to every mode. This plan follows the design, as it
says it must. He can correct it. The old row "agents at once 2" for `critical` was the writer's
proposal and P3 replaced it.

**The delivery mode knobs** (`docs/delivery-mode.md`, kept as ruled). The columns are the delivery
mode's with `sprint` read as `yolo` (W2, P1). Two cells differ from the `sprint` column, and both
differences come from P2 and design section 12, not from this plan:

| Knob | critical | standard | poc | yolo | Note |
|---|---|---|---|---|---|
| `decisions` | ask-each | ask-each | batch | batch | as ruled |
| `plan` | design-doc | plan | short | short | yolo: was `timeboxed`; P2 says "short plan, with a cut list when a deadline is set". **Call 5-1** |
| `mockup` | first | first | build-then-show | first (rough) | yolo: was `show-at-slice-end`; P2 and design section 12 ("yolo shows a rough mock before code") |
| `prSize` | task | task | slice | slice | |
| `tests` | test-first-edges | test-first | breakable-logic | core-flows | |
| `reviews` | 3 | 2 | 1 | 1 | |
| `reviewAt` | each-pr | each-pr | end | each-pr | poc: see Open 5-5 |
| `uiEvidence` | all | main | none | main-then-end-pass | |
| `docs` | per-pr-adr | per-pr | end | readme-then-end | |
| `brief` | full | two-sizes | short | short | until the two sizes ship, `two-sizes` uses `full` (delivery mode Call) |
| `findings` | ask-each | ask-each | slice-end | slice-end | |
| `localChecks` | full | full | touched | touched | |
| `effort` | high | medium | low | medium | kept; Call 5-2 |

**Call 5-1.** Yolo's `plan` and `mockup` cells are read from P2 as the table says. Everything else
in the yolo column is the old `sprint` column, since the design changes only what section 12 lists.
**Call 5-2.** The knobs `builder`, `codeReviewer` and `uiReviewer` of DM-1 are dropped (the roles
table, with three levels, replaces them: design section 12, "ruling 6 replaced by three levels");
`effort` is kept (not listed there as replaced), and it reaches an agent as a model option where the
provider accepts one, which task 5.0 tests.

## Task 5.0: preflight and live checks

No PR. His yes is needed for the throwaway project and the workflow file placed in T3 Code's folder,
as in stage 2's task 2.0.

- [ ] Milestone 3 and stage 2 are merged. `git rev-parse HEAD`, `t3 --version` recorded. The source
      of DM-1 (`qa-level.mjs` and its test on `origin/feature/qa-level`, PR #41) still exists, or
      is merged: recorded, since task 5.1 brings it over.
- [ ] **Four agent steps at once** in worktrees in one pool (stage 2's task 2.0 tested three; `yolo`
      and `poc` need four). Record the result and any failure.
- [ ] **Effort as a model option:** which options does an `agent`'s `model.options` accept for each
      configured provider instance (a reasoning effort, or none)? If a provider has none, record it:
      the mode's `effort` then does nothing for that provider and the first line says so.
- [ ] **A workflow thread's identity:** can an `agent` step pass an environment variable or a marker
      that a hook in that thread can read (the guide's `environment` option may mean something else)?
      Can a hook learn the thread belongs to a run in another way? Open 5-4 depends on this.
- [ ] **The `store`:** a write inside a `step` is still there after a T3 Code restart, and a `step`
      can read it; the key is the repository key stage 2 uses for consent.
- [ ] **`ask`** with three choices and a typed reason (for the reviewer-weakening question and the
      deadline question).
- [ ] Result: a dated note. A failed check goes to him before task 5.1.

## Task 5.1: the mode table, and the plain-session resolver (reuses DM-1)

Base: `main`. **Blocked on Open 5-1.**

**Files:** create `workflows/outerkit-flow/modes.json` (the data of the three tables above that
the workflow needs), `plugins/khubaib/lib/mode.mjs`, `plugins/khubaib/lib/mode.test.mjs`.

**What is reused of DM-1.** The knob validation, overrides, argument parsing, error class (`ModeError`),
`checkValue`, `checkState`, `parseDeadline`, `parseArgs`, `resolveMode`, `overridesText`, `timeLeft`,
`prBodyLine` and `formatMode`, brought from `qa-level.mjs` and its tests as DM-1 says, with its
store half (`FILE`, `projectRoot`, `resolve(root)`, `planSet`, `writePlan`, `--write`) dropped.

**What changes from DM-1:**

- `MODES = ['critical', 'standard', 'poc', 'yolo']`; `sprint` is gone everywhere. `--deadline` and
  `--plan-file` are accepted only with `yolo` ("Confirmed 2026-12-17, 'Sprint only, else an error'",
  renamed by W2 and P1).
- The knob list is the table above (Call 5-1, Call 5-2). `HELD` stays the eight lines of the
  delivery mode's "Held in every mode". `ADVICE` per mode stays, with `yolo` for `sprint`.
- For the recommended option of Open 5-1: the preset values live in `modes.json`, which the workflow
  imports (copied with it into T3 Code's folder) and which `mode.mjs` reads from its own copy; a test
  in CI fails if the two files differ byte for byte.
- `modes.json` also holds the P2 stage table as data and the P3 agents-at-once numbers; it holds no
  model name.

- [ ] **Step 1: failing tests:** each preset deep-equals its column of the knob table; every preset
      sets every knob to a legal value; an override wins and is marked; `--deadline 48h` with `poc`
      throws matching `/only with yolo/`; the stage table in `modes.json` deep-equals the P2 table
      above (copied into the test as data); the two copies of `modes.json` are identical; `mode.mjs`
      holds no vendor word (DM-1's test, kept).
- [ ] **Step 2:** `node --test plugins/khubaib/lib/mode.test.mjs workflows/*.test.mjs`. Expected: FAIL.
- [ ] **Steps 3 to 5:** implement, run both suites, PR. The body links PR #41 and says what came over.

## Task 5.2: the roles table in the project's config, and the levels file

Base: 5.1.

**Files:** create `workflows/outerkit-flow/config.ts`, `workflows/outerkit-flow/levels.json`,
`workflows/outerkit-flow/config.default.json`; modify `workflows/outerkit-flow.test.mjs`
(additions only), `docs/workflows.md`.

**Interfaces, produced** (and what stays from stage 2):

```
// .outerkit/config.json, per project (W3). No key names a default mode (V6).
{ "version": 1,
  "modes": { "<mode>": { "agentsAtOnce": 3,
      "roles": { "planner": { "level": "frontier", "instance": "<instance id>" }, ...,
                 "uiReviewer": { "level": "none" } } } } }

// levels.json, one entry per provider instance (W3: "Each provider maps the three levels
// to its own models in one file"). The only place a model name appears.
{ "<instance id>": { "frontier": { "model": "<model>", "vendor": "<vendor>" },
                     "mid": { ... }, "low": { ... } } }

readConfig(text): Config                      throws, naming the field, on a missing mode or role,
                                              an unknown key, a `mode` key, a level outside
                                              low|mid|frontier|none, `none` on a role other than
                                              the two reviewers, agentsAtOnce outside 1 to 8
resolveRoles(config, levels, mode): Roles     the SAME shape stage 2's readRoles returns
                                              (instance, model, vendor, level per role,
                                              builderUp derived), so reviewPlan, nextAttempt and
                                              briefs are unchanged
```

- **Call 5-3.** `levels.json` is one file with one entry per provider instance. His words say "one
  file per provider" (design section 3) and "one small data file ... one entry per provider"
  (delivery mode); this plan reads them as one file. The model names are his to choose, written in
  this task's PR for his approval, and written nowhere else.
- **Call 5-4.** `builderUp` is no longer a field: it is the next level up from the builder's level
  (low, mid, frontier) on the same instance, absent at `frontier` (stage 2's Call, now derived).
- A designer role is new (stage 2 had none); `config.default.json` is the W3 table and P3's numbers
  as the starting preset, which he copies to `.outerkit/config.json`. **Call 5-5 (no config).** A run
  in a project with no `.outerkit/config.json` stops with a message naming the file and the copy
  command; it does not use the preset silently (his working agreement: "missing config throws").
  Stage 7 writes the file for him.
- Stage 2's tests for `readRoles` and `reviewPlan` pass with no expected value changed.

- [ ] **Step 1: failing tests:** the default preset reads; each failure above throws with the field
      named; `resolveRoles` for each mode equals the W3 table (copied as data); `critical`'s builder
      is `frontier`, so `builderUp` is absent and `nextAttempt` asks after two tries (V8); `agentsAtOnce`
      is 3, 3, 4, 4; no model name appears outside `levels.json` (a scan of the folder).
- [ ] **Steps 2 to 5.**

## Task 5.3: the mode question, once per piece of work

Base: 5.2. May touch `agent-guard/guard.mjs` (overlap 2).

**Files:** modify `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/plan-folder.ts`,
`workflows/outerkit-flow/briefs.ts`, tests, `agent-guard/guard.mjs` and its test.

- Step 1 of the workflow now asks the mode: `critical`, `standard`, `poc`, `yolo`, the mode last used
  in this repository pre-selected (V6), the last-used mode kept in the workflow `store` under the
  repository key. A timed-out or withdrawn question stops the run (never a default mode).
- For `yolo`, a second question asks for an optional deadline. **Call 5-6:** its choices are "no
  deadline", "24h", "48h" and "other" with a typed end time, using `parseDeadline`'s grammar
  (a length such as `48h`, or an ISO time with a zone). Nothing in the delivery mode design says how
  the deadline is asked in a workflow.
- The answer is written to the plan folder's `mode` file by a `step`. **Call 5-7:** the file becomes
  JSON, `{"mode": "yolo", "deadlineEnd": "<ISO time>"}`, where stage 2 wrote the bare word; stage 2's
  readers accept both. The cut list for a `yolo` run with a deadline lives in `plan.md` (the delivery
  mode's own Call: "The cut list lives in the plan file").
- **Only the workflow can write it:** the gate (milestone 3) already denies a chunk PR any change
  to the plan folder but its own chunk file, and the plan PR is the one the workflow made. The
  safety guard also refuses an agent's write to a path `docs/plans/*/mode` that it can see (V4, the
  stage record and the mode). The shell can get around the guard; the gate is what holds.
- The mode is read once per run, in a `step` (replay-safe), and fixes the run's roles, stage plan and
  agents at once.
- Nothing in `.outerkit/config.json` names a default mode: `readConfig` rejects a `mode` key (task 5.2).

- [ ] **Step 1: failing tests:** the helper that reads and writes the `mode` file (both formats, an
      unknown mode throws, a past deadline is reported as passed); a `.outerkit/config.json` with a
      `mode` key throws; the guard refuses `Edit` of a `mode` path and allows other plan-folder
      files in stage-2 terms.
- [ ] **Steps 2 to 5.** The live proof is task 5.11.

## Task 5.4: the stage plan per mode

Base: 5.3.

**Files:** create `workflows/outerkit-flow/stage-plan.ts`; modify `briefs.ts`, tests.

**Interfaces, produced:**

```
stagePlan(mode): { align: 'full'|'short', design: ..., plan: ..., planReviewed: boolean,
                   tasks: true, prSize: 'task'|'slice', tests: ..., reviewRounds: 1|2|3,
                   reviewers: { ui: boolean, code: true }, reviewAt: 'each-pr'|'end', answerEach: true }
```

read from `modes.json` (task 5.1), so the table is data and the function has no mode names of its own.

- The role briefs change with the mode: Align's depth, Plan's shape (`critical`'s design doc then
  plan; a short plan with a cut list for `yolo` with a deadline), the task creator's chunk size (one
  task per PR or one slice), the builder's test rule (test first with edge cases, test first, core
  flows, only logic that can break). Each brief still names its always-on skill (stage 2) and its
  allowed paths.
- **The Design row.** Stage 8 builds the Design stage. Until then the row is data only and the
  workflow runs no Design step in any mode. **Blocked on Open 5-2** for what the run says about it.
- `critical`'s "design doc, then plan" needs a place for the design doc: **Blocked on Open 5-3.**

- [ ] **Step 1: failing tests:** `stagePlan` for each mode deep-equals the P2 table (as data in the
      test); every brief for every mode contains its mode's depth words and no model name; a `poc`
      plan is not reviewed; `yolo`'s plan carries a cut-list instruction only when `deadlineEnd` is set.
- [ ] **Steps 2 to 5.**

## Task 5.5: the workflow follows the stage plan

Base: 5.4.

**Files:** modify `workflows/outerkit-flow.ts`, `workflows/outerkit-flow/roles.ts`, tests.

- The pool is `within("outerkit-builders", { limit: agentsAtOnce })` with the mode's number (3, 3, 4,
  4), as stage 2 does with the fixed one.
- **Reviews:** the UI reviewer runs only when the mode has one (`poc` has none); the code reviewer
  always runs, from another vendor than the builder where the repository consented (rulings 13, 14,
  17, kept from stage 2; a same-vendor fallback is marked "not cross-reviewed"). The rounds are the
  mode's (3, 2, 1, 1); a round stops early when a pass is clean. A fixing step runs at the builder's
  level and its limit is the mode's review rounds; past it, he is asked (the design's Call).
- **The plan review:** by `reviewPlan` where `planReviewed` (not in `poc`), by the code reviewer role
  at that role's level for the mode (the design's Call, ruling 15).
- **Retry (V8):** unchanged: two tries at the builder's level, then one level up, then him. In
  `critical` the builder is already at `frontier`, so after two tries he is asked.
- **Review timing:** the `reviewAt` value of `poc` (`end`) is **Open 5-5**. This task is blocked on
  Open 5-5 for `poc` only: the other three modes review each PR as ruled and are built now; the
  `poc` branch of the code is added when he rules.
- **His answer on each PR in every mode** (P2): unchanged from stage 2's step 5.

- [ ] **Step 1: failing tests:** the pure helpers (`reviewersFor(mode)`, `roundsFor(mode)`,
      `poolSize(mode)`, the fix-round limit) for each mode; a `poc` mode has no UI reviewer; a
      repository that has not consented gets `crossReviewed: false` in every mode.
- [ ] **Steps 2 to 5.** The workflow file itself is tested only by the live run (task 5.11).

## Task 5.6: a change that weakens a reviewer needs his approval (F2)

Base: 5.5.

**Files:** create `workflows/outerkit-flow/reviewer-approval.ts`; modify `workflows/outerkit-flow.ts`,
tests, `docs/workflows.md`.

**Interfaces, produced:**

```
weakens(approved, proposed): { weakened: boolean, reasons: string[] }
  reasons: 'level lowered', 'set to none', 'now the builder's vendor'
```

- Reviewer rows only (UI reviewer, code reviewer). Lowering a level, setting a reviewer to `none`, or
  changing a reviewer to the builder's own vendor each weaken; raising does not (F2). **Call 5-8:**
  "provider" in F2 is compared as vendor, as ruling 13 and the design do.
- The last approved reviewer settings for a repository live in the workflow `store`. At the start of a
  run (in a `step`) the workflow reads the config's reviewer rows and compares. If they weaken, it
  asks him in the app: approve (the store is updated and the run uses the new rows), keep the last
  approved (the run uses those), or stop. A timed-out question keeps the last approved. Raising takes
  effect with no question and updates the store.
- **Call 5-9 (first run).** With no approved settings in the store (a repository's first run), the
  workflow asks him once to approve the reviewer rows as they are, since there is nothing "last
  approved" to fall back to. Otherwise an agent that edited the file before the first run would set
  the baseline.
- Every approval and every refusal is logged (`decision: 'reviewer-approval'`, the reasons as the rule;
  the value is added to `log.mjs` here).
- **Not covered:** an agent that bypasses the safety guard and writes the `store` through the `t3`
  command (the guard from stage 2 refuses what it can see). Stated in `docs/workflows.md`.

- [ ] **Step 1: failing tests:** each of the three weakenings; raising does not weaken; the vendor
      comparison; the first-run case; a reviewer row of the other mode changing does not affect this
      run's mode.
- [ ] **Steps 2 to 5.**

## Task 5.7: the plain-session mode store and `/khubaib:mode` (reuses DM-2)

Base: 5.1. **What is reused of DM-2:** `mode-store.mjs` (the per-session file, the last mode per
repository, set aside on an old or unreadable file as ruled in O6, prune after 30 days), the command
file and its argument rules, `tests/run.sh`'s list of expected commands. **What changes:** `sprint`
becomes `yolo`; `tiers.json` and `tierModels` are dropped (levels replace tiers); the command prints
the knob table and, from the project's `.outerkit/config.json` when it exists, each role's level for
the mode (**Call 5-10**: no model name is printed, since a plain session does not start the roles).

**Files:** create `plugins/khubaib/lib/mode-store.mjs`, its test, `plugins/khubaib/commands/mode.md`;
modify `plugins/khubaib/lib/mode.mjs` (`main`), `tests/run.sh` (the list of commands), `README.md`.
Uses stage 1's `stateDir`, `checkSessionId`, `readJson`, `writeJsonAtomic`, `setAside`, `prune`,
`repoKey`, `StateError`.

- A plain session outside a workflow is asked its mode at its start (V6, delivery mode ruling 2); the
  command sets it; nothing under the project is read or written for it.
- The open check of DM-2 stays: whether `${CLAUDE_PLUGIN_ROOT}` expands in a command's `allowed-tools`
  line.

- [ ] **Steps 1 to 5** as DM-2's, with the tests renamed for `yolo`. The count of commands in
      `tests/run.sh` changes by one; the PR body quotes the old and new value for his approval.

## Task 5.8: the session's first line (reuses DM-3)

Base: 5.7. **Blocked on Open 5-4 and Open 5-7.** Touches the shared hooks file (overlap 1).

**Files:** create `plugins/khubaib/lib/mode-hook.mjs`, its test, `plugins/khubaib/lib/mode-question-brief.md`;
modify `plugins/khubaib/hooks/hooks.json`, `plugins/khubaib/lib/log.mjs` (adds `sendback-capped`
for task 5.9 and `store-set-aside`, the two values stage 1 left to stage 5), `tests/run.sh`.

**What is reused of DM-3:** the hook on `UserPromptSubmit` and `SubagentStart` that adds one line (the
table of five rows), the fixed question brief, the unattended row, the set-aside reason, the log
line per run, the fault behaviour (one line on stderr and exit 1).

**What changes:**

- **Call 5-11 (what "first line" means).** The delivery mode design says a hook adds one line to
  every prompt and every subagent start; the design of this product says "the line outerkit adds at
  the start of a session names ...". This plan builds DM-3's line unchanged in mechanism (it is the
  first thing the model sees in each turn, and it survives a long session's summary) and reads "the
  session's first line" as that line at its first appearance. He can correct it.
- The line states the mode and, per Open 5-7, what is switched off. With stage 6 later it also names
  each guardrail switched off and its layer.
- Where a thread belongs to a workflow run, the line must not ask for a mode (Open 5-4).
- `sprint` is `yolo`; the knob list is task 5.1's.

- [ ] **Steps 1 to 7** as DM-3's, adapted: one test per row of the line's table; with
      `OUTERKIT_UNATTENDED=1` no mode gives row 3; the question built from row 5 passes
      `briefProblems`; the line holds no newline and no prompt text; one log line per run. The pins of
      `tests/run.sh` change (one more hook command): quoted for his approval.

## Task 5.9: the send-back cap (W1-3)

Base: `main` with stage 1 merged. Can run beside 5.4 to 5.8 in the same lane, since it edits
different files.

**Files:** create `plugins/khubaib/skills/adhd-replies/scripts/sendback-cap.mjs` and its test; modify
`summary-block.mjs`, `ask-via-tool.mjs`, their tests, `adhd-replies/SKILL.md` (the sentences in rules
3 and 5 that say "every time"), `plugins/khubaib/lib/log.mjs` (`sendback-capped`, if 5.8 has not yet).

Reused as W1-3 has it: `sendbackGate(hook, input, env, now)` returns `{ allowed, by }`; one marker per
check per session in `<stateDir>/sendback/`, keyed by the turn's `promptId`; the fallback to the
tool's `stop_hook_active` when the marker cannot be kept (a recovery path chosen on purpose, with its
comment); prune after 30 days; a capped decision is a `stand` with a notice and a `sendback-capped`
log line. Its first step stays: a live headless check that the `Stop` input keeps one `prompt_id`
across a send-back in the same turn.

**Changes from W1-3:** the marker's key also carries the thread and the piece of work where there is
one (the design: "with several threads in one run, the send-back cap's marker ... [is] keyed by thread
and by piece of work"); the key is the session id, which is already per thread, plus the work's id when
the hook can read it (Open 5-4's answer decides how). For Grok Build the cap uses the per-turn id task
4.1 found, or the tool's own limit of 5 if there is none (stated in the support table).

- [ ] **Steps 1 to 6** as W1-3's: the live check, then failing tests (a first call in a turn allowed,
      a second refused, a new turn allowed, two checks independent, no `promptId` falls back to
      `stopActive`, a read-only state folder falls back), implement, run both suites, PR.

## Task 5.10: the rest of the delivery mode's settings (reuses DM-4)

Base: 5.5 and 5.8.

**Files:** modify `plugins/khubaib/skills/pr-pipeline/SKILL.md`, `fe-quality-bar/SKILL.md`,
`adhd-replies/SKILL.md` (rule 5), `home/CLAUDE.md` (the three rows of the delivery mode's "Rule text
that changes"), `README.md`, `docs/SPEC.md`, `plugins/khubaib/.claude-plugin/plugin.json`,
`workflows/outerkit-flow/briefs.ts`, and create `workflows/outerkit-flow/pr-body.ts` with its test.

DM-4 is reused with `sprint` read as `yolo`. The settings and where each is carried in the workflow:

| Setting | Where it works |
|---|---|
| `decisions` (batch in `poc`, `yolo`) | The builder's `returns` schema gains `openQuestions`; the workflow asks them at slice end. How, per Open 5-8 |
| `uiEvidence` | The UI reviewer's and PR handler's briefs name the value; how images reach a PR is Open 5-6 |
| `docs`, `brief`, `findings`, `localChecks` | The role briefs name each value; `findings` is listed at slice end in batch modes and filed as an issue only on his yes |
| `reviewAt` | Task 5.5; `poc`'s value is Open 5-5 |
| The PR body's lines | `pr-body.ts`: `prBodyLine(mode, overrides)` gives `Delivery mode: <mode>` plus overrides, and `skippedLines(mode, skipped, crossReviewed)` gives `Skipped in <mode>:` with one bullet per item or `Skipped in <mode>: nothing`; in `standard` and `critical` the list appears only when it has an entry, such as "not cross-reviewed" (rulings 14 and 17: "not cross-reviewed (repo not allowed)"). The PR handler's brief requires them |

- The knob table is kept in one place (`docs/delivery-mode.md` and the skill's pointer); no skill file
  holds a copy (DM-4's check, kept).
- Edits to `home/CLAUDE.md` and to a skill's `description:` line state the byte count before and
  after (criterion A12 of the earlier plan).
- **Not built here:** step 2 of the delivery mode (the check before a PR opens, the evidence branch
  publisher, the batch rule in the ask hooks). Listed in Open 5-6, and the PR body says so.

- [ ] **Step 1: failing tests:** `pr-body.ts` for each mode and for the not-cross-reviewed case; DM-4's
      `tests/run.sh` checks (no skill holds the knob phrases, `pr-pipeline/SKILL.md` names each knob
      and contains `Skipped in`). **Steps 2 to 5.**

## Task 5.11: live acceptance, one run per mode

No PR. A throwaway repository with branch protection and the gate (milestone 3), the workflow
installed with his yes, `.outerkit/config.json` copied from the preset, `levels.json` filled. A small
feature of two chunks per mode. Dated note per run (each step's state, his approvals, the PRs, the
reviews, the checks, the merges). **Cost:** four runs; he may trim this list, and the note records
which runs were done.

- [ ] `critical`: the question asks the mode with the last used one selected; Align full, a design
      doc then a plan reviewed by the other vendor; one task per PR; the code and UI reviewers up to
      three rounds; each PR waits for his answer; three agents at once at most.
- [ ] `standard`: the same with a plan and two rounds.
- [ ] `yolo` with a deadline: a short plan with a cut list; one PR per slice; one review round; four
      at once; the deadline appears in the first line.
- [ ] `poc`: a short plan that is not reviewed; no UI reviewer; code only, one round; four at once.
- [ ] A reviewer row lowered on disk before a run: the question appears, "keep" runs with the last
      approved row, "approve" runs with the new one.
- [ ] The mode file is JSON with the answer; a chunk PR that touches it fails the gate.
- [ ] The first line of a plain session states the mode and what is off; a workflow thread's first
      line does not ask for a mode.
- [ ] A reply broken twice in one turn is sent back once.
- [ ] The log has a line for each decision with no path or prompt text.

**Not verified at the base of this milestone:** four agents at once, a model option for effort per
provider, how a workflow thread is told apart in a hook, the durability of the `store` across a
restart (all in task 5.0); whether Grok Build has a per-turn id for the cap (milestone 4's note); that
the mode question's pre-selection of the last mode works in the app's question card.

**Open items of milestone 5:** 5-1 one source for the mode table; 5-2 the Design row before stage 8;
5-3 where `critical`'s design doc lives; 5-4 how a hook knows its thread belongs to a run; 5-5
`poc`'s review timing; 5-6 UI evidence and the delivery mode's step-2 checks; 5-7 what the first
line lists as switched off before layers exist; 5-8 how batched decisions are asked in a workflow;
5-9 workflows by task type (F5).

---

# Open items

Each Open item has its options and the writer's recommendation. None is decided, and no task picks
an option; a task that depends on one is marked **Blocked**.

## Milestone 6b

**Open 6b-1, ruled 2026-12-19:** hybrid, and an agent may never disable a lint rule itself (blocked). See O-6b-1 in `product-direction.md`. **Which dependencies the lint plugin has.** An ESLint plugin needs ESLint, and its tests
need a TypeScript parser. Outerkit's own code uses Node built-ins only.
- A. Own rules for everything; the only packages are `eslint` (a peer dependency) and
  `typescript-eslint`'s parser (a development dependency, and the plugin's tests only).
- B. Reuse maintained plugins for the generic rules (React's rules, import rules, a Tailwind plugin)
  as peer dependencies of the preset.
- C. Hybrid: his own rules are written here (one component per file, UI-only components, arbitrary
  Tailwind, `twMerge`, named exports, the `useEffect` rules, disable reasons, the barrel rule), because
  their numbers and exceptions are his and a third party's rule would differ (the 40-line component, the
  arbitrary-variant exception); the generic ones (import cycles, dead exports, import direction) come
  from a maintained import plugin as a peer dependency.
- **Recommendation: C.** It keeps his rules exact and does not rewrite a cycle detector. He chooses
  each package's name and version at task 6b.0.

**Open 6b-2, ruled 2026-12-19:** published to npm, with his go per release. **How a project gets the plugin.** L1 says the rules run "for anyone who clones the repo".
- A. Install from the GitHub repository at a pinned commit (a git dependency). No publishing.
- B. Publish to the npm registry (public content; needs his explicit go).
- C. `setup` copies the plugin into the project (stage 7).
- **Recommendation: A** until the versioned release (beside the main line) exists, then B with his go.

**Open 6b-3, ruled 2026-12-19:** hooks stay until setup installs the linter everywhere. **When the React hook checks stop.** L1 rules that outerkit's hook scripts "stay only for
what a linter cannot check", so the four checks move. Not ruled: when.
- A. Each check's hook entry is removed in the same PR that proves its lint rule has the same verdicts
  on every old case (task 6b.15). A project without the plugin loses the agent-time check.
- B. The hook stays for projects that do not have the plugin in their ESLint config, and defers where
  they do. Two sources to keep in step (the skill already says to keep the Caseflow copy in step).
- C. The hook stays until stage 7 has set the linter up in every project he uses.
- **Recommendation: A**, because it follows L1 as ruled and leaves one source. Removing a hook entry
  changes expected values in `tests/run.sh`; the PR asks for his approval of each.

**Open 6b-4, ruled 2026-12-19 after research:** established tools before commit and in CI, a database-backed row-security test in CI, and outerkit's row-security rule kept (O-6b-4 in `product-direction.md`). **The backend and Postgres checks** (acceptance criterion 5: "decided and done").
- For the two backend checks (`sql-built-from-strings`, `swallowed-error`): A. move to ESLint rules of the
  plugin (own, or ESLint's `no-empty` plus an own rule for "returns a default"); B. stay hook scripts.
- For the seven Postgres checks: A. move to a SQL migration linter (a new dependency and a binary,
  with its own rule set that covers some of the seven, not the row-security one); B. keep the script
  and also run it in CI over the repository's `.sql` files (deterministic in CI, L3, no new
  dependency); C. stay agent-only hooks as today.
- **Recommendation:** backend A; Postgres B. A linter cannot read SQL, so the Postgres script moves to
  CI where it can run on every PR, and no dependency is added. Waivers (`allow <rule>: <why>`) are
  migrated for the moved ones.

**Open 6b-5, ruled 2026-12-19:** a CI script over the whole repository. **The placement rules** (4, 5, 7, 8's lazy part, 9's lazy part: where a file sits, from who
imports it).
- A. One lint rule that builds an import index of the project once per run.
- B. A CI script that checks placement across the repository (deterministic, not in the editor).
- C. Stay skill advice, as today.
- **Recommendation: B.** A single-file rule cannot see who imports a file, A would be slow in an
  editor, and L3 allows CI. It can be a later task.

**Open 6b-6 and 6b-7, ruled 2026-12-19:** same line or the line above; an effect in any other file fails. **The `useEffect` comment.** L2 says "a comment on that line" for an effect in a
`use-*.ts` hook, and fails effects in components. Not said: whether the line above counts; what an
effect does in a file that is neither a component file nor a `use-*.ts` file (a `utils.ts`).
- Comment position: A. same line only, as his words say; B. same line or the line directly above (the
  guard's existing waiver comment may be on the line or right above).
- Other files: A. fail (an effect belongs in a hook); B. allow with the comment; C. leave to the bad-shape
  rule only.
- **Recommendation:** B for the position (formatters move trailing comments), A for other files (an
  effect outside a hook breaks the same rule 2).

**Open 6b-8, ruled 2026-12-19:** the nearest `package.json` `lint` script. **How the project's lint command is found.** L1 says "the project's lint command".
- A. The `lint` script of the nearest `package.json` up to the git root.
- B. A command named in a file of the repository (for example `.outerkit/config.json` once stage 6 and 7
  exist).
- C. Wait for stage 7.
- **Recommendation: A**, since nothing else exists before stage 7. A monorepo's nearest package wins;
  running the root's lint for a whole workspace is not built.

**Open 6b-9, ruled 2026-12-19:** in the gate's CI job. **Where CI's lint step lives.** The design says the lint command "is part of the gate"; the
roadmap lists it under 6b.
- A. In the gate's second job (milestone 3), calling the shared runner.
- B. A reusable workflow in `lint-plugin`'s side that a project's CI calls.
- C. A documented snippet each project copies.
- **Recommendation: A.** The check is then required by branch protection and read from `main`; 6b
  provides the runner and the live proof (tasks 6b.11, 6b.14).

**Open 6b-10, ruled 2026-12-19:** every violation is reported and must be fixed; no baseline, no suppression ("No soft corner for violations"). **Existing violations in an old codebase.** Today's guards block only violations a change
adds ("Violations the file already had pass, so older files stay editable"). A linter reports every
violation in a file.
- A. The linter reports everything; a project adopts it with ESLint's bulk suppressions (if the
  version has them) or fixes first.
- B. A wrapper that reports only what a change adds against the base, as the guard does.
- C. The hooks lint only changed files; CI lints all.
- **Recommendation: A.** It is what "the project's lint command" is, and B is a second tool to keep in
  step. Stage 7's setup proposes the baseline for an existing repository.

## Milestone 3

**Open 3-1. The stage record: its form and where it is kept.** The design says the workflow "attaches
the stage record to the PR". Not said: how it is attached, or why the check can trust it.
- A. A PR comment with a fixed marker, written by the workflow (trusted only as far as the account that
  wrote it is not an agent's).
- B. A file in the plan folder, merged to `main` by the plan PR that his approving review let in; chunk
  PRs read it from `main`. An agent cannot change it in a chunk PR (the gate's allowed paths).
- C. A block in the PR body.
- **Recommendation: B for the approvals up to the plan, A for the chunk PR's own final approval.** The
  first rests on his review of the plan PR; the second is the one thing that exists only at merge time.

**Open 3-2. A bot account for the review.** F1: "If it would post as a bot or with a token an agent could
use, this does not hold." The roadmap says "under an account an agent cannot use". Not said: a
dedicated bot account whose token no agent can read.
- A. Holds, if task 3.0 shows no agent can reach the token.
- B. Does not hold: a bot is not him (F1's words); he approves on GitHub.
- **Recommendation: B until he says otherwise**, because everything runs as his own user on his machine
  and the test of "no agent can reach the token" is hard to make convincing.

**Open 3-3. What a build stage may change.** The design gives paths for Align to Tasks only.
- A. Anything except the deny list of Call 3-3 (control paths, other chunks' files).
- B. Only the paths the chunk file names (the task creator writes `## Files`).
- C. No limit beyond the held rules.
- **Recommendation: A.** B blocks honest work when the task creator guessed wrong ("A wrong stage exit
  blocks honest work until he allows it", design section 14).

**Open 3-4. The form of acceptance checks** ("CI re-runs each chunk's acceptance checks").
- A. Each criterion may carry a `check:` command; criteria without one are listed as not re-run.
- B. The whole repository's tests and lint are the re-run; the criteria stay prose.
- C. Each criterion is tagged machine-checked or by-hand (the design's QA report, stage 8).
- **Recommendation: A**, with B's whole-repository run as the floor. It uses what the QA report of
  answer 6 will count later.

**Open 3-5. How an allowance is given for a PR with no run** (P5: given in the app).
- A. A small workflow he starts with the PR number; on yes it posts a marked review (by task 3.6's route).
- B. He approves the PR on GitHub himself, and that approval is the allowance.
- C. A PR label (forgeable by an agent with his `gh` login, so not recommended).
- **Recommendation: A**, as it follows P5 ("given in the T3 Code app and logged"). It needs the account
  of task 3.0; if outcome B holds, A becomes B.

**Open 3-6. A skipped-stage allowance.** The design lists "an allowance ... for a skipped stage" in stage
3; the roadmap's acceptance does not, and no stage can be skipped before stage 5 and 8.
- A. Build it now.
- B. The allowance record carries a `stageSkipped` field now; the question arrives with a skippable stage.
- C. Leave it to stage 8.
- **Recommendation: B.**

**Open 3-7. The local commit hook.** The design and V2 say "a commit hook". The old plan's M6 says a git
hook and a CI check, with the gate's own fault blocking an agent and warning him (O8).
- A. A provider hook on `git commit` (like the existing commit gates), in `plugins/khubaib/`.
- B. A git `pre-commit` script in `gate/`, installed per repository by his command (stage 7 later).
- C. None: CI only.
- And how it tells an agent from him on a fault: 1. `OUTERKIT_UNATTENDED=1` or T3 Code's variables;
  2. every fault warns; 3. every fault blocks.
- **Recommendation: B with 1.** It binds hand-made commits too (ADR 0007's point) and stays out of lane
  A's files; an unknown source counts as him, as O3a says.

**Open 3-8. How other repositories get the gate.**
- A. Copy `gate.yml` and `gate/` into each repository (vendored; updates by hand).
- B. A reusable workflow in outerkit's public repository called from each project at a pinned commit.
- C. Wait for stage 7's `setup`.
- **Recommendation: B.** The definition then comes from a pinned commit, not from the project's PR. His
  first real use is one of his repositories, so waiting for stage 7 leaves it ungated.

## Milestone 4

**Open 4-1. Testing the user-level hook file without touching his real one.** The acceptance needs a
user-level file; his `~/.cursor/hooks.json` is his, and may already hold the safety guard.
- A. Back it up, add a probe entry with his yes, test, restore, and show the diff.
- B. Skip the user-level test; outerkit would install at project level only.
- C. Run T3 Code's server under a different home, if it can be started that way.
- **Recommendation: A**, with his yes, because the acceptance names a user-level file.

**Open 4-2. If `ask` hangs or is not honoured** when nobody is there (not tested). For Codex his ruling G8
was deny with the reason.
- A. Deny with the reason (G8's rule).
- B. Allow, with a notice.
- C. Use `ask` only where 4.1 showed it works.
- **Recommendation: C, with A as the fallback**, so a hung thread is never the result.

**Open 4-3. A guardrail Grok Build cannot enforce** (no feedback after an edit, no context at prompt time,
no question tool).
- A. The row says so and nothing replaces it.
- B. An advisory line in the session's context where one can be added.
- C. The same rule is enforced where a script can see it: the commit hook and CI (milestone 3 and 6b).
- **Recommendation: C where it exists, else A.** B adds text and enforces nothing.

## Milestone 5

**Open 5-1. One source for the mode table.** The workflow (TypeScript, copied into T3 Code's folder) and
the plugin's plain-session resolver both need the presets.
- A. `modes.json` in the repository, copied beside the workflow, with a CI test that the two copies are
  identical.
- B. Only the workflow reads modes; plain sessions are not given a mode.
- C. The plugin owns the table and the install step copies it into the workflow folder.
- **Recommendation: A.** B drops ruling 2 (a plain session asks its mode).

**Open 5-2. The Design row before stage 8.** The table has a Design stage; stage 8 builds it.
- A. The row is data; the run skips Design and says so in the first line and in the PR's "Skipped in
  <mode>" lines.
- B. A minimal Design step is built in this milestone.
- C. Move the Design stage forward.
- **Recommendation: A**, since "a mode defers, it does not drop" is the ruled way to say a stage was
  not run.

**Open 5-3. Where `critical`'s design doc lives, and other stage-table artifacts.** The plan folder
has no design doc, and the table says "design doc, then plan".
- A. `design.md` in the plan folder, written by the planner before `plan.md`.
- B. As a section of `plan.md`.
- C. In `docs/` outside the plan folder.
- **Recommendation: A.**

**Open 5-4. How a hook knows a thread belongs to a workflow run** so that it does not ask for a mode (V6).
- A. The workflow passes a marker the hook can read (if task 5.0 finds an environment option).
- B. The hook reads the `mode` file of the work from the worktree's branch.
- C. The brief says the mode and "do not ask"; the hook's text defers to the brief (text only).
- **Recommendation: A if task 5.0 shows it works, else B.** C cannot be tested.

**Open 5-5. `poc`'s review timing.** The delivery mode's value is `end` ("Once, at the end of the work"); `poc`
builds one PR per slice and he answers each PR.
- A. Each slice PR is reviewed once (1 round), not at the end.
- B. One review after the last slice, over the whole change.
- C. The last slice's PR is reviewed over everything.
- **Recommendation: B**, as `end` says. It leaves earlier slice PRs unreviewed when he answers them; the
  PR body's "Skipped in poc" line says so.

**Open 5-6. UI evidence images, and the delivery mode's step-2 checks.** Step 2 (the check before a PR
opens, the evidence branch publisher, the batch rule in the ask hooks) is not built.
- A. The briefs name the value; no images are published; the PR says "UI evidence: not produced (publisher
  not built)".
- B. Build the evidence publisher in this milestone.
- C. Build all of step 2 later as its own milestone.
- **Recommendation: A now, then C.** The acceptance says the settings "work as he ruled"; step 2 is the
  delivery mode's own later step.

**Open 5-7. What the first line lists as switched off in this milestone.** Switches and layers arrive in
stage 6.
- A. Roles set to `none`, and reviews running same-vendor ("not cross-reviewed").
- B. Nothing: the mechanism only.
- **Recommendation: A**, since those are the things that are off at this stage.

**Open 5-8. How batched decisions are asked inside a workflow.** `poc` and `yolo` batch questions at slice
end "in one dialog"; T3 Code asks one question at a time.
- A. Consecutive questions at slice end, each its own entry with its short brief.
- B. One question that lists them and takes a typed answer.
- **Recommendation: A**, which matches "each as its own entry".

**Open 5-9. Workflows by task type (F5)** (bug fix, feature, refactor, incident), beside the mode.
- A. No: the stage shape is the mode's only.
- B. A `taskType` input chooses among stage shapes (not designed).
- C. Decide after he has used the flow on real work.
- **Recommendation: C.** Nothing in this plan builds it.

---

# Every Call in this plan

Each is the writer's choice and is his to correct.

**Milestone 6b**
- **Call 6b-1.** Folder `lint-plugin/`, package `eslint-plugin-outerkit`, ESLint flat config.
- **Call 6b-2.** React rule 8 (form building blocks) is a judgement and stays skill advice.
- **Call 6b-3.** The reply and question checks and the router stay hooks.
- **Call 6b-4.** The plugin's tests run in their own workflow file, `lint-plugin.yml`.
- **Call 6b-5.** The rule names.
- **Call 6b-6.** The definition of a component file (the guard's own).
- **Call 6b-7.** `use-tw-merge`'s helper option defaults to `twMerge` and `cn`.
- **Call 6b-8.** How the two bad `useEffect` shapes are detected.
- **Call 6b-9.** A disable reason is non-empty text after `--`; its quality is not judged.
- **Call 6b-10.** Every rule is an error except dead exports, which only warn.
- **Call 6b-11.** One shared lint runner serves the commit hook, the post-edit hook and the gate.
- **Call 6b-12.** The lint hooks keep the existing commit-gate and post-edit conventions.

**Milestone 3**
- **Call 3-1.** The gate is Node built-ins in `gate/`; the check is named `outerkit-gate`.
- **Call 3-2.** The gate job never runs PR code; the acceptance-check job is separate, read-only, with no
  secrets.
- **Call 3-3.** The deny list: `.outerkit/`, `.github/workflows/` and `gate/`.
- **Call 3-4.** The stage record's field names.
- **Call 3-5.** The gate also runs on `pull_request_review`, so an allowance given as a review re-runs it.

**Milestone 4**
- **Call 4-1.** Cursor fixtures live in `plugins/khubaib/lib/fixtures/cursor/`.
- **Call 4-2.** One committed `cursor-hooks.json` in the plugin, with a marker on each entry.
- **Call 4-3.** `failClosed` is set exactly on the entries whose fault blocks today (the commit gates).
- **Call 4-4.** The install target is the user-level `~/.cursor/hooks.json`.
- **Call 4-5.** The support table is W1-6's, created here if absent, with Grok Build rows only.

**Milestone 5**
- **Call 5-1.** `yolo` is the `sprint` column except `plan` and `mockup`, which P2 sets.
- **Call 5-2.** The `builder`, `codeReviewer` and `uiReviewer` knobs are dropped; `effort` is kept.
- **Call 5-3.** `levels.json` is one file with one entry per provider instance.
- **Call 5-4.** `builderUp` is derived from the builder's level.
- **Call 5-5.** A project with no `.outerkit/config.json` stops with a message; no silent preset.
- **Call 5-6.** The deadline question's choices.
- **Call 5-7.** The `mode` file becomes JSON.
- **Call 5-8.** F2's "provider" is compared as vendor.
- **Call 5-9.** The first run asks him once to approve the reviewer rows.
- **Call 5-10.** `/khubaib:mode` prints levels, not model names.
- **Call 5-11.** "The session's first line" is DM-3's per-prompt line at its first appearance.

# What this plan does not decide

- Every Open item above.
- The model names in `levels.json`, the packages and versions of the lint plugin: his.
- Branch protection on `main`, `~/.cursor/hooks.json`, T3 Code's workflows folder: his.
- Whether the milestones run in the lane order or he reorders them.

# Not verified

- Every workflow primitive named comes from stage 2's reading of T3 Code's guide (version 0.1.16);
  milestone 3 and 5 add uses of `store`, `ask` with reasons, `pullRequests` and a `step` that runs
  `gh`, each tested by the preflight task of its milestone, not before.
- That GitHub gives a `pull_request_target` workflow the base branch's file and script for a PR from
  a branch of the same repository, and re-runs it on a review event: from general knowledge, tested in
  task 3.4's live step.
- That ESLint's flat config, `RuleTester` under `node:test`, and bulk suppressions behave as assumed:
  task 6b.0.
- Everything about Grok Build's hooks beyond the 2026-12-18 note: task 4.1.
- Sizes and durations are not estimated, and no token cost is stated.
- The writer ran no `t3` command, started no thread or server, touched no settings folder, and wrote
  only this file.

-- end of plan --
