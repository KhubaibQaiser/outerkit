// Tests for the skill router hook. Run: node --test home/skills/khubaib-skill-router/scripts/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./route.mjs', import.meta.url));
const shippedMap = fileURLToPath(new URL('../skill-map.json', import.meta.url));

const MAP = {
  fallbackMinWords: 5,
  rules: [
    { type: 'ui', triggers: ['ui', 'component*', 'dark mode', 'next.js'], skills: ['bar', 'pack:design', 'extra'] },
    { type: 'react', triggers: ['react'], skills: ['react-rules', 'bar'] },
    { type: 'debug', triggers: ['debug*'], skills: ['gone', 'off:debugger'] },
  ],
};

/** A throwaway copy of the skill folder plus a throwaway HOME. Returns run() and the folders. */
function world({ map = MAP, skills = ['bar', 'extra', 'react-rules'], plugins = { 'pack@market': true, 'off@market': false }, settings } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'router-'));
  const home = join(dir, 'home');
  mkdirSync(join(dir, 'skill', 'scripts'), { recursive: true });
  copyFileSync(script, join(dir, 'skill', 'scripts', 'route.mjs'));
  writeFileSync(join(dir, 'skill', 'skill-map.json'), typeof map === 'string' ? map : JSON.stringify(map));
  for (const s of skills) {
    mkdirSync(join(home, '.claude', 'skills', s), { recursive: true });
    writeFileSync(join(home, '.claude', 'skills', s, 'SKILL.md'), 'x');
  }
  mkdirSync(join(home, '.claude'), { recursive: true });
  if (settings !== null) writeFileSync(join(home, '.claude', 'settings.json'), settings ?? JSON.stringify({ enabledPlugins: plugins }));
  const run = (payload, file = join(dir, 'skill', 'scripts', 'route.mjs')) =>
    spawnSync(process.execPath, [file], {
      input: typeof payload === 'string' ? payload : JSON.stringify(payload),
      encoding: 'utf8',
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
  return { dir, home, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}
function withWorld(opts, fn) {
  const w = world(opts);
  try {
    fn(w);
  } finally {
    w.done();
  }
}
const prompt = (text) => ({ hook_event_name: 'UserPromptSubmit', prompt: text });
/** The note, or '' when the hook printed nothing. Fails on a non-zero exit. */
function note(r) {
  assert.equal(r.status, 0, r.stderr);
  if (r.stdout === '') return '';
  const out = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']); // no decision field: the hook can't block
  return out.hookSpecificOutput.additionalContext;
}
const FALLBACK = /^Skill router: no rule matched this prompt\./;

test('a matching prompt gets the rule and its skills in map order', () => {
  withWorld({}, ({ run }) => {
    const r = run(prompt('Fix the UI of the settings panel'));
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    const text = note(r);
    assert.match(text, /^Skill router \(ui\): /);
    assert.match(text, /in this order: bar, pack:design, extra\. /);
    assert.match(text, /earlier one wins; say which rule won/);
    assert.match(text, /name the skills in use, or say in one line why you skipped one/);
  });
});

test('two matching rules are listed in map order and a shared skill appears once', () => {
  withWorld({}, ({ run }) => {
    const text = note(run(prompt('react work on a ui')));
    assert.match(text, /^Skill router \(ui, react\): /);
    assert.match(text, /in this order: bar, pack:design, extra, react-rules\. /);
  });
});

test('a skill that is not installed is not suggested', () => {
  withWorld({ skills: ['bar', 'react-rules'] }, ({ run }) => {
    assert.match(note(run(prompt('ui'))), /in this order: bar, pack:design\. /); // no SKILL.md for "extra"
  });
  withWorld({ plugins: { 'pack@market': false } }, ({ run }) => {
    assert.match(note(run(prompt('ui'))), /in this order: bar, extra\. /); // plugin switched off
  });
  withWorld({ plugins: { 'other@market': true, 'packer@market': true } }, ({ run }) => {
    assert.match(note(run(prompt('ui'))), /in this order: bar, extra\. /); // a different plugin
  });
});

test('a skill folder without SKILL.md does not count as installed', () => {
  withWorld({ skills: ['bar'] }, ({ run, home }) => {
    mkdirSync(join(home, '.claude', 'skills', 'extra'));
    assert.match(note(run(prompt('ui'))), /in this order: bar, pack:design\. /);
  });
});

test('a rule with no installed skill counts as no match', () => {
  withWorld({}, ({ run }) => {
    assert.equal(note(run(prompt('debug it'))), ''); // short: nothing
    assert.match(note(run(prompt('debug why the login request fails'))), FALLBACK);
    assert.match(note(run(prompt('debug the ui'))), /^Skill router \(ui\): /); // the other rule still applies
  });
});

test('with no settings file plugin skills are dropped and nothing fails', () => {
  withWorld({ settings: null }, ({ run }) => {
    assert.match(note(run(prompt('ui'))), /in this order: bar, extra\. /);
  });
});

test('a bare yes or continue produces no note', () => {
  withWorld({}, ({ run }) => {
    for (const p of ['yes', 'continue', 'ok go ahead', '', '   \n ']) assert.equal(note(run(prompt(p))), '', JSON.stringify(p));
  });
});

test('the fallback appears at fallbackMinWords words and not below', () => {
  withWorld({}, ({ run }) => {
    assert.equal(note(run(prompt('rename the config file'))), ''); // 4 words
    const text = note(run(prompt('rename the main config file'))); // 5 words
    assert.match(text, FALLBACK);
    assert.equal(text.split('\n').length, 1);
    assert.match(text, /name them in your first line/);
  });
  withWorld({ map: { ...MAP, fallbackMinWords: 2 } }, ({ run }) => {
    assert.match(note(run(prompt('rename it'))), FALLBACK);
    assert.equal(note(run(prompt('rename'))), '');
  });
});

test('a slash command gets no note, even when it holds a trigger word', () => {
  withWorld({}, ({ run }) => {
    assert.equal(note(run(prompt('/some-command fix the ui of the react page'))), '');
    assert.equal(note(run(prompt('  /some-command fix the ui of the react page'))), ''); // leading space
  });
});

test('triggers match whole words and phrases, in any case', () => {
  withWorld({ map: { ...MAP, fallbackMinWords: 99 } }, ({ run }) => {
    const hit = (p) => assert.match(note(run(prompt(p))), /^Skill router \(ui\)/, p);
    const miss = (p) => assert.equal(note(run(prompt(p))), '', p);
    hit('The UI is off');
    hit('ui.');
    hit('new components please'); // component* matches the plural
    hit('Component');
    hit('add DARK   mode'); // a phrase tolerates extra spaces
    hit('add dark\nmode');
    hit('upgrade Next.js');
    miss('build the suite'); // "ui" inside build and suite
    miss('guide');
    miss('subcomponent'); // the * is only at the end
    miss('dark blue mode');
    miss('nextxjs'); // the dot is a dot
    miss('ui_kit');
  });
});

test('the note stays under 40 words besides the rule and skill names', () => {
  withWorld({}, ({ run }) => {
    const text = note(run(prompt('react ui')));
    const fixed = text.replace('(ui, react)', '').replace('bar, pack:design, extra, react-rules', '');
    assert.notEqual(fixed, text);
    assert.ok(fixed.split(/\s+/).filter(Boolean).length < 40, `${fixed.split(/\s+/).length} words`);
  });
});

test('at most 5 skills are named', () => {
  const rules = [1, 2, 3].map((n) => ({ type: `t${n}`, triggers: ['go'], skills: [`s${n}a`, `s${n}b`] }));
  const skills = rules.flatMap((r) => r.skills);
  withWorld({ map: { fallbackMinWords: 5, rules }, skills }, ({ run }) => {
    assert.match(note(run(prompt('go'))), /in this order: s1a, s1b, s2a, s2b, s3a\. /);
  });
});

test('a subagent gets the installed part of the map', () => {
  withWorld({}, ({ run }) => {
    const r = run({ hook_event_name: 'SubagentStart', agent_id: 'agent-1', agent_type: 'general-purpose' });
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.hookEventName, 'SubagentStart');
    const text = note(r);
    assert.match(text, /^Skill router: before starting, load the skills listed for your kind of task/);
    assert.match(text, /ui: bar, pack:design, extra; react: react-rules, bar\. /);
    assert.doesNotMatch(text, /debug|gone|off:/); // nothing installed for that rule
    assert.match(text, /say in one line why you skipped one/);
  });
});

test('a subagent with nothing installed gets the one-line fallback', () => {
  withWorld({ skills: [], plugins: {} }, ({ run }) => {
    const text = note(run({ hook_event_name: 'SubagentStart', agent_id: 'a', agent_type: 'Explore' }));
    assert.match(text, /^Skill router: before starting, pick the installed skills that fit your task/);
    assert.equal(text.split('\n').length, 1);
  });
});

function failsOpen(r, message) {
  assert.equal(r.status, 1); // 1 is a non-blocking error; 2 would block the prompt
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /^skill-router hook failed: /);
  if (message) assert.match(r.stderr, message);
}

