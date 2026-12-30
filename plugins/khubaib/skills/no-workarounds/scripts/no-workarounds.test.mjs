// Tests for the no-workarounds guard. Run: node --test plugins/khubaib/skills/no-workarounds/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { newViolations } from '../../../lib/quality-guard.mjs';
import { analyze, guard } from './no-workarounds.mjs';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const script = fileURLToPath(new URL('./no-workarounds.mjs', import.meta.url));
const lines = (text) => analyze(text).map((v) => v.line);

test('each blocked pattern is flagged on its line', () => {
  assert.deepEqual(lines("import { unstable_cache } from 'next/cache';"), [1]);
  assert.deepEqual(lines('<View unstable_nativeProps={p} />'), [1]);
  assert.deepEqual(lines('ok();\nconst a = x as any;'), [2]);
  assert.deepEqual(lines('const a = (x as   any).y;'), [1]);
  assert.deepEqual(lines('const a = x as unknown as Foo;'), [1]);
  assert.deepEqual(lines('// @ts-ignore\nf();'), [1]);
  assert.deepEqual(lines('/* @ts-nocheck */'), [1]);
  assert.deepEqual(lines('//@ts-nocheck'), [1]);
  assert.deepEqual(lines('/* eslint-disable */\nf();'), [1]);
  assert.deepEqual(lines('f(); // eslint-disable-line no-console'), [1]);
  assert.deepEqual(lines('// eslint-disable-next-line no-console\nf();'), [1]);
  assert.deepEqual(lines('/**\n * eslint-disable foo\n */'), [2]);
  assert.deepEqual(lines('// @ts-expect-error\nf();'), [1]);
  assert.deepEqual(lines('/* @ts-expect-error */\nf();'), [1]);
  assert.deepEqual(lines('// @ts-expect-error:   \nf();'), [1]);
});

test('every hit names the rule and the token', () => {
  const [v] = analyze('const a = x as any;');
  assert.equal(v.rule, 'no-workaround');
  assert.match(v.detail, /^as any: const a = x as any;/);
  assert.match(analyze('const a = unstable_x();')[0].detail, /^unstable API \(unstable_x\)/);
});

test('@ts-expect-error is flagged, with or without a reason, since no comment waives it', () => {
  assert.deepEqual(lines('// @ts-expect-error the lib types lag behind\nf();'), [1]);
  assert.deepEqual(lines('// @ts-expect-error: lib types lag\nf();'), [1]);
  assert.deepEqual(lines('/* @ts-expect-error - lib types lag */\nf();'), [1]);
});

test('lookalikes, strings and prose pass', () => {
  assert.deepEqual(lines('const has = "unstable_ and as any and @ts-ignore";'), []);
  assert.deepEqual(lines('const t = `as unknown as ${x}`;'), []);
  assert.deepEqual(lines('const my_unstable_thing = 1; const unstableFoo = 2;'), []);
  assert.deepEqual(lines('const a = x as unknown;\nconst b = x as anyOne;\nconst alias = canyon;'), []);
  assert.deepEqual(lines('// we never use @ts-ignore here\n// prose: as any is banned'), []);
  assert.deepEqual(lines('// eslint-enable\n// ts-expect-error is fine'), []);
});

test('an allow comment waives nothing', () => {
  assert.deepEqual(lines('const a = x as any; // allow no-workaround: lib types lag https://example.com/docs/types'), [1]);
  assert.deepEqual(lines('// allow no-workaround: documented opt-out http://example.com/docs\nconst a = x as any;'), [2]);
  assert.deepEqual(lines('// allow no-workaround: https://example.com/docs\n// eslint-disable-next-line foo\nf();'), [2]);
  assert.deepEqual(lines('// allow no-workaround: why https://example.com\nconst a = x as any;\nconst b = y as any;'), [2, 3]);
});

