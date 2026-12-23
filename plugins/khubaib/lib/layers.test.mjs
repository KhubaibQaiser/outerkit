import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { LayerError, LAYERS, parseSwitchFile, personalDir, projectDir } from './layers.mjs';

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
