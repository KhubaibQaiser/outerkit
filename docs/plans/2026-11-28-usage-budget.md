# Usage budget: estimate before a task, warn, confirm, enforce

> **Status: plan only, not implemented.** Written 2026-11-28 and parked for a later session to pick up. Khubaib made every design decision below (the "Decisions" table). The implementer follows this plan, and a change to it is a new decision for Khubaib.

**Goal:** Before an agent starts a task, it estimates how much of each usage limit the task will use, compares that with what's left before each limit resets, and warns and waits for Khubaib when the task might push a limit past 80% or hit the limit before it finishes. A guard in `agent-guard` makes sure that check happened before any subagent, workflow or new session starts.

**Why:** On 2026-11-28 a Caseflow session reached 87% of the 5-hour limit midway through a feature. The existing rule (`home/CLAUDE.md` "Usage limits: ask at 80%, park on his word", PR #6) only reacts once a limit reaches 80%. Nothing estimated the work up front, so nobody knew beforehand that the feature couldn't finish inside the window.

## Decisions (Khubaib, 2026-11-28)

| # | Question | Ruling |
|---|---|---|
| 1 | How hard to enforce | **Hard gate.** The guard blocks starting a subagent, a workflow or a new session unless this session has a usage note from the last 60 minutes. Writing that note always asks Khubaib, so approving the write is his confirmation. |
| 2 | When to warn | When the **top of the estimate would take any limit past 80%** before that limit resets. Separately, **any task estimated above 10% of the 5-hour window needs his confirmation**, even when it fits. |
| 3 | How to estimate | From **this session's own usage per finished step**, once there is some. Until then, from a **starter table by task type** in the skill. |
| 4 | Order | Picked up **after** Caseflow's drag-and-drop part 1 ships. |

## What a guard can and can't see

- **Unverified (check first):** hooks receive the tool name, its input, `session_id` and `cwd`, as far as known, but no usage figures. Usage is readable only by the agent itself (the desktop app's usage tool, or `/usage` in a terminal). The implementer confirms this against the Claude Code hooks and status line docs before building.
- If a hook or the status line can read usage figures after all, record that, and bring Khubaib an option to also check the numbers mechanically. That would be a new decision.
- So the guard enforces that the **check happened and was confirmed**. It doesn't redo the arithmetic. A long task that never starts an agent is covered only by the skill and `home/CLAUDE.md`.

## Design

### Skill: `home/skills/usage-budget/SKILL.md`

Triggers: before any task that will take more than a handful of tool calls, before starting agents, workflows or sessions, on resuming a session, at each milestone of a long task, and whenever the harness shows a usage warning.

1. **Read every limit:** the 5-hour window, weekly, per-model weekly and any spend limit. For each, record the percent used, the time to reset and the share of the window gone. If usage can't be read, say so once and ask Khubaib for the figure.
2. **Pace:** for each limit, compare the share used with the share of the window gone, and say whether the current pace would hit it before it resets.
3. **Estimate the task:**
   - Split the task into steps.
   - Estimate each step's cost as a percent of the 5-hour window, and convert it to weekly points with the session's measured ratio. On 2026-11-28 that was about 8% of the 5-hour window per weekly point.
   - Once the session has finished steps, use its own measured cost per step. Before then, use the starter table: a quick read or answer, a docs edit, a small code change with tests, a feature task with unit and e2e tests, a CI debug round, a fresh review plus its fixes, screenshots with image reads, a multi-agent workflow. Each row gets a low–high range. The implementer fills the table in from recent transcripts and states where each number came from.
   - Always give a range, never a single number, and say it's an estimate.
4. **Classify** against each limit, using the top of the range:
   - **Fits:** it stays under 80% everywhere.
   - **Tight:** it would end above 80%.
   - **Won't fit:** it could reach 100% before the reset.
5. **Warn and confirm.** Ask Khubaib when the task is tight or won't fit (Decision 2), or when it's estimated above 10% of the 5-hour window.
   - One question naming each limit, its use now, the reset time, the estimate and the classification.
   - Options, recommended first:
     - park until the reset,
     - split the task: name the part that fits and what waits,
     - go ahead, with a stop point.
   - Start nothing until he answers.
6. **Record:** write `.agent-notes/usage-<session_id>.md` with the header from the file-based-context rules. The note holds the limits read, the estimate, the classification and his answer, then ends `-- end of note --`. That write is the guard's ask (below).
7. **Re-check at milestones:**
   - Compare actual usage with the estimate.
   - If actual usage runs 25% or more past the estimate, say so and re-estimate the rest.
   - The existing 80% ask and park rules still apply.

### Guard: `agent-guard/guard.mjs`

- Wire the guard to the tools that start agents. In `home/settings.json` PreToolUse, add the matcher `Agent|Task|Workflow|mcp__ccd_session__start_session`, plus the Cursor equivalents if Cursor has any.
- For those tools, look for `.agent-notes/usage-<session_id>.md` at the git root of `cwd`, from `session_id` in the hook input. If there's no such file, or it's older than 60 minutes, **deny** with "Run the usage-budget skill and get Khubaib's confirmation before starting agents."
- Writes to `.agent-notes/usage-*.md` **ask** the user, by both routes:
  - `permissions.ask` rules `Write(//**/.agent-notes/usage-*.md)` and `Edit(//**/.agent-notes/usage-*.md)`,
  - and a shell-write check through the existing `writes()` / `guardFile`-style matcher.
  That makes his approval the confirmation, and the agent can't silently produce the note.
- A missing `session_id` asks, per `ON_GUARD_ERROR`. It never allows.
- Read-only sessions (findings-only modes) get no exemption: an agent start in them needs the check too.

### Rule pointer: `home/CLAUDE.md`

The "Usage limits" section gains one line: before a task, run the `usage-budget` skill. The 80% ask and park rules stay as written. No duplicated procedure.

## Files

- Create: `home/skills/usage-budget/SKILL.md`
- Modify: `agent-guard/guard.mjs`, `agent-guard/guard.test.mjs`, `home/settings.json`, `home/CLAUDE.md`, `agent-guard/README.md`, `README.md`, `docs/SPEC.md`
- Test: `agent-guard/guard.test.mjs` (`node --test`, runs in CI on Ubuntu and macOS)

## Tasks

1. **Verify what hooks can see.** Use the Claude Code docs for hooks and the status line, and record the answer in this plan. Done when this plan's "What a guard can and can't see" section says verified or corrected.
2. **Guard, test first.** Write these failing tests in `guard.test.mjs`, then implement:
   - Agent start with no note → deny.
   - Note older than 60 minutes → deny.
   - Fresh note for this `session_id` → allow.
   - Note for another session → deny.
   - Missing `session_id` → ask.
   - `Write` to `.agent-notes/usage-x.md` → ask.
   - Shell `echo … > .agent-notes/usage-x.md` → ask.
   - `Bash` and file tools unrelated to agents → unchanged (existing tests stay green).
3. **Settings:** the matcher and `permissions.ask` rules in `home/settings.json`, with a test that the rules are present, like the settings-file rules test from PR #13.
4. **Skill:** write `SKILL.md` per the design, with the starter table and its sources.
5. **Docs:** `home/CLAUDE.md` pointer, `agent-guard/README.md` (what's gated and why), `README.md`, `docs/SPEC.md`.
6. **Live check:** in a headless `claude -p` run, starting an agent without the note is denied, and with an approved note it's allowed. Record the commands and output in the PR.
7. **Ship:** full CI, a fresh reviewer (Sonnet) on the diff and this plan, fixes, then Khubaib merges or approves the merge.

## Review focus

1. **An agent writes the note itself** to get past the gate. Every write route must ask: file tools, shell redirects, `cp`, `tee`, `sed -i`.
2. **Clock and stale notes:** a note from yesterday, a future mtime, or a note copied from another session must not open the gate.
3. **The gate never traps Khubaib:** when the note can't be written, the deny message says exactly what to do.
4. **Worktrees:** the note sits at the worktree's root, and `.agent-notes/` is in the shared `info/exclude`. Check with `git check-ignore`.
5. **Cost of the check itself:** reading usage and writing the note must stay small. The skill must not add a long preamble to every turn.

## Not in this plan

- Computing usage inside a hook (blocked on Task 1).
- Gating long tasks that never start an agent: no tool call marks one.
- Any change to the 80% ask and park thresholds.
