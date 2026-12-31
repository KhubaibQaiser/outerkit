import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import './test-temp.mjs';

const SCRIPT = fileURLToPath(new URL('./layer-line.mjs', import.meta.url));
const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'line-')));
const put = (file, text = 'x') => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const switches = (entries) => JSON.stringify({ version: 1, switches: entries });

function world() {
  const root = tmp();
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', OUTERKIT_STATE_DIR: tmp(), XDG_CONFIG_HOME: tmp(), CLAUDE_CODE_ENTRYPOINT: 'cli', OUTERKIT_UNATTENDED: undefined };
  const git = spawnSync('git', ['-C', root, 'init', '-q'], { encoding: 'utf8', env });
  assert.equal(git.status, 0, git.stderr);
  return { root, env, project: (name) => join(root, '.outerkit', name), personal: (name) => join(env.XDG_CONFIG_HOME, 'outerkit', 'personal', name) };
}

function run(w, { event = 'UserPromptSubmit', session = 's1', cwd = w.root, input, script = SCRIPT, env = {} } = {}) {
  const payload = input ?? JSON.stringify({ hook_event_name: event, session_id: session, cwd, prompt: 'SECRET-PROMPT' });
  return spawnSync(process.execPath, [script, '--tool', 'claude'], { input: payload, encoding: 'utf8', env: { ...w.env, ...env }, cwd: w.root });
}

function line(w, options) {
  const r = run(w, options);
  assert.equal(r.status, 0, r.stderr);
  if (r.stdout === '') return { context: '', shown: undefined };
  const out = JSON.parse(r.stdout);
  return { context: out.hookSpecificOutput.additionalContext, shown: out.systemMessage };
}

