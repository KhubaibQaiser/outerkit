import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { readConfig, readLevels, resolveRoles } from './outerkit-flow/config.ts';
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts';
import { nextAttempt } from './outerkit-flow/retry.ts';
import { providerChoices } from './outerkit-flow/decide.ts';

const file = (name) => readFileSync(new URL(`./outerkit-flow/${name}`, import.meta.url), 'utf8');
const preset = () => JSON.parse(file('config.default.json'));
const shippedLevels = () => readLevels(file('levels.json'));
const config = (change = () => {}) => {
  const value = preset();
  change(value);
  return readConfig(JSON.stringify(value));
};
const resolved = (mode, change) => resolveRoles(config(change), shippedLevels(), mode);

const MODES = ['critical', 'standard', 'poc', 'yolo'];
const ROWS = ['planner', 'designer', 'taskCreator', 'builder', 'uiReviewer', 'codeReviewer', 'prHandler', 'tracker'];
const TABLE = {
  critical: ['frontier', 'frontier', 'mid', 'frontier', 'frontier', 'frontier', 'low', 'low'],
  standard: ['frontier', 'mid', 'frontier', 'mid', 'frontier', 'mid', 'low', 'low'],
  poc: ['mid', 'low', 'low', 'mid', 'none', 'mid', 'low', 'low'],
  yolo: ['frontier', 'low', 'mid', 'mid', 'mid', 'mid', 'low', 'low'],
};

test('the preset holds the W3 table, with the O-S2-4 task creator, and the agents at once of P3', () => {
  const { modes } = config();
  assert.deepEqual(Object.keys(modes), MODES);
  for (const mode of MODES) assert.deepEqual(ROWS.map((name) => modes[mode].roles[name].level), TABLE[mode], mode);
  assert.deepEqual(MODES.map((mode) => modes[mode].agentsAtOnce), [3, 3, 4, 4]);
  assert.deepEqual(MODES, Object.keys(JSON.parse(file('modes.json')).presets));
});

test('the preset in standard resolves to the models running today, the designer at its W3 level', () => {
  const today = readRoles(file('roles.json'));
  today.roles.designer.level = 'mid';
  assert.deepEqual(resolved('standard'), today);
});

test('every mode of the preset resolves at the levels of the table', () => {
  for (const mode of MODES) {
    const { roles, agentsAtOnce, mode: named } = resolved(mode);
    assert.equal(named, mode);
    assert.equal(agentsAtOnce, config().modes[mode].agentsAtOnce);
    assert.deepEqual(ROWS.map((name) => roles[name]?.level ?? 'none'), TABLE[mode], mode);
  }
});

test('the designer is its own model in every mode', () => {
  assert.deepEqual(MODES.map((mode) => resolved(mode).roles.designer.model), ['fable', 'fable', 'fable', 'fable']);
  assert.deepEqual(MODES.map((mode) => resolved(mode).roles.designer.vendor), ['anthropic', 'anthropic', 'anthropic', 'anthropic']);
});

for (const mode of MODES) {
  test(`in ${mode} a failed designer is offered Astra at cursor, and a designer set to cursor is Astra`, () => {
    const roles = resolved(mode);
    const [first] = providerChoices(roles, roles.roles.designer, true);
    assert.deepEqual([first.instance, first.model], ['cursor', 'gpt-6.3-astra']);
    const moved = resolved(mode, (v) => (v.modes[mode].roles.designer.instance = 'cursor'));
    assert.equal(moved.roles.designer.model, 'gpt-6.3-astra');
  });
}

test('builderUp is the next level above the builder on the same provider, and none at frontier', () => {
  assert.equal('builderUp' in resolved('critical').roles, false);
  assert.deepEqual(resolved('standard').roles.builderUp, { instance: 'claudeAgent', model: 'opus', vendor: 'anthropic', level: 'frontier' });
  const low = resolved('standard', (v) => (v.modes.standard.roles.builder.level = 'low'));
  assert.deepEqual(low.roles.builderUp, { instance: 'claudeAgent', model: 'sonnet', vendor: 'anthropic', level: 'mid' });
  const moved = resolved('standard', (v) => (v.modes.standard.roles.builder.instance = 'cursor'));
  assert.equal(moved.roles.builderUp.instance, 'cursor');
  const twice = [{ outcome: 'failed' }, { outcome: 'failed' }];
  assert.equal(nextAttempt(twice, resolved('critical').roles, 'builder'), 'ask');
});

test('a reviewer set to none is left out, and its review is null', () => {
  const poc = resolved('poc');
  assert.equal('uiReviewer' in poc.roles, false);
  assert.deepEqual(reviewPlan(poc, true, ['builder']), {
    plan: { role: 'codeReviewer', crossReviewed: true },
    code: { role: 'codeReviewer', crossReviewed: true },
    ui: null,
  });
});

test('the code reviewer cannot be none', () => {
  assert.throws(() => config((v) => (v.modes.standard.roles.codeReviewer = { level: 'none' })), /modes\.standard\.roles\.codeReviewer\.level /);
});

test('without a UI reviewer, a code reviewer of the author vendor reviews, marked not cross-reviewed', () => {
  const roles = resolved('poc', (v) => (v.modes.poc.roles.codeReviewer.instance = 'claudeAgent'));
  assert.deepEqual(reviewPlan(roles, true, ['builder']).code, { role: 'codeReviewer', crossReviewed: false });
});

