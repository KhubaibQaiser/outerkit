# How outerkit gets into a project

Empty repository, existing repository, other machines, other people. The owner agreed to this flow on 2026-12-24 (O-S2-125); the single decisions are O-S2-114 to O-S2-124 in `product-direction.md`, where D1 to D11 are listed in the same order (D4 was folded into D2 and D3). Where this text says "not built", "new" or "to plan", nothing exists yet, and nothing here was tried: the statements about Claude Code and GitHub are read from their documentation on 2026-12-24.

"Set up" means that `.outerkit/` is on the default branch.

## 1. The parts, and how each one travels

| Part | What it is | Where it lives | How it reaches another machine or person |
|---|---|---|---|
| **outerkit itself** | one Claude Code plugin: skills, hooks, commands and (after D8) the T3 Code workflows | on the machine, per user | two install lines, by each person, once per machine |
| **The project's part** | `.outerkit/`, `docs/plans/`, the checks in `.github/workflows/`, two entries in `.claude/settings.json` | in the repository, committed | with every clone, fork and pull |
| **The personal folder** | a person's own taste, `~/.config/outerkit/personal/` | on the machine, per user | the person's own private repository |
| **Settings on GitHub** | branch protection, required checks, required reviews | on GitHub, per repository | not in a clone and not in a fork; set once by an admin |
| **Consent to send code to another company** | T3 Code's store | per T3 Code installation | asked again on each machine, per repository |

## 2. The whole flow in one picture

```
ONCE PER MACHINE        install the plugin (2 lines), link the workflows into T3 Code (one plugin command)

ONCE PER REPOSITORY     the owner creates it on GitHub with a README                      (D1)
                        the owner starts the SETUP command                                (D2, D11)
                          new or existing?  setup looks, the owner confirms               (D10)
                          questions, the exact commands and the checks file shown
                          ONE setup PR  ->  the owner merges it
                        now .outerkit/ is on the default branch = "set up"

EVERY FEATURE           you start the feature run
                          [a] origin on GitHub, a commit, write access, gh signed in?   no -> stop, say what is missing
                          [b] .outerkit/ on the default branch?                         no -> stop: "not set up, start the setup command"
                          [c] installed outerkit older than the lock?                   yes -> stop: "update outerkit"     (D7)
                          interview -> mockups -> plan PR -> the owner merges -> build PRs -> review -> the owner merges

EVERY OTHER PERSON      with outerkit: same flow, never the setup questions again
                        without outerkit: section 7
```

Setup is its own step, started by the owner, before the first feature (O-S2-115).

## 3. Empty repository, from nothing to the first feature merged

```
OWNER   create the repository on GitHub: name, visibility, "Add a README"          1 commit on the default branch
OWNER   clone it, add it to T3 Code, start setup:  t3 workflow start outerkit-setup ...

SETUP   1  looks at the folder: no project file  ->  asks "new or existing?"  the owner: new        (D10)
        2  the shape first: one app or a monorepo, its parts, how the code is organised        (O-S2-130)
           then framework, language, test tool, how the app runs: options with pros and cons, the owner chooses (O-S2-105)
        3  tracker: None / Linear / another, once per repository                               (O-S2-14)
        4  shows the exact commands and the checks file in full; the yes is recorded in the app
        5  the workflow runs exactly those commands in a new empty folder outside the repository
           and copies the result in, never over an existing file. The owner sees the files
           of this first commit before it is pushed: push, leave some out, or stop             (O-S2-132)
        6  the workflow writes .github/workflows/ci.yml from the fixed template                (D3)
        7  the setup builder adds the test script and a first test, proves start, test, build

PR      SETUP: the app, ci.yml, .outerkit/tracker.json. Nothing else.                          (O-S2-106)
        It is checked by its own new ci.yml. Reviewed like any PR. The owner merges it.
        Configuration files are closed to agents again.

OWNER   start the feature run: "a page that shows today's exchange rates"
PR      PLAN      docs/plans/<work>/        the owner merges; nothing is built before               (O-S2-98)
PR      FEATURE   the chunks, each reviewed and checked by ci.yml     the owner merges. The run never merges, except in yolo.  (O-S2-96, O-S2-190)

END     the report says: branch protection is off, here is the page to switch it on
```

There is no plan PR before the setup PR. The owner's yes in step 4 is the approval O-S2-106 asks for, and the setup PR is what the owner reviews. O-S2-98 ("the plan goes first") holds for feature runs. Ruled with D11 (O-S2-124).

With milestone 7 the same setup command also runs the interview and adds the profile, the skill list, the switches, `.outerkit/outerkit.lock`, `.outerkit/README.md` and the two `.claude/settings.json` entries of section 7.

## 4. Existing repository

