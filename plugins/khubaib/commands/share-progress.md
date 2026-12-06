---
description: Report progress for this session and every agent it started (changes no file)
argument-hint: "[optional focus, for example one agent or one PR]"
allowed-tools: Read Bash(git status --short) Bash(git log --oneline -20) Bash(gh pr view *) Bash(gh pr checks *)
disallowed-tools: Edit NotebookEdit Agent SendMessage Workflow
---
Report where this session stands, in the `khubaib:adhd-replies` style: a one-line lead, then the report below. Change no file: do not edit or write any file, do not start agents, and do not send messages to other agents or sessions.

The only checks you may run are `git status --short`, `git log --oneline -20`, `gh pr view`, `gh pr checks` (never with `--web` or `--watch`), and reading result files. Do not run tests or builds.

Cover the main agent and every subagent or builder you know of from this conversation. If you started none, report the main session only and say so in the first line. Mark any agent whose state you cannot read as unknown, and never label such a row "checked now".

Focus (empty means everything): $ARGUMENTS

Shape of the report, in this order:

1. "Needs you" first, only if something does: one line per item, the decision or action, recommendation first. Skip the heading when nothing needs you.
2. One line on overall state.
3. A table with one row per agent, the main agent included: who, goal, state, last result, needs from you, and how the state was known. Use status marks (done, running, blocked, failed, unknown) and, where the work has countable steps, a small bar such as `[####----] 4/8`.
4. Where the agents' work is a flow with order or milestones, one short diagram. Skip it when it adds nothing.

Evidence rule: in the last column, say either "checked now" with the check you ran, "agent's own report", or "unknown". Never present an agent's claim as verified.

Keep failed tests, skipped steps, risks and security findings in the table. A report over 6 prose lines ends with the "At a glance" block from the `khubaib:adhd-replies` skill: up to 3 short lines and a visual where one fits. Put the label last, with the 1 to 3 lines under it. A table or diagram above the label doesn't count as the block, so repeat the visual under the label if it is the one that fits.