test('a duplicate key in any of the three files is refused', () => {
  const twice = file('config.default.json').replace('"tracker": {', '"codeReviewer": { "level": "low", "instance": "cursor" }, "tracker": {');
  assert.throws(() => readConfig(twice), /config file: duplicate key "codeReviewer"/);
  assert.throws(() => readLevels('{"a":{},"a":{}}'), /levels file: duplicate key "a"/);
  assert.throws(() => readRoles('{"mode":"standard","mode":"standard"}'), /roles file: duplicate key "mode"/);
});

test('a config that is not JSON or not version 1 throws', () => {
  assert.throws(() => readConfig('{'), /config file: not valid JSON/);
  assert.throws(() => config((v) => (v.version = 2)), /config file: version /);
});

test('a missing mode, role or field throws with its name', () => {
  assert.throws(() => config((v) => delete v.modes), /config file: modes /);
  for (const mode of MODES) {
    assert.throws(() => config((v) => delete v.modes[mode]), new RegExp(`modes\\.${mode} `));
    assert.throws(() => config((v) => delete v.modes[mode].agentsAtOnce), new RegExp(`modes\\.${mode}\\.agentsAtOnce `));
  }
  for (const name of ROWS) {
    assert.throws(() => config((v) => delete v.modes.poc.roles[name]), new RegExp(`modes\\.poc\\.roles\\.${name} `), name);
  }
  assert.throws(() => config((v) => delete v.modes.poc.roles.builder.level), /modes\.poc\.roles\.builder\.level /);
  assert.throws(() => config((v) => delete v.modes.poc.roles.builder.instance), /modes\.poc\.roles\.builder\.instance /);
});

test('an unknown key, a mode key and builderUp throw', () => {
  assert.throws(() => config((v) => (v.mode = 'poc')), /config file: mode is not a known field/);
  assert.throws(() => config((v) => (v.modes.fast = v.modes.poc)), /modes\.fast is not a known field/);
  assert.throws(() => config((v) => (v.modes.poc.mode = 'poc')), /modes\.poc\.mode is not a known field/);
  assert.throws(() => config((v) => (v.modes.poc.roles.builderUp = v.modes.poc.roles.builder)), /roles\.builderUp is not a known field/);
  assert.throws(() => config((v) => (v.modes.poc.roles.builder.model = 'x')), /roles\.builder\.model is not a known field/);
});

test('a level outside the list, or none on a role that is not a reviewer, throws', () => {
  assert.throws(() => config((v) => (v.modes.poc.roles.builder.level = 'high')), /roles\.builder\.level /);
  assert.throws(() => config((v) => (v.modes.poc.roles.builder = { level: 'none' })), /roles\.builder\.level /);
  assert.throws(() => config((v) => (v.modes.poc.roles.uiReviewer = { level: 'none', instance: 5 })), /roles\.uiReviewer\.instance /);
});

test('agentsAtOnce accepts 1 to 8 and nothing else', () => {
  for (const good of [1, 8]) assert.equal(config((v) => (v.modes.poc.agentsAtOnce = good)).modes.poc.agentsAtOnce, good);
  for (const bad of [0, 9, 2.5, '3']) assert.throws(() => config((v) => (v.modes.poc.agentsAtOnce = bad)), /agentsAtOnce/, String(bad));
});

const levels = (change) => {
  const value = JSON.parse(file('levels.json'));
  change(value);
  return readLevels(JSON.stringify(value));
};

test('a damaged levels file throws with the entry named', () => {
  assert.throws(() => readLevels('{'), /levels file: not valid JSON/);
  assert.throws(() => levels((v) => delete v.claudeAgent.mid.model), /levels file: claudeAgent\.mid\.model /);
  assert.throws(() => levels((v) => (v.claudeAgent.mid.vendor = 'One')), /claudeAgent\.mid\.vendor /);
  assert.throws(() => levels((v) => (v.claudeAgent.high = v.claudeAgent.mid)), /claudeAgent\.high is not a known field/);
  assert.throws(() => levels((v) => (v.claudeAgent.mid.effort = 'x')), /claudeAgent\.mid\.effort is not a known field/);
  assert.throws(() => levels((v) => (v.claudeAgent.designer.high = v.claudeAgent.mid)), /claudeAgent\.designer\.high is not a known field/);
});

test('a level or provider the levels file does not map throws, and so does an unknown mode', () => {
  assert.throws(() => resolved('standard', (v) => (v.modes.standard.roles.planner.instance = 'codex')), /config file: modes\.standard\.roles\.planner\.instance .*codex/);
  assert.throws(() => resolved('standard', (v) => (v.modes.standard.roles.codeReviewer.level = 'low')), /modes\.standard\.roles\.codeReviewer\.instance .*cursor\.low/);
  assert.throws(() => resolveRoles(config(), shippedLevels(), 'fast'), /unknown mode: fast/);
});

test('no model name is written outside the levels file and the roles file of stage 2', () => {
  const folder = new URL('./outerkit-flow/', import.meta.url);
  for (const name of readdirSync(folder)) {
    if (name === 'levels.json' || name === 'roles.json') continue;
    assert.doesNotMatch(file(name), /\b(opus|sonnet|haiku|fable|astra|gpt-)/i, name);
  }
});
