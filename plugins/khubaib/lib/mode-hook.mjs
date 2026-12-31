#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { emit, read, reply, toolFromArgs } from './host.mjs';
import { append, record } from './log.mjs';
import { getSession } from './mode-store.mjs';
import { KNOBS, overridesText, resolveMode, timeLeft } from './mode.mjs';
import { stateDir } from './state.mjs';
import { workflowThread } from './workflow-ask.mjs';

function modeLine(state, now) {
  const { knobs } = resolveMode(state);
  const overrides = overridesText(state);
  const parts = [
    `Delivery mode: ${state.mode}`,
    overrides && ` ${overrides}`,
    state.deadlineEnd && `, ${timeLeft(state.deadlineEnd, now)}`,
    state.planFile && `, plan ${state.planFile}`,
  ];
  const listed = Object.keys(KNOBS).map((knob) => `${knob}=${knobs[knob]}`).join(', ');
  return `${parts.filter(Boolean).join('')}. The owner set these knobs; they come before any installed method skill: ${listed}.`;
}

function workLine(planFolder, now) {
  const file = join(planFolder, 'mode');
  try {
    const text = readFileSync(file, 'utf8').trim();
    return modeLine(text.startsWith('{') ? JSON.parse(text) : { mode: text }, now);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`the work's mode file ${file} can't be used: ${error.message}`, { cause: error });
  }
}

export function modeNote(input, env, now) {
  const { event, cwd, sessionId, prompt } = input;
  if (event === 'UserPromptSubmit' && typeof prompt === 'string' && prompt.startsWith('/')) return null;
  if (typeof cwd !== 'string' || cwd === '') throw new Error('the hook input has no cwd');
  const thread = workflowThread(cwd);
  if (thread !== null) return workLine(thread.planFolder, now);
  const { state, reason } = getSession(stateDir(env), sessionId, now);
  if (reason !== undefined) {
    append({ ts: now.toISOString(), hook: 'mode-hook', decision: 'store-set-aside', sessionId }, env);
    return `Delivery mode: not set (the saved mode could not be used: ${reason.replaceAll('\n', ' ')}).`;
  }
  return state === null ? null : `${modeLine(state, now)} Run /khubaib:mode for what each means.`;
}

function main() {
  let tool = 'claude';
  let input;
  let decision;
  try {
    ({ tool } = toolFromArgs(process.argv.slice(2)));
    input = read(tool, readFileSync(0, 'utf8'));
    const text = modeNote(input, process.env, new Date());
    decision = text === null ? { kind: 'allow' } : { kind: 'context', text };
  } catch (error) {
    decision = { kind: 'fault', how: 'warn', text: `mode-hook failed: ${error.message.replaceAll('\n', ' ')}` };
  }
  const out = reply(tool, input?.event, decision);
  record({ metaUrl: import.meta.url, argv: process.argv.slice(2), event: input?.event, decision, input });
  emit(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
