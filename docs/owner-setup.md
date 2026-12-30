# The author's own machines

How the author sets up a new machine: personal settings, the working agreement and the safety guard.
**You don't need this page to use outerkit.** It replaces your own `~/.claude/CLAUDE.md` and
`settings.json` (with a backup). To use outerkit, follow the [README](../README.md).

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

6. Add the workflow plugin (skills, commands and hooks), see [Skills and commands](reference.md#skills-and-commands):
   ```bash
   claude plugin marketplace add KhubaibQaiser/outerkit && claude plugin install khubaib@outerkit
   ```

`install` backs up anything it replaces into `~/.claude-setup-backup/<time>/`, links `CLAUDE.md` and
`settings.json` into `~/.claude` and the guard into `~/.agent-guard`, then runs `doctor`. If `git`, `gh`, `jq`, `rg`,
`gitleaks`, `claude`, `pnpm` or `node` is missing, the links are still made and `install` exits
non-zero with the list of what to install.

Where Codex is installed, `install` also adds the [commit checks to Codex](other-tools.md#commit-checks-in-codex)
and `uninstall` removes them.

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
writers (see [agent-guard/README.md](../agent-guard/README.md)). The guard is a seatbelt, not a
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

## Switching over from the linked skills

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
