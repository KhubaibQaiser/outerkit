# agent-guard

Global guard for Cursor, Claude Code and Codex tool calls. `guard.mjs` started as a copy of
`scripts/agent-hooks/guard.mjs` from KhubaibQaiser/fitness-app (branch feature/agent-hooks, commit 3ecc645).
`run.sh` finds Node and starts it. Wired from `~/.cursor/hooks.json` and `~/.claude/settings.json`.
In Claude Code it checks the shell (`Bash`) and every file tool: `Read`, `Grep`, `Glob`, `Edit`,
`Write`, `MultiEdit` and `NotebookEdit`.
In Codex it runs through `plugins/khubaib/hooks/codex-gate.sh` and answers `--tool codex`: a rule
that asks refuses, a guard that fails refuses, and the guard's own settings include
`.codex/hooks.json` and `.codex/config.toml`. See [other tools](../docs/other-tools.md).

Policy: denies touching secrets files (the one exemption is writing a name such as `.env` into
`.gitignore`), force-push, any push to main or master, `curl | sh`, `chmod 777` and adding
dependencies; asks before destructive commands and before a shell command changes the guard or
the settings that run it. That covers `agent-guard/`, `home/settings.json`, every
`.claude/settings.json` and `.claude/settings.local.json` (a project's copy can set
`disableAllHooks`, which turns every hook off), `.cursor/hooks.json`, and the `.claude` and
`.cursor` folders themselves. `permissions.ask` rules in `home/settings.json` do the same for the
file tools. Cursor runs no hook before its own file edits, so in Cursor only shell writes are
checked. A deny anywhere in a command wins over an ask (Khubaib's call, 2026-11-28).

Early warnings for the workflow's own controls (task 2.7 of
`docs/plans/2026-12-19-stages-1-2-plan.md`):

- Denies agent writes it can see to T3 Code's workflows folder (`.t3/workflows/`), to a work's
  `docs/plans/<work>/mode` file and to the workflow marker `outerkit-work.json`. Reading them, or copying
  them elsewhere, is free. The workflow's own steps write these files without a tool call, so the guard does not
  stand in their way.
- Denies agent writes it can see to outerkit's layer control files (task 6.8 of
  `docs/plans/2026-12-19-milestones-6-7-8-9-plan.md`): every `.outerkit/` folder of a project, the
  personal folder (`~/.config/outerkit/personal/`), the saved switch answers (`layers/` in outerkit's
  state folder), the copy id `outerkit-copy-id` in the git folder, and a work's
  `docs/plans/<work>/record.json`. Reading them, or copying them out of a repository, is free. To
  change one, the user does it. A patch or a `node` or `python3` script written in the command is
  checked too.
  A managed install needs `sudo ./setup managed-install` again to get a changed guard.
- Denies `t3 workflow signal`, `withdraw`, `cancel` and `store`, and `gh pr review --approve`:
  these are for the user. So is an approval sent through `gh api`. `t3 workflow show`, `list`, `questions`, `start` and `resume` are free.
- Asks before `gh repo edit --visibility`, `gh repo delete`, `gh workflow disable`,
  `gh pr merge --admin`, and a `gh api` call that changes branch protection, rulesets, visibility
  or Actions settings, or deletes a repository. Reading the same settings is free.

These rules read a command the way a shell splits it: quoted text, comments and heredocs are
text, not commands, except where a shell runs them (`bash -c`, `eval`, a heredoc fed to a shell).
The older rules above still match the whole command text.

These are early warnings, not checks. A terminal of the user's own runs no hook.

When the guard itself fails (input that isn't hook JSON, a bug, no Node found), the call gets the
answer `ON_GUARD_ERROR` sets at the top of `guard.mjs`: `ask`, Khubaib's call on 2026-11-28, because
it is neither silent nor a lockout. `deny` or `allow` is a one-line change. The reason goes to stderr.
The dependency rule was off from 2026-11-17 to 2026-11-19 for the Caseflow deadline and is on
again. Use AGENT_GUARD_ALLOW_INSTALL=1 for a session that needs installs.
Allow dependency adds for one session: start Cursor or Claude Code with AGENT_GUARD_ALLOW_INSTALL=1.
Tests: `node --test ~/.agent-guard/guard.test.mjs`
Undo: ~/ai-config-backup-2026-10-24/restore.sh
