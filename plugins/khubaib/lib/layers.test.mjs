import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { GUARDRAILS } from './guardrail-registry.mjs';
import { HELD } from './held.mjs';
import { LayerError, LAYERS, parseSwitchFile, personalDir, projectDir, resolveSwitches } from './layers.mjs';
import './test-temp.mjs';

const where = { file: 'guardrails.json', layer: 'project', kind: 'guardrails' };
const parse = (text, over) => parseSwitchFile(text, { ...where, ...over });
const fileOf = (switches) => JSON.stringify({ version: 1, switches });

function refuses(text, message, id, over) {
  assert.throws(() => parse(text, over), (err) => {
    assert.ok(err instanceof LayerError, `${err}`);
    assert.equal(err.name, 'LayerError');
    assert.equal(err.file, over?.file ?? where.file);
    assert.equal(err.layer, over?.layer ?? where.layer);
    assert.equal(err.id, id);
    assert.ok(err.message.includes(err.file), err.message);
    assert.match(err.message, message);
    return true;
  }, text);
}

function withHome(fn) {
  const saved = process.env.HOME;
  const home = mkdtempSync(join(tmpdir(), 'home-'));
  process.env.HOME = home;
  try {
    return fn(home);
  } finally {
    process.env.HOME = saved;
  }
}

test('LAYERS runs far to near', () => {
  assert.deepEqual(LAYERS, ['baseline', 'personal', 'project']);
});

test('personalDir takes an absolute XDG_CONFIG_HOME and creates nothing', () => {
  const xdg = mkdtempSync(join(tmpdir(), 'config-'));
  const dir = personalDir({ XDG_CONFIG_HOME: xdg });
  assert.equal(dir, join(xdg, 'outerkit', 'personal'));
  assert.equal(existsSync(join(xdg, 'outerkit')), false);
});

test('personalDir falls back to ~/.config/outerkit/personal and creates nothing', () => {
  withHome((home) => {
    assert.equal(personalDir({}), join(home, '.config', 'outerkit', 'personal'));
    assert.equal(existsSync(join(home, '.config')), false);
  });
});

test('personalDir treats a relative or empty XDG_CONFIG_HOME as not set', () => {
  withHome((home) => {
    for (const value of ['config', './config', '']) {
      assert.equal(personalDir({ XDG_CONFIG_HOME: value }), join(home, '.config', 'outerkit', 'personal'), value);
    }
  });
});

