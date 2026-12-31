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
const script = (path, args = '') => `node "\${CLAUDE_PLUGIN_ROOT}/${path}.mjs" --tool claude${args}`;
const skill = (name, args) => script(`skills/${name}/scripts/${name}`, args);
const PLUGIN_COMMANDS = {
  'react-practices-edit': skill('react-practices', ' --hook'),
  'react-practices-commit': skill('react-practices', ' --commit-hook'),
  'backend-quality-edit': skill('backend-quality-bar', ' --hook'),
  'backend-quality-commit': skill('backend-quality-bar', ' --commit-hook'),
  'postgres-quality-edit': skill('postgres-quality-bar', ' --hook'),
  'postgres-quality-commit': skill('postgres-quality-bar', ' --commit-hook'),
  'no-workarounds-edit': skill('no-workarounds', ' --hook'),
  'no-workarounds-commit': skill('no-workarounds', ' --commit-hook'),
  'web-security-edit': skill('web-security', ' --hook'),
  'web-security-commit': skill('web-security', ' --commit-hook'),
  'lint-edit': script('lib/lint-edit-hook', ' --hook'),
  'lint-commit': script('lib/lint-commit-hook', ' --commit-hook'),
  'lint-disable-edit': script('lib/lint-disable-hook'),
  'ask-evidence': script('skills/adhd-replies/scripts/ask-evidence'),
  'ask-via-tool': script('skills/adhd-replies/scripts/ask-via-tool'),
  'summary-block': script('skills/adhd-replies/scripts/summary-block'),
  'skill-router': script('skills/skill-router/scripts/route'),
  'workflow-ask': script('lib/workflow-ask'),
  'workflow-permission': script('lib/workflow-permission'),
};

const REPORTS = [script('lib/layer-line'), script('lib/mode-hook')];

const logName = (command) => {
  const [, path, args] = /\/([^"]+\.mjs)" --tool claude(?: (--[a-z-]+))?$/.exec(command);
  return hookName(new URL(`../${path}`, import.meta.url), args ? [args] : []);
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

test('every plugin hook command is the command of exactly one id, or only reports and has none', () => {
  const wired = [...new Set(commands('../hooks/hooks.json'))];
  assert.deepEqual(wired.sort(), [...Object.values(PLUGIN_COMMANDS), ...REPORTS].sort());
});

test('each id with a hook name has its command, and the name is the one that command logs', () => {
  const named = GUARDRAILS.filter(({ hook }) => hook);
  assert.deepEqual(named.map(({ id }) => id).sort(), Object.keys(PLUGIN_COMMANDS).sort());
  for (const { id, hook } of named) assert.equal(hook, logName(PLUGIN_COMMANDS[id]), id);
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

test('folder-hierarchy is a CI check that is not held', () => {
  assert.equal(GUARDRAILS.find(({ id }) => id === 'folder-hierarchy')?.kind, 'ci');
  assert.equal(isHeld('folder-hierarchy'), false);
});
