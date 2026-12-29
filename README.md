# outerkit

My Claude Code setup: the same rules, skills, commands, hooks and plugins on every machine, in a
Docker dev container and in a Lima VM.

The name joins "outer harness" and "kit". An
[outer harness](https://www.martinfowler.com/articles/harness-engineering.html) is what a team adds
around a coding agent for its own work: the instructions it reads, the checks on its work and the
limits on what it may do. This kit is mine. The repo was `claude-setup` until 2026-11-23.

Public. The design and every decision are in [docs/SPEC.md](docs/SPEC.md).

## New machine

1. Install [Homebrew](https://brew.sh) and run the commands its installer prints under "Next
   steps", which put `brew` on the PATH. Then install the GitHub CLI and sign in, so this
   machine can push edits back:
   ```bash
   brew install gh && gh auth login
   ```
2. Clone, then install the rest of the tools:
   ```bash
   gh repo clone KhubaibQaiser/outerkit ~/outerkit && brew bundle --file ~/outerkit/Brewfile
   ```
3. Node 24 and pnpm, through nvm and corepack. nvm first needs a folder and a few lines in the
   shell profile, which `brew info nvm` prints. Then, in a new terminal:
   ```bash
   nvm install 24 && nvm alias default 24 && corepack enable
   ```
4. Install [Claude Code](https://code.claude.com/docs/en/setup) and the desktop app, then sign in.
5. Link:
   ```bash
   ~/outerkit/setup install
   ```

6. Add the workflow plugin (skills, commands and hooks), see [Skills and commands](#skills-and-commands):
   ```bash
   claude plugin marketplace add KhubaibQaiser/outerkit && claude plugin install khubaib@outerkit
   ```

`install` backs up anything it replaces into `~/.claude-setup-backup/<time>/`, links `CLAUDE.md` and
`settings.json` into `~/.claude` and the guard into `~/.agent-guard`, then runs `doctor`. If `git`, `gh`, `jq`, `rg`,
`gitleaks`, `claude`, `pnpm` or `node` is missing, the links are still made and `install` exits
non-zero with the list of what to install.

The backup folder keeps the repo's old name, so `uninstall` still finds backups made before the
rename. A clone made under the old name keeps working from its old folder.

## Commands

| Command | What it does |
|---|---|
| `./setup install` | Removes the old skill and command links (see below), backs up and links the managed files, then runs `doctor` |
| `./setup doctor` | Checks links, the plugin files and whether the plugin is installed and enabled, tools, `settings.json` and the managed guard. Prints a fix per problem, exits non-zero if any. |
| `./setup adopt <path>` | When an app replaced a link with a real file, moves that file into the repo and relinks it |
| `./setup uninstall` | Removes the links and puts back each original from the earliest backup that has it. Also removes outerkit's state folder (`$OUTERKIT_STATE_DIR`, else `$XDG_STATE_HOME/outerkit`, else `~/.local/state/outerkit`), but only when it holds the `.outerkit-state` marker |
| `sudo /bin/bash ./setup managed-install` | Installs the guard at Claude Code's managed level (macOS), see below |
| `sudo /bin/bash ./setup managed-uninstall` | Removes what `managed-install` added and nothing else |

Edits to linked files change the repo working copy. Commit and push them yourself. An agent gets a
prompt before it changes `agent-guard/`, `home/settings.json`, a `.claude/settings.json` or
`.claude/settings.local.json`, or Cursor's `hooks.json`, through the file tools or the common shell
writers (see [agent-guard/README.md](agent-guard/README.md)). The guard is a seatbelt, not a
sandbox: a determined command can still get past it.

## Managed guard

`install` puts the guard hooks in `~/.claude/settings.json`, the user level. Claude Code also reads
[managed settings](https://code.claude.com/docs/en/managed-settings), which sit above every other
level. `managed-install` adds the guard there as well. It asks for nothing and stores no password:
you run it with `sudo` yourself, through the system `/bin/bash`.

```bash
sudo /bin/bash ~/outerkit/setup managed-install
```

It copies `agent-guard/run.sh` and `guard.mjs` into
`/Library/Application Support/ClaudeCode/agent-guard/`, owned by root, and writes the two guard hooks
into `managed-settings.d/50-outerkit-agent-guard.json` beside it. It never edits
`managed-settings.json`. If its drop-in file already exists, it keeps every other key and hook in it
and saves a timestamped `.bak` copy first. It stops, changing nothing, on a file that isn't valid
JSON, and on an existing managed folder that is a link, has another owner or can be written by
others. It takes the guard files and the hook entries in `home/settings.json` from the checked-out
commit, after checking that each file in the folder is a regular file with the same bytes, and
prints that commit; commit or stash a change to them first. Git runs as the account that called
`sudo`, with repository programs such as hooks switched off, and every tool comes from the system
directories. Running it twice leaves one set of entries, and repairs a copy whose owner or mode is
wrong. If the root-owned copy goes missing, each call gets an "ask". A hook that crashes or times
out blocks the call (`onFailure`, Claude Code 2.1.295 or later).

After a change to `agent-guard/` or its hooks, `doctor` reports the managed install as stale. Run the
same command again. `doctor` also names the `node` the guard starts and warns when this user can
change it.
`sudo /bin/bash ~/outerkit/setup managed-uninstall` removes the hook entries, the copy and any
folder the install created that is now empty, and keeps the backups. Check the result in Claude Code with
`/status`: its `Setting sources` line should list managed settings.

macOS only. Claude Code reads the same files from `/etc/claude-code/` on Linux and WSL and from
`C:\Program Files\ClaudeCode\` on Windows; this setup doesn't write those. The user-level hooks
stay, so a machine without the managed install is still guarded. On a machine with both, the guard
runs twice per call, in parallel.

## Skills and commands

The workflow is one Claude Code plugin, `khubaib`, in `plugins/khubaib/`, and the repo is its
marketplace (`.claude-plugin/marketplace.json`, named `outerkit`). It carries the skills
(`adhd-replies`, `react-practices`, `fe-quality-bar`, `backend-quality-bar`, `postgres-quality-bar`, `no-workarounds`, `web-security`, `design-doc`, `learn`, `pr-pipeline`, `ship-readiness-audit`), the
commands and the hooks: the summary-block and ask-via-tool `Stop` hooks, the ask-evidence `PreToolUse` guard on `AskUserQuestion`, the React practices, backend quality bar and
Postgres quality bar, no-workarounds and web security `PostToolUse` hooks, their commit gates on `PreToolUse`, the lint checks after an edit and before a commit and the skill router and workflow-ask on `UserPromptSubmit` and `SubagentStart`.
Every name is prefixed with the plugin's: `/khubaib:audit`, `/khubaib:share-progress`,
`/khubaib:ship-pr`, `/khubaib:ui-check`, `/khubaib:react-cleanup`, `/khubaib:mode`, and the skills `khubaib:adhd-replies`,
`khubaib:react-practices`, `khubaib:fe-quality-bar`, `khubaib:backend-quality-bar`,
`khubaib:postgres-quality-bar`, `khubaib:no-workarounds`, `khubaib:web-security`, `khubaib:design-doc`, `khubaib:learn`, `khubaib:pr-pipeline`,
`khubaib:ship-readiness-audit`. For example, `/khubaib:share-progress` reports progress for the
session and each agent it started. It changes no file, starts no agent and sends no message.

Every question to the owner comes after a brief file the agent sends first: the problem with
evidence, the cause in code, the standard fix with a link to the official docs (or "none found" and why no clean way
exists), the exact change, and the question with the recommendation first (`khubaib:adhd-replies`
rule 5). A `PreToolUse` guard sends back a question whose brief is missing or incomplete, before the
owner sees it.

A thread that belongs to an outerkit workflow works differently. It has a marker file,
`outerkit-work.json`, in the worktree's own git folder (`git rev-parse --git-path outerkit-work.json`
prints the path), which the workflow is to write (task 2.5). It holds three strings: `planFolder`
(relative to the worktree root, or absolute), `role` and `mainCheckout`. Both folders must exist. With
the marker, the workflow-ask hook tells the agent to return its questions as data for the workflow to
ask, and the two ask guards stand down. A broken marker makes all three warn, naming the file. When git
can't say where the marker is, the workflow-ask hook warns and the two ask guards work as usual.

### Backend quality bar

`khubaib:backend-quality-bar` is a short checklist for server code: eleven must-haves (authorization,
input validation, parameterised queries, no N+1, pagination, idempotency, transactions, timeouts,
limits, error handling, logging), each with what it prevents, then the checks for jobs, caching,
outside calls, scale and edge cases. It names no tool; each project keeps its own stack notes.

Its guard follows the React guard: a `PostToolUse` hook on `Edit` and `Write`, and a commit gate, on
JavaScript and TypeScript source files. It blocks only what a change adds: SQL text with a value
interpolated or concatenated in, and a swallowed error (an empty `catch`, one that only returns a
default, `.catch(() => {})`). There is no waiver: no comment passes a hit. The other must-haves need judgement, so the skill names the test that
proves each one and the project's CI holds them. The shared hook plumbing is
`plugins/khubaib/lib/quality-guard.mjs`.

Every hook script reads its input and writes its reply through one host edge,
`plugins/khubaib/lib/host.mjs`, the only file that knows Claude Code's hook field names and
variables. Set `OUTERKIT_UNATTENDED=1` in a run nobody watches and the reply hooks leave it alone,
as they already do for a headless (`sdk-*`) run.

Each hook run also writes one line to a decision log, `events.jsonl` in outerkit's state folder: ids,
the decision and the rule name, never prompt text, commands or paths (ADR 0008). `./setup doctor`
shows when each plugin hook last fired, and when it last fired under T3 Code.

A guardrail that is not held can be switched off in `guardrails.json`, either in your personal folder
(`~/.config/outerkit/personal`) or in a project's `.outerkit/`, as
`{"version": 1, "switches": {"summary-block": "off"}}`. The project file wins. The switchable hooks are
`summary-block`, `ask-via-tool`, `ask-evidence`, `skill-router`, `lint-edit` and `lint-commit`. A switched-off hook
lets everything through and logs one `switched-off` line. Held guardrails, the quality guards and
`workflow-ask` among them, stay on. A file that can't be read or parsed switches nothing and is logged. Each session keeps
its answer in `layers/` in the state folder and works it out again when a layer file changes.

### Lint after an edit

After an agent's `Edit` or `Write` of a JavaScript or TypeScript file, a hook runs the project's own
`lint` script on that one file and gives any violations back to the agent, old ones in the file
included. It runs for files of the session's own Git repository, its worktrees included; a submodule
is a repository of its own. A session started outside a repository gets no such feedback. It runs the
project's own lint setup, so the trust note under [Commit lint check](#commit-lint-check) applies to it
too. It runs only when the script is one direct `eslint` command that names no file or folder:
`eslint`, `eslint --max-warnings 0` or `eslint --config eslint.ci.mjs`. With `eslint .`, `eslint src`,
`next lint`, a chain or a wrapper, the script would lint more than the edited file, so nothing runs
after an edit; the commit check below still does. The same holds when the project also has a `prelint`
or `postlint` script, which npm would run after every edit. The hook reads the script without running a
shell over it, so it also stays quiet when an option value holds a space, or a `*`, `?`, `[`, `{` or `$`
outside quotes around the whole value, when a flag is written with `=`, and for an option it does not
know, such as `--fix` or `--output-file`. Since ESLint 9, with a flat config, `eslint` with no
folder checks the same files as `eslint .`. The hook also needs an ESLint that accepts `--no-warn-ignored`: version 9 or later,
or 8 with a flat config (checked on 8.57). It has 10 seconds; a lint that takes longer gives no feedback
for that edit. A lint that can't run prints one line and blocks nothing. It is on by default; the id to
switch it off is `lint-edit`.

### Commit lint check

Both lint checks run the project's own lint setup, so use outerkit only in projects you trust, or
switch `lint-commit` and `lint-edit` off.

Before an agent's `git commit`, a hook runs the project's own `lint` script (`npm run lint --`, from
the nearest `package.json`) on the JavaScript and TypeScript files the commit holds. It refuses the
commit when lint fails or can't run, and refuses and names a file whose content on disk differs from
what is staged. When the `lint` script is one direct `eslint` command and the installed ESLint
accepts `--no-warn-ignored`, the check adds it, so a staged file that ESLint ignores does not fail
`--max-warnings 0`. A project without a `lint` script is left alone. A commit from your own terminal is
never checked. It is on by default; the id to switch it off is `lint-commit`. The switch is read from the
folder the session works in, also for a commit in another repository. A folder whose nearest
`package.json` has no `lint` script is not checked, even when a folder above it has one.

### Postgres quality bar

`khubaib:postgres-quality-bar` is a short checklist for PostgreSQL work: ten must-haves (parameters,
constraints, indexes, `EXPLAIN`, atomic read-modify-write, short transactions and timeouts, row
security, safe migrations, pooling, keyset paging), each with what it prevents, and notes on column
types. It names no vendor or tool; each project keeps its own database notes.

Its guard follows the React guard: a `PostToolUse` hook on `Edit` and `Write`, and a commit gate, on
`.sql` files. It blocks only what a change adds: an index built without `CONCURRENTLY`, a foreign key
or `CHECK` added without `NOT VALID`, or a volatile column default, each on a table the file did not
create; `timestamp` without time zone, `serial` and `money` as column types; and a new table with no
`ENABLE ROW LEVEL SECURITY` where the repo's migrations already use row security. A comment saying
why (`-- allow <rule>: <why>`) lets one statement pass. It treats every `.sql` file as PostgreSQL.
The other must-haves need judgement. It shares the hook plumbing in
`plugins/khubaib/lib/quality-guard.mjs` with the backend guard.

### No workarounds

`khubaib:no-workarounds` enforces the "No workarounds, ever" rule from `home/CLAUDE.md`. Its guard
follows the backend guard: a `PostToolUse` hook on `Edit` and `Write`, and a commit gate, on
JavaScript and TypeScript source files. Tests, generated files and config files get the ESLint disable
check only. It blocks only the lines a change adds: `unstable_` names, `as any`, `as unknown as`,
`@ts-ignore`, `@ts-nocheck`, `eslint-disable`, and `@ts-expect-error`. There is no waiver: no comment passes a hit
(ruling of 2026-12-20).
A hand-written copy of a library feature, or code that steers around a library bug, needs
judgement, so the reviewer in `khubaib:pr-pipeline` checks it.

### Web security

`khubaib:web-security` makes security part of every web app from its first release: headers and a
Content-Security-Policy, no HTML from data, refusing changes from another site, tokens in cookies
only, limits and a captcha on public forms, and a yes for each third-party script (Khubaib,
2026-12-25). Two scripts enforce what code can check. The guard, on the same two hooks as the others,
blocks added HTML built from data, a token in browser storage, and text run as code. It has no waiver
and no project can switch it off.
`check-site.mjs` is copied into a project and run in its CI: it fails when a running site lacks a
header, or accepts a change from another site on a path it was given.

### Skill inventory and router

`plugins/khubaib/skill-inventory.json` is the list of skills I trust. Each skill carries one or more
tags, and each tag has trigger words. The order of the skills is the priority: the earlier one wins
a clash. The file changes only through a PR.

| Command | What it does |
|---|---|
| `/khubaib:skills` | Lists the inventory tag by tag and marks skills that are not installed here. Read-only. Claude Code's built-in `/skills` lists every skill a session can use; this one lists only the ones I trust, by tag and priority. |
| `/khubaib:skill-add <skill> <tag> [more tags] [--first] [--builtin]` | Vets the skill, shows the warnings and asks for a go-ahead, then edits the inventory in a fresh temporary clone and opens a PR. New skills go last unless `--first`. `--builtin` is for a skill that ships inside Claude Code and has no file, such as `security-review`: nothing is vetted, and the router counts it as installed. |
| `/khubaib:skill-remove <skill> [tag]` | Asks for a go-ahead, then removes the skill, or one of its tags, the same way. |
| `/khubaib:skills-refresh` | Clears the one-day cache of the installed check. |

The commands never create a tag (a new tag is a hand edit in a PR), never touch the installed
plugin copy or an existing checkout, and never merge. A change is live after the PR merges, the
plugin updates and `/khubaib:skills-refresh` runs.

The router (`khubaib:skill-router`) is a hook on every prompt and every subagent start. A script
matches the prompt against the trigger words and adds a short note: load these skills first, in
this order, and the earlier one wins a clash. Each reply, and each new arc of work, opens with one
visible line naming the tag, the skills in use and why any was skipped. The agent never guesses: when it is unsure which tag or skill applies it asks me
first, with its recommendation. When no tag matches and the prompt has 5 words or more, the note
tells the agent to ask me which tag or skills to use if one could fit, and to say so if clearly none
does. A short prompt with no match and a slash command get nothing. A subagent gets the tags with
their skills, because its hook can't see the brief; it can't ask me, so when unsure it says so in
its first line and tells its parent. The hook never blocks: on an error it prints the reason and
exits 1.

A skill that is not installed and enabled here is never suggested, except one marked built-in, which always counts. The router reads that from
`claude plugin list --json` once and keeps the answer for a day in the plugin's data folder, so run
`/khubaib:skills-refresh` after a plugin is installed, enabled, disabled or removed, and after an
inventory PR merges and the plugin updates. Which plugins are enabled depends on the folder (a plugin installed for one project is on only
there), so the list is asked for in the session's folder and kept in one cache file per folder;
the refresh clears them all. If a cached install folder is gone, as after a plugin update, the list is asked for again.
The lookup is cut at 5 seconds, and a failed one is not repeated for 5 minutes: prompts in that time
show the same error at once.

A skill name is lowercase letters, digits and hyphens, with one optional `plugin:` prefix. A name
with capitals, underscores or dots is refused, so such a skill can't be listed.

`/khubaib:skill-add` vets a skill before it changes anything. A script reads the skill's installed
files, the hook commands its plugin registers and the plugin scripts those commands name, and takes
the plugin's component list from `claude plugin details`. It flags lines about network calls, shell
or eval use, secrets and credential files, paths outside the project, package installs, commands
that run when the skill loads, hooks, and permission or hiding language. The agent then reads the
`SKILL.md` for instructions the script can't judge. The warnings are shown, nothing changes without
a go-ahead, and the PR body carries the same findings. The report never prints the text of a
flagged line or of a hook command, only the file, the line number and the kind of flag, because no
pattern can tell every credential: open the file to read the line. A skill that is not installed here can't be vetted, so
it is refused, unless it is marked built-in.

The `api-auth` tag holds `security-review`, the built-in skill, and `khubaib:web-security`, for API and sign-in work. Its trigger
words are specific on purpose (auth, authenticat*, authoriz*, sign-in, jwt, oauth, csrf, xss, csp, captcha*, cors,
endpoint*, password* and a few more), because words such as token, session and login also mean npm
tokens, Claude sessions and plain screens. A subagent sees only the tag name when it starts, so the
name carries the scope.

Limits of the vet. It is a word search, so it flags lines to read: it is not proof of harm, and a
clean result is not proof of safety. It does not follow what a script does when run, reads the plugin's manifest and hooks file only when they are regular files inside the plugin, does
not read the rest of the plugin (other skills, agents, MCP servers) or plugin files named only in a skill's
text, skips binary files, files over 1 MB, links and
`node_modules` (each is listed), and sees only the version installed on this machine today.

A plugin can't deliver `CLAUDE.md`, so it keeps its symlink install from `./setup install`. The
guard hooks stay in `home/settings.json` and in the managed install.

### Delivery mode

`/khubaib:mode [critical|standard|poc|yolo]` sets the delivery mode of this session and prints what
it changes: the knobs (tests, review rounds, PR size and so on) and the rules held in every mode. A
knob flag such as `--reviews 3` overrides one knob, and `yolo` also takes `--deadline 48h` and
`--plan-file <path>`. With no argument it shows the current mode and the mode last used in this
repository. The mode is kept per session in outerkit's state folder, and nothing is written to the
project. The command pre-approves nothing, so Claude Code may ask before it runs the script. Nothing reads
the saved mode yet.

### Learning a ruling

`/khubaib:learn <ruling>` turns a ruling or lesson into a pull request on this repo. It finds the skill
the rule belongs in (or proposes a new one), drafts the text in that skill's style, adds or extends a
guard where a hook can check it, and asks before changing anything. The `learn` router tag suggests it
when a prompt says "from now on", "new rule", "remember this" and similar. Only the owner's own words in
chat count as a ruling, and he merges the PR.

### Switching over from the linked skills

Before this change, `install` linked each skill folder and the commands folder into `~/.claude`.
The old names (`/khubaib-audit` and so on) stop working. On each machine, in this order:

```bash
git -C ~/outerkit pull
~/outerkit/setup install
claude plugin marketplace add KhubaibQaiser/outerkit
claude plugin install khubaib@outerkit
```

`setup install` removes only the old links that point into this repo's `home/skills/` or
`home/commands/`, and prints each one. A real folder, or a link that points elsewhere, stays. Then
start a new session. The gap with no skills, commands or workflow hooks starts at `git pull`, not at
`install`: `settings.json` is linked live, so the hooks leave it at the pull, and the old skill and
command links dangle once the folders are gone. Run the pull, `setup install` and the plugin
install back to back. The guard is unaffected.
`./setup doctor` shows whether the plugin is installed and enabled.

To pick up a later change:

```bash
claude plugin marketplace update outerkit
claude plugin update khubaib@outerkit
```

`plugin.json` sets no `version`, so Claude Code uses the commit of the marketplace checkout as the
version and every change to `main` counts as an update. `claude plugin update --help` says a
restart is required to apply it, while the plugin docs mention `/reload-plugins` for auto-updates;
start a new session to be sure.

## Lint plugin

Outerkit's custom ESLint rules live in [lint-plugin](lint-plugin/README.md), and the shared config
in `lint-config/`. They are not published yet. [Adopting them](lint-plugin/docs/adopting.md) says how a
project uses both.

## File placement check

`lint-plugin/placement/placement.mjs` reads a whole repository and checks where files sit, from who
imports them: rules 4, 5, 7 and the lazy-code part of rule 9 of `khubaib:react-practices`, and the
`components/` folder layout. It says nothing in a repository without React.

To run it in another project's CI, on Node 24, install that project's dependencies first (tsconfig
`extends` and workspace imports resolve through them), then check out outerkit outside the project
folder and run:

```bash
npm ci --prefix "$OUTERKIT/lint-plugin"
node "$OUTERKIT/lint-plugin/placement/placement.mjs" .
```

What it leaves out:

- Tool files (`*.config.*`, `*.setup.*`, dot folders such as `.storybook/`, and a package's `scripts/`)
  are neither judged nor counted as users.
- Code in `__tests__/`, `__mocks__/`, or a package's own `test/`, `tests/` or `e2e/` folder is test code. A
  mock may stay in its `__mocks__/` folder.
- A file in `lib/`, `components/ui/` or `components/form/` may have one user.
- App entries are not judged, and what they import is not moved into them: framework route files;
  `main`, `index`, `App` or `app` at a package root or in `src/`; and any file that builds routes,
  meaning it imports `Route`, `useRoutes` or a `create…Router`, `create…Route` or `create…Navigator`
  function from a package with `router`, `navigation` or `wouter` in its name.

It checks the whole repository that holds the folder you give it. Each finding is one line that ends in
`move <file> to <path>, ...`: every file that moves, each with its full destination, so a unit moves
whole. Apply all lines, then update the imports of the moved files. Moves that follow from another
move are in the same run.

It says `not judged`, and names no move, where a move is not safe:

- the move would take a public or app entry, a file another package imports, or a file that a config,
  manifest, HTML file, stylesheet, `/// <reference path>` in a `.d.ts`, `.mdx` import or path string names;
- the file is a re-export file (nothing but imports and exports of other files, or an `index` file that
  passes on what other files export), or is reached only through one;
- the unit imports, by a relative path, a stylesheet, image or data file that would stay behind. Only
  files with the unit's own name move with it, so loose assets and variants such as `icon@2x.png` keep
  their unit in place;
- the destination is behind a symbolic link;
- the destination is taken or ignored by git, two moves would take one path, or the rules would move a file back and
  forth;
- an import that looks local does not resolve (an alias only a bundler knows, or a missing file). Then
  no file in that package is judged by who imports it, so install the dependencies first.

It exits 0 with nothing to do (lines about entries, other packages and named files may still print), 1
with findings, an unsafe destination or an import that does not resolve, and 2 when it could not do the
check, such as a file it cannot parse. To skip the `components/` layout check, put this in the
repository's `.outerkit/guardrails.json`:

```json
{ "version": 1, "switches": { "folder-hierarchy": "off" } }
```

What it does not see: an `import()` whose path is built at run time, and path aliases set only in a
bundler's config, not in `tsconfig.json` or `jsconfig.json`.

## Workflow roles

[workflows/outerkit-flow/roles.json](workflows/outerkit-flow/roles.json) says which model each role
of the outerkit workflow runs on. The workflow itself is not built yet. `agentsAtOnce` is 1 to 8.
Each role names a T3 Code provider `instance`, a `model`, the model's `vendor` and a `level`
(`low`, `mid` or `frontier`). `builderUp` is optional. The vendor is stored per role because one
instance, such as `cursor` (shown as Grok Build), can serve models of several vendors. Code sent
through `cursor` reaches that service as well as the model's vendor.

## Tests

```bash
bash tests/run.sh && node --test agent-guard/guard.test.mjs plugins/khubaib/skills/react-practices/scripts/*.test.mjs plugins/khubaib/skills/adhd-replies/scripts/*.test.mjs plugins/khubaib/skills/skill-router/scripts/*.test.mjs plugins/khubaib/skills/backend-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/postgres-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/no-workarounds/scripts/*.test.mjs plugins/khubaib/skills/web-security/scripts/*.test.mjs plugins/khubaib/skills/engineering-principles/scripts/*.test.mjs plugins/khubaib/lib/*.test.mjs gate/*.test.mjs workflows/*.test.mjs .github/scripts/*.test.mjs
```

CI runs them on Linux and macOS, plus shellcheck on Linux. CI also checks every
tracked file:

- Job `secrets` runs gitleaks over the tracked files: once as a folder, then each file's content on its
  own, so that files the default configuration leaves out by name are read too. The configuration is
  set by the scan script and is gitleaks' default rules. Not covered: files that gitleaks takes for
  programs or documents from their first bytes, UTF-16 text, rules that need a file name in a file
  left out by name, and the inside of a compressed file that is left out by name (for example under
  `node_modules` or `vendor`). Other compressed files are opened.
- Job `tracked-text` reports home folder paths (`Users` and `home` folders, Windows paths, and the
  form with dashes for slashes) and email addresses. Not covered: a path written straight after other
  letters (a command flag is covered), user names with spaces, addresses inside a URL or before
  `:path`, binary files, and file names (only contents are checked). The service folders
  `runner/work` and `node/app`, a `home` folder written after `~`, and a `<placeholder>` path to a
  file this repository tracks in `home/`, are not reported.

On a pull request the job summary shows the byte change of each edited skill description and baseline
rules file. To check the secrets scan itself, set `GITLEAKS` to a gitleaks 8.30.1 program and run
`node --test .github/scripts/scan-secrets.proof.mjs`.

To run the Linux job locally in Docker:

```bash
docker run --rm -v "$PWD":/src:ro node:24-bookworm bash -c 'apt-get update -qq && apt-get install -y -qq --no-install-recommends jq rsync shellcheck >/dev/null && cp -r /src /w && cd /w && bash tests/run.sh && node --test agent-guard/guard.test.mjs plugins/khubaib/skills/react-practices/scripts/*.test.mjs plugins/khubaib/skills/adhd-replies/scripts/*.test.mjs plugins/khubaib/skills/skill-router/scripts/*.test.mjs plugins/khubaib/skills/backend-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/postgres-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/no-workarounds/scripts/*.test.mjs plugins/khubaib/skills/web-security/scripts/*.test.mjs plugins/khubaib/skills/engineering-principles/scripts/*.test.mjs plugins/khubaib/lib/*.test.mjs gate/*.test.mjs workflows/*.test.mjs .github/scripts/*.test.mjs && shellcheck setup tests/run.sh agent-guard/run.sh'
```

## Status

Install, links, doctor, adopt, uninstall, the managed guard, the workflow plugin and the skill
inventory with its router are done. The guard is step 1, the plugin step 2a and the router step 2b
of the three-layer plan in [docs/SPEC.md](docs/SPEC.md). Next: the skills lock and `update`.
