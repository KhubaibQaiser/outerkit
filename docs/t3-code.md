# Use outerkit in T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) is an app that runs several coding agents side by
side. With outerkit it can run a whole feature: a planner, a designer, builders and reviewers, each on
the model you choose.

> **Early.** This workflow has not yet completed a real feature from start to finish. Start with
> something small.

**On this page:** [Set up once](#set-up-once) · [Prepare a project](#prepare-a-project) ·
[Build a feature](#build-a-feature) · [Models per role](#models-per-role) ·
[Limits and failures](#limits-and-failures)

## Set up once

You need T3 Code 0.1.16 or later, Git, and the
[GitHub CLI](https://cli.github.com) signed in (`gh auth login`).

1. [Install T3 Code](https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md) and the
   `t3` command.
2. Install the outerkit plugin with the two commands in the [README](../README.md#get-started).
   Claude agents in T3 Code use it too.
3. In T3 Code, open **Settings → Providers** and sign in to each provider you have.
4. Open **Settings → Labs** and turn on **Workflows**.
5. Add outerkit's workflows:

   ```bash
   git clone https://github.com/KhubaibQaiser/outerkit ~/outerkit
   ```

   ```bash
   mkdir -p ~/.t3/workflows && cp -R ~/outerkit/workflows/outerkit-flow ~/outerkit/workflows/outerkit-flow.ts ~/outerkit/workflows/outerkit-setup.ts ~/.t3/workflows/
   ```

To update later, run `git -C ~/outerkit pull` and the copy command again. The copy replaces
`roles.json`, so keep your own version of that file.

## Prepare a project

Once per repository. It must be on GitHub, with at least one commit, and you need write access.

- **New project:** create the repository on GitHub, tick **Add a README**, and clone it. Setup creates
  JavaScript and TypeScript apps only. For another language, create the app yourself first and choose
  "Existing project".
- **Existing project:** use your clone. Setup leaves your code, README, `CLAUDE.md` and lint settings
  alone. It adds an `.outerkit/` folder, and a CI checks file only if you have none and say yes.

Add the folder as a project in T3 Code, then start setup from a terminal:

```bash
t3 workflow start outerkit-setup --input '{"project":"/full/path/to/your/project"}' --key setup-1
```

Answer its questions [in the app](#in-the-app), under **Workflows**. It asks:

- whether the project is new or existing
- whether the code may go to the other companies whose models have a role. **Only have Claude? Answer
  No** ([why](#models-per-role))
- which task tracker you use, if any
- for a new project, the stack. It shows every command before it runs

It then opens **one
pull request. Read it and merge it.** Features can't start before that.

## Build a feature

```bash
t3 workflow start outerkit-flow --input '{"project":"/full/path/to/your/project","request":"Let users save cities"}' --key save-cities
```

`--key` is a name for this run. Use a new one for each run.

```text
questions for you → mockups → plan PR → YOU MERGE → builders → review by another model → PRs → YOU MERGE
```

### In the app

T3 Code has no button to start a workflow, so the start is a command. Everything after it happens in
the app:

1. Open the command palette and choose **Workflows**.
2. Runs that need you show a question. Pick an answer.
3. Open a run to see its steps, and the thread of each agent.

Prefer not to use a terminal? In a T3 Code thread, ask an agent to run the start command above for
you. This should work, but we have not tested it as a full path.

### In the terminal

| To | Run |
|---|---|
| List runs | `t3 workflow list` |
| See open questions | `t3 workflow questions` |
| Look at one run | `t3 workflow show <run id>` |
| Stop a run | `t3 workflow cancel <run id>` |

A question waits for 7 days. After that the run stops, and what was pushed stays.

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
this file. It keeps the answer and asks again only when you add another provider.
**Only have Claude? Answer No.** Claude then does the reviews too, and each pull request says "not
cross-reviewed".

Outerkit's guards run only on Claude agents today. Read work from other providers more closely.

## Limits and failures

At a limit, outerkit never changes provider by itself. It asks you.

| What happens | Today |
|---|---|
| A provider hits a usage or rate limit during a run | The run pauses, shows the error and asks: wait, continue on another provider from `roles.json`, or stop |
| A provider is down, or an agent fails another way | A builder tries again, then the stronger builder tries, then the run asks you. Other roles ask you straight away. It does not offer another provider yet |
| A review fails for another reason | It moves to the builder's own provider without asking, and the pull request says "not cross-reviewed" |
| It suggests the matching model elsewhere, such as Astra for Fable | **Not supported yet** |
| It finds the providers you are signed in to | **Not supported yet.** It knows only those in `roles.json` |

A provider you continue on keeps that role until the run ends.

**In a normal thread**, without the workflow, you switch yourself: pick another provider in the same
thread, and T3 Code
[passes on the conversation](https://github.com/pingdotgg/t3code/blob/main/docs/user/portable-handoffs.md).
Long conversations are shortened, so repeat any rule that matters.
