# Reference

Every check, command and setting of outerkit in detail. New here? Start with the [README](../README.md).

The name joins "outer harness" and "kit". An
[outer harness](https://www.martinfowler.com/articles/harness-engineering.html) is what a team adds
around a coding agent: the instructions it reads, the checks on its work and the limits on what it may do.

## Skills and commands

The workflow is one Claude Code plugin, `khubaib`, in `plugins/khubaib/`, and the repo is its
marketplace (`.claude-plugin/marketplace.json`, named `outerkit`). It carries the skills
(`adhd-replies`, `react-practices`, `fe-quality-bar`, `backend-quality-bar`, `postgres-quality-bar`, `no-workarounds`, `web-security`, `design-doc`, `learn`, `pr-pipeline`, `ship-readiness-audit`), the
commands and the hooks: the summary-block and ask-via-tool `Stop` hooks, the ask-evidence `PreToolUse` guard on `AskUserQuestion`, the React practices, backend quality bar and
Postgres quality bar, no-workarounds and web security `PostToolUse` hooks, their commit gates on `PreToolUse`, the lint checks after an edit and before a commit, the skill router and workflow-ask on `UserPromptSubmit` and `SubagentStart` and workflow-permission on `PermissionRequest`.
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
prints the path), which the workflow writes. It holds three strings: `planFolder` (relative to the
worktree root, or absolute; it may not exist yet), `role` and `checkout`, the main checkout's folder, which must exist. With
the marker, the workflow-ask hook tells the agent to return its questions as data for the workflow to
ask, and the two ask guards and the summary-block check stand down. A broken marker makes all four
warn, naming the file, the workflow-permission hook warns too, and the two reply checks still check the
reply. When git can't say where the marker is, the workflow-ask and workflow-permission hooks warn and
the other three work as usual.

Each reply check (summary-block and ask-via-tool) sends a reply back once per turn. A second broken
reply in the same turn stands, with a warning, and is logged as `sendback-capped`.

