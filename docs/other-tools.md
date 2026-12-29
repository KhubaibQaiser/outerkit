# Codex, Grok Build and other tools

Outerkit's skills, commands and guards are a Claude Code plugin. Other tools don't load it yet.

| Tool | What works today | What doesn't yet |
|---|---|---|
| **Codex** (app or command line) | Nothing from outerkit | Skills, commands, guards. **Next to be built** |
| **Codex in T3 Code** | You can name it for a role in the [workflow](t3-code.md#models-per-role), but we have not tested a run | Guards on its work |
| **Grok Build in T3 Code** | Works as a role in the workflow. A review through it was tested | Guards on its work. Planned after Codex |
| **Grok Build** by itself | Nothing from outerkit | Skills, commands, guards |
| **Gemini, OpenCode, other agents** | Nothing from outerkit | Everything. No date |

## If you use one of these now

- Keep your project's rules in an `AGENTS.md` file. Codex reads it.
- Let CI run your tests and lint on every pull request. CI checks the work whichever agent wrote it.
- Protect your main branch, so nothing merges without those checks.

## At a usage limit

A tool that runs one company's models can't switch you to another company, and outerkit can't change
that. The tool tells you the limit is reached. [T3 Code](t3-code.md#limits-and-failures) is where you
can continue on a different provider.

Want another tool supported? [Open an issue](https://github.com/KhubaibQaiser/outerkit/issues).