test('personalDir with no argument reads process.env', () => {
  const saved = process.env.XDG_CONFIG_HOME;
  const xdg = mkdtempSync(join(tmpdir(), 'config-'));
  process.env.XDG_CONFIG_HOME = xdg;
  try {
    assert.equal(personalDir(), join(xdg, 'outerkit', 'personal'));
  } finally {
    if (saved === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = saved;
  }
});

test('personalDir refuses an empty or relative HOME, which would give a folder inside the current one', () => {
  withHome(() => {
    for (const home of ['', '.', 'home/me']) {
      process.env.HOME = home;
      assert.throws(() => personalDir({}), (err) => {
        assert.ok(err instanceof LayerError, `${err}`);
        assert.equal(err.layer, 'personal');
        assert.equal(err.file, join(home, '.config', 'outerkit', 'personal'));
        assert.match(err.message, /not an absolute path/);
        return true;
      }, JSON.stringify(home));
    }
  });
});

test('projectDir is .outerkit in the repository root', () => {
  assert.equal(projectDir(join('/', 'work', 'repo')), join('/', 'work', 'repo', '.outerkit'));
});

test('a valid file parses', () => {
  const switches = { 'skill-router': 'off', 'safety-guard': 'on' };
  assert.deepEqual(parse(fileOf(switches)), { version: 1, switches });
});

test('two ids may share a value', () => {
  assert.deepEqual(parse(fileOf({ a: 'off', b: 'off' })).switches, { a: 'off', b: 'off' });
});

test('an id may start with a digit', () => {
  assert.deepEqual(parse(fileOf({ '1password': 'off', 0: 'on' })).switches, { '1password': 'off', 0: 'on' });
});

test('an id may be named version or switches', () => {
  assert.deepEqual(parse(fileOf({ version: 'off', switches: 'on' })).switches, { version: 'off', switches: 'on' });
});

test('a skills file may name a plugin skill', () => {
  const switches = { 'superpowers:writing-plans': 'off', 'v1.2': 'on' };
  assert.deepEqual(parse(fileOf(switches), { kind: 'skills', file: 'skills.json' }).switches, switches);
});

test('an empty switches object is no switches', () => {
  assert.deepEqual(parse(fileOf({})), { version: 1, switches: {} });
});

test('text that is not JSON is refused', () => {
  for (const text of ['', '   ', '{', '{"version":1,"switches":{},}', '// c\n{}']) refuses(text, /not JSON/, undefined);
});

test('the JSON error is kept as the cause', () => {
  assert.throws(() => parse('{'), (err) => err.cause instanceof SyntaxError);
});

test('a whole file that is not an object is refused', () => {
  for (const text of ['null', '[]', '[{"version":1,"switches":{}}]', '1', '"on"', 'true']) refuses(text, /not a JSON object/, undefined);
});

test('a version other than 1 is refused as another outerkit version', () => {
  for (const text of ['{"version":2,"switches":{}}', '{"version":"1","switches":{}}', '{"switches":{}}', '{}']) refuses(text, /another outerkit version/, undefined);
  refuses('{"version":2,"switches":{},"added":true}', /another outerkit version/, undefined);
});

test('an unknown top-level key is refused', () => {
  refuses('{"version":1,"switches":{},"extra":1}', /unknown key "extra"/, undefined);
  refuses('{"version":1,"switches":{},"__proto__":{}}', /unknown key "__proto__"/, undefined);
  refuses('{"version":1,"switches":{},"constructor":1}', /unknown key "constructor"/, undefined);
});

test('a missing or non-object switches is refused', () => {
  for (const text of ['{"version":1}', '{"version":1,"switches":null}', '{"version":1,"switches":[]}', '{"version":1,"switches":"off"}', '{"version":1,"switches":0}']) {
    refuses(text, /"switches" must be an object/, undefined);
  }
});

test('a value other than on or off is refused', () => {
  for (const value of ['"ON"', '"off "', '""', 'true', 'false', 'null', '0', '["on"]', '{}']) {
    refuses(`{"version":1,"switches":{"a":${value}}}`, /must be "on" or "off"/, 'a');
  }
});

test('an id outside the pattern is refused', () => {
  for (const id of ['', 'A', 'Safety-guard', ' a', 'a ', '-a', '.a', ':a', 'a_b', 'a/b', 'a\n', '__proto__']) {
    refuses(`{"version":1,"switches":{${JSON.stringify(id)}:"off"}}`, /not a valid guardrails id/, id);
  }
});

test('constructor is an ordinary id', () => {
  const { switches } = parse(fileOf({ constructor: 'off' }));
  assert.equal(Object.hasOwn(switches, 'constructor'), true);
  assert.equal(switches.constructor, 'off');
});

test('a duplicate id is refused', () => {
  refuses('{"version":1,"switches":{"a":"on","a":"on"}}', /duplicate key "a"/, 'a');
  refuses('{"version":1,"switches":{"a":"off","b":"on","a":"on"}}', /duplicate key "a"/, 'a');
  refuses('{"version":1,"switches":{"a"\n\t :"off","a" : "on"}}', /duplicate key "a"/, 'a');
  refuses('{"version":1,"switches":{"constructor":"off","constructor":"on"}}', /duplicate key "constructor"/, 'constructor');
  refuses('{"version":1,"switches":{"__proto__":"off","__proto__":"on"}}', /duplicate key "__proto__"/, '__proto__');
});

test('a duplicate id written with a JSON escape in one copy is refused', () => {
  refuses('{"version":1,"switches":{"\\u0061":"off","a":"on"}}', /duplicate key "a"/, 'a');
  refuses('{"version":1,"switches":{"a":"off","\\u0061":"on"}}', /duplicate key "a"/, 'a');
});

test('a repeated top-level key is refused, so it cannot hide switches', () => {
  refuses('{"version":1,"switches":{"a":"off"},"switches":{}}', /duplicate key "switches"/, undefined);
  refuses('{"version":2,"version":1,"switches":{}}', /duplicate key "version"/, undefined);
});

test('only a key directly inside switches is reported as an id', () => {
  for (const text of [
    '{"version":1,"switches":{},"other":{"k":1,"k":2}}',
    '{"version":1,"switches":{"a":{"k":1,"k":2}}}',
    '{"version":1,"switches":[{"k":1,"k":2}]}',
    '{"version":1,"switches":{},"other":[[],{"k":1,"k":2}]}',
    '{"version":{"k":1,"k":2},"switches":{}}',
  ]) refuses(text, /duplicate key "k"/, undefined);
  refuses('{"other":{"switches":1},"switches":{"a":"on","b":["]","{"],"a":"on"}}', /duplicate key "a"/, 'a');
});

test('a deeply nested value is refused by its kind, with the file name', () => {
  const array = `${'['.repeat(100_000)}${']'.repeat(100_000)}`;
  const object = `${'{"k":'.repeat(100_000)}1${'}'.repeat(100_000)}`;
  refuses(`{"version":${array},"switches":{}}`, /got an array:/, undefined);
  refuses(`{"version":${object},"switches":{}}`, /got an object:/, undefined);
  refuses(`{"version":1,"switches":{"a":${array}}}`, /got an array$/, 'a');
  refuses(`{"version":1,"switches":{"a":${object}}}`, /got an object$/, 'a');
});

test('a string too large for the duplicate check is refused, with the cause', () => {
  const text = `{"version":1,"switches":{"a":"${'\\n'.repeat(12_000_000)}"}}`;
  assert.throws(() => parse(text), (err) => {
    assert.ok(err instanceof LayerError, `${err}`);
    assert.ok(err.cause instanceof RangeError, `${err.cause}`);
    assert.match(err.message, /guardrails\.json: too large to check for duplicate keys/);
    return true;
  });
});

test('switch text inside a string value is not a duplicate', () => {
  refuses(fileOf({ a: 'on', b: '"a": "on"' }), /must be "on" or "off"/, 'b');
  refuses(fileOf({ a: 'on', b: '\\"}{"a":' }), /must be "on" or "off"/, 'b');
});

test('the error names the layer and file it was given', () => {
  refuses('{', /personal layer/, undefined, { layer: 'personal', file: '/x/skills.json', kind: 'skills' });
});

const IDS = GUARDRAILS.map(({ id }) => id);
const HELD_IDS = HELD.flatMap(({ ids }) => ids);
const layerFile = (layer, switches) => ({ file: `/${layer}/guardrails.json`, text: typeof switches === 'string' ? switches : fileOf(switches) });
const filesOf = (byLayer) => Object.fromEntries(Object.entries(byLayer).map(([layer, switches]) => [layer, layerFile(layer, switches)]));
const resolve = (byLayer, over) => resolveSwitches({ kind: 'guardrails', registryIds: IDS, files: filesOf(byLayer), ...over });
const skills = (byLayer, over) => resolve(byLayer, { kind: 'skills', registryIds: ['a', 'pack:b'], alwaysIds: ['pack:b'], ...over });

test('every id starts on from the baseline when no layer has a file', () => {
  const out = resolve({});
  assert.deepEqual(Object.keys(out.state), IDS);
  for (const id of IDS) assert.deepEqual(out.state[id], { state: 'on', layer: 'baseline' }, id);
  assert.deepEqual([out.refused, out.errors, out.switchedOff], [[], [], []]);
});

test('project beats personal beats baseline, both ways', () => {
  const on = resolve({ baseline: { 'skill-router': 'on' }, personal: { 'skill-router': 'off' }, project: { 'skill-router': 'on' } });
  assert.deepEqual(on.state['skill-router'], { state: 'on', layer: 'project' });
  assert.deepEqual(on.switchedOff, []);
  const off = resolve({ baseline: { 'skill-router': 'off' }, personal: { 'skill-router': 'on' }, project: { 'skill-router': 'off' } });
  assert.deepEqual(off.state['skill-router'], { state: 'off', layer: 'project' });
  assert.deepEqual(off.switchedOff, [{ id: 'skill-router', layer: 'project' }]);
});

test('a switch only in personal wins over the baseline default', () => {
  assert.deepEqual(resolve({ personal: { 'summary-block': 'off' } }).state['summary-block'], { state: 'off', layer: 'personal' });
});

test('the same state in personal and project is decided by project', () => {
  const out = resolve({ personal: { 'summary-block': 'off' }, project: { 'summary-block': 'off' } });
  assert.deepEqual(out.state['summary-block'], { state: 'off', layer: 'project' });
  assert.deepEqual(out.switchedOff, [{ id: 'summary-block', layer: 'project' }]);
});

test('every held id is refused in every layer, on or off, and stays on from the baseline', () => {
  for (const id of HELD_IDS) {
    for (const value of ['on', 'off']) {
      const out = resolve({ baseline: { [id]: value }, personal: { [id]: value }, project: { [id]: value } });
      assert.deepEqual(out.refused, LAYERS.map((layer) => ({ id, layer, file: `/${layer}/guardrails.json`, reason: 'held' })), id);
      assert.deepEqual(out.state[id], { state: 'on', layer: 'baseline' }, id);
      assert.deepEqual([out.errors, out.switchedOff], [[], []], id);
    }
  }
});

test('a held id is refused, not unknown, when the caller left it out of registryIds', () => {
  const out = resolve({ project: { 'safety-guard': 'off' } }, { registryIds: ['skill-router'] });
  assert.equal(out.refused.length, 1);
  assert.deepEqual(out.errors, []);
  assert.deepEqual(Object.keys(out.state), ['skill-router']);
});

test('a held id beside another switch is refused and the other switch applies', () => {
  const out = resolve({ project: { 'safety-guard': 'off', 'skill-router': 'off' } });
  assert.equal(out.refused.length, 1);
  assert.deepEqual(out.switchedOff, [{ id: 'skill-router', layer: 'project' }]);
});

test('an unknown id is an error naming the id and the file, and none of that file applies', () => {
  const out = resolve({ personal: { 'summary-block': 'off' }, project: { 'skill-router': 'off', 'no-such': 'off', other: 'on', 'summary-block': 'on' } });
  assert.deepEqual(out.errors.map(({ layer, file }) => [layer, file]), [['project', '/project/guardrails.json'], ['project', '/project/guardrails.json']]);
  assert.match(out.errors[0].message, /\/project\/guardrails\.json: "no-such" is not a guardrail of this outerkit version/);
  assert.match(out.errors[1].message, /"other" is not a guardrail/);
  assert.deepEqual(out.state['skill-router'], { state: 'on', layer: 'baseline' });
  assert.deepEqual(out.switchedOff, [{ id: 'summary-block', layer: 'personal' }]);
});

test('a file with very many unknown ids is reported and the other layers still apply', () => {
  const many = Object.fromEntries(Array.from({ length: 200_000 }, (_, i) => [`no-such-${i}`, 'off']));
  const out = resolve({ personal: { 'summary-block': 'off' }, project: many });
  assert.equal(out.errors.length, 200_000);
  assert.deepEqual(out.switchedOff, [{ id: 'summary-block', layer: 'personal' }]);
});

test('a held id beside an unknown id is still reported as refused', () => {
  const out = resolve({ project: { 'safety-guard': 'off', 'no-such': 'off' } });
  assert.deepEqual(out.refused.map(({ id }) => id), ['safety-guard']);
  assert.equal(out.errors.length, 1);
});

test('a skills file naming a guardrail id is an error, held or not', () => {
  for (const id of ['safety-guard', 'skill-router']) {
    const out = skills({ project: { [id]: 'off', a: 'off' } });
    assert.match(out.errors[0].message, new RegExp(`"${id}" is not a skill of this outerkit version`));
    assert.deepEqual(out.refused, []);
    assert.equal(out.state.a.state, 'on');
  }
});

test('an empty or broken file is an error and the other layers still apply', () => {
  for (const text of ['', '{', '{"version":2,"switches":{}}', '{"version":1,"switches":{"toString":"off"}}', '{"version":1,"switches":{"__proto__":"off"}}']) {
    const out = resolve({ personal: { 'skill-router': 'off' }, project: text });
    assert.deepEqual(out.errors.map(({ layer, file }) => [layer, file]), [['project', '/project/guardrails.json']], text);
    assert.ok(out.errors[0].message.includes('/project/guardrails.json'), text);
    assert.deepEqual(out.switchedOff, [{ id: 'skill-router', layer: 'personal' }], text);
  }
});

test('a broken file in a farther layer does not stop a nearer one', () => {
  const out = resolve({ personal: '{', project: { 'skill-router': 'off' } });
  assert.deepEqual(out.errors.map(({ layer }) => layer), ['personal']);
  assert.deepEqual(out.switchedOff, [{ id: 'skill-router', layer: 'project' }]);
});

test('switchedOff follows registry order, not file or layer order', () => {
  const out = resolve({ personal: { 'summary-block': 'off' }, project: { 'skill-router': 'off', 'ask-evidence': 'off' } });
  assert.deepEqual(out.switchedOff, [{ id: 'ask-evidence', layer: 'project' }, { id: 'summary-block', layer: 'personal' }, { id: 'skill-router', layer: 'project' }]);
});

test('skills carry always from alwaysIds, and a layer can still switch an always skill off', () => {
  const out = skills({ project: { 'pack:b': 'off' } });
  assert.deepEqual(out.state, { a: { state: 'on', layer: 'baseline', always: false }, 'pack:b': { state: 'off', layer: 'project', always: true } });
  assert.deepEqual(out.switchedOff, [{ id: 'pack:b', layer: 'project' }]);
});

test('ids that are Object property names are only what registryIds says', () => {
  const odd = ['__proto__', 'constructor', 'toString'];
  const listed = skills({ project: { constructor: 'off' } }, { registryIds: odd, alwaysIds: ['__proto__'] });
  assert.deepEqual(Object.keys(listed.state), odd);
  for (const id of odd) assert.equal(Object.hasOwn(listed.state, id), true, id);
  assert.deepEqual(Object.getOwnPropertyDescriptor(listed.state, '__proto__').value, { state: 'on', layer: 'baseline', always: true });
  assert.deepEqual(listed.state.constructor, { state: 'off', layer: 'project', always: false });
  assert.deepEqual(listed.errors, []);
  const unlisted = skills({ project: { constructor: 'off' } });
  assert.equal(unlisted.errors.length, 1);
  assert.equal(Object.hasOwn(unlisted.state, 'constructor'), false);
});

test('a caller mistake throws instead of leaving a layer or a held rule out', () => {
  assert.throws(() => resolve({}, { kind: 'guardrail' }), /kind must be/);
  assert.throws(() => resolve({}, { kind: 'skills' }), /alwaysIds/);
  for (const id of HELD_IDS) {
    assert.throws(() => skills({ project: { [id]: 'off' } }, { registryIds: ['a', id] }), (err) => err instanceof TypeError && err.message.includes(`"${id}" is a held guardrail`), id);
  }
  assert.throws(() => resolve({ projet: {} }), /unknown layer "projet"/);
  assert.throws(() => resolve({}, { files: { project: fileOf({}) } }), /files\.project must be/);
  assert.throws(() => resolve({}, { files: { project: { text: fileOf({}) } } }), /files\.project must be/);
  assert.throws(() => resolve({}, { registryIds: undefined }), TypeError);
});
