# ADR 0008: A minimal decision log

Status: proposed (2026-12-20). Only Khubaib accepts an ADR.

## Context

Nothing recorded what outerkit's hooks decided, so there was no way to tell whether a hook fired in
a given tool, least of all under T3 Code, where he works. His rulings ask for proof from a live run
and a "last seen firing" column per provider (O9), with a 5 MB log kept 30 days (O10). The host edge
(ADR 0004) gives every hook one input shape and one decision shape, so one small function can log
them all. The build plan's task L1 specifies it
([implementation plan, L1](../plans/2026-12-17-implementation-plan.md#l1-the-minimal-log)), with the
stage 1 deltas in [the stages 1-2 plan](../plans/2026-12-19-stages-1-2-plan.md#task-13-l1-the-minimal-log).

## Decision

Each plugin hook run appends one JSON line to `events.jsonl` in outerkit's state folder
(`$OUTERKIT_STATE_DIR`, else `$XDG_STATE_HOME/outerkit`, else `~/.local/state/outerkit`), through
`plugins/khubaib/lib/log.mjs`: once with its decision, or once with `error` when its fault path ran.

**Fields**, and nothing else: `ts`, `tool`, `event`, `hook`, `decision`, `rule`, `sessionId`,
`promptId`, `agentId`, `model`, `attended` and `attendedSource` (where the decision used them),
`launcher` (from the host edge: `t3-code`, or Claude Code's entrypoint) and `toolVersion` (when a hook
can learn it). `append` drops every other key and every value that is not a string.

- `decision` is one of the host edge's kinds or `error`. A later stage adds the values it first
  writes (O-C12); `append` drops a line with any other value.
- `rule` is an id from the fixed set each hook script exports. `append` drops one holding a `/` or a
  space, because the guards' descriptions hold `file:line`.
- `launcher` is dropped unless it is lower-case letters, digits and hyphens.
- A value longer than 200 characters is dropped, so a line stays one short write.
- A bad `--tool` is logged under the tool it named, with no launcher or version. A guard run from
  the command line (`--files`, `--all`) is not a hook and is not logged.
- `toolVersion` for Claude Code comes from `AI_AGENT`, which Claude Code sets but does not document;
  no official source names it (seen live on 2.1.345, task 1.2). The plan's L1 logs it when a hook
  can learn it. It is never used to decide anything, and it may vanish in any release.
- `outerkitVersion` is left out until the plugin has a version.

**Never logged**: prompt text, command text, file contents, a reply's text, a guard's description, or
any path from a secrets file. A test runs each hook on inputs with known strings and checks that none
reaches the file.

**Failure changes nothing**: `append` never throws and never prints. On an edit check or a commit gate
stderr is the text the model reads, so a line there would change the hook's answer; a test checks
that every hook writes byte for byte the same with the log folder read-only, the exit-2 path
included. The failure stays visible another way: `setup doctor` tries one write and reports a folder
it can't write.

**Retention** (O10): before a write, a file over 5 MB is renamed to `events.1.jsonl`, replacing the
older one. Nothing else deletes lines.

**Reading it**: `lastSeen(env, { tool, launcher, since })` gives the newest `ts` per hook. `setup
doctor` prints, per plugin hook, when it last fired (a date or `never`, with the tool version or
"version not recorded"), and for the hook's tool the latest date under T3 Code in the last 30 days.
These are "last seen" only: they never make a provider `verified`, which needs a live result.

**The safety guard is not logged yet.** `agent-guard` is installed apart from the plugin: `setup
managed-install` copies only `run.sh` and `guard.mjs` into a root-owned folder, so it can't import
`lib/log.mjs`. Logging it needs its own copy of `append`, in a follow-up PR.

## Consequences

- The log is evidence for debugging, not an audit record. Anyone running as him can edit or delete
  it, and a failed write is silent in the hook by design.
- **Accepted limit**: up to three edit checks run at the same moment, so two can rotate the file at
  once and the older file can come out nearly empty. No lock is added for that.
- Writes are single `appendFile` calls of one short line, so lines from hooks running at once don't
  interleave in practice; a line that doesn't parse makes `lastSeen` and `setup doctor` report it
  rather than skip it.
- A hook run costs one extra small file append.
