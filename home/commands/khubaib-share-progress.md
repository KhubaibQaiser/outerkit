---
description: Report progress for this session and every agent it started (read-only, short)
argument-hint: "[optional focus, for example one agent or one PR]"
allowed-tools: Read Bash(git status *) Bash(git log *) Bash(gh pr view *) Bash(gh pr checks *)
---
Report where this session stands, in a short style: the cap is about 8 prose lines, and a table, code block or heading doesn't count toward it. Read-only: start no agent, send no message that changes work, edit nothing.

The only checks you may run are `git status`, `git log`, `gh pr view`, `gh pr checks`, and reading result files. Do not run tests or builds.

Cover the main agent and every subagent or builder you know of from this conversation. List only agents you know of from this conversation. If you started none, report the main session only and say so in the first line. Mark any agent whose state you cannot read as unknown, and never label such a row "checked now".

Focus (empty means everything): $ARGUMENTS

Shape of the report, in this order:

1. "Needs you" first, only if something does: one line per item, the decision or action, recommendation first. Skip the heading when nothing needs him.
2. One line on overall state.
3. A table with one row per agent, the main agent included: who, goal, state, last result, needs from him, and how the state was known. Use status marks (done, running, blocked, failed, unknown) and, where the work has countable steps, a small bar such as `[####----] 4/8`.
4. Where the agents' work is a flow with order or milestones, one short diagram. Skip it when it adds nothing.

Evidence rule: in the last column, say either "checked now" with the check you ran, "agent's own report", or "unknown". Never present an agent's claim as verified.

Keep failed tests, skipped steps, risks and security findings in the table. If the report needs more than the cap allows, put the full detail in a file in the project's `.agent-notes/` (or the scratchpad) and link its absolute path.
