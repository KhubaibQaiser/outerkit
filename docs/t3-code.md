# Use outerkit in T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) is an app that runs several coding agents side by
side. With outerkit it can run a whole feature: a planner, a designer, builders and reviewers, each on
the model you choose.

> **Early.** This workflow has not yet completed a real feature from start to finish. Start with
> something small.

**On this page:** [Set up once](#set-up-once) · [Prepare a project](#prepare-a-project) ·
[Build a feature](#build-a-feature) · [Where your questions are](#where-your-questions-are) ·
[Runs](#runs) ·
[Models per role](#models-per-role) · [Limits and failures](#limits-and-failures) ·
[What is checked today](#what-is-checked-today) · [Uninstall](#uninstall)

## Set up once

You need T3 Code 0.1.16 or later, Git, [Node.js](https://nodejs.org) 24, and the
[GitHub CLI](https://cli.github.com) signed in (`gh auth login`).

1. [Install T3 Code](https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md) and the
   `t3` command.
2. Install the outerkit plugin with the two commands in the [README](../README.md#get-started).
   Claude agents in T3 Code use it too.
3. In T3 Code, open **Settings → Providers** and sign in to each provider you have.
4. Open **Settings → Labs** and turn on **Workflows**.
5. Leave **Settings → Threads → Resume after usage limits** off, as it is by default. At a limit
   outerkit asks you what to do. A thread that also resumes by itself could then work on the same
   branch as its replacement.
6. Add outerkit's workflows:

   ```bash
   git clone https://github.com/KhubaibQaiser/outerkit ~/outerkit
   ```

   ```bash
   node ~/outerkit/plugins/khubaib/lib/t3-install.mjs
   ```

   Keep T3 Code open: the command asks the running app for unfinished runs. It copies the workflows
   into `~/.t3/workflows/` (or `$T3CODE_HOME/workflows/`). It does not support `T3CODE_WORKFLOWS`.

### Update

1. Run `git -C ~/outerkit pull`, then the install command again. Don't start a run while it works.
2. Update the plugin too, so both are from the same version
   ([two commands](claude-code.md#update-or-remove)).

The command replaces nothing while a run of `outerkit-flow`, `outerkit-setup` or `outerkit-allow` is unfinished
(`running`, `waiting` or `paused`), or when it can't tell, for example because T3 Code is closed or
**Workflows** is off. It names each run: finish it, or cancel it, then run the command again.

An update overwrites your own edits to any other file that outerkit installed.

If T3 Code lists no workflow runs at all, the command asks you to look under **Open workflows**. When
nothing is open there, run it again with `--no-open-runs`.

A `roles.json` that you changed is kept. If the new version ships a different one, the command stops
and tells you what to do. It also stops, and names them, if you added files of your own to
`outerkit-flow/`: move them out first. If an install is interrupted, run the command again. It puts
the old files back before it starts over.

No restart is needed: T3 Code 0.1.18 reloads changed workflows and their helper files by itself.

## Prepare a project

Once per repository. It must be on GitHub, with at least one commit, and you need write access.

- **New project:** create the repository on GitHub, tick **Add a README**, and clone it. Setup creates
  JavaScript and TypeScript apps only. For another language, create the app yourself first and choose
  "Existing project".
- **Existing project:** use your clone. Setup leaves your code, README, `CLAUDE.md` and lint settings
  alone. It adds an `.outerkit/` folder. If you have no CI checks, or yours don't run on the setup pull
  request, it offers to add a checks file.

Add the folder as a project in T3 Code, then start setup from a terminal. Keep T3 Code
open: the command talks to the running app.

```bash
t3 workflow start outerkit-setup --input '{"project":"/full/path/to/your/project"}' --key setup-1
```

`--key` names the run. To start setup again, use a new one, such as `setup-2`.

Setup then waits for your answers, in one of [these places](#where-your-questions-are). It asks:

- whether the project is new or existing
- whether the code may go to the other companies whose models have a role. **No Grok Build? Answer
  No** ([why, and other choices](#models-per-role))
- which task tracker you use, if any
- for a new project, the stack. It shows every command before it runs

It then opens **one pull request. Read it and merge it.** Features can't start before that. Then
switch on branch protection for your main branch, so your checks are required. The run's result
names the checks to require.

## Build a feature

```bash
t3 workflow start outerkit-flow --input '{"project":"/full/path/to/your/project","request":"Let users save cities"}' --key save-cities
```

`--key` is a name for this run. Use a new one for each run.

```text
questions for you → mockups → plan → YOU APPROVE → plan PR → YOU MERGE → builders → review by another model → PRs → YOU MERGE
```

The run never merges. You merge each pull request on GitHub, and that is your approval. GitHub can
prove which account merged, and that the checks passed only when branch protection requires them.
Merging by agents in `yolo` mode is not built yet. For a pull request you made by hand, see
[A PR outside the workflow](gate.md#a-pr-outside-the-workflow).

### In the app

1. Answer the interview. It can take several rounds.
2. Approve what you agreed.
3. For a change to the UI, pick a design.
4. Merge the plan pull request on GitHub, **then answer the question in the app** ("I merged it,
   start building"). Building waits for that answer.
5. If a builder needs a package, install it in the folder the question names, then answer
   **Installed**.
6. Each pull request ends with one more question: take it over, or ask for a change. You merge it.

It may ask more along the way, for example when a step fails.

T3 Code has no button to start a workflow, so the start is a command. Prefer not to use a terminal?
In a T3 Code thread, ask an agent to run the start command above for you. This should work, but we
have not tested it as a full path.

## Where your questions are

A run stops and waits until you answer. Its questions are **not in the thread list**, and the T3 Code
mobile app has no Workflows screen among its tabs. Do not wait for a notification: look in one of
these places.

| Where | How |
|---|---|
| Desktop or web app | Press Cmd+K (Ctrl+K on Windows and Linux), choose **Open workflows**, then **Needs you** |
| Phone | Open <https://app.t3.codes/workflows> in the browser |
| Terminal | `t3 workflow questions` |

For the phone, your computer must be awake and reachable: turn on **T3 Connect** under **Settings →
Sharing & access** and sign in to the same account on the phone
([remote access](https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md)).

No **Open workflows** entry? **Workflows** is not turned on under **Settings → Labs**.

In the app, open a run to answer it, and to see its steps and the thread of each agent. In a
terminal, `t3 workflow questions` prints each question with its run id and its name. Answer with one
of its choices, and add `"reason":"…"` for a choice that asks you to type:

```bash
t3 workflow signal '{"choice":"Existing project"}' --run <run id> --wait <name>
```

A question waits for 7 days. After that the run stops, and what was pushed stays. A question about a
failed tracker step pauses the run instead, and resuming it asks again.

## Runs

| To | Run |
|---|---|
| List runs | `t3 workflow list` |
| Look at one run | `t3 workflow show <run id>` |
| Continue a paused run | `t3 workflow resume <run id>` |
| Cancel a run | `t3 workflow cancel <run id>` |

- **Paused:** a step failed. Read why with `show`, fix the cause, then resume.
- **Stopped** (also a question that waited too long) or **cancelled:** the run is over and cannot be
  resumed. `show` says why. Start a new run with a new `--key`. It starts from the beginning.

A run that ended early leaves what it made: pushed branches (`work/…`, `feature/…`,
`setup/outerkit…`), open pull requests and worktrees (**Settings → Worktrees**). A new run does not
reuse them, so close or delete what you don't want. Setup does not start while its pull request is
open: merge or close it first.

## Models per role

Roles can use different providers in the same run. The starting set:

| Role | Model | Provider |
|---|---|---|
| Planner, task creator | Opus | Claude |
| Designer | Fable | Claude |
| Builder, and the stronger builder for hard parts | Sonnet, Opus | Claude |
| Code reviewer, UI reviewer | GPT-6.3 Astra | Grok Build |
| Pull requests, tracker | Haiku | Claude |

To change one, edit `~/.t3/workflows/outerkit-flow/roles.json`. New runs use it. For example, a
designer on Codex:

```json
"designer": { "instance": "codex", "model": "gpt-6.3-astra", "vendor": "openai", "level": "frontier" }
```

`instance` is the provider's id in T3 Code: `claudeAgent` is Claude, `codex` is Codex, and `cursor`
is Grok Build, which was called Cursor before.

The first run in a repository, usually setup, asks whether its code may go to the other companies in
this file.

- **No Grok Build? Answer No.** With Yes, the two reviewers can't start. With No, Claude does the
  reviews, and each pull request says "not cross-reviewed".
- **Have Codex instead?** Set `codeReviewer` and `uiReviewer` in `roles.json` to Codex before you
  start, then answer Yes.

Your answer is kept, and you are asked again only when a new provider is added. To change it, find its
key with `t3 workflow store list outerkit-flow/consent-to/` and remove it with
`t3 workflow store delete <key>`. The next run asks again.

Outerkit's guards run only on Claude agents today. Read work from other providers more closely.

## Limits and failures

When a provider fails during a run, outerkit asks you before it changes provider.

| What happens | Today |
|---|---|
| An agent's turn fails: a usage or rate limit, an outage, an API error | The run shows the error and asks: continue on another provider, wait, or stop |
| An agent can't be started, for example because you are signed out | The same question |
| An agent takes too long, is stopped or gives no usable answer | The same question. A builder is the exception: it tries again, then the stronger builder tries, then the run asks you, and that question offers the other providers too. In a feature run, a builder that is fixing something already built does not ask: the pull request says it could not be fixed, except after a merge conflict, where the run asks |
| A reviewer takes too long or returns nothing | The same question |
| A tracker step fails | The run asks: try again, continue on another provider, or go on without the tracker |
| It suggests the matching model elsewhere | The model of the same level in `roles.json` comes first, marked "same level". It is not recommended when it is from the same company as the author of what is reviewed |
| It finds the providers you are signed in to | **Not supported yet.** It knows only those in `roles.json` |

Providers other than Claude are offered only if you answered Yes above. T3 Code does not tell a
workflow whether a failure is a limit, an outage or another error, so read the error in the question.

How far your choice reaches depends on the question, and the question says it in one of two sentences:

- A model failed: "A provider you continue on takes the place of <model> (<instance>) in every later
  step of this run, reviews included, and a review by the author's own company is marked "not
  cross-reviewed"." You are asked once for that model. If its replacement fails too, you are asked
  about that one, and a choice that would bring a replaced model back says so. A thread already open
  on the failed model moves before its next turn.
- A builder is stuck, a merge conflict is left, or the tracker agent ran but did not update the
  tracker: "A provider you continue on is used for this pull request only." If two parts of one step
  chose different providers, the later part in the plan's order wins. A model that you replaced for
  the whole run is not offered here. A choice from the reviewer's company says that the result will
  not be cross-reviewed.

Choosing "Wait, then try again" keeps the model, and a later failure asks again. No choice is carried
into another run. The result lists every switch, and says for the plan and each pull request whether
it was cross-reviewed. For that, every builder thread that was sent work counts as a writer, also one
that failed or was abandoned.

**In a normal thread**, without the workflow, you switch yourself: pick another provider in the same
thread, and T3 Code
[passes on the conversation](https://github.com/pingdotgg/t3code/blob/main/docs/user/portable-handoffs.md).
Long conversations are shortened, so repeat any rule that matters.

## What is checked today

- A feature run waits for your answer before it builds, and the workflow never merges. You do.
- The plugin's code guards check Claude agents only.
- Your project's CI checks are required only if you switch on branch protection.
- Your approvals are your answers in the app. GitHub does not record them as reviews.
- The safety guard is separate from the plugin ([README](../README.md#get-started)).

Not built yet: a required check that blocks a pull request that skipped a step of the workflow. It
comes with [milestone 3](plans/roadmap.md#3-the-gate).

## Uninstall

1. Cancel unfinished runs (`t3 workflow list`, then `t3 workflow cancel <run id>`).
2. Remove what outerkit keeps in T3 Code, your consent answers among it. List the keys, then delete
   each one. Do this before you remove the files.

   ```bash
   t3 workflow store list outerkit-flow/
   t3 workflow store delete <key>
   ```

3. Remove the workflows:

   ```bash
   rm -r ~/.t3/workflows/outerkit-flow ~/.t3/workflows/outerkit-flow.ts ~/.t3/workflows/outerkit-setup.ts ~/.t3/workflows/outerkit-allow.ts ~/.t3/workflows/.outerkit-installed.json
   ```

4. Delete the `~/outerkit` folder. If you ran `./setup install` from it, run `./setup uninstall`
   there first.
5. [Remove the plugin](claude-code.md#update-or-remove).

Your projects keep their `.outerkit/` folder. Remove it with a pull request if you no longer want it.