test('test, config and generated files are read for ESLint disables; declarations, folders and non-source files are skipped', () => {
  for (const [name, path, read] of [
    ['a.ts', '/p/src/a.ts', true],
    ['a.tsx', '/p/src/a.tsx', true],
    ['a.mjs', '/p/a.mjs', true],
    ['a.test.ts', '/p/a.test.ts', true],
    ['a.spec.tsx', '/p/a.spec.tsx', true],
    ['a.generated.ts', '/p/a.generated.ts', true],
    ['a.gen.ts', '/p/a.gen.ts', true],
    ['a.d.ts', '/p/a.d.ts', false],
    ['a.min.js', '/p/a.min.js', false],
    ['a.ts', '/p/__tests__/a.ts', true],
    ['a.ts', '/p/__mocks__/a.ts', true],
    ['a.ts', '/p/src/generated/a.ts', true],
    ['a.ts', '/p/node_modules/x/a.ts', false],
    ['eslint.config.js', '/p/eslint.config.js', true],
    ['pnpm-lock.yaml', '/p/pnpm-lock.yaml', false],
    ['package-lock.json', '/p/package-lock.json', false],
    ['README.md', '/p/README.md', false],
    ['rule.md', '/p/docs/rule.md', false],
  ]) assert.equal(guard.files(name, path), read, path);
});

test('an ESLint disable is never waived, even with an allow comment and a docs link', () => {
  const ok = 'https://react.dev/reference/react/useEffect';
  assert.deepEqual(lines(`// allow no-workaround: effect needs its deps omitted ${ok}\n// eslint-disable-next-line react-hooks/exhaustive-deps\nf();`), [2]);
  assert.deepEqual(lines(`// allow no-workaround: why ${ok}\n/* eslint-disable */\nf();`), [2]);
  assert.deepEqual(lines(`f(); // allow no-workaround: why ${ok}\nf(); // eslint-disable-line no-console`), [2]);
});

test('@ts-ignore and @ts-nocheck are never waived either', () => {
  const ok = 'https://www.typescriptlang.org/docs/handbook/2/type-checking-javascript-files.html';
  assert.deepEqual(lines(`// allow no-workaround: lib types lag ${ok}\n// @ts-ignore\nf();`), [2]);
  assert.deepEqual(lines(`// allow no-workaround: lib types lag ${ok}\n// @ts-nocheck\nf();`), [2]);
});

test('test, config and generated files get the ESLint disable check only', () => {
  const disable = '// eslint-disable-next-line no-console\nf();';
  assert.deepEqual(analyze(disable, '/p/src/a.test.ts').map((v) => v.line), [1], 'a test file');
  assert.deepEqual(analyze(disable, '/p/eslint.config.ts').map((v) => v.line), [1], 'an ESLint config');
  assert.deepEqual(analyze('/* eslint-disable */', '/p/eslint.config.mjs').map((v) => v.line), [1], 'a file-wide disable');
  assert.deepEqual(analyze('// @ts-ignore\nf();', '/p/src/a.test.ts'), [], 'other rules still skip a test file');
  assert.deepEqual(analyze('const a = x as any;', '/p/eslint.config.ts'), [], 'other rules still skip a config');
  assert.deepEqual(analyze('const a = x as any;', '/p/src/a.ts').map((v) => v.line), [1], 'source files get every rule');
});

test('a file that says it is generated gets the ESLint disable check only', () => {
  assert.deepEqual(lines('// @generated by codegen\nconst a = x as any;'), [], 'other rules still skip it');
  assert.deepEqual(lines('// @generated\n/* eslint-disable */\nf();'), [2], 'an ESLint disable is still checked');
  assert.deepEqual(lines('// note: do not edit lightly\n// eslint-disable-next-line x\nf();'), [2], 'a prose marker is still checked');
  assert.deepEqual(lines('/* eslint-disable */\n// This file is auto-generated. Do not edit.\nconst a = x as any;'), [1]);
  assert.deepEqual(lines('// DO NOT EDIT\n// @ts-ignore\nf();'), [], 'a type-checker suppression is not checked there');
});

test('a test or generated folder gets the ESLint disable check only', () => {
  const disable = '// eslint-disable-next-line no-console\nf();';
  assert.deepEqual(analyze(disable, '/p/__tests__/b.ts').map((v) => v.line), [1]);
  assert.deepEqual(analyze(disable, '/p/src/generated/b.ts').map((v) => v.line), [1]);
  assert.deepEqual(analyze('const a = x as any;', '/p/__mocks__/b.ts'), []);
  assert.equal(guard.files('b.ts', '/p/node_modules/x/b.ts'), false, 'installed code is still skipped');
  assert.equal(guard.files('b.ts', '/p/coverage/b.ts'), false, 'coverage output is still skipped');
});

