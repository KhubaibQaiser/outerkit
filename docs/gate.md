# The merge checks (`outerkit-gate` and `outerkit-acceptance`)

Two GitHub checks in `.github/workflows/gate.yml`, with their code in `gate/`.

- `outerkit-gate` compares each pull request with the stage it belongs to. It reads the pull request
  as data and never runs anything from it.
- `outerkit-acceptance` runs the pull request's code: the project's tests, its lint and the acceptance
  commands of its chunk. See "Acceptance checks".

Each blocks a merge only when branch protection requires it (task 3.9).

## What `outerkit-gate` refuses

| Rule | When |
|---|---|
| `no-record-no-allowance` | the PR has no stage record |
| `allowance-invalid` | the PR is refused and its allowance does not count |
| `record-invalid` | a record is malformed, or is for another work, kind, stage or pull request, or for a step the PR does not hold |
| `approval-not-from-app` | a record lists an approval that was not answered in the app |
| `path-outside-stage` | a file is outside what the PR's stage may change |
| `control-path-touched` | a file of the check itself is changed: `gate/`, what it imports, and `.github/workflows/gate.yml` |
| `steps-not-planned` | a plan PR's list of pull requests does not hold each of its chunks once; or a chunk PR's steps file differs from the list on the base, names a pull request the list does not hold, or the base holds no list |
| `chunk-not-open` | for any step of the PR: the base has no such chunk, the chunk is already done there, or its status cannot be read |
| `mode-changed` | a work's `mode` file is changed outside its plan PR |

A step is a chunk of the plan, and a PR holds one or several. A PR may add its own steps file (see
"Which steps a pull request holds") and no other file under `docs/plans/<work>/prs/`; changing or
removing one is `path-outside-stage`. A workflow's PR without its steps file is a fault.

The check exits 0 on a pass, 1 on a refusal and 2 when it could not do its job. 1 and 2 both fail
the check.

## The same path rule before a commit

`gate/pre-commit.sh` is a git `pre-commit` hook. It applies the path rule above to what is about to
be committed, then runs the project's lint, so a file outside the step is refused before it is
pushed. Why it binds your own commits too: [ADR 0007](adr/0007-gates-bind-hand-made-commits.md).

It checks only in a worktree with a workflow's marker, or on a `work/<slug>` branch with a plan folder
or a `feature/<date>-...` pull request branch. Any other commit passes without a word. It compares
with the default branch as last fetched (`origin`).

Install it in a repository that has no `pre-commit` hook yet, by writing `.git/hooks/pre-commit`
with these two lines and making it executable:

```sh
#!/bin/sh
exec "<your outerkit clone>/gate/pre-commit.sh"
```

A repository that has its own hook keeps it. Add this line near the top of that hook, so both run
and either one can refuse:

```sh
"<your outerkit clone>/gate/pre-commit.sh" || exit $?
```

With `core.hooksPath` set, the hook lives in that folder. Name the script in the clone itself: a link
or a copy of it blocks every commit, because the rest of the gate is not next to it.

If the gate itself cannot run (no Node, a broken or incomplete clone), every commit in the repository
is blocked until it is repaired. Update the clone, or install Node.

A refusal in a marked worktree names the marker file. If no workflow runs there any more, delete it.
Git does not run the hook for a clean merge, a cherry-pick, a revert or a rebase. There is no local
allowance, and Node has to be on the `PATH` of the app that commits.

A local hook can be skipped; GitHub's check decides.

## Where it reads from

- The check's own code: the repository and commit the workflow came from, never the PR.
- The list of files: `git`, from the merge base to the PR's head. A rename is a removed file and an
  added one.
- A plan PR's record: `docs/plans/<work>/record.json` in the PR.
- A chunk PR's record: the one PR comment whose first line is `<!-- outerkit-record -->`, followed by
  the JSON. A comment counts when GitHub marks its author as owner, member or collaborator and
  GitHub's permission answer for that author is `write` or `admin`. The record names the PR's number
  in `pr`.
- The plan record, the approved decision notes and each step's chunk file and status of a chunk PR:
  the base branch.
- Which steps a PR holds: its steps file. The head branch's name says which file is its own.
- Which steps it has to hold: `docs/plans/<work>/pull-requests.json` on the base branch.
- Which work a PR belongs to: its steps file, else the files it changes, and the record when the
  files name none. The title and description are not used.

## Your merge is the approval

No record holds a `merge` approval, in any mode: your merge on GitHub is the approval (O-S2-192). A
record that holds one is `record-invalid`, like any other unknown value.

The workflow records your answers in the app. After the alignment, and again before it opens the plan
PR, it asks you; the second answer approves the plan, its chunks and their pull requests. It writes
both into `record.json` in the plan PR and into the record comment of each chunk PR (O-S2-203).
Only an answer in the desktop app is taken; any other is asked again. When the plan is repaired or
cut again and you approve it, the newer answer is recorded. A plan that was already merged keeps its
first answer in `record.json`; the chunk PRs carry the newer one.

