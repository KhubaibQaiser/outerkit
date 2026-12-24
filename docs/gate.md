# The merge check (`outerkit-gate`)

A GitHub check that compares each pull request with the stage it belongs to. The workflow is
`.github/workflows/gate.yml`, the code is in `gate/`. It reads the pull request as data and never
runs anything from it.

It blocks a merge only when branch protection requires it (task 3.9).

## What it refuses

| Rule | When |
|---|---|
| `no-record-no-allowance` | the PR has no stage record |
| `record-invalid` | a record is malformed, or is for another work, chunk, kind, stage or pull request |
| `approval-not-from-app` | a record lists an approval that was not answered in the app |
| `path-outside-stage` | a file is outside what the PR's stage may change |
| `control-path-touched` | a file of the check itself is changed: `gate/`, what it imports, and `.github/workflows/gate.yml` |
| `chunk-not-open` | the base has no such chunk, the chunk is already done there, or its status cannot be read |
| `mode-changed` | a work's `mode` file is changed outside its plan PR |

The check exits 0 on a pass, 1 on a refusal and 2 when it could not do its job. 1 and 2 both fail
the check.

## Where it reads from

- The check's own code: the repository and commit the workflow came from, never the PR.
- The list of files: `git`, from the merge base to the PR's head. A rename is a removed file and an
  added one.
- A plan PR's record: `docs/plans/<work>/record.json` in the PR.
- A chunk PR's record: the one PR comment whose first line is `<!-- outerkit-record -->`, followed by
  the JSON. A comment counts when GitHub marks its author as owner, member or collaborator and
  GitHub's permission answer for that author is `write` or `admin`. The record names the PR's number
  in `pr`.
- The plan record, the approved decision notes and the chunk's status of a chunk PR: the base branch.
- Which work and chunk a PR belongs to: the files it changes, and the record when the files name
  none. The branch name, title and description are not used.

## A chunk PR stays red until the answer

The `merge` approval is part of a chunk PR's record, so the check fails until the answer is recorded.
The workflow then runs the check again, with no new commit (O-S2-71).

A push while the check runs cancels that run and starts one for the new commit.

## Finished chunks

A chunk PR may set its own chunk to `done`. Once the base says `done`, in the chunk file or in the
status file, no further PR passes for that chunk: a later fix needs a new chunk or an allowance
(task 3.7).

## Allowances

A PR made outside a workflow has no record. Allowances are task 3.7: until then such a PR fails.

## What it does not cover

- It cannot prove that an approval came from a person (O-approval-identity).
- A record names a work, a chunk and a PR, not a commit. The check does not know whether commits were
  added after the answer.
- Editing or deleting the record comment starts no run, so the last result stays until the next one.
- A re-run uses the event it was started with, so its base commit is the old one. When the plan record
  reached the base after that event, the re-run refuses until the PR gets a new event.
- A repository that uses a tracker writes no status in its chunk files, so its chunk PRs are refused.
- A comment from someone with write access whom GitHub does not mark as owner, member or collaborator
  is not counted.
- Until branch protection requires it, a failing check does not stop a merge.
- Branch protection picks a check by its name and source app, not by the workflow that made it.
- It checks which files change, not what the code in them does.
- Acceptance checks are not re-run yet (task 3.5). Once they are, a PR can still change what they do
  by editing the tests they run.
- A file that is not UTF-8 is seen as changed, but its content is not read.
- A PR with more than one merge base between the two branches is refused until the branch is
  updated.
- It only checks PRs into the default branch.

## Calling it from another repository

The caller's workflow, on its default branch:

```yaml
name: gate
on:
  pull_request_target:
    types: [opened, synchronize, reopened, edited]
permissions:
  contents: read
  pull-requests: read
jobs:
  gate:
    uses: KhubaibQaiser/outerkit/.github/workflows/gate.yml@<full commit hash>
```

It needs:

- the `pull_request_target` event, so that a PR cannot change the workflow that judges it (O-F3);
- the outerkit workflow pinned to a full commit hash (O-3-8);
- both read permissions above (GitHub also gives every workflow token read access to metadata);
- branch protection that requires the check, with GitHub Actions as its source and the branch up to
  date. For a called workflow the check is named after both jobs, `gate / outerkit-gate` here;
- github.com. GitHub Enterprise Server does not provide the values the workflow uses to fetch its own
  code.

## Tried live (2026-12-24)

In private throwaway repositories, one holding the check's files and one calling this repository's
workflow at a pinned commit:

- A PR with no record failed, also after it edited the check and its workflow. A PR that edited the
  caller's workflow failed too. The default branch's copy ran each time.
- A plan PR with a valid record passed.
- A chunk PR failed until its record comment was added and the same run was re-run, then passed with
  no new commit. The comment started no run; a later commit did.
- The two read permissions were enough to list the comments and ask for an author's permission.
- The check was attached to the PR's head, named `outerkit-gate` directly and `gate / outerkit-gate`
  when called.
- With one required check name and GitHub Actions as its source, GitHub merged only when every run of
  that name on the head had passed.

## Not yet tried live

A private repository calling another private repository's workflow. GitHub's docs say the called
repository must allow access in its Actions settings. The caller's token cannot read a second private
repository, so the step that fetches the check's code would be expected to fail.
