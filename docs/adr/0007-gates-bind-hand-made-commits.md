# ADR 0007: The local gate binds hand-made commits too

Status: proposed (2027-01-01). Only Khubaib accepts an ADR.

## Context

The merge check refuses a pull request on GitHub after the work is committed and pushed. Build task
3.8 moves its path rule to the commit, as a git `pre-commit` script
([milestones 6b, 3, 4 and 5 plan](../plans/2026-12-19-milestones-6b-3-4-5-plan.md)). A git hook runs
for every commit in a repository and is not told who makes it.

## Decision

- The script binds whoever commits, an agent or Khubaib. It never tells them apart.
- It checks only in a worktree with a workflow's marker or on a workflow's branch (O-R11, O-S2-61).
  There it applies the path rule of `gate/check.mjs`, then the project's lint. Everywhere else it
  passes silently.
- A fault in the gate itself blocks every commit in a repository that has the hook, with no override
  (O-3-7). The message says what is wrong and how to repair it.
- Khubaib installs it, per repository. `setup` takes that over in stage 7.

## Consequences

What accepting this means:

- A broken or outdated outerkit clone stops all commits in those repositories until it is repaired.
- A commit of his own on a workflow's branch, or in a marked worktree, is held to the step's paths
  like any other. There is no local allowance: GitHub's allowance does not exist at commit time.
- Node has to be on the `PATH` of every app that commits, also apps with a window, which may not get
  the shell's `PATH`.
- A marker left in a worktree after a workflow is over still counts. The refusal names the file, and
  deleting it ends the marking.
- Git does not run a `pre-commit` hook for a clean merge, a cherry-pick, a revert or a rebase. A
  commit that ends a conflicted merge, cherry-pick or revert runs it, for the path rule only.
- The lint part follows the `lint-commit` switch.
- Every commit on the way is judged, which is stricter than GitHub: it sees only the pull request's
  end result.
- A local hook can be skipped; GitHub's check decides.

Git's own list of hooks: [githooks](https://git-scm.com/docs/githooks).
