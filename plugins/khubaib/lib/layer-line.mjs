#!/usr/bin/env node
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { attended, emit, read, reply, toolFromArgs } from './host.mjs';
import { controlChanges, layerNotes, logLayers, shortReason } from './layer-notes.mjs';
import { personalDir } from './layers.mjs';
import { nearestRules, skillsInForce } from './layers-cli.mjs';
import { append, record } from './log.mjs';
import { findProjectRoot, projectDirs } from './project-layer.mjs';
import { loadRules } from './rules-loader.mjs';
import { checkSessionId, prune, stateDir, writeJsonAtomic } from './state.mjs';
import { resolvedSwitches } from './switches.mjs';
import { versions } from './versions.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const KEEP_DAYS = 30;
const NO_SKILLS = { state: {}, switchedOff: [], refused: [], errors: [] };
const NO_RULES = { conflicts: [], errors: [] };
const NO_CHANGES = { record: 'read', changes: [], unseen: [] };

function firstLineParts({ env, cwd, sessionId, now }) {
  const missed = [];
  const attempt = (what, run, fallback) => {
    try {
      return run();
    } catch (error) {
      if (error instanceof TypeError || error instanceof ReferenceError) throw error;
      missed.push(`${what} could not be checked: ${shortReason({ message: error.message, layer: error.layer ?? 'project', file: error.file ?? cwd })}`);
      append({ ts: now.toISOString(), hook: 'layers', decision: 'error', rule: `layers-${what.replaceAll(' ', '-')}`, sessionId }, env);
      return fallback;
    }
  };

  const personal = attempt('the personal folder', () => personalDir(env), null);
  const root = attempt('the project folder', () => findProjectRoot(cwd), null);
  const folders = root === null ? [] : attempt('the project folder', () => projectDirs(cwd, root), []);

  const { skills, lock } = skillsInForce({ env, cwd, personal, root, folders, attempt });

  const rules = attempt('the rules', () => {
    if (personal === null) return NO_RULES;
    return loadRules({ baselineDir: PLUGIN_ROOT, personalDir: personal, project: { files: nearestRules(folders) } });
  }, NO_RULES);

  const digests = attempt('the control files', () => controlChanges({ env, cwd, personalDir: personal, root, projectDirs: folders, now }), NO_CHANGES);
  const installed = attempt('the installed version', () => versions().baseline, undefined);

  return {
    missed,
    attempt,
    parts: {
      skills,
      rules,
      digests,
      versions: { installed, locked: lock?.baseline },
    },
  };
}

function seenFile(env, sessionId) {
  return join(stateDir(env), 'layers', 'lines', `${checkSessionId(sessionId)}.json`);
}

export function layerLine(input, { env = process.env, now = new Date() } = {}) {
  const { tool, event, cwd, sessionId } = input;
  if (typeof cwd !== 'string' || cwd === '') throw new Error('the hook input has no cwd');
  const guardrails = resolvedSwitches({ env, cwd, sessionId, now: now.getTime() });
  const marker = event === 'UserPromptSubmit' ? seenFile(env, sessionId) : null;
  const first = marker !== null && !lstatSync(marker, { throwIfNoEntry: false });
  const standing = { resolved: { guardrails, skills: NO_SKILLS }, rules: NO_RULES, digests: NO_CHANGES, versions: {} };
  if (!first) return { notes: layerNotes(standing), first };

  const { parts: { skills, ...rest }, missed, attempt } = firstLineParts({ env, cwd, sessionId, now });
  const args = { resolved: { guardrails, skills }, ...rest };
  logLayers(args, { env, sessionId, now });
  attempt('the record of the control files', () => {
    if (attended(tool, env).state !== 'unattended') args.digests.save?.();
  });
  attempt('the record of this session', () => {
    writeJsonAtomic(marker, { at: now.toISOString() });
    prune(dirname(marker), KEEP_DAYS, now);
  });
  return { notes: [...layerNotes(args), ...missed], first };
}

function main() {
  let tool = 'claude';
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    const { notes, first } = layerLine(input);
    const text = `outerkit layers: ${notes.join('; ')}`;
    decision = notes.length === 0 ? { kind: 'allow' } : { kind: 'context', text, ...(first && { shown: text }) };
  } catch (error) {
    decision = { kind: 'fault', how: 'warn', text: `layer-line hook failed: ${error.message.replaceAll('\n', ' ')}` };
  }
  const out = reply(tool, input?.event, decision);
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: input?.event, decision, input });
  emit(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