test('unreadable input exits 1 with a message and prints no note', () => {
  withWorld({}, ({ run }) => {
    failsOpen(run('not json'));
    for (const bad of ['null', '[]', '"x"', '3']) failsOpen(run(bad), /hook input is not an object/);
    failsOpen(run({ hook_event_name: 'UserPromptSubmit' }), /no prompt string/);
    failsOpen(run({ hook_event_name: 'UserPromptSubmit', prompt: 7 }), /no prompt string/);
    failsOpen(run({ hook_event_name: 'Stop', prompt: 'fix the ui' }), /unsupported hook event "Stop"/);
    failsOpen(run({ prompt: 'fix the ui' }), /unsupported hook event/);
  });
});

test('a malformed map is a visible error, never a silent no match', () => {
  const rule = MAP.rules[0];
  const cases = [
    ['{ not json', /skill-map\.json is not valid JSON/],
    ['[]', /must be an object/],
    [{ rules: MAP.rules }, /fallbackMinWords must be a positive integer/],
    [{ ...MAP, fallbackMinWords: 0 }, /fallbackMinWords/],
    [{ ...MAP, fallbackMinWords: '5' }, /fallbackMinWords/],
    [{ fallbackMinWords: 5 }, /rules must be a non-empty array/],
    [{ fallbackMinWords: 5, rules: [] }, /rules must be a non-empty array/],
    [{ fallbackMinWords: 5, rules: ['ui'] }, /rule 1 must be an object/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, type: '' }] }, /type must be a non-empty string/],
    [{ fallbackMinWords: 5, rules: [rule, rule] }, /rule 2: type "ui" is used twice/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, triggers: [] }] }, /triggers must be a non-empty array/],
    [{ fallbackMinWords: 5, rules: [{ type: 'ui', triggers: ['ui'] }] }, /skills must be a non-empty array/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, skills: [] }] }, /skills must be a non-empty array/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, triggers: [''] }] }, /bad trigger ""/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, triggers: ['*'] }] }, /bad trigger "\*"/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, triggers: ['a*b'] }] }, /bad trigger/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, triggers: [' ui'] }] }, /bad trigger/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, triggers: [3] }] }, /bad trigger/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, skills: ['../bar'] }] }, /bad skill name "\.\.\/bar"/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, skills: ['a/b'] }] }, /bad skill name/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, skills: ['a:b:c'] }] }, /bad skill name/],
    [{ fallbackMinWords: 5, rules: [{ ...rule, skills: [null] }] }, /bad skill name/],
  ];
  for (const [map, message] of cases) {
    withWorld({ map }, ({ run }) => {
      // Both a prompt that would match and one that would not must fail the same way.
      failsOpen(run(prompt('fix the ui')), message);
      failsOpen(run(prompt('yes')), message);
      failsOpen(run({ hook_event_name: 'SubagentStart' }), message);
    });
  }
});

