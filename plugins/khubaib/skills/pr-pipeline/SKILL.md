---
name: pr-pipeline
description: Khubaib's branch, PR, review and merge workflow. Use whenever starting a task that will end in a PR, creating a branch or worktree, opening, reviewing, fixing or merging a pull request, or cleaning up after a merge, in any of Khubaib's repositories, even if he only says "ship it", "open a PR" or "merge 55". Reads the project's QA level (`/khubaib:qa`) and obeys it.
---

# PR pipeline

Small PRs that a reviewer can read in one sitting, each one reviewed by a fresh pair of eyes,
merged with history intact. The point is a legible history that Khubaib can defend line by line.

## 0. Read the QA level first

Before you branch, resolve the project's level from the project root:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/pr-pipeline/scripts/qa-level.mjs" --json
```

It reads `.claude/qa-level.json`. No file means `ship`. A file that does not parse is an error: stop and
tell Khubaib, never assume `ship`. Set it with `/khubaib:qa`. The result gives seven knobs, and the
sections below say what each one changes:

| Knob | ship | standard | strict |
|---|---|---|---|
| `reviews` | 1 | 2 | 3 |
| `codeReviewer` | sonnet | sonnet | opus |
| `uiReviewer` | opus | opus | opus |
| `screenshots` | screens | ui | full |
| `localChecks` | narrow | narrow | full |
| `nonBlockers` | file | ask | ask |
| `prGrouping` | shared | single | single |

Every brief you write for a builder or a reviewer states the resolved level and its seven values,
copied from that output, and tells the agent to obey them. A subagent does not inherit this section.

Hold at every level, whatever the knobs say:

- Security-shaped findings (sign-in, sessions, authorization, secrets, private data leaking) go to
  Khubaib privately, never into a public issue.
- CI is green before merge, and merge needs his word unless the project says otherwise.
- The PR body states the QA level and any overrides.
- Review findings are shared with him, including the ones not fixed.
- A project's own `AGENTS.md` or `CLAUDE.md` wins where it is stricter than the level.

## 1. Branch

- Prefix by kind: `feature/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`. Add the task id when
  there is one (`feature/t16-contact-detail`).
- One worktree per branch when work runs in parallel. Never commit to `main`.
- Never rename a branch that has an open PR. GitHub closes the PR when its head branch disappears.
  Rename only before the PR exists.

## 2. Scope the change

- `prGrouping`: `single` means one logical unit per PR. `shared` lets closely related units share a PR.
  If two tasks need the same new component, split that component into its own small PR first so both
  can proceed in parallel.
- Read the project's spec, plan and ADR index before starting. Check the change against the brief.
- Visual changes need an approved mockup before code (see `khubaib:fe-quality-bar`).

## 3. Build test first

- Write the failing test, see it fail for the right reason, then make it pass.
- Commits are small and imperative ("Pin Save by right edge"), each ending with the project's
  attribution line if it has one.
- `localChecks`: `narrow` runs typecheck, lint, format check and unit tests for the packages you
  touched, and CI is the gate for the rest. `full` runs the whole workspace before pushing, plus
  integration or e2e when the change touches them. Use the project's pinned runtime version. Say in the
  PR body which checks you skipped and why.

## 4. Open the PR

- Update README.md in every PR that changes behaviour, setup, scripts or scope. Keep its length and
  structure unless told otherwise.
- PR body: what changed and why, how it was tested, the QA level it was built under and any overrides
  (for example `QA level: standard, reviews 3`), and the screenshots the level asks for. Store screenshots
  on a separate orphan branch (for example `screenshots`) and link them, so `main` stays clean.
- `screenshots`: `none` takes none; `screens` takes them for PRs that add or change a whole screen;
  `ui` for every PR that changes layout, styling or rendered content; `full` for every UI PR, in all
  states (loading, empty, error, filled), in light and dark.
- Record any ruling made during the task in the docs within the same PR or a companion docs PR.

## 5. Independent review

- Dispatch a fresh reviewer agent that did not write the code, on the `codeReviewer` model. A change
  to UI or design also gets a fresh reviewer on the `uiReviewer` model. Give each the diff and the
  relevant spec, not my conclusions, so its read isn't anchored on mine.
- `reviews` is the number of fresh-context cycles. The first reviews the PR. Each later one is a new
  reviewer that checks the fixes from the one before, and the loop stops early when a cycle is clean.
  At `reviews: 1` the fixes are not re-reviewed.
- Fix everything real that it finds. Push back with evidence on findings that are wrong.
- Share all findings with Khubaib, including the ones not fixed.
- A non-blocker (real, but outside this PR) follows `nonBlockers`: `file` opens a GitHub issue in the
  project's repo directly and tells him with the link; `ask` proposes it to him first and files it only
  on his yes. A security-shaped one is neither: tell him privately.

## 6. Merge

- Merge only when the review is clean and CI is green. Use a merge commit
  (`gh pr merge N --merge`), never squash or rebase.
- If Khubaib said "ask me first" for this PR, stop and ask even when everything is green.
- When several PRs touch the same files, merge them in order and resolve conflicts by combining both
  intents, never by dropping one side. Renumber colliding log rows instead of overwriting them.
- After merging, wait for the main-branch CI and deploy to finish and confirm they passed before
  calling it shipped.

## 7. Clean up

Delete the remote branch, the local branch and the worktree. Leave long-lived branches like
`screenshots` alone. Report anything left over (stale branches, worktrees from other sessions)
instead of deleting what I didn't create.

## Working rules

- Shipping comes first, cost second. Finish the feature requirements before polishing.
- Run heavy tools (simulator, emulator, Docker, dev servers) only while a step needs them. Close them
  after, and clear caches, temp folders and finished worktrees you created.
- Khubaib reviews UI and behavior by hand. When something is reviewable, tell him and give a link:
  localhost, plus a LAN link he can open on his phone.
- Say so when a corner is cut. Every question to him goes through the question tool, one clear ask,
  never buried in a long reply.

## Common traps

- A scheduled workflow's check run attaches to whatever commit was on `main` when it ran, so a red X
  on a merged PR may not be that PR's fault. Check the run's trigger before blaming the code.
- Stale `node_modules` in the main checkout after switching branches breaks builds. Reinstall first.
- Integration tests that wipe seed data make the e2e suite fail afterwards. Reseed before e2e.
