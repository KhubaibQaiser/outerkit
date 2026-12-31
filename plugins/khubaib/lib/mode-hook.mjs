#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { attended, emit, read, reply, toolFromArgs } from './host.mjs';
import { append, record } from './log.mjs';
import { getSession, lastForRepo } from './mode-store.mjs';
import { KNOBS, overridesText, resolveMode, timeLeft } from './mode.mjs';
import { findProjectRoot } from './project-layer.mjs';
import { stateDir } from './state.mjs';
import { workflowThread } from './workflow-ask.mjs';

const BRIEF = fileURLToPath(new URL('./mode-question-brief.md', import.meta.url));

function rolesOff(cwd, mode) {
  try {
    const root = findProjectRoot(cwd);
    if (root === null) return '';
    const { modes } = JSON.parse(readFileSync(join(root, '.outerkit', 'config.json'), 'utf8'));
    const off = Object.entries(modes[mode].roles).filter(([, role]) => role.level === 'none').map(([name]) => name);
    return off.length ? ` Roles set to none: ${off.join(', ')}.` : '';
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    return ` Roles set to none could not be checked: ${error.message.replaceAll('\n', ' ')}.`;
  }
}

function modeLine(state, cwd, now) {
  const { knobs } = resolveMode(state);
  const overrides = overridesText(state);
  const parts = [
    `Delivery mode: ${state.mode}`,
    overrides && ` ${overrides}`,
    state.deadlineEnd && `, ${timeLeft(state.deadlineEnd, now)}`,
    state.planFile && `, plan ${state.planFile}`,
  ];
  const listed = Object.keys(KNOBS).map((knob) => `${knob}=${knobs[knob]}`).join(', ');
  return `${parts.filter(Boolean).join('')}. The owner set these knobs; they come before any installed method skill: ${listed}.${rolesOff(cwd, state.mode)}`;
}

function workLine(planFolder, cwd, now) {
  const file = join(planFolder, 'mode');
  try {
    const text = readFileSync(file, 'utf8').trim();
    return modeLine(text.startsWith('{') ? JSON.parse(text) : { mode: text }, cwd, now);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`the work's mode file ${file} can't be used: ${error.message}`, { cause: error });
  }
}

function lastYolo(last, now) {
  if (last?.mode !== 'yolo' || !last.deadlineEnd) return '';
  const left = timeLeft(last.deadlineEnd, now);
  return left === 'deadline passed' ? ' The last yolo deadline has passed; offer no deadline.' : ` The last yolo run has ${left}; offer it with that deadline.`;
}

function question(reason, last, now) {
  const used = last ? ', with "last used in this repo" in its description' : '';
  return `Delivery mode: not set${reason}. Reading and answering need no mode. Before the first change (an edit, a write, a commit, or starting a builder agent), ask which mode through AskUserQuestion, naming the brief "${BRIEF}". First option: "${last?.mode ?? 'standard'} (Recommended)"${used}. Then the other modes. Then run /khubaib:mode <mode>.${lastYolo(last, now)}`;
}

export function modeNote(input, env, now) {
  const { tool, event, cwd, sessionId, prompt } = input;
  if (event === 'UserPromptSubmit' && typeof prompt === 'string' && prompt.startsWith('/')) return null;
  if (typeof cwd !== 'string' || cwd === '') throw new Error('the hook input has no cwd');
  const thread = workflowThread(cwd);
  if (thread !== null) {
    const text = workLine(thread.planFolder, cwd, now);
    return text && { kind: 'context', text, rule: 'workflow' };
  }
  const dir = stateDir(env);
  const { state, reason: setAside } = getSession(dir, sessionId, now);
  if (setAside !== undefined) append({ ts: now.toISOString(), hook: 'mode-hook', decision: 'store-set-aside', sessionId }, env);
  if (state !== null) return { kind: 'context', rule: 'row-2', text: `${modeLine(state, cwd, now)} Run /khubaib:mode for what each means.` };
  const reason = setAside === undefined ? '' : ` (the saved mode could not be used: ${setAside.replaceAll('\n', ' ')})`;
  const who = attended(tool, env);
  if (who.state === 'unattended') return { kind: 'context', rule: 'row-3', attended: who, text: `Delivery mode: standard (nobody to ask)${reason}. Say so in the PR body.` };
  if (event === 'SubagentStart') return { kind: 'context', rule: 'row-4', text: `Delivery mode: not set in this session${reason}. Tell your parent; do not ask and do not pick one.` };
  return { kind: 'context', rule: 'row-5', attended: who, text: question(reason, lastForRepo(dir, cwd, now), now) };
}

function main() {
  let tool = 'claude';
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    decision = modeNote(input, process.env, new Date()) ?? { kind: 'allow' };
  } catch (error) {
    decision = { kind: 'fault', how: 'warn', text: `mode-hook failed: ${error.message.replaceAll('\n', ' ')}` };
  }
  const out = reply(tool, input?.event, decision);
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: input?.event, decision, input });
  emit(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