test('only added lines count: an old hit, a moved hit and a removed hit are not flagged', () => {
  const view = (before, after) => newViolations(guard, 'a.ts', before, after, '/a.ts').map((v) => v.line);
  const old = 'const a = x as any;\n';
  assert.deepEqual(view(old, `${old}f();\n`), [], 'an old hit stays old');
  assert.deepEqual(view(old, `f();\n${old}`), [], 'a moved hit stays old');
  assert.deepEqual(view(old, 'f();\n'), [], 'a removed hit is not flagged');
  assert.deepEqual(view('f();\n', 'f();\nconst b = y as any;\n'), [2], 'an added hit is flagged');
  assert.deepEqual(view(old, `${old}${old}`), [2], 'a copy of an old hit is a new one');
  assert.deepEqual(view(null, old), [1], 'a new file is all added');
});

test('as a hook it blocks an added hit with exit 2, passes an old one and a markdown file', () => {
  const root = mkdtempSync(join(tmpdir(), 'nw-'));
  const file = join(root, 'a.ts');
  writeFileSync(file, 'const a = x as any;\n');
  const call = (path, originalFile) => spawnSync(process.execPath, [script, '--hook'], { encoding: 'utf8', input: JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: path }, tool_response: { originalFile } }) });
  const added = call(file, null);
  assert.equal(added.status, 2);
  assert.match(added.stderr, /khubaib:no-workarounds/);
  assert.match(added.stderr, /a\.ts:1 no-workaround: as any/);
  assert.match(added.stderr, /There is no waiver/);
  assert.doesNotMatch(added.stderr, /allow <rule>/);
  assert.equal(call(file, 'const a = x as any;\n').status, 0);
  const doc = join(root, 'notes.md');
  writeFileSync(doc, 'Do not write "unstable_" or `as any` or @ts-ignore.\n');
  assert.equal(call(doc, null).status, 0);
  const broken = spawnSync(process.execPath, [script, '--hook'], { encoding: 'utf8', input: 'not json' });
  assert.equal(broken.status, 1);
});

test('as a commit gate it denies a commit that adds a hit, ignores markdown and fails closed on a broken call', () => {
  const root = mkdtempSync(join(tmpdir(), 'nw-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  assert.equal(spawnSync('git', ['-C', root, 'init', '-q'], { env }).status, 0);
  writeFileSync(join(root, 'notes.md'), 'unstable_ as any @ts-ignore\n');
  const gate = (input) => spawnSync(process.execPath, [script, '--commit-hook'], { encoding: 'utf8', env, input });
  const commit = JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git add -A && git commit -m x' } });
  assert.equal(gate(commit).stdout, '', 'markdown alone passes');
  writeFileSync(join(root, 'a.ts'), '// @ts-ignore\nf();\n');
  const denied = gate(commit);
  assert.equal(denied.status, 0);
  const out = JSON.parse(denied.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /a\.ts:1 no-workaround: @ts-ignore/);
  assert.equal(gate(JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git status' } })).stdout, '');
  assert.equal(gate('not json').status, 2);
});

test('the guard source passes its own check', () => {
  assert.deepEqual(analyze(readFileSync(script, 'utf8')), []);
  assert.equal(spawnSync(process.execPath, [script, '--files', script], { encoding: 'utf8' }).status, 0);
});

test('as a commit gate it judges a renamed file by the rules of its new path', () => {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const decide = (from, to, command = 'git commit -m x') => {
    const root = mkdtempSync(join(tmpdir(), 'nw-'));
    const git = (...args) => assert.equal(spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', `user.email=${['t', 'example.invalid'].join('@')}`, ...args], { env }).status, 0, args.join(' '));
    git('init', '-q');
    writeFileSync(join(root, from), 'const a = x as any;\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    git('mv', from, to);
    return spawnSync(process.execPath, [script, '--commit-hook'], { encoding: 'utf8', env, input: JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command } }) });
  };
  for (const from of ['price.test.tsx', 'price.config.ts', 'price.txt']) assert.match(decide(from, 'price.tsx').stdout, /price\.tsx:1 no-workaround/, from);
  const r = decide('a.ts', 'b.ts');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '', 'an old line between two checked paths stays quiet');
  const gone = decide('a.ts', 'b.ts', 'git -C not-yet commit -m x');
  assert.equal(gone.status, 2);
  assert.match(gone.stderr, /does not exist/);
});