The workflow never merges in `critical`, `standard` and `poc`: you merge each pull request on GitHub
(O-S2-96). Merging in `yolo` comes with milestone 5 (O-S2-190).

What GitHub can prove about a merge:

- who merged: the account, not whether a person or an agent used it
- that the checks passed, only when branch protection requires them

## A PR outside the workflow

A PR made by hand has no stage record. It passes only when you allow it, and an allowance also lets
through every other refusal above, a change of the check's own files included. The check still prints
what it would have refused.

**The account.** One GitHub account answers in the app. The check reads its login from
`.outerkit/gate.json` on the base branch:

```json
{ "account": "your-login" }
```

Without that file it is the repository's owner, when the owner is a person. In an organisation's
repository the file is needed: add `.outerkit/gate.json` before you require the check. Without it no
PR can be allowed, and the check says so. A comment by any other account does not count, and the
check names that account.

- **A PR of that account:** after `outerkit-gate` failed, start `outerkit-allow`:

  ```bash
  t3 workflow start outerkit-allow --input '{"request":"<pull request URL>"}' --key allow-1
  ```

  The question shows what the check refused. On Allow, the workflow leaves a PR comment whose first
  line is `<!-- outerkit-allowance -->`, followed by the PR's number, the head commit, `answeredBy`
  and the time. Only a comment written by that same account counts. It then runs the failed
  `outerkit-gate` again, with no new commit. A question that gets no answer allows nothing.
- **Another author's PR:** an approving review on the head commit, from a person with write access,
  is the allowance (O-S2-118), as long as no one with write access asks for changes. Then run the
  failed `outerkit-gate` again from the PR's Checks tab.

An allowance holds for one commit: a new commit needs a new one. A record of an answer is not proof
that no agent gave it. Each allowed PR writes one `allowance` line in the check's log.

A review given or changed, and a comment added or removed, start no run: the last result stays until
the check runs again.

## The plan's list of pull requests

The workflow writes `docs/plans/<work>/pull-requests.json` into the plan PR, and you approve it with
the plan:

```json
{ "login": ["01-login-form"], "export": ["02-invoice-export", "03-invoice-mail"] }
```

A chunk PR's steps file has to hold the steps of its name, in that order. A chunk PR cannot change
the list. A list that has to change after the plan is merged cannot be changed by a PR that passes
this check, so it needs a new plan or an allowance. The workflow keeps the list while it
builds. The one exception: when the plan is merged with a `plan.md` that its chunk files were not cut
for, the workflow cuts them again after the merge. That new list is not on the base, so the check
refuses the later pull requests.

A push while the check runs cancels that run and starts one for the new commit.

## The last pull request of a `yolo` work

In `yolo` one review runs after the slices are merged, and its fixes come in one last pull request
(O-R2, O-yolo-review). The plan's list names it from the start, with no step:

```json
{ "login": ["01-login-form"], "review-fixes": [] }
```

Its branch is `feature/<work>-review-fixes` and its steps file
`docs/plans/<work>/prs/review-fixes.json` holds `{ "steps": [] }`. The check passes it only when the
work's `mode` file on the base says `yolo` and every other pull request of the list is merged, which
means its steps file is on the base. It may change what a chunk PR may change, apart from chunk files
and status files. Its record has `"kind": "fixes"`, `"stage": "build"`, the three approvals, `run`
and `pr`, and no `chunk`. It runs the tests and the lint, and no `check:` command.

A list with an empty `review-fixes` in a plan of another mode is `steps-not-planned`.

## Finished chunks

A chunk PR may set the chunks it holds to `done`, and the workflow does so before it opens the
PR: its own chunks and their entries in the status file, no other. A chunk with no status line is
left as it is. The workflow writes status lines in a repository with a tracker too today, so those
chunks are set as well. Once the base says `done`, in the chunk file or in the
status file, no further PR passes for that chunk: a later fix needs a new chunk or an allowance.

## What it does not cover

- It cannot prove that an approval came from a person (O-approval-identity).
- A record names a work, a chunk and a PR, not a commit. The check does not know whether commits were
  added after the answer.
- Editing or deleting the record comment starts no run, so the last result stays until the next one.
- A re-run uses the event it was started with, so its base commit is the old one. When the plan record
  reached the base after that event, the re-run refuses until the PR gets a new event.
- For a chunk whose file on the base has an `issue:` line and no status line, the form for a
  repository with a tracker, the check skips the status part (O-S2-92): a chunk the
  plan does not have is still refused, but a second PR for a finished chunk is not.
- A comment from someone with write access whom GitHub does not mark as owner, member or collaborator
  is not counted.
- Until branch protection requires it, a failing check does not stop a merge.
- Branch protection picks a check by its name and source app, not by the workflow that made it. Each
  job takes its check name only for its own event, so that a skipped job does not report under a
  required name.