A workflow thread also cannot be given a permission: nobody sees the request. When Claude Code is about
to ask for one in such a thread or its subagents, the workflow-permission hook refuses it and tells the
agent to stop trying and to return it in `questions`, or a chosen package in `installs`. This covers
`AskUserQuestion` and plan prompts too. The hook looks for the marker of the folder the session started
in (`CLAUDE_PROJECT_DIR`, which
[stays the same](https://code.claude.com/docs/en/hooks#reference-scripts-by-path) when Claude enters a
worktree or changes folder), and of the working folder only where that variable is not set. It never
approves anything, and without a marker it says and decides nothing. The refusal lasts as long as
the worktree is marked. When it cannot read its input or
the marker, or git can't say where the marker is, it warns and leaves the request as it was
([hook reference](https://code.claude.com/docs/en/hooks#permissionrequest)).

A `PermissionRequest` hook also makes `CLAUDE_CODE_EVEN_MORE_DANGEROUSLY_SKIP_PERMISSIONS` have no
effect in a session that loads the plugin. The prompt for a dangerous `rm` command is on by default
anyway ([permission modes](https://code.claude.com/docs/en/permission-modes#why-the-critical-path-removal-prompt-stays-on)).

The workflow removes the marker when it is done with a worktree: when you take a pull request over or
it stops, when a thread's work moves to another thread, and when the run ends. It removes only a
marker that names the run's own plan folder. When one can't be removed, the run goes on and reports it
beside its result, its error or its stop message. A run that is killed or stopped from outside can't
remove them. Delete the file in a worktree of that run before you work in it.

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
lets everything through and logs one `switched-off` line. Held guardrails, the quality guards, the lint disable check,
`workflow-ask` and `workflow-permission` among them, stay on. A file that can't be read or parsed switches nothing and is logged. Each session keeps
its answer in `layers/` in the state folder and works it out again when a layer file changes.

### What the layers changed

On each prompt and subagent start a hook (`layer-line`) adds one line naming every guardrail that is
switched off, with its layer, every refused switch and every invalid `guardrails.json`. On the first
prompt of a session the line also says which control files were added, changed or removed since the
last session in this working copy, which skills marked `always` are off, which rule files replace
another, and whether the project lock names another version. A working copy seen for the first time
lists the project's control files instead. At most ten changed files are named. The first line is also
sent as a `systemMessage`, the hook field meant for you; whether the app shows it has not been checked.
Later lines go to the agent only. A run that says it is unattended does not use up the change notes.
The hook reports and never blocks, and it has no switch.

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
never checked. Both checks run npm with `--silent`, so npm writes nothing of its own into the lint
output, and an `npm run` inside the script inherits that level. When a failed run printed nothing, run
`npm run lint` yourself to see why. It is on by default; the id to switch it off is `lint-commit`. The switch is read from the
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

`plugins/khubaib/skill-inventory.json` is the list of trusted skills. Each skill carries one or more
tags, and each tag has trigger words. The order of the skills is the priority: the earlier one wins
a clash. The file changes only through a PR.

| Command | What it does |
|---|---|
| `/khubaib:skills` | Lists the inventory tag by tag and marks skills that are not installed here. Read-only. Claude Code's built-in `/skills` lists every skill a session can use; this one lists only the trusted ones, by tag and priority. |
| `/khubaib:skill-add <skill> <tag> [more tags] [--first] [--builtin]` | Vets the skill, shows the warnings and asks for a go-ahead, then edits the inventory in a fresh temporary clone and opens a PR. New skills go last unless `--first`. `--builtin` is for a skill that ships inside Claude Code and has no file, such as `security-review`: nothing is vetted, and the router counts it as installed. |
| `/khubaib:skill-remove <skill> [tag]` | Asks for a go-ahead, then removes the skill, or one of its tags, the same way. |
| `/khubaib:skills-refresh` | Clears the one-day cache of the installed check. |

The commands never create a tag (a new tag is a hand edit in a PR), never touch the installed
plugin copy or an existing checkout, and never merge. A change is live after the PR merges, the
plugin updates and `/khubaib:skills-refresh` runs.

The router (`khubaib:skill-router`) is a hook on every prompt and every subagent start. A script
matches the prompt against the trigger words and adds a short note: load these skills first, in
this order, and the earlier one wins a clash. Each reply, and each new arc of work, opens with one
visible line naming the tag, the skills in use and why any was skipped. The agent never guesses: when it is unsure which tag or skill applies it asks you
first, with its recommendation. When no tag matches and the prompt has 5 words or more, the note
tells the agent to ask you which tag or skills to use if one could fit, and to say so if clearly none
does. A short prompt with no match and a slash command get nothing. A subagent gets the tags with
their skills, because its hook can't see the brief; it can't ask you, so when unsure it says so in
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

### What is in force

`./setup show` prints the outerkit and baseline versions, those in the project's lock, the three layer
folders, each guardrail and skill with `on` or `off` and the layer that decides it (held guardrails and
`always` skills marked), each rule file with its layer, the control files changed since the last session,
and every refused switch and invalid file. The home folder is shown as `~`. `--json` prints the same
facts. It writes nothing, so the next session still reports those changes. It exits 1 when a layer file
is broken or cannot be read.

A skill switch may name a skill in outerkit's inventory, in the project's lock, in the personal
folder's `skills/`, or in an enabled plugin. `show` and the session note use this one list. They run
`claude plugin list` only when a switch names a plugin skill that is in none of the others.

`./setup show --check` is the check for CI. It reads only the repository's own files: every
`.outerkit/` folder in it, never the personal layer. It exits 1 on an invalid file, a held switch, an
unknown guardrail id, a switch naming a skill that is neither in outerkit's inventory nor in the
project's root lock, a `.outerkit/` that is a repository of its own, and outside a Git repository. In a
workflow worktree it judges the worktree's files. CI runs it on every pull request to this repository.

`./setup doctor` also reports a bad rule file in the personal layer.

### Delivering your layers

`node plugins/khubaib/lib/layer-links.mjs` puts the skills and rules of the personal folder, and the
rule files in `plugins/khubaib/rules/`, where each provider reads them: links under `~/.claude/skills`
and `~/.claude/rules` for Claude Code, copies under `~/.cursor/skills` and `~/.cursor/rules` for Grok
Build. A provider whose folder is absent gets nothing. A rule in the personal layer replaces the
baseline rule of the same name.

It lists every change and writes only after you type `yes` at a terminal, for `--remove` too. A file in
the way is moved to `~/.claude-setup-backup/` first, and `--remove` puts that file back.

It records what it wrote in `layer-links.json` in outerkit's state folder. It changes or removes only an
entry that still matches that record. Anything you edited, added to or replaced is listed as left alone;
move it away and run the command again to get a fresh one. A source you removed is removed from each
provider on the next run. `--dry-run` only lists, and `--check` reports what is missing, out of date or
left alone. Without the record, nothing is removed, and what looks like outerkit's is named. Only one run
writes at a time; if a run was killed, delete `layer-links.lock` from the state folder as the message says.

Run inside a project, it also links that project's `.outerkit/rules/` into the `.claude/rules/` folder
beside it, as relative links in the same repository, which Claude Code loads
[without an approval](https://code.claude.com/docs/en/memory#share-rules-across-projects-with-symlinks).
In a monorepo the nearest package's rules are linked beside that package. A file of the project's own at
a target is never replaced. A rule with the same name as a personal or baseline one does not switch that
one off: Claude Code loads both, and the command says so. A run in a package leaves the links of the
folders above it. Grok Build gets no project rules yet. There is no `setup` command for any of this yet.

Commit the links, so a teammate and a fresh clone get them. A link in `.claude/rules/` that reads exactly
`../../.outerkit/rules/<name>` and has no rule behind it is removed on the next run in that project, and
`--check` names it, also without a record. Any other link stays. Nothing is read through a `.claude` or
`.outerkit/rules` that is itself a link, and the command says so. `--remove` takes the links out of every
project outerkit linked on this computer.

### Updating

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

Outerkit's custom ESLint rules live in [lint-plugin](../lint-plugin/README.md), and the shared config
in [lint-config](../lint-config/README.md). Both are published as pre-releases:
`eslint-config-outerkit@next` and `eslint-plugin-outerkit@next`. They have no licence yet.
[Adopting them](../lint-plugin/docs/adopting.md) says how a project uses both.

| Rule or report | What it finds |
|---|---|
| [Import rules](../lint-config/README.md#import-rules) | Import cycles, imports that go up the layers, and one feature importing another |
| [`effect-in-hook-file`](../lint-plugin/rules/effect-in-hook-file.mjs) | A React effect written outside a `use-*.ts` hook file |
| [Copied code](../lint-plugin/docs/copied-code.md) | Code that exists twice, as a list in CI that never fails the check |
| [Unused code](../lint-plugin/docs/unused-code.md) | Files, exports and packages that nothing uses, as a list in CI |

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

## Dependency notes

`plugins/khubaib/lib/dep-note-check.mjs` refuses a new or upgraded package that has no decision note.
No hook or CI step runs it yet.

The note is `docs/plans/<work>/decisions/NN-<package>.md`:

```markdown
# Validation

## Options

### Option zod

Trade-offs:
- small API
- one more package

### Option valibot

Trade-offs:
- smaller bundle
- fewer users

Chosen: zod@4.1.0
```

- One `## Options` section with two or three `### Option` headings, each with a `Trade-offs:` line and
  a list.
- The last line is the only `Chosen:` line, after a blank line, with the exact version.
- No HTML, angle-bracket link or code fence, as the merge gate requires.

The note must be part of what the commit holds, or already committed. A file that is not staged does
not count, unless the same command stages files first.

A note is needed for a package or a version that is new in any of these fields of a `package.json`.
The field must hold exactly the chosen version.

| Field | What is read |
| --- | --- |
| `dependencies`, `devDependencies`, `optionalDependencies`, `peerDependencies` | Each name and its version |
| [`overrides`](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#overrides) | Nested objects, the `.` key, `name@range` keys and `$name` references |
| [`pnpm.overrides`](https://pnpm.io/settings/dependency-resolution) | The target of a `parent>target` key, without a `:prod`, `:optional` or `:peer` suffix. A `-` value removes and needs no note |
| [`resolutions`](https://yarnpkg.com/configuration/manifest#resolutions) | The last package of the key |
| [`catalog`, `catalogs`](https://bun.com/docs/pm/catalogs) | At the top level and under `workspaces`. A `catalog:` version is looked up in the nearest `package.json` that holds catalogs |
| `bundleDependencies`, `bundledDependencies` | A [bundled name](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#bundledependencies) must be a dependency |

An `npm:` alias counts as the package it names. A `$name` or `catalog:` that cannot be followed fails.
`pnpm-workspace.yaml` and `.yarnrc.yml` are not read. They hold
[pnpm](https://pnpm.io/catalogs) and [Yarn](https://yarnpkg.com/features/catalogs) catalogs, and pnpm
overrides. A change to either passes with a notice: packages added there have no checked note.

- A new `catalog:` version in `package.json` whose list is in one of those files needs a note for the
  package. Its version is not compared.
- A `workspace:` version needs no note when a `package.json` in the repository has that name. Of two notes for one package, the later path counts. A removal, another key and a
lock file need no note. A changed dependency file of another kind, such as `pyproject.toml` or
`package.yaml`, fails, and so does a `package.json` that is a link. File names are read in any letter
case.

| Mode | What it compares | Result |
| --- | --- | --- |
| `--commit-hook` | What the commit would hold, with `HEAD`. A `PreToolUse` hook on Bash | Denies the commit. A fault blocks it too |
| `--ci [--base <ref>]` | `HEAD`, with its merge base on `<ref>` (default `origin/main`) | Exits 1 and lists each problem |

A changed note is checked even when no package changes. An unchanged note is read only when it
chooses an added package.

## QA report

`plugins/khubaib/lib/qa-report.mjs` holds the format of the QA report of one pull request. No command
or workflow step makes or reads a report yet.

```json
{
  "version": 1,
  "pr": "https://github.com/example/shop/pull/7",
  "criteria": [
    { "id": "1", "text": "An empty order totals zero", "result": "pass", "how": "machine",
      "evidence": { "type": "test", "ref": "total.test.mjs: empty order" } },
    { "id": "2", "text": "The total is readable on a small phone", "result": "unchecked", "how": "none",
      "evidence": null }
  ],
  "appRun": { "command": "npm run dev", "url": "http://localhost:3000" }
}
```

| Field | Values |
| --- | --- |
| `result` | `pass`, `fail`, `unchecked` (the check did not run) |
| `how` | `machine` (a test or a command ran), `reading`, `none` (only with `unchecked`) |
| `evidence` | `null`, or `type` (`test`, `screenshot`, `command`) and a one-line `ref` of at most 1000 characters. A `ref` names the proof; output is not pasted |
| `appRun` | Optional. `command` and an http or https `url` |

A `pass` needs evidence, and `machine` needs a `test` or a `command`. An unchecked criterion has
`evidence: null`. No other fields are allowed, a score included. A file that gives a key twice is refused.
The block shows every value from the report and the chunk as plain text, in a
[code span](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#quoting-code).

| Function | What it gives |
| --- | --- |
| `validateQaReport(report, chunkCriteria)` | `{ ok, problems }`, each problem starting with the field. `chunkCriteria` is a list of `{ id, text }`, and the report must hold exactly these. A `fail` is not a problem |
| `readQaReport(file, chunkCriteria)` | The report from a JSON file. It throws with the file and the fields |
| `scoreOf(report)` | `passed`, `total`, `machineChecked`, and `confidence`: the percentage checked by a machine run, rounded down |
| `exitOf(report)` | `ok` when nothing failed, and `needsHim`: every unchecked criterion. `ok` does not mean passed: it is true when nothing was checked at all |
| `renderQaBlock(report)` | The block for the pull request body |

`scoreOf`, `exitOf` and `renderQaBlock` throw on a malformed report. They do not compare it with the
chunk, so validate first.

## Workflow roles

[workflows/outerkit-flow/roles.json](../workflows/outerkit-flow/roles.json) says which model each role
of the outerkit workflow runs on. How to use it: [T3 Code guide](t3-code.md). `agentsAtOnce` is 1 to 8.
Each role names a T3 Code provider `instance`, a `model`, the model's `vendor` and a `level`
(`low`, `mid` or `frontier`). `builderUp` is optional. The vendor is stored per role because one
instance, such as `cursor` (shown as Grok Build), can serve models of several vendors. Code sent
through `cursor` reaches that service as well as the model's vendor.

### Roles per mode (not used by the workflow yet)

A project's roles table is `.outerkit/config.json`. The workflow does not read it yet and still runs on
`roles.json`. Copy
[config.default.json](../workflows/outerkit-flow/config.default.json) to start.

```json
{ "version": 1,
  "modes": { "standard": { "agentsAtOnce": 3,
    "roles": { "planner": { "level": "frontier", "instance": "claudeAgent" } } } } }
```

The example is cut short: the file holds all four modes (`critical`, `standard`, `poc`, `yolo`), each
with `planner`, `designer`, `taskCreator`, `builder`, `uiReviewer`, `codeReviewer`, `prHandler` and
`tracker`. No key names a default mode.

- `level` is `low`, `mid` or `frontier`. `uiReviewer` may also be `none`, without an `instance`. The code reviewer always runs.
- `instance` is the provider's id in T3 Code.
- There is no `builderUp` row: it is the level above the builder's on the same provider, and there is
  none when the builder is `frontier`.

[levels.json](../workflows/outerkit-flow/levels.json) says which model and vendor each level means for
each provider. A provider's `designer` entry replaces the model for that role at the levels it lists:
the designer is Fable on Claude at every level, and GPT Astra on `cursor`, which is what a run offers
when Fable fails. It asks before it switches.
A level the file does not list for a provider is refused, not replaced by another one.

## Setup interview and project profile

Parts of project setup that no command or workflow calls yet.

[interview.mjs](../plugins/khubaib/lib/interview.mjs) holds the interview on the twelve topics of
[interview-topics.json](../plugins/khubaib/lib/interview-topics.json). Each topic is `open`,
`confirmed` or `not-decided`, and is followed up until the person confirms an answer or says it is not
decided yet. The `scope` answer has two parts, `shortTerm` and `longTerm`. The tracker is not a topic:
setup asks for it separately and saves it in `.outerkit/tracker.json`.

[profile.mjs](../plugins/khubaib/lib/profile.mjs) reads and writes `.outerkit/profile.json`:

```json
{
  "version": 1,
  "topics": {
    "backend": {
      "answer": "A REST API on Node",
      "status": "confirmed",
      "sources": [{ "file": "package.json", "line": 3 }],
      "confirmedAt": "2026-01-02T03:04:05Z"
    }
  },
  "channel": "app"
}
```

The file holds all twelve topics; the example shows one. A `not-decided` topic has an empty answer.
A source is `{ "file", "line" }`, `{ "commit" }` or `{ "file", "from", "to" }`, with a path inside the
repository and no quoted text. `channel` says how the last write was confirmed: `app` (an answer in
T3 Code) or `question-tool` (the provider's question tool, which cannot be proven).

The profile is written only with a confirmation that the caller's check accepts. An existing file is
replaced only when the confirmation says `replace`. Invalid data stops with a message that names the
file and the field.

## Scans of an existing project

Three scans for setup read a project. No command or workflow calls them yet. They run no project code,
install nothing and write nothing.

| Module | Reads | Gives |
|---|---|---|
| [scan-facts.mjs](../plugins/khubaib/lib/scan-facts.mjs) | manifests, lock files, framework, linter, CI and hosting files, README headings, titles under `docs/` and `adr/` | facts, each with a file and line. What is detected is in [scan-table.json](../plugins/khubaib/lib/scan-table.json). From Python, Go and Rust manifests only dependency sections and `require` lines count ([scan-manifests.mjs](../plugins/khubaib/lib/scan-manifests.mjs)) |
| [scan-history.mjs](../plugins/khubaib/lib/scan-history.mjs) `readHistory` | the git log, tags and changelog headings | number and dates of commits, share of commits per top folder and tags, each with a commit id, and headings with a file and line; never a commit message, author name or email. A shallow clone has no first commit date, and a folder inside a repository gets no tags |
| `readLogs` in the same file | log files, up to 5 MB | line count, date range and counts of `error`, `warn` and `info`, with a file and line range; no line of a log |
| [scan-check.mjs](../plugins/khubaib/lib/scan-check.mjs) | the files that an agent's statements cite | each statement, with the file and line of its source, and a `problem` if the source is wrong or is a file that the scans do not read. One without a source reads "not found, asking you". The check proves that a cited line exists, not that it supports the statement |

The first two scans and `readLogs` return `skipped` and `unreadable` beside their results, so
"nothing found" never stands for "not read". Skipped: links, other repositories inside the folder,
dependency and build folders, files over the size limit, binary files and files that hold secrets,
which are never opened. In headings, titles and tag names, phone numbers and address-like words are
shown as `[removed]`. The list is in [scan-walk.mjs](../plugins/khubaib/lib/scan-walk.mjs). Without
a commit, `readHistory` stops with "no commits".

## Tests

```bash
bash tests/run.sh && node --test agent-guard/guard.test.mjs plugins/khubaib/skills/react-practices/scripts/*.test.mjs plugins/khubaib/skills/adhd-replies/scripts/*.test.mjs plugins/khubaib/skills/skill-router/scripts/*.test.mjs plugins/khubaib/skills/backend-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/postgres-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/no-workarounds/scripts/*.test.mjs plugins/khubaib/skills/web-security/scripts/*.test.mjs plugins/khubaib/skills/engineering-principles/scripts/*.test.mjs plugins/khubaib/lib/*.test.mjs gate/*.test.mjs workflows/*.test.mjs .github/scripts/*.test.mjs
```

CI runs them on Linux and macOS, plus shellcheck on Linux.

CI also checks every tracked file. Job `secrets` runs gitleaks, with its default rules, over the
tracked files: as a folder, then each file's content. Job `tracked-text` reports home folder paths and
email addresses in them, and on a pull request its job summary shows the byte change of each edited
skill description and baseline rules file.
A file that is not plain text fails the `secrets` job.

To run the Linux job locally in Docker:

```bash
docker run --rm -v "$PWD":/src:ro node:24-bookworm bash -c 'apt-get update -qq && apt-get install -y -qq --no-install-recommends jq rsync shellcheck >/dev/null && cp -r /src /w && cd /w && bash tests/run.sh && node --test agent-guard/guard.test.mjs plugins/khubaib/skills/react-practices/scripts/*.test.mjs plugins/khubaib/skills/adhd-replies/scripts/*.test.mjs plugins/khubaib/skills/skill-router/scripts/*.test.mjs plugins/khubaib/skills/backend-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/postgres-quality-bar/scripts/*.test.mjs plugins/khubaib/skills/no-workarounds/scripts/*.test.mjs plugins/khubaib/skills/web-security/scripts/*.test.mjs plugins/khubaib/skills/engineering-principles/scripts/*.test.mjs plugins/khubaib/lib/*.test.mjs gate/*.test.mjs workflows/*.test.mjs .github/scripts/*.test.mjs && shellcheck setup tests/run.sh agent-guard/run.sh plugins/khubaib/hooks/codex-gate.sh'
```
