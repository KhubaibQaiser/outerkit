import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { newViolations } from '../../../lib/quality-guard.mjs';
import { analyze, guard } from './web-security.mjs';
import '../../../lib/test-temp.mjs';

process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const script = fileURLToPath(new URL('./web-security.mjs', import.meta.url));
const rules = (text) => analyze(text).map((v) => `${v.line} ${v.rule}`);

test('HTML built from data is flagged', () => {
  for (const code of [
    '<p dangerouslySetInnerHTML={{ __html: note }} />',
    '<p dangerouslySetInnerHTML={html} />',
    'h("p", { dangerouslySetInnerHTML: { __html: note } });',
    "<p dangerouslySetInnerHTML={{ __html: '<b>' + name }} />",
    'el.innerHTML = note;',
    'el.innerHTML += "<b>" + name;',
    'el.outerHTML = `<b>${name}</b>`;',
    'el.insertAdjacentHTML("beforeend", note);',
    'document.write(note);',
    'document.writeln(note);',
    'el.setHTMLUnsafe(note);',
    'range.createContextualFragment(note);',
    "el.innerHTML =\n  '<ul>'\n  + rows.join('')\n  + '</ul>';",
    "el.innerHTML = '<b>'\n  + name;",
    "<p dangerouslySetInnerHTML={{ __html: ''\n  + note }} />",
    "el.insertAdjacentHTML('beforeend', '<li>'\n  + name);",
    'el.innerHTML ||= note;',
    'el.innerHTML ??= note;',
    'frame.srcdoc = note;',
    '<iframe srcDoc={note} />',
  ]) assert.deepEqual(rules(`ok();\n${code}`), ['2 html-from-data'], code);
});

test('fixed HTML, reads, comparisons and lookalikes pass', () => {
  for (const code of [
    "<p dangerouslySetInnerHTML={{ __html: '<b>Hi</b>' }} />",
    '<p dangerouslySetInnerHTML={{ __html: `<b>Hi</b>` }} />',
    'el.innerHTML = "";',
    'el.innerHTML = `<b>Hi</b>`;',
    'el.insertAdjacentHTML("beforeend", "<hr>");',
    'document.write("<hr>");',
    'const html = el.innerHTML;',
    'if (el.innerHTML === note) ok();',
    'el.textContent = note;',
    'const s = "el.innerHTML = note";',
    '// el.innerHTML = note',
    'el.setHTML(note);',
    'el.innerHTML = "<hr>"\nnext();',
    'el.innerHTML =\n  "<hr>";',
    'type P = { dangerouslySetInnerHTML: { __html: string } };',
    'const p = { dangerouslySetInnerHTML: undefined };',
    '<iframe srcDoc="<hr>" />',
    "<iframe srcDoc={'<hr>'} />",
    'const srcDoc = load();',
    '<iframe srcDoc={undefined} />',
  ]) assert.deepEqual(rules(code), [], code);
});

test('a token, password or secret in browser storage is flagged', () => {
  for (const code of [
    "localStorage.setItem('accessToken', t);",
    'window.sessionStorage.setItem("app.jwt", t);',
    'localStorage.setItem(TOKEN_KEY, t);',
    "localStorage.setItem('auth-tokens', t);",
    "globalThis.localStorage.setItem('user_password', p);",
    'localStorage.accessToken = t;',
    "sessionStorage['client-secret'] = s;",
    "localStorage?.setItem('accessToken', t);",
    "localStorage.setItem('tokens', t);",
  ]) assert.deepEqual(rules(code), ['1 token-in-storage'], code);
});

test('other storage keys, reads and removals pass', () => {
  for (const code of [
    "localStorage.setItem('theme', t);",
    "localStorage.setItem('design-tokens', t);",
    "localStorage.setItem('tokenizer', t);",
    "localStorage.setItem('theme', token);",
    "localStorage.removeItem('accessToken');",
    "localStorage.getItem('accessToken');",
    'if (localStorage.accessToken === t) ok();',
  ]) assert.deepEqual(rules(code), [], code);
});

test('text run as code is flagged, and lookalikes pass', () => {
  for (const code of ['eval(text);', 'eval?.(text);', 'window.eval(text);', "new Function('a', body);"]) assert.deepEqual(rules(code), ['1 code-from-text'], code);
  for (const code of ['redis.eval(script);', 'page.$eval("a", f);', 'evaluate(x);', 'const f = "eval(x)";', 'new FunctionList();']) assert.deepEqual(rules(code), [], code);
});

test('a comment waives nothing', () => {
  assert.deepEqual(rules('// allow html-from-data: cleaned above\nel.innerHTML = note;'), ['2 html-from-data']);
});

test('only what the change adds counts', () => {
  const old = 'el.innerHTML = note;\n';
  assert.deepEqual(newViolations(guard, 'a.ts', old, `ok();\n${old}`), []);
  assert.equal(newViolations(guard, 'a.ts', old, `${old}el.innerHTML = other;\n`).length, 1);
});

test('it reads source files only', () => {
  const reads = (path) => guard.files(path.split('/').pop(), path);
  for (const p of ['/r/src/a.ts', '/r/app/page.tsx', '/r/a.mjs']) assert.ok(reads(p), p);
  for (const p of ['/r/a.test.tsx', '/r/a.d.ts', '/r/node_modules/x/a.js', '/r/.next/a.js', '/r/a.md']) assert.ok(!reads(p), p);
});

test('the guard passes on its own source', () => {
  assert.deepEqual(analyze(readFileSync(script, 'utf8')), []);
});

test('the edit hook blocks an added hit and passes an old one', () => {
  const root = mkdtempSync(join(tmpdir(), 'ws-'));
  const file = join(root, 'a.tsx');
  writeFileSync(file, 'el.innerHTML = note;\n');
  const hook = (originalFile) => spawnSync(process.execPath, [script, '--hook'], { encoding: 'utf8', input: JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: file }, tool_response: { originalFile } }) });
  const added = hook(null);
  assert.equal(added.status, 2);
  assert.match(added.stderr, /a\.tsx:1 html-from-data/);
  assert.equal(hook('el.innerHTML = note;\n').status, 0);
});

test('the commit gate denies an added hit and fails closed on a broken call', () => {
  const root = mkdtempSync(join(tmpdir(), 'ws-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  assert.equal(spawnSync('git', ['-C', root, 'init', '-q'], { env }).status, 0);
  writeFileSync(join(root, 'a.ts'), 'eval(text);\n');
  const gate = (input) => spawnSync(process.execPath, [script, '--commit-hook'], { encoding: 'utf8', env, input });
  const denied = gate(JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git add -A && git commit -m x' } }));
  assert.match(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecisionReason, /a\.ts:1 code-from-text/);
  assert.equal(gate('not json').status, 2);
});