- It checks which files change, not what the code in them does.
- The acceptance job runs the PR's own code and tests, so its result is only as good as that code.
- The workflow file of a `pull_request` run is the PR's own. In outerkit's repository `outerkit-gate`
  refuses a change to it.
- The acceptance job has Node 24 and what the GitHub runner holds, and no secrets or services.
- A PR with a merge conflict starts no `pull_request` run, so the acceptance check stays missing.
- A file that is not UTF-8 is seen as changed, but its content is not read.
- A PR with more than one merge base between the two branches is refused until the branch is
  updated.
- It only checks PRs into the default branch.

## Acceptance checks

The job runs on `pull_request`, with `contents: read` only, no secrets and no token left in the
checkout. It requires the default branch as base. It runs on the merge of the PR into its base. Its own code comes from the pinned outerkit
commit, and in outerkit's own repository from the PR's base.

### Writing a check

A criterion of a chunk file may hold one or more commands, each on its own line:

```markdown
## Acceptance criteria

- The form refuses an empty password
  check: npm test -- login
- The page looks right on a phone
```

The line is `check:`, a space and the command, under a list item of `## Acceptance criteria`. The
command is everything after `check:`, without backticks, on one line. Each of these fails the check,
naming the file:

- an empty command, or one that is only a comment;
- a `check:` line anywhere else, or a line that nearly reads as one (`- check:`, `Check:`, `checks:`);
- `check:` or `checks:` as a word of its own inside the text of a criterion;
- a chunk file with no criteria.

A criterion without a command is listed as not re-run. The workflow reads chunk files with the same
rules, so a line that would fail here is refused before the plan's pull request.

### Which steps a pull request holds

The workflow writes `docs/plans/<work>/prs/<name>.json` into each pull request it builds, on the
branch `feature/<work>-<name>`:

```json
{ "steps": ["01-login-form", "02-invoice-export"] }
```

It names one or several steps, each once, with and without a tracker. A pull request from such a
branch without its own file fails the check. Builders may not write the file.

### What runs

The chunk file is read from the base, never from the PR. A chunk is one that the PR's steps file
names, or whose file, or status in the work's status file, the PR changes. Then, in the repository's
root folder:

1. `npm ci`, when there is a `package-lock.json` or an `npm-shrinkwrap.json`.
2. The full test suite: `npm test`, the `test` script of the root `package.json`.
3. The lint command: the `lint` script of the same file, run with `npm run lint --`.
4. Each `check:` command, with `bash` and `-eo pipefail`, in the order of the file.

A missing `test` or `lint` script fails the check; the other commands still run. A project that
declares dependencies or workspaces with no npm lock file, or holds a Yarn, pnpm or Bun lock file
instead, is refused before anything runs. A monorepo is run from its root: a command for one package
changes into its folder itself.

A PR with no chunk on the base, such as a plan PR, has the suite and lint run and no `check:` command.
A chunk file that is missing on the base fails the check when a steps file names it, or when its work
is planned there.

Each command has 10 minutes, 30 in outerkit's own repository, and the job 60. A command gets no input. Processes it leaves behind are
stopped. Files it writes stay for the commands after it. The log holds the last 64 KiB of each
command's output, and ends with every criterion as re-run, with its result, or not re-run.

The job exits 0 on a pass, 1 on a failure and 2 when it could not do its job.

### The skipped line

Both checks live in one workflow file, started by two events. Each run skips the job of the other
event, so a pull request shows a grey `skipped` line for each run. GitHub does not work out the name
of a skipped job, so such a line can read as the name's expression. It is expected and needs nothing: do not
require it in branch protection.

### outerkit's own repository

Its root `package.json` has no dependencies. `npm test` runs what its CI runs, and installs
`lint-plugin` for that. It has no `lint` script yet, so `outerkit-acceptance` reports the lint as
failed here.

## Calling it from another repository

The caller's workflow, on its default branch:

```yaml
name: gate
on:
  pull_request:
    types: [opened, synchronize, reopened, edited]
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
- the `pull_request` event, for the acceptance checks;
- the outerkit workflow pinned to a full commit hash (O-3-8);
- both read permissions above (GitHub also gives every workflow token read access to metadata);
- branch protection that requires both checks, with GitHub Actions as their source and the branch up
  to date. For a called workflow a check is named after both jobs, `gate / outerkit-gate` and
  `gate / outerkit-acceptance` here;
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

The `outerkit-acceptance` job has not yet run a project's commands on GitHub. On the PR that added it,
it stopped because the base had no runner yet, and the skipped gate job was listed under its name
expression, not under a required name. A skipped acceptance job has not been seen.

A private repository calling another private repository's workflow. GitHub's docs say the called
repository must allow access in its Actions settings. The caller's token cannot read a second private
repository, so the step that fetches the check's code would be expected to fail.
