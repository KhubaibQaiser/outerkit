# ADR 0004: One shared hook core: state folder, host edge, decision log

Status: proposed (2026-12-20). Only Khubaib accepts an ADR.

## Context

Outerkit's hooks were written for Claude Code alone. Each script read Claude Code's field names
(`tool_input`, `last_assistant_message`, ...) and its entrypoint variable itself, kept no shared
state, and left no record of what it decided. His core direction (D1, 2026-12-17) is "Small design
but with a path for new providers integration easily e.g. gemini etc. in future", and he works
through T3 Code, which runs Claude Code, Codex, OpenCode and Grok Build under the hood (O1).

The independent assessment proposed a shared core with `parse`, `format` and `appendLog`
([assessment](../architecture/outerkit-independent-assessment.md)). The refined architecture kept
its size and changed three things: `reply` reports what it weakened, a small `caps` table sits
beside it as data, and `attended` joins it
([refined architecture, 4.2](../architecture/outerkit-refined-architecture.md#42-host-edge-and-capability-reporting)).
A fresh review then found that contract could not write what the scripts write today, and the
build plan's task H1 fixed the final kinds from a table of every output
([implementation plan, H1](../plans/2026-12-17-implementation-plan.md#h1-the-host-edge-for-claude-code)).

## Decision

Three foundations, built in roadmap stage 1
([stages 1-2 plan](../plans/2026-12-19-stages-1-2-plan.md#stage-1-foundations)):

1. **One state folder** (`plugins/khubaib/lib/state.mjs`, task 1.1). `$OUTERKIT_STATE_DIR`, else
   `$XDG_STATE_HOME/outerkit`, else `~/.local/state/outerkit`: tool-neutral, so every tool's hooks
   find the same files. A marker file `.outerkit-state` lets `setup uninstall` remove only a folder
   outerkit made. JSON files carry a version `v` and are written atomically.
2. **The host edge** (`plugins/khubaib/lib/host.mjs`, task 1.2). The only file that knows a tool's
   hook field names, output shapes and variables. Hook scripts call `read` and `reply` and keep
   their own rules. A grep test fails if any other script names them.
3. **The decision log** (`plugins/khubaib/lib/log.mjs`, task 1.3, its own ADR 0008). Each hook
   decision writes one line with ids and rule names, never prompt text or paths.

### The host edge contract

```
read(tool, stdinText)        -> { tool, event, sessionId, cwd, promptId?, agentId?, model?,
                                  toolName?, toolInput?, toolResponse?, prompt?, lastMessage?,
                                  stopActive?, transcriptPath?, raw }
reply(tool, event, decision) -> { stdout, stderr, exitCode, weakened? }
        decision: { kind, text?, notice?, rule?, how?, newline? }
caps[tool]                   -> { ask, rejectEdit, promptContext, sendBack, sendBackCap, source }
attended(tool, env, event)   -> { state: 'attended' | 'unattended' | 'unknown',
                                  source: 'outerkit_signal' | 'sdk_prefix_fallback' | 'unknown' }
toolFromArgs(argv)           -> { tool, rest }
launcher(tool, env)          -> string | undefined
fields[tool]                 -> the tool's field name for each neutral name
```

- `read` throws for an unknown tool, for input that is not JSON, and for input carrying another
  tool's field names. A missing field is `undefined`, never a default. JSON that is not an object
  comes back as `raw` alone, so each script reports it in its own words.
- `reply` kinds: `allow`, `context`, `deny`, `ask`, `feedback`, `sendback`, `stand`, `fault`. A
  fault says how it fails (`warn`: one line, exit 1, the action goes ahead; `block`: a commit gate
  fails closed, exit 2; `notice`: a reply hook warns and the reply stands). `reply` writes exactly
  what the scripts wrote before the edge, byte for byte, and refuses a kind its event can't carry.
  `weakened` is set when a tool can't do a kind and a weaker one is written; never for `claude`.
- `caps` is data, and every value names its source (a vendor page, or a live result).
- Each hook command names its tool with `--tool <name>` right after the script path. With no
  `--tool` a script reads as `claude`, because the plugin's `hooks.json` is Claude Code's own file.
- `launcher` returns `t3-code` when T3 Code's variables are present, for every tool, reading their
  presence and never their values; otherwise, for `claude`, the entrypoint. The log records it.

### Attended detection (O3, O3a)

1. `OUTERKIT_UNATTENDED=1`, outerkit's own signal, named only in `host.mjs`: unattended in every
   tool, source `outerkit_signal`. Only outerkit's launchers set it, and only to "unattended"; no
   "attended" value exists, because a headless child would inherit it and be wrong.
2. In the `claude` entry only: an entrypoint starting with `sdk` reads as unattended, source
   `sdk_prefix_fallback`.
3. Otherwise `unknown`. It is never reported as attended, and hooks act as attended (O3a).

Undocumented variables a hook process receives (`CLAUDE_CODE_SESSION_ATTENDED`,
`CLAUDE_CODE_CHILD_SESSION`, `AI_AGENT`, recorded in task 1.2) are not used: O3 says detection must
not rest on undocumented variables.

### The path for new providers (D1, read as "Tables and a recipe", confirmed 2026-12-17)

Three one-entry tables and nothing more: the tool entries in `lib/host.mjs`, the model tiers (a
later stage's roles file), and the state folder function in `lib/state.mjs`, which needs no entry
because it is tool-neutral. Adding a tool or provider:

1. Record one hook input per event from the real tool, in a throwaway folder; scrub ids, paths and
   text; commit them under `lib/fixtures/<tool>/`.
2. Add the tool's entry to `fields` in `host.mjs`, and its output shapes to `reply`.
3. Add its `caps` row, each value with its source; `reply` sets `weakened` where a kind is missing.
4. Add its branch to `attended` only if the tool has a documented hint; otherwise it uses outerkit's
   signal alone. Add it to `launcher` the same way.
5. Wire its hook file with `--tool <name>`, prove each hook fires with a dated live result, and add
   its row to the support table once that table exists.

## Non-goals

- No MCP server and no OpenTelemetry export for now (D12).
- No T3 Code adapter: T3 Code starts the providers, and their own hooks run (D2).
- No capability schema, negotiation or per-feature versions: three or four tools don't need one.
- No daemon, no registry, no plugin loader. The edge owns no rule, no state and no install step.

## Status states (D13, O9)

A provider's support row reads one of four states, `verified`, `configured`, `unsupported` or
`failed`, and has two more columns: strength, and "last seen firing" from the log. `verified` needs
a dated live result, never only a file that exists.

## Order

The redesign's roadmap sets the order: stage 1 is these foundations; stage 2 the first usable flow;
Grok Build's guardrails build on this edge in milestone 4
([roadmap](../plans/roadmap.md)). It replaced the earlier order of O2 and D3.

## Rejected

| Alternative | Why not | Where |
|---|---|---|
| A declarative manifest of workflow, policy and capability | Three tools do not need a language | [refined architecture, 9](../architecture/outerkit-refined-architecture.md#9-alternatives-considered) |
| No host file until the second tool arrives | New hooks would be written first and retrofitted later (V2) | same |
| The log only in a later batch | It is the cheapest proof there is, and T3 Code needs it now (V1) | same |
| The assessment's first contract (`parse`, `format`) | It could not write today's outputs: stderr with exit 2 after an edit, a model text with a separate user notice, a notice alone, three fault behaviours | [implementation plan, H1](../plans/2026-12-17-implementation-plan.md#h1-the-host-edge-for-claude-code) |
| A smaller edge with the log first | He ruled the full refactor now (2026-12-17) | [refined architecture, 4.2](../architecture/outerkit-refined-architecture.md#42-host-edge-and-capability-reporting) |

## Consequences

- A script that moves onto the edge keeps every output; the existing tests are the proof, with no
  expected value changed.
- A new tool costs one entry per table and its fixtures, not edits to every script.
- A tool that can't do a kind gets a weaker one, and the weakening is reported, never silent.
- Hook time rises by no more than a few milliseconds per run (measured in task 1.2).
