---
description: Report progress for this session and every agent it started (read-only, short)
argument-hint: "[optional focus, for example one agent or one PR]"
---
Report where this session stands, in the style of the `khubaib-adhd-replies` skill. Read-only: start no agent, send no message that changes work, edit nothing, and run only commands that read.

Cover the main agent and every subagent or builder it started. If none were started, report the main session only and say so in the first line.

Focus (empty means everything): $ARGUMENTS

Shape of the report, in this order:

1. "Needs you" first, only if something does: one line per item, the decision or action, recommendation first. Skip the heading when nothing needs him.
2. One line on overall state.
3. A table with one row per agent, the main agent included: who, goal, state, last result, needs from him, and how the state was known. Use status marks (done, running, blocked, failed) and, where the work has countable steps, a small bar such as `[####----] 4/8`.
4. Where the agents' work is a flow with order or milestones, one short diagram. Skip it when it adds nothing.

Evidence rule: in the last column, say either "checked now" with the check (for example `git status`, a PR's CI state, reading a result file, a test run's output you can see) or "agent's own report". Never present an agent's claim as verified. Where a check is cheap and read-only, run it. Where it isn't, say so.

Keep failed tests, skipped steps, risks and security findings in the table. If the report needs more than the cap allows, put the full detail in a file in the project's `.agent-notes/` (or the scratchpad) and link its absolute path.