```
OWNER   start setup in the repository
SETUP   looks at the folder: finds a project file  ->  asks "new or existing?" with Existing first   (D10)
        app: never created
        checks on GitHub: yes -> untouched
                          no  -> asked once: "add the checks file in this setup PR, or go on without checks"   (D3)
                                 with a yes, the scripts come from its package.json; a missing script is left out and named
        tracker: asked once
PR      SETUP: .outerkit/tracker.json, and ci.yml only on a yes
        The owner merges it. Then feature runs work.
```

What stays untouched in an existing repository: `CLAUDE.md`, `AGENTS.md`, its own skills in `.claude/skills/`, the README, lint and test configuration. Agents read `CLAUDE.md` and `AGENTS.md` as today. The project's own `lint` script is what runs (O-6b-8/9); outerkit's lint plugin is only proposed (O-7-5/7).

What outerkit writes into any repository, in total:

| When | Files |
|---|---|
| Setup, Saturday version | `.outerkit/tracker.json`; `.github/workflows/ci.yml` (new project always, existing on a yes); the app (new project only) |
| Setup, from milestone 7 | plus profile, skill list, switches, lock, `.outerkit/README.md`, two entries in `.claude/settings.json` |
| Every feature run | `docs/plans/<work>/` |

## 5. Getting outerkit onto a machine, for anybody (D8, D8b)

For other people the plugin is the whole install. Nothing in their home is replaced.

```bash
claude plugin marketplace add KhubaibQaiser/outerkit
claude plugin install outerkit@outerkit        # the plugin is renamed from "khubaib" together with O-6-8
```

- The workflows move into the plugin's folder. A plugin command copies them into T3 Code after a yes (O-S2-194) (the job of task 7.12, done from the plugin instead of from `setup`).
- A plugin command reports what is missing: tools, T3 Code, `gh`, providers.
- `setup install` stays the owner's own tool for their machines; it links `home/CLAUDE.md` and `home/settings.json`. The README gets two parts, "Use outerkit" and "My machines".
- The owner's personal parts (reply style, working agreement) leave the public repository for a private one (O-6-8) and keep no plugin name.
- Not decided: whether the safety guard (`agent-guard`, linked by `setup` today) becomes part of the plugin.

Two levels, and what happens when something is missing:

| Have | Get |
|---|---|
| Claude Code and the plugin | the skills, the guards on edit and commit, the commands |
| plus T3 Code, `git`, `gh` signed in, a repository on GitHub | setup and the flow, from interview to PRs |

| Missing | Result | State |
|---|---|---|
| T3 Code | the plugin works; setup and the flow are not there, and the plugin's check says so | check not built |
| `gh`, or not signed in | setup and the run stop at the start with the install line | check not built |
| a second model provider | reviewers of the same vendor, every PR says "not cross-reviewed" | the marker exists (`decide.ts:94`); nothing checks that the named provider exists |
| consent refused | same as no second provider | exists |

Reference: Claude Code's docs, "anyone with access registers it in Claude Code with one command", https://code.claude.com/docs/en/plugin-marketplaces

## 6. Several machines, collaborators, forks

| Who | Installs | Gets from the clone | Is asked |
|---|---|---|---|
| The owner, second machine | the plugin and the workflow link once; clone your personal folder | everything of the project | consent, once per repository on that machine |
| Teammate with outerkit | the same; their own personal folder and model logins | the same project rules, plans, tracker choice and checks | consent; never setup again |
| Teammate without outerkit | nothing | the files; section 7 says what reaches them | nothing |
| Fork | as above | `.outerkit/`, plans, the workflow files | branch protection is not copied; Actions in a fork are switched on by its owner |

## 7. A machine without outerkit, in a project that uses it (D9)

The owner asked: "But without outerkit installed anywhere who is going to enforce stop and install first?" On a machine without outerkit, none of its hooks exist. The owner left the choice to the design (O-S2-122). The design is four layers, all written by the setup PR except the last:

```
1 NOTE      .outerkit/README.md: what outerkit is, the install lines                        reaches whoever reads
2 DECLARE   .claude/settings.json: extraKnownMarketplaces + enabledPlugins for outerkit      Claude Code's own way to share a plugin with a team; quiet
3 STOP      .claude/settings.json: one PreToolUse hook on Edit|Write that refuses with the   Claude Code agents
            install line until outerkit is installed
4 ENFORCE   GitHub's merge check, whose failure text names the install line (stage 3)        everybody; needs branch protection
```

