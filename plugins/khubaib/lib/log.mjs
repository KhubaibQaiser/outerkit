// The decision log: one JSON line per hook decision in <state folder>/events.jsonl. No dependencies.
// It is evidence for debugging, not an audit record (ADR 0008). It holds ids and rule names only:
// never prompt text, command text, file contents or a path from a secrets file. append() drops
// every key not in FIELDS and every value that is not a string, so a caller can't log content by
// mistake.
import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { caps, launcher, toolVersion, withoutTool } from './host.mjs';
import { stateDir, statePath } from './state.mjs';

export const FIELDS = ['ts', 'tool', 'event', 'hook', 'decision', 'rule', 'sessionId', 'promptId', 'agentId', 'model', 'attended', 'attendedSource', 'launcher', 'toolVersion', 'layer', 'weakened'];
// The host edge's decision kinds, plus `error` for a fault path. A later stage adds the values it first writes (O-C12).
export const DECISIONS = ['allow', 'context', 'deny', 'ask', 'feedback', 'sendback', 'sendback-capped', 'stand', 'fault', 'error', 'stage-refused', 'allowance', 'switched-off', 'switch-off', 'switch-refused', 'layer-invalid', 'layer-conflict', 'control-changed', 'store-set-aside'];
export const MAX_BYTES = 5 * 1024 * 1024; // O10: 5 MB, then one older file
const FILE = 'events.jsonl';
const OLD = 'events.1.jsonl';
const NAME = /^[a-z0-9-]+$/;
export const LOG_LAYERS = ['baseline', 'personal', 'project'];
const MAX_VALUE = 200; // keeps each line one short write

/** The line to write, or null when the decision is not one of DECISIONS. */
function clean(entry) {
  if (!DECISIONS.includes(entry?.decision)) return null;
  if (entry.layer !== undefined && !LOG_LAYERS.includes(entry.layer)) return null;
  const line = {};
  for (const key of FIELDS) if (typeof entry[key] === 'string' && entry[key].length <= MAX_VALUE) line[key] = entry[key];
  if (line.rule !== undefined && /[/\s]/.test(line.rule)) delete line.rule; // guard descriptions hold file:line
  if (line.launcher !== undefined && !NAME.test(line.launcher)) delete line.launcher;
  return line;
}

/** Appends one line and returns true; returns false on any failure. Never throws, never prints. */
export function append(entry, env = process.env) {
  try {
    const line = clean(entry);
    if (line === null) return false;
    const dir = stateDir(env);
    const file = join(dir, FILE);
    // Two checks rotating at once can leave the older file nearly empty: an accepted limit (ADR 0008).
    if (existsSync(file) && statSync(file).size > MAX_BYTES) renameSync(file, join(dir, OLD));
    appendFileSync(file, `${JSON.stringify(line)}\n`);
    return true;
  } catch {
    // On purpose, no rethrow and no output: on an edit check or a commit gate stderr is the text the
    // model reads, so a line there would change the hook's answer. setup doctor reports a log
    // folder it can't write, which keeps the failure visible.
    return false;
  }
}

// launcher and toolVersion throw for a tool the host edge doesn't know; such a line has neither.
const known = (fn) => {
  try {
    return fn();
  } catch {
    return undefined; // on purpose: an unknown tool has no launcher or version, and its line still says which tool it named
  }
};

/**
 * Logs one hook run from its command line, host edge input and decision. Never throws. The tool and
 * mode come from the command line as written, so a bad --tool is logged under the tool it named.
 */
export function record({ metaUrl, argv, event, decision, input }, env = process.env) {
  try {
    const d = decision ?? {};
    const { named: tool, args } = withoutTool(argv);
    const weakened = d.kind === 'ask' && caps[tool]?.ask === false;
    return append(
      {
        ts: new Date().toISOString(),
        tool,
        event,
        hook: hookName(metaUrl, args),
        decision: d.capped ? 'sendback-capped' : d.kind === 'fault' ? 'error' : weakened ? 'deny' : d.kind,
        weakened: weakened ? d.kind : undefined,
        rule: d.rule,
        sessionId: input?.sessionId,
        promptId: input?.promptId,
        agentId: input?.agentId,
        model: input?.model,
        attended: d.attended?.state,
        attendedSource: d.attended?.source,
        launcher: known(() => launcher(tool, env)),
        toolVersion: known(() => toolVersion(tool, env)),
      },
      env,
    );
  } catch {
    // As append: logging must never change what the hook writes.
    return false;
  }
}

/** A hook's name in the log: the script's name, and the mode for the two-mode guards. `rest` has no --tool pair. */
export function hookName(metaUrl, rest) {
  const name = basename(fileURLToPath(metaUrl), '.mjs');
  return rest[0] === '--hook' || rest[0] === '--commit-hook' ? `${name}:${rest[0].slice(2)}` : name;
}

/** The newest ts per hook across both files, among the lines that match the filter. */
export function lastSeen(env = process.env, filter = {}) {
  const dir = statePath(env);
  const seen = {};
  for (const name of [OLD, FILE]) {
    const file = join(dir, name);
    if (!existsSync(file)) continue;
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((text, i) => {
        if (text === '') return;
        let line;
        try {
          line = JSON.parse(text);
        } catch (error) {
          throw new Error(`${name} line ${i + 1} does not parse: ${error.message}`, { cause: error });
        }
        if (typeof line?.hook !== 'string' || typeof line.ts !== 'string') throw new Error(`${name} line ${i + 1} is not a decision log line: it needs a string hook and ts`);
        if (filter.tool !== undefined && line.tool !== filter.tool) return;
        if (filter.launcher !== undefined && line.launcher !== filter.launcher) return;
        if (filter.since !== undefined && !(Date.parse(line.ts) >= filter.since.getTime())) return;
        if (!Object.hasOwn(seen, line.hook) || line.ts > seen[line.hook]) seen[line.hook] = line.ts;
      });
  }
  return seen;
}
