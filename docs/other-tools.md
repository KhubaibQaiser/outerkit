# Codex, Grok Build and other tools

Outerkit's skills, commands and guards are a Claude Code plugin. Codex also has the commit checks,
installed a different way ([below](#commit-checks-in-codex)).

| Tool | What works today | What doesn't yet |
|---|---|---|
| **Codex** (app or command line) | The commit checks, not yet tested with a signed-in Codex | Skills, commands, the safety guard and the other guards |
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

## If you use one of these now

- Keep your project's rules in an `AGENTS.md` file. Codex reads it.
- Let CI run your tests and lint on every pull request. CI checks the work whichever agent wrote it.
- Protect your main branch, so nothing merges without those checks.

## At a usage limit

A tool that runs one company's models can't switch you to another company, and outerkit can't change
that. The tool tells you the limit is reached. [T3 Code](t3-code.md#limits-and-failures) is where you
can continue on a different provider.

Want another tool supported? [Open an issue](https://github.com/KhubaibQaiser/outerkit/issues).

Timing probe for KHU-269.

Second push.