Why layer 3: layer 2 alone is quiet. A plugin enabled by project settings "doesn't load at session start until you install it on your machine", and the only sign is a line in the `/plugin` Errors tab "ending in isn't installed here" (https://code.claude.com/docs/en/plugins/loading). A message printed at session start is not seen by the person: "Neither channel produces a visible transcript entry" (https://code.claude.com/docs/en/hooks). So an early stop needs a refusal.

For a person who works by hand or with another tool, layer 4 is the stop.

Rules for the builder:
- Layer 3's script tests Claude Code's own record of installed plugins, passes at once when outerkit is there, and when it cannot tell it prints a line and lets the edit through.
- An existing `.claude/settings.json` is merged, never replaced, and the change shows in the setup PR.
- The hook runs only after the person accepts Claude Code's trust dialog for the folder: "Once you trust a folder, its files can also run commands on your computer, such as through hooks" (https://code.claude.com/docs/en/permissions).
- In a public repository an outside contributor who uses Claude Code is refused until they install outerkit.
- Belongs with the setup of milestone 7; layer 4 with stage 3. Not for Saturday.

## 8. Enforcement: what holds, where, for whom

```
RING 1  on a machine with outerkit        hooks on edit and commit, the ask rules, the workflow's order
        holds for: agents in Claude Code and the workflow's agents
        = strong for agents, advice for people

RING 2  on GitHub                         the project's CI checks; from stage 3 the outerkit merge check
        holds for: everybody who opens a PR, with or without outerkit
        only if: branch protection requires the checks

RING 3  branch protection itself          a setting of the repository
        free for public repositories; private ones need GitHub Pro, Team or Enterprise
```

| Situation | What is enforced | What is only advice |
|---|---|---|
| Public repository, protection on, admins included | CI and the merge check decide every merge, for everybody | the way of working on machines without outerkit |
| Private repository on GitHub Free | nothing can block a merge | everything; checks still run and show red |
| Today, before stage 3 | the project's own CI, if protection requires it | the workflow's order, the stage rules |
| The owner's approval of their own PRs | recorded by the workflow in the app | GitHub cannot prove it (O-approval-identity) |

A PR without a stage record, once the merge check is on (D6):

```
author is the account that answers in the app (the owner and the owner's agents)
     -> allowance = the owner's answer in the app                                   (O-R1, unchanged)
author is somebody else
     -> allowance = an approving GitHub review from a person with write access who is not the author;
        the check reads it from GitHub
```

An agent's PRs carry the owner's login, and GitHub refuses the author's approval of them. This brings back the GitHub-approval allowance of O-3-5 for other authors only.

GitHub Docs, read today:
- "Protected branches are available in public repositories with GitHub Free and GitHub Free for organizations. Protected branches are also available in public and private repositories with GitHub Pro, GitHub Team, GitHub Enterprise Cloud, and GitHub Enterprise Server."
- Admins "can require that all pull requests receive a specific number of approving reviews before someone merges the pull request into a protected branch".
  https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- Fork PRs: "By default, all first-time contributors require approval to run workflows"; workflows on `pull_request_target` "will always run, regardless of approval settings".
  https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository

## 9. Trust: a `.outerkit/` written by somebody else (D5)

Ruling 3b stays: the folder is honoured at once, and the eight held rules cannot be switched off (W11, V4, `held.mjs`). Two rules are added:

1. outerkit never installs, downloads or runs anything that a project's files name, without asking the person per item, with its source shown. This binds the lock, the skill list and anything added later.
2. The first session in a repository on a machine starts with one line that lists what its `.outerkit/` changes, for example: `This project's .outerkit/ switches off: lint-commit, ask-via-tool. It adds 3 rules and 2 skills. See: setup show`

What such a folder can do:

| File | Effect on the person who cloned | Limit |
|---|---|---|
| `guardrails.json` | switches off `summary-block`, `ask-via-tool`, `ask-evidence`, `skill-router`, `lint-commit` | held rules stay on; a switched-off hook logs a line; rule 2 shows it |
| `rules/`, `skills.json` | text that reaches every agent | the same reach a repository's `CLAUDE.md` has; rule 2 shows the count |
| `tracker.json` | names the tracker space the tracker agent writes to, with the person's own login | rule 2 shows it |
| `config.json` roles table | which models and vendors get the code | consent is asked per repository and names the vendors |
| `outerkit.lock` | lists plugins and MCP servers with their source | rule 1: nothing is installed from it without a yes per item |

Why no trust step of outerkit's own: Claude Code's trust dialog already stands in front of every interactive session in a new folder (https://code.claude.com/docs/en/permissions).

## 10. Versions (D7)

```
installed OLDER than the lock  -> stop at the start: "this project uses outerkit 0.4.0, you have 0.2.0. Update outerkit, then start again."
installed NEWER than the lock  -> go on; one line says so
equal, or only the patch number differs -> nothing
```

The lock's version is raised only by an update PR that somebody merges, never silently by a run. Reference: https://semver.org/ ("MAJOR version when you make incompatible API changes"). Not built: `parseLock` checks the shape, nothing compares the version, and no project has a lock yet.

## 11. Edge cases

| # | Case | Answer | State |
|---|---|---|---|
| 1 | Two people start setup at once | Setup first looks for an open setup PR and stops with its link. If both slip through, the second PR conflicts on the same files and setup reports it | new |
| 2 | A feature is started before setup | The run stops: "not set up, start the setup command" | new (D2) |
| 3 | Different outerkit versions | Section 10 | not built |
| 4 | Setup PR closed without merge | Nothing reached the default branch, so the repository is not set up. Setup runs again from the start | follows |
| 5 | Setup PR left open for days | Feature runs stop (case 2). A second setup is sent to the open PR (case 1) | new |
| 6 | Setup breaks off in the middle | T3 Code pauses the run and `t3 workflow resume` goes on from the last finished step (tested 2026-12-20). The commands run in a folder outside the repository, so no half app is left in it | exists |
| 7 | The commands ran, the copy did not finish | The setup worktree is thrown away and the step runs again from the empty folder; nothing is pushed before the copy is complete | to state in the task |
| 8 | Monorepo | One `.outerkit/` per package, the nearest wins for the whole folder (O-7-2, O-R15). Setup looks at the folder it was started in (D10), and "set up" is asked for that folder | partly |
| 9 | Not on GitHub (GitLab, Bitbucket, only local) | Setup and the flow stop at the start and say so. The plugin still works | new check |
| 10 | No write access | Stop at the start: no branch can be pushed. Working through a fork is future work | new check |
| 11 | Default branch is not `main` | Works: the name is read from origin (`machine.ts:22`). The checks template takes that name | exists / new |
| 12 | Repository with no commit | Stop with: "no commit yet. On GitHub: Add a README, commit, start again." (D1) | message |
| 13 | A Python, Go or other repository without `package.json` | Setup shows what it found and asks; it never creates an app without the owner's "new" (D10) | new |
| 14 | A stack the checks template does not cover | No checks file; setup says so. The template is for JavaScript projects. Setup creates JavaScript and TypeScript projects only: for another language the person creates the project, then starts setup with "Existing project" (O-S2-131) | limit |
| 15 | Files that clash with the starter (README, .gitignore) | The copy never overwrites; the repository's file stays and the builder gets the list (PR 153, task 2.9) | in PR 153 |
| 16 | Checks exist but none runs on pull requests | Counts as no checks: none appears on the PR within 10 minutes (`decide.ts:16`), and setup offers the file | follows D3 |
| 17 | Actions switched off, or no minutes left | The run reports "no checks ran" on each PR and does not call it finished | exists |
| 18 | `.outerkit/` broken, or written by a newer outerkit | Stop and name the file (the lock reader already throws); never repaired silently | partly |
| 19 | `.outerkit/` listed in `.gitignore` | Setup stops: the project's part must be committed (ruling 1) | new check |
| 20 | An existing `.claude/settings.json` | Merged, never replaced; shown in the setup PR | new |
| 21 | outerkit removed again | From a machine: uninstall the plugin (and `setup uninstall` on the owner's machines). From a project: one PR deletes `.outerkit/`, the checks file if wanted, and the two `.claude/settings.json` entries; plans stay as plain docs. Required checks on GitHub must be removed by hand, or every PR waits for a check that never comes | to document |
| 22 | Branch protection requires a check that the setup PR itself adds | Add the requirement after the setup PR is merged, never before | to document |
| 23 | Private repository on GitHub Free | No protection possible; the report says once that nothing can block a merge | new note |
| 24 | Organisation repository where the owner is not admin | The owner cannot set protection; the report names who can | new note |
| 25 | PR from a fork by an outsider | CI needs a maintainer's approval the first time; the merge check passes it with an approving review (D6) | stage 3 |
| 26 | Teammate without outerkit pushes straight to the default branch | Stopped only by branch protection | advice otherwise |
| 27 | Teammate with Claude Code but without outerkit | The committed hook refuses the first edit with the install line (section 7) | milestone 7 |
| 28 | No second provider, or consent refused | Same-vendor review, PR marked "not cross-reviewed" | marker exists |
| 29 | Second machine, same person | Consent asked again; nothing else | exists |
| 30 | The repository moves or is renamed | Consent is stored under the remote's address, so it is asked again | exists |
| 31 | Template repository, or a starter already pushed | A project file is found; the owner confirms "existing"; no app is created | follows D10 |
| 32 | The plugin's rename from `khubaib` to `outerkit` | Everybody who installed the old name installs again; done before others install (D8b) | to plan |
| 33 | Windows or Linux | The managed guard is macOS only and `setup` is bash; the plugin works where Claude Code does | to state |
| 34 | A repository the owner already works in without `.outerkit/` on its default branch | It counts as not set up: setup runs once in "existing" mode. A run that is already going is not stopped by the new check | O-S2-133 |