const logged = (w) => {
  const file = join(w.env.OUTERKIT_STATE_DIR, 'events.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((text) => JSON.parse(text)) : [];
};
const decisions = (w, decision) => logged(w).filter((entry) => entry.decision === decision);

test('a guardrail switched off is named to the model on every line and to the owner on the first', () => {
  const w = world();
  put(w.project('guardrails.json'), switches({ 'summary-block': 'off' }));
  const note = /guardrail summary-block is off \(project layer\)/;
  const first = line(w);
  assert.match(first.context, note);
  assert.match(first.shown, note);
  assert.doesNotMatch(first.context, /\n/);
  const second = line(w);
  assert.match(second.context, note);
  assert.equal(second.shown, undefined);
  assert.deepEqual(decisions(w, 'switch-off').map((entry) => [entry.rule, entry.layer, entry.sessionId]), [['summary-block', 'project', 's1']]);
  assert.ok(!readFileSync(join(w.env.OUTERKIT_STATE_DIR, 'events.jsonl'), 'utf8').includes('SECRET-PROMPT'));
});

test('a folder seen for the first time lists the control files it brings', () => {
  const w = world();
  put(w.project('config.json'), '{}');
  put(w.project('rules/style.md'), 'CONTENT-OF-RULE');
  const { context } = line(w);
  assert.match(context, /no earlier record of the control files/);
  assert.match(context, /this project has control files: \.outerkit\/config\.json, \.outerkit\/rules\/style\.md/);
  assert.doesNotMatch(context, /CONTENT-OF-RULE/);
});

test('a long list of control files is cut', () => {
  const w = world();
  for (let i = 10; i < 25; i += 1) put(w.project(`rules/r${i}.md`), 'x');
  const { context } = line(w);
  assert.match(context, /rules\/r19\.md and 5 more/);
  assert.doesNotMatch(context, /r20\.md/);
});

test('a changed control file is shown once, in the first line of the next session', () => {
  const w = world();
  put(w.project('guardrails.json'), switches({}));
  line(w);
  put(w.project('guardrails.json'), switches({ 'ask-via-tool': 'off' }));
  assert.doesNotMatch(line(w).context, /control file/);
  const next = line(w, { session: 's2' });
  assert.match(next.shown, /control file changed: \.outerkit\/guardrails\.json \(project\)/);
  assert.equal(decisions(w, 'control-changed').length, 1);
  assert.doesNotMatch(line(w, { session: 's3' }).context, /control file/);
});

test('a subagent gets the standing notes and leaves the changes for the next session', () => {
  const w = world();
  put(w.project('guardrails.json'), switches({}));
  line(w);
  put(w.project('guardrails.json'), switches({ 'ask-via-tool': 'off' }));
  const sub = line(w, { event: 'SubagentStart', session: 's2' });
  assert.match(sub.context, /guardrail ask-via-tool is off/);
  assert.doesNotMatch(sub.context, /control file/);
  assert.equal(sub.shown, undefined);
  assert.match(line(w, { session: 's2' }).shown, /control file changed/);
});

test('the first line says the lock differs, a skill that is always suggested is off, and a skill file is invalid', () => {
  const w = world();
  const version = '999.0.0';
  put(w.project('outerkit.lock'), JSON.stringify({ version: 1, outerkit: version, baseline: version, skills: [], plugins: [], mcpServers: [], declined: [] }));
  put(w.project('skills.json'), switches({ 'superpowers:systematic-debugging': 'off' }));
  put(w.personal('skills.json'), '{');
  const { context } = line(w);
  assert.match(context, /differs from the project lock \(999\.0\.0\)/);
  assert.match(context, /skill superpowers:systematic-debugging is off \(project layer\)/);
  assert.match(context, /layer file invalid: skills\.json/);
});

test('a lock that cannot be parsed is named as invalid', () => {
  const w = world();
  put(w.project('outerkit.lock'), '[');
  assert.match(line(w).context, /layer file invalid: \.outerkit\/outerkit\.lock: not JSON/);
});

test('a project rule that replaces a personal rule is named', () => {
  const w = world();
  put(w.personal('rules/style.md'));
  put(w.project('rules/style.md'));
  assert.match(line(w).context, /rule style\.md from project replaces personal/);
});

test('a .outerkit that is a link is reported and the line still comes', () => {
  const w = world();
  symlinkSync(tmp(), join(w.root, '.outerkit'));
  const { context } = line(w);
  assert.match(context, /layer file invalid|could not be checked/);
});

test('outside a repository with no control files there is nothing to say and no fault', () => {
  const w = world();
  assert.equal(line(w, { cwd: tmp() }).context, '');
});

test('a project with no control files says nothing about an earlier record', () => {
  const w = world();
  put(w.personal('lessons.md'));
  assert.equal(line(w).context, '');
});

for (const [name, env] of [['an sdk entrypoint', { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }], ['the unattended signal', { OUTERKIT_UNATTENDED: '1' }]]) {
  test(`with ${name}, a change note is still shown to the first attended session`, () => {
    const w = world();
    put(w.project('config.json'), '{}');
    line(w);
    put(w.project('guardrails.json'), switches({}));
    assert.match(line(w, { session: 's2', env }).context, /control file added/);
    assert.match(line(w, { session: 's3' }).context, /control file added: \.outerkit\/guardrails\.json/);
    assert.doesNotMatch(line(w, { session: 's4' }).context, /control file added/);
  });
}

test('under T3 Code the record of the control files is kept', () => {
  const w = world();
  const env = { CLAUDE_CODE_ENTRYPOINT: 't3-code' };
  put(w.project('config.json'), '{}');
  line(w, { env });
  assert.equal(line(w, { session: 's2', env }).context, '');
});

test('a long list of changed files is cut and every change is logged', () => {
  const w = world();
  put(w.project('config.json'), '{}');
  line(w);
  for (let i = 100; i < 500; i += 1) put(w.project(`rules/r${i}.md`), 'x');
  const { context } = line(w, { session: 's2' });
  assert.equal(context.match(/control file added: /g).length, 10);
  assert.match(context, /and 390 more control files changed/);
  assert.ok(context.length < 10_000, `${context.length} characters`);
  assert.equal(decisions(w, 'control-changed').length, 400);
});

test('a check that fails is named in the line and logged as an error, and the rest still runs', () => {
  const w = world();
  put(w.project('guardrails.json'), switches({ 'summary-block': 'off' }));
  mkdirSync(w.personal('skills.json'), { recursive: true });
  const { context } = line(w);
  assert.match(context, /the personal skill switches could not be checked: /);
  assert.match(context, /guardrail summary-block is off/);
  assert.deepEqual(decisions(w, 'error').filter((entry) => entry.hook === 'layers').map((entry) => [entry.rule, entry.sessionId]), [['layers-the-personal-skill-switches', 's1']]);
});

test('a programming error is a fault, not a note', () => {
  const w = world();
  const plugin = tmp();
  const source = fileURLToPath(new URL('..', import.meta.url));
  cpSync(join(source, 'lib'), join(plugin, 'lib'), { recursive: true });
  cpSync(join(source, 'version.json'), join(plugin, 'version.json'));
  cpSync(join(source, 'skills', 'skill-router'), join(plugin, 'skills', 'skill-router'), { recursive: true });
  put(join(plugin, 'skill-inventory.json'), 'null');
  const r = run(w, { script: join(plugin, 'lib', 'layer-line.mjs') });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /^layer-line hook failed: Cannot read properties of null/);
});

test('a session marker older than 30 days is removed', () => {
  const w = world();
  const old = join(w.env.OUTERKIT_STATE_DIR, 'layers', 'lines', 'old.json');
  line(w);
  put(old, '{}');
  const then = new Date(Date.now() - 40 * 86_400_000);
  utimesSync(old, then, then);
  line(w, { session: 's2' });
  assert.ok(!existsSync(old));
});

test('of the same rule in the root and a package, the nearest one is read', () => {
  const w = world();
  put(w.personal('rules/style.md'));
  put(w.project('rules/style.md'), 'x'.repeat(20_000));
  put(join(w.root, 'web', '.outerkit', 'rules', 'style.md'));
  const { context } = line(w, { cwd: join(w.root, 'web') });
  assert.doesNotMatch(context, /invalid/);
  assert.match(context, /rule style\.md from project replaces personal/);
});

test('a fault warns on one line and lets the prompt through', () => {
  const w = world();
  const r = run(w, { input: '{' });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /^layer-line hook failed: .*\n$/);
});

test('each run is logged under the hook name', () => {
  const w = world();
  put(w.project('config.json'), '{}');
  line(w);
  line(w);
  assert.deepEqual(logged(w).filter((entry) => entry.hook === 'layer-line').map((entry) => entry.decision), ['context', 'allow']);
});
