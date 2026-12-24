---
description: Show or set the delivery mode of this session (critical, standard, poc, yolo) and per-knob overrides
argument-hint: "[critical|standard|poc|yolo] [--decisions ask-each|batch] [--plan design-doc|plan|short] [--mockup first|build-then-show] [--pr-size task|slice] [--tests test-first-edges|test-first|breakable-logic|none] [--reviews N] [--review-at each-pr|end] [--ui-evidence all|main|none|main-then-end-pass] [--docs per-pr-adr|per-pr|end] [--brief full|two-sizes|short] [--findings ask-each|slice-end|end] [--local-checks full|touched] [--effort low|medium|high] [--deadline 48h] [--plan-file PATH]"
---
Show or set the delivery mode of this session. The mode is kept in outerkit's state folder, not in the project.

Arguments (may be empty): $ARGUMENTS

Check the session id first: the value after `--session` in the command below must be a real id. If it is empty or still starts with `$`, say that the session id is missing and run nothing.

Check the arguments before you compose any shell command. Every word must match `^(--)?[A-Za-z0-9][A-Za-z0-9=:.+_/~-]*$`, and the only words that start with `--` are the flags in the `argument-hint` above. The value of `--plan-file` alone may also start with `~/` or `/`: it must match `^(~/|/)?[A-Za-z0-9][A-Za-z0-9=:.+_/~-]*$`. `--session`, `--cwd` and `--json` are never taken from the arguments. If a word fails these rules, show the usage from the `argument-hint` and run nothing. Write each argument inside single quotes in the command.

**No arguments.** Run this:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/mode.mjs" --session "${CLAUDE_SESSION_ID}"
```

**A mode, with or without flags.** Set it at once, with no question, and run this:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/mode.mjs" --session "${CLAUDE_SESSION_ID}" '<mode>' ['--reviews' '<n>' ...]
```

**Flags without a mode.** Show the usage from the `argument-hint` and run nothing: a knob flag needs a mode.

Print the output as it is, in a code block. On a non-zero exit, show the message and stop. The message says what was saved. Do not retry with a changed value. Never edit the saved mode by hand or by any other command.