test('a missing map file is an error', () => {
  withWorld({}, ({ run, dir }) => {
    rmSync(join(dir, 'skill', 'skill-map.json'));
    failsOpen(run(prompt('fix the ui')), /skill-map\.json/);
  });
});

test('a settings.json that is not valid JSON is an error, not "no plugins"', () => {
  withWorld({ settings: '{ broken' }, ({ run }) => {
    failsOpen(run(prompt('fix the ui')), /settings\.json is not valid JSON/);
  });
});

test('a regex character in a trigger is matched as text', () => {
  const map = { fallbackMinWords: 99, rules: [{ type: 'c', triggers: ['c++', 'a|b', '(x)'], skills: ['bar'] }] };
  withWorld({ map }, ({ run }) => {
    assert.match(note(run(prompt('port the c++ code'))), /^Skill router \(c\)/);
    assert.equal(note(run(prompt('just a or b'))), '');
    assert.equal(note(run(prompt('ccc x'))), '');
  });
});

test('runs when invoked through a symlink to the skill folder, and finds the map', () => {
  withWorld({}, ({ run, dir }) => {
    mkdirSync(join(dir, 'home', '.claude', 'skills'), { recursive: true });
    const linked = join(dir, 'home', '.claude', 'skills', 'khubaib-skill-router');
    symlinkSync(join(dir, 'skill'), linked);
    assert.match(note(run(prompt('fix the ui'), join(linked, 'scripts', 'route.mjs'))), /^Skill router \(ui\)/);
    const direct = join(dir, 'link.mjs');
    symlinkSync(join(dir, 'skill', 'scripts', 'route.mjs'), direct);
    assert.match(note(run(prompt('fix the ui'), direct)), /^Skill router \(ui\)/);
  });
});

test('the shipped map is valid and routes a prompt for each rule', () => {
  const map = JSON.parse(readFileSync(shippedMap, 'utf8'));
  const bare = [...new Set(map.rules.flatMap((r) => r.skills))].filter((s) => !s.includes(':'));
  const plugins = Object.fromEntries(map.rules.flatMap((r) => r.skills).filter((s) => s.includes(':')).map((s) => [`${s.split(':')[0]}@m`, true]));
  withWorld({ map, skills: bare, plugins }, ({ run }) => {
    for (const rule of map.rules) {
      const word = rule.triggers[0].replace(/\*$/, '');
      const text = note(run(prompt(word)));
      assert.ok(text.includes(rule.type) && text.includes(rule.skills[0]), `${rule.type}: ${text}`);
    }
    assert.equal(note(run(prompt('yes'))), '');
    assert.equal(note(run(prompt('continue'))), '');
    // Words that must not trip a rule by accident.
    assert.match(note(run(prompt('rename the special format helper'))), FALLBACK);
  });
});
