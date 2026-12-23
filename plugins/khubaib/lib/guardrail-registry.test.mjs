import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { GUARDRAILS, isHeld, knownGuardrail } from './guardrail-registry.mjs';
import { HELD } from './held.mjs';
import { parseSwitchFile } from './layers.mjs';
import { hookName } from './log.mjs';

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const commands = (path) => Object.values(json(path).hooks).flat().flatMap((group) => group.hooks.map((hook) => hook.command));
const GUARD_COMMAND = '"$HOME/.agent-guard/run.sh" --tool claude';
const GUARD_IDS = ['safety-guard', 'secrets-rules'];
const PLUGIN_COMMAND = /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/([^"]+\.mjs)" --tool claude( --[a-z-]+)?$/;

const logName = (command) => {
  const match = PLUGIN_COMMAND.exec(command);
  assert.ok(match, `a hook command the registry cannot name: ${command}`);
  return hookName(new URL(`../${match[1]}`, import.meta.url), match[2] ? [match[2].trim()] : []);
};

test('every id in HELD is in GUARDRAILS', () => {
  for (const id of HELD.flatMap(({ ids }) => ids)) assert.ok(knownGuardrail(id), id);
});

test('ids are unique and legal in a switch file', () => {
  const ids = GUARDRAILS.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  const text = JSON.stringify({ version: 1, switches: Object.fromEntries(ids.map((id) => [id, 'off'])) });
  assert.deepEqual(Object.keys(parseSwitchFile(text, { file: 'f', layer: 'project', kind: 'guardrails' }).switches), ids);
  for (const id of ids) assert.match(id, /^[a-z0-9][a-z0-9-]*$/);
});

test('every guardrail has a kind and says what it is', () => {
  for (const { id, kind, about } of GUARDRAILS) {
    assert.ok(['hook', 'text', 'ci', 'branch'].includes(kind), id);
    assert.ok(about, id);
  }
});

test('held comes from HELD and from nowhere else', () => {
  const held = HELD.flatMap(({ ids }) => ids);
  for (const { id, held: flag } of GUARDRAILS) assert.equal(flag, held.includes(id), id);
  assert.equal(isHeld('safety-guard'), true);
  assert.equal(isHeld('skill-router'), false);
  for (const id of ['SAFETY-GUARD', ' safety-guard', 'nope']) assert.equal(isHeld(id), false, id);
});

test('knownGuardrail matches an id exactly', () => {
  assert.equal(knownGuardrail('skill-router'), true);
  for (const id of ['Skill-Router', 'skill-router ', 'stricter-project-rules-win', 'constructor']) assert.equal(knownGuardrail(id), false, id);
});

test('every plugin hook command has an id, and every hook name has a command', () => {
  const wired = commands('../hooks/hooks.json').map(logName);
  const registered = GUARDRAILS.flatMap(({ hook }) => hook ?? []);
  assert.deepEqual([...registered].sort(), [...new Set(wired)].sort());
});

test('every hook command in the home settings is the safety guard, which has its two ids', () => {
  const found = commands('../../../home/settings.json');
  assert.ok(found.length);
  for (const command of found) assert.equal(command, GUARD_COMMAND);
  for (const id of GUARD_IDS) {
    const entry = GUARDRAILS.find((guardrail) => guardrail.id === id);
    assert.equal(entry?.kind, 'hook', id);
    assert.equal(entry.held, true, id);
  }
});

test('GUARDRAILS cannot be changed', () => {
  assert.throws(() => GUARDRAILS.push({}), TypeError);
  for (const entry of GUARDRAILS) assert.throws(() => { entry.held = false; }, TypeError, entry.id);
});
