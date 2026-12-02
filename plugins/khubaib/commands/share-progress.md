---
description: Report progress for this session and every agent it started (changes no existing file, short)
argument-hint: "[optional focus, for example one agent or one PR]"
allowed-tools: Read Bash(git status --short) Bash(git log --oneline -20) Bash(gh pr view *) Bash(gh pr checks *)
disallowed-tools: Edit NotebookEdit Agent SendMessage Workflow
---
Report where this session stands, in a short style: the cap is about 12 prose lines (`KHUBAIB_REPLY_CAP`, 8 if unset), and short table rows, code blocks and short headings don't count toward it. Change no existing file: do not edit any file, do not start agents, and do not send messages to other agents or sessions. The one exception is the detail file described at the end.

The only checks you may run are `git status --short`, `git log --oneline -20`, `gh pr view`, `gh pr checks` (never with `--web` or `--watch`), and reading result files. Do not run tests or builds.

Cover the main agent and every subagent or builder you know of from this conversation. If you started none, report the main session only and say so in the first line. Mark any agent whose state you cannot read as unknown, and never label such a row "checked now".

Focus (empty means everything): $ARGUMENTS

Shape of the report, in this order:

1. "Needs you" first, only if something does: one line per item, the decision or action, recommendation first. Skip the heading when nothing needs you.
2. One line on overall state.
3. A table with one row per agent, the main agent included: who, goal, state, last result, needs from you, and how the state was known. Use status marks (done, running, blocked, failed, unknown) and, where the work has countable steps, a small bar such as `[####----] 4/8`.
4. Where the agents' work is a flow with order or milestones, one short diagram. Skip it when it adds nothing.

Evidence rule: in the last column, say either "checked now" with the check you ran, "agent's own report", or "unknown". Never present an agent's claim as verified.

Keep failed tests, skipped steps, risks and security findings in the table. If the report needs more than the cap allows, write the full detail to exactly one new file with the Write tool, and link its absolute path in the reply. Put it in `.agent-notes/` under the current working directory, and create that folder if it is missing. Use a dated name (for example `progress-<YYYY-MM-DD-HHMM>.md`) and never overwrite an existing file. The file must hold no secrets. Write it only when the report is over the cap; otherwise write nothing.
