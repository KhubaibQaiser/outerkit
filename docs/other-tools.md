# Codex, Grok Build and other tools

Outerkit's skills, commands and guards are a Claude Code plugin. Codex also has the commit checks
and the safety guard for shell commands, installed a different way ([below](#commit-checks-in-codex)).

| Tool | What works today | What doesn't yet |
|---|---|---|
| **Codex** (app or command line) | The commit checks and the safety guard for shell commands, not yet tested with a signed-in Codex | Skills, commands, the safety guard for file edits and the other guards |
| **Codex in T3 Code** | You can name it for a role in the [workflow](t3-code.md#models-per-role), but we have not tested a run | Guards on its work |
| **Grok Build in T3 Code** | Works as a role in the workflow. A review through it was tested | Guards on its work. Planned after Codex |
| **Grok Build** by itself | Nothing from outerkit | Skills, commands, guards |
| **Gemini, OpenCode, other agents** | Nothing from outerkit | Everything. No date |

## Commit checks in Codex

The six checks that stop a bad commit in Claude Code also work in Codex. They are not yet tested with
a signed-in Codex.

**Read this first:** the only way to install them today is the author's
[machine setup](owner-setup.md). `./setup install` replaces your `~/.claude/CLAUDE.md` and
`settings.json` (with a backup) and links the safety guard into `~/.agent-guard`.

- It runs from a clone of this repository, and the clone must stay where it is: Codex runs the checks
  from there. If you move it, run `./setup install` again from the new folder. Until then commits in
  Codex are refused.
- `./setup install` adds the checks to your Codex hooks file (`~/.codex/hooks.json`, or in
  `$CODEX_HOME`). Your own hooks there stay where they are.
- Then approve them once: run `codex`, type `/hooks` and approve the outerkit entries. Codex skips
  a hook you haven't approved, without saying so.
- `./setup doctor` checks the entries. It can't see whether you approved them; `/hooks` shows that.
- `./setup uninstall` removes the checks and restores your `CLAUDE.md` and `settings.json`. Where a
  hook of yours comes after outerkit's, a placeholder that does nothing keeps its position. Codex then
  says that hooks need review, and `/hooks` lists the placeholders as "Unnamed hook". This is
  harmless: you can approve them or leave them.

## Safety guard in Codex

The same [safety guard](../agent-guard/README.md) that checks Claude Code and Cursor checks every
shell command Codex runs, with the same rules. It is not yet tested with a signed-in Codex.

- `./setup install` adds it with the commit checks. Approve its entry in `/hooks` too.
- A Codex hook can't ask you to confirm: the Codex docs say that answer is not supported and the
  command goes ahead. So where Claude Code asks, Codex refuses. To run such a command, type it in
  your own terminal.
- If the guard crashes, takes more than 10 seconds or can't read its input, the command is refused.
  That includes a clone you moved: every command is refused until you run `./setup install` again
  from your own terminal.
- File edits (`apply_patch`) are not checked yet: the guard can read them, but the installer does not
  register it for them.
- It is a seatbelt, not a sandbox. Codex's docs say its hooks don't cover every way of running a
  command, so keep Codex's sandbox and approvals on.

## If you use one of these now

- Keep your project's rules in an `AGENTS.md` file. Codex reads it.
- Let CI run your tests and lint on every pull request. CI checks the work whichever agent wrote it.
- Protect your main branch, so nothing merges without those checks.

## At a usage limit

A tool that runs one company's models can't switch you to another company, and outerkit can't change
that. The tool tells you the limit is reached. [T3 Code](t3-code.md#limits-and-failures) is where you
can continue on a different provider.

Want another tool supported? [Open an issue](https://github.com/KhubaibQaiser/outerkit/issues).
