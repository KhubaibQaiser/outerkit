---
description: Show or set this project's QA level (ship, standard, strict) and per-knob overrides
argument-hint: "[ship|standard|strict] [--reviews N] [--code-reviewer sonnet|opus] [--ui-reviewer sonnet|opus] [--screenshots none|screens|ui|full] [--local-checks narrow|full] [--non-blockers file|ask] [--pr-grouping shared|single]"
allowed-tools: Read Bash(node *qa-level.mjs*)
---
Show or set the QA level of the project in the current folder. The level lives in `.claude/qa-level.json`, a tracked file; the `khubaib:pr-pipeline` skill reads it. No file means `ship`.

Arguments (may be empty): $ARGUMENTS

Check the arguments before you compose any shell command. Every word must match `^(--)?[a-z0-9][a-z0-9=-]*$`, and the words that start with `--` may only be the seven knob flags in the `argument-hint` above. `--write`, `--dir` and `--json` are never accepted from the arguments: only you add `--write`, and only in step 3. If a word fails either rule, print the usage in the `argument-hint`, run nothing and write nothing. Write each argument inside single quotes in the command.

**No arguments.** Run this and print its output as it is, with the level and the source (the file, or the default) in the first line:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/pr-pipeline/scripts/qa-level.mjs"
```

**A level, with or without knob flags.** This changes a tracked file, so show the change and ask before writing:

1. Preview. Run the script with the arguments and without `--write`:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/skills/pr-pipeline/scripts/qa-level.mjs" '<level>' ['--reviews' '<n>' ...]
   ```

   It prints the file it would write, what it replaces, and the new content. On a non-zero exit, show its message as it is and stop: nothing was written. Do not retry with a changed value. An existing file that does not parse is reported by the no-argument form; a `set` shows it as "replaces" and may overwrite it.
2. Ask through `AskUserQuestion`, one question that names the file and the level, with "Write it (Recommended)" first and "Leave it" second.
3. Only on a clear yes, run the same command again with `'--write'` added. Then say the file is tracked and needs a commit, and that it takes effect for new PRs once committed. Without a clear yes, change nothing.

Never edit `.claude/qa-level.json` by hand or by any other command. Never commit or push it from here.
