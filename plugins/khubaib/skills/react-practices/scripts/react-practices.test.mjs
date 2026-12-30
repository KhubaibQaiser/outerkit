// Tests for the React practices guard. Run: node --test plugins/khubaib/skills/react-practices/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { read } from '../../../lib/host.mjs';
import {
  checkHookInput as checkHook,
  findArbitraryClasses,
  findComponentHookViolations,
  findMultipleComponents,
  isReactRepo,
  isReactTarget,
  newViolations,
} from './react-practices.mjs';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

// The check takes the input as the host edge reads it; these tests build Claude Code's raw input.
const checkHookInput = (raw) => checkHook(read('claude', JSON.stringify(raw)));

const script = fileURLToPath(new URL('./react-practices.mjs', import.meta.url));
const REACT_PKG = JSON.stringify({ dependencies: { react: '19.0.0' } });
const yes = () => true;
const no = () => false;

function tempRepo(files) {
  const root = mkdtempSync(join(tmpdir(), 'rp-'));
  for (const [name, text] of Object.entries(files)) {
    const path = join(root, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
  }
  return root;
}

/** Run the hook as Claude Code does: the payload on stdin. */
function runHook(payload) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [script, '--hook'], { input, encoding: 'utf8' });
}

/** A PostToolUse payload shaped like the one Claude Code 2.1 sends (captured from a live run). */
function editCall(root, file, originalFile, extra = {}) {
  return {
    cwd: root,
    hook_event_name: 'PostToolUse',
    tool_name: 'Edit',
    tool_input: { file_path: join(root, file), old_string: 'x', new_string: 'y', replace_all: false, ...extra },
    tool_response: { filePath: join(root, file), originalFile },
  };
}

function writeCall(root, file, content, originalFile) {
  return {
    cwd: root,
    hook_event_name: 'PostToolUse',
    tool_name: 'Write',
    tool_input: { file_path: join(root, file), content },
    tool_response: { type: originalFile === null ? 'create' : 'update', filePath: join(root, file), content, originalFile },
  };
}

test('isReactRepo: react or next in package.json, or a next config', () => {
  assert.equal(isReactRepo(tempRepo({ 'package.json': REACT_PKG })), true);
  assert.equal(isReactRepo(tempRepo({ 'package.json': JSON.stringify({ devDependencies: { next: '16.0.0' } }) })), true);
  assert.equal(isReactRepo(tempRepo({ 'next.config.ts': 'export default {};' })), true);
  assert.equal(isReactRepo(tempRepo({ 'package.json': JSON.stringify({ dependencies: { zod: '4.0.0' } }) })), false);
  assert.equal(isReactRepo(tempRepo({})), false);
  assert.throws(() => isReactRepo(tempRepo({ 'package.json': '{ broken' })), /package\.json is not valid JSON/);
});

test('isReactTarget: a react file is always checked, other files only in a react repo or when they import react', () => {
  assert.equal(isReactTarget('a/card.tsx', '', no), true);
  assert.equal(isReactTarget('a/card.jsx', '', no), true);
  assert.equal(isReactTarget('lib/date.ts', 'export const x = 1;', no), false);
  assert.equal(isReactTarget('lib/hook.ts', "import { useState } from 'react';", no), true);
  assert.equal(isReactTarget('lib/hook.ts', "import Link from 'next/link';", no), true);
  assert.equal(isReactTarget('lib/date.ts', 'export const x = 1;', yes), true);
  assert.equal(isReactTarget('README.md', '', yes), false);
  assert.equal(isReactTarget('card.test.tsx', '', yes), false);
  assert.equal(isReactTarget('types.d.ts', '', yes), false);
  assert.equal(isReactTarget('next.config.ts', '', yes), false);
});

test('isReactTarget reads the repo only when it has to', () => {
  const boom = () => assert.fail('package.json should not be read');
  assert.equal(isReactTarget('README.md', '', boom), false);
  assert.equal(isReactTarget('card.tsx', '', boom), true);
});

test('findArbitraryClasses flags bracket values and properties, not scale classes', () => {
  assert.deepEqual(findArbitraryClasses('<p className="text-[11px] font-bold" />'), ['text-[11px]']);
  assert.deepEqual(findArbitraryClasses('"md:h-[190.6px]"'), ['md:h-[190.6px]']);
  assert.deepEqual(findArbitraryClasses('"[content-visibility:auto] p-2"'), ['[content-visibility:auto]']);
  assert.deepEqual(findArbitraryClasses('"grid-cols-[minmax(0,1fr)_auto]"'), ['grid-cols-[minmax(0,1fr)_auto]']);
  assert.deepEqual(findArbitraryClasses('"hover:!-mt-[2px] max-md:[transform:translateY(1px)]"'), ['hover:!-mt-[2px]', 'max-md:[transform:translateY(1px)]']);
  assert.deepEqual(findArbitraryClasses('"grid gap-3 text-13 gap-y-0.75 w-1/2 bg-black/50"'), []);
});

test('findArbitraryClasses ignores brackets in plain code, comments and regex literals', () => {
  assert.deepEqual(findArbitraryClasses('throw new Error("Row [index] is missing")'), []);
  assert.deepEqual(findArbitraryClasses('const first = items[0];'), []);
  assert.deepEqual(findArbitraryClasses('// was text-[11px] before the token\nconst a = 1;'), []);
  assert.deepEqual(findArbitraryClasses('/* old: w-[1px] */ const a = 1;'), []);
  assert.deepEqual(findArbitraryClasses('const ok = /a-[0-9]+/.test(s) && s.replace(/x-[a-z]/g, "");'), []);
  assert.deepEqual(findArbitraryClasses('const url = "https://example.com"; const c = "w-[1px]";'), ['w-[1px]']);
});

test('arbitrary variants pass, an arbitrary value after a variant still counts', () => {
  const variants = '"data-[state=open]:border-accent aria-[current=page]:text-accent has-[[aria-invalid=true]]:border-overdue min-[400px]:p-2 [&>p]:mt-2"';
  assert.deepEqual(findArbitraryClasses(variants), []);
  assert.deepEqual(findArbitraryClasses('"forced-colors:text-[HighlightText] data-[state=open]:w-[1px]"'), ['forced-colors:text-[HighlightText]', 'data-[state=open]:w-[1px]']);
});

test('a child-selector variant keeps the class whole, so the utility after it is still checked', () => {
  assert.deepEqual(findArbitraryClasses('<div className="[&>svg]:text-[11px] [&>*]:p-[3px] [&>svg]:[transform:none] [&>p]:mt-2">'), [
    '[&>svg]:text-[11px]',
    '[&>*]:p-[3px]',
    '[&>svg]:[transform:none]',
  ]);
});

test('comment markers inside strings, and a // comment before a block comment, hide nothing', () => {
  const doc = '// see src/*.ts\nexport function P() { return <p className="gap-[3px]" />; }\n/** doc */\n';
  assert.deepEqual(findArbitraryClasses(doc), ['gap-[3px]']);
  assert.deepEqual(findArbitraryClasses('const a = "x /* "; const c = "w-[1px]"; /* h-[2px] */'), ['w-[1px]']);
  assert.deepEqual(findArbitraryClasses("<p>Don't</p>\nconst c = 'w-[1px]'; // h-[2px]\n"), ['w-[1px]']);
});

test('findMultipleComponents counts top-level components of every common shape', () => {
  assert.deepEqual(findMultipleComponents('export function A() {}\nfunction B() {}\n'), ['A', 'B']);
  assert.deepEqual(findMultipleComponents('export function A(p) { return helper(p); }\nfunction helper(n) { return n; }\n'), ['A']);
  assert.deepEqual(findMultipleComponents('export const Card = memo(function Card() { return null; });\n'), ['Card']);
  assert.deepEqual(findMultipleComponents('export default async function Page() {}\n'), ['Page']);
  assert.deepEqual(findMultipleComponents('export const Row = props => <tr />;\n'), ['Row']);
  assert.deepEqual(findMultipleComponents('export const Field = forwardRef<HTMLInputElement, Props>((p, ref) => null);\n'), ['Field']);
  assert.deepEqual(findMultipleComponents('export const Page = async () => null;\n'), ['Page']);
});

test('findMultipleComponents skips constants in capitals and counts generic arrows', () => {
  assert.deepEqual(findMultipleComponents('export const MAX = (1 + 2) * 3;\nexport const API_URL = (x) => x;\n'), []);
  assert.deepEqual(findMultipleComponents('export const List = <T,>(p: Props<T>) => null;\n'), ['List']);
});

test('a .ts file has no components, so PascalCase factories in a util never block', () => {
  const util = 'export const Schema = (v) => v;\nexport const Config = (p) => p;\nexport function Pick() { useMemo(() => 1, []); }\n';
  assert.deepEqual(newViolations('lib/schemas.ts', null, util), []);
  assert.equal(newViolations('lib/schemas.tsx', null, util).length, 3, 'the same text in a .tsx is three components; the hook passes in a file this small');
});

test('findComponentHookViolations allows plain state and use- module hooks, flags the rest', () => {
  assert.deepEqual(
    findComponentHookViolations("import { useEffect } from 'react';\nexport function A() { useEffect(() => {}); }\n"),
    ['useEffect'],
  );
  assert.deepEqual(
    findComponentHookViolations(
      "import { useState } from 'react';\nimport { useCards } from './use-cards';\nexport function A() { const [x] = useState<number>(0); useCards(); }\n",
    ),
    [],
  );
  assert.deepEqual(findComponentHookViolations("import { useThing } from './things';\nexport function A() { useThing(); }\n"), ['useThing']);
});

test('findComponentHookViolations allows aliased and default imports from a use- module', () => {
  const src = [
    "import useFoo from './use-foo';",
    "import { useBar as useBaz } from './use-bar';",
    "import useQux, { useQuux } from '@/features/x/use-qux';",
    'export function A() { useFoo(); useBaz(); useQux(); useQuux(); return null; }',
  ].join('\n');
  assert.deepEqual(findComponentHookViolations(src), []);
});

test('findComponentHookViolations catches React.useX and a hook written in the component file', () => {
  assert.deepEqual(findComponentHookViolations('export function A() { React.useEffect(() => {}); }\n'), ['useEffect']);
  const local = 'function useTicker() { return 1; }\nexport function A() { const t = useTicker(); return t; }\n';
  assert.deepEqual(findComponentHookViolations(local), ['useTicker']);
});

/** A component file with `hooks` logic hook calls, padded with JSX lines to `lines` non-blank lines. */
function component(hooks, lines) {
  const head = ["import { useRouter, usePathname, useSearchParams } from 'next/navigation';", 'export function Nav() {'];
  const calls = ['  const router = useRouter();', '  const path = usePathname();', '  const query = useSearchParams();'].slice(0, hooks);
  const tail = ['  return <nav />;', '}'];
  const pad = Array.from({ length: lines - head.length - calls.length - tail.length }, (_, i) => `  // line ${i}`);
  return [...head, ...calls, ...pad, ...tail, ''].join('\n');
}

test('a small component may call up to two logic hooks itself', () => {
  const hooks = (text) => newViolations('nav.tsx', null, text).filter((v) => v.rule === 'logic-hook-in-component').map((v) => v.name);
  assert.deepEqual(hooks(component(2, 40)), [], '40 non-blank lines and two hooks is small');
  assert.deepEqual(hooks(component(3, 40)), ['useRouter', 'usePathname', 'useSearchParams'], 'three hooks is not');
  assert.deepEqual(hooks(component(1, 41)), ['useRouter'], '41 non-blank lines is not');
  const blankLines = component(2, 40).replace(/\n/g, '\n\n');
  assert.deepEqual(hooks(blankLines), [], 'blank lines do not count');
});

test('a small component that grows past the limit owns its hooks from then on', () => {
  const added = newViolations('nav.tsx', component(2, 40), component(2, 41)).map((v) => v.name);
  assert.deepEqual(added, ['useRouter', 'usePathname']);
});

test('newViolations reports only what a change added', () => {
  const before = 'export function A() { return <p className="text-[11px]" />; }\n';
  const after = 'export function A() { return <p className="text-[11px] grid-cols-[1fr_auto]" />; }\n';
  assert.deepEqual(newViolations('a.tsx', before, after).map((v) => v.token), ['grid-cols-[1fr_auto]']);
  assert.deepEqual(newViolations('a.tsx', before, before), []);
  assert.equal(newViolations('a.tsx', null, after).length, 2, 'a new file owns every violation in it');
});

test('hook: an Edit is judged against the original file, so old violations pass', () => {
  const original = 'export function Card() {\n  const z = 1;\n  return <p className="w-[1px]" />;\n}\n';
  const after = 'export function Card() {\n  return <p className="w-[1px]" />;\n}\n';
  const root = tempRepo({ 'package.json': REACT_PKG, 'card.tsx': after });
  // Deleting a line, which an empty new_string does, keeps the old w-[1px] and adds nothing.
  assert.deepEqual(checkHookInput(editCall(root, 'card.tsx', original, { old_string: '  const z = 1;\n', new_string: '' })).violations, []);
  // replace_all and a new_string that appears more than once make no difference either.
  assert.deepEqual(checkHookInput(editCall(root, 'card.tsx', original, { new_string: 'w', replace_all: true })).violations, []);
});

test('hook: an Edit that adds a violation names only the new one', () => {
  const original = 'export function Card() { return <p className="text-[11px]" />; }\n';
  const after = 'export function Card() { return <p className="text-[11px] gap-[3px]" />; }\n';
  const root = tempRepo({ 'package.json': REACT_PKG, 'card.tsx': after });
  const result = checkHookInput(editCall(root, 'card.tsx', original));
  assert.deepEqual(result.violations.map((v) => v.token), ['gap-[3px]']);
  assert.equal(result.violations[0].file, 'card.tsx');
});

test('hook: a Write over an existing file keeps its old violations, a new file owns all of them', () => {
  const text = 'export function A() { return <p className="text-[11px]" />; }\n';
  const root = tempRepo({ 'package.json': REACT_PKG, 'a.tsx': text });
  assert.deepEqual(checkHookInput(writeCall(root, 'a.tsx', text, text)).violations, []);
  assert.equal(checkHookInput(writeCall(root, 'a.tsx', text, null)).violations.length, 1);
});

test('hook: exits 2 with the file and the rule when a call adds a violation', () => {
  const text = 'export function A() { return <p className="text-[11px]" />; }\n';
  const root = tempRepo({ 'package.json': JSON.stringify({ dependencies: { next: '16.0.0' } }), 'app/page.tsx': text });
  const run = runHook(writeCall(root, 'app/page.tsx', text, null));
  assert.equal(run.status, 2);
  assert.match(run.stderr, /app\/page\.tsx:1 tailwind-arbitrary: text-\[11px\]/);
});

test('hook: silent outside a react repo, on non-source files, and for other tools', () => {
  const plain = tempRepo({ 'package.json': JSON.stringify({ dependencies: { zod: '4.0.0' } }), 'lib/x.ts': 'const s = "text-[11px]";\n' });
  for (const payload of [
    writeCall(plain, 'lib/x.ts', 'const s = "text-[11px]";\n', null),
    { ...writeCall(plain, 'lib/x.ts', '', null), tool_name: 'NotebookEdit' },
  ]) {
    const run = runHook(payload);
    assert.equal(run.status, 0);
    assert.equal(run.stderr, '');
  }
  // A broken package.json does not matter for a file the guard never checks.
  const broken = tempRepo({ 'package.json': '{ broken', 'README.md': '# hi\n' });
  const md = runHook(writeCall(broken, 'README.md', '# hi\n', null));
  assert.equal(md.status, 0);
  assert.equal(md.stderr, '');
});

test('hook: in a monorepo, react in the root package.json covers a package without it', () => {
  const root = tempRepo({
    '.git/HEAD': 'ref: refs/heads/main\n',
    'package.json': REACT_PKG,
    'apps/web/package.json': JSON.stringify({ name: 'web' }),
    'apps/web/lib/x.ts': 'export const c = "w-[1px]";\n',
  });
  const result = checkHookInput(writeCall(root, 'apps/web/lib/x.ts', 'export const c = "w-[1px]";\n', null));
  assert.equal(result.applies, true);
  assert.deepEqual(result.violations.map((v) => v.file), ['apps/web/lib/x.ts']);
});

test('hook: bad input fails with one clear message and exit 1, never a stack trace or a block', () => {
  const root = tempRepo({ 'package.json': '{ broken', 'lib/x.ts': 'export const a = 1;\n', 'card.tsx': 'export const a = 1;\n' });
  const noOriginal = writeCall(root, 'card.tsx', 'export const a = 1;\n', null);
  delete noOriginal.tool_response.originalFile;
  const cases = [
    ['not json', /could not read the tool call/],
    ['null', /not a JSON object/],
    [{ tool_name: 'Edit', tool_input: { file_path: 7 } }, /no file_path/],
    [writeCall(root, 'lib/x.ts', 'export const a = 1;\n', null), /package\.json is not valid JSON/],
    [noOriginal, /no tool_response\.originalFile/],
  ];
  for (const [payload, message] of cases) {
    const run = runHook(payload);
    assert.equal(run.status, 1, `exit for ${JSON.stringify(payload).slice(0, 60)}`);
    assert.match(run.stderr, message);
    assert.doesNotMatch(run.stderr, /\n\s+at /, 'no stack trace');
  }
});

test('--files prints every violation in a react file and exits 1', () => {
  const root = tempRepo({ 'package.json': REACT_PKG, 'a.tsx': 'export function A() {}\nexport function B() { return <p className="w-[1px]" />; }\n' });
  const run = spawnSync(process.execPath, [script, '--files', join(root, 'a.tsx')], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stdout, /a\.tsx:1 one-component-per-file: A/);
  assert.match(run.stdout, /a\.tsx:2 tailwind-arbitrary: w-\[1px\]/);
  const clean = tempRepo({ 'package.json': REACT_PKG, 'b.tsx': 'export function B() { return <p className="p-2" />; }\n' });
  assert.equal(spawnSync(process.execPath, [script, '--files', join(clean, 'b.tsx')], { encoding: 'utf8' }).status, 0);
});

test('the hook runs when its folder is reached through a symlink, as setup installs it', () => {
  const text = 'export function A() { return <p className="text-[11px]" />; }\n';
  const root = tempRepo({ 'package.json': REACT_PKG, 'a.tsx': text });
  const linked = join(mkdtempSync(join(tmpdir(), 'rp-link-')), 'scripts');
  symlinkSync(dirname(script), linked);
  const run = spawnSync(process.execPath, [join(linked, 'react-practices.mjs'), '--hook'], {
    input: JSON.stringify(writeCall(root, 'a.tsx', text, null)),
    encoding: 'utf8',
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /a\.tsx:1 tailwind-arbitrary: text-\[11px\]/);
});

test('a file in a folder whose name starts with two dots is still shown relative to the session', () => {
  const text = 'export function A() { return <p className="w-[1px]" />; }\n';
  const root = tempRepo({ 'package.json': REACT_PKG, '..notes/a.tsx': text });
  assert.deepEqual(checkHookInput(writeCall(root, '..notes/a.tsx', text, null)).violations.map((v) => v.file), ['..notes/a.tsx']);
});

test('the hook runs from a plain copy of the script, as in the plugin cache', () => {
  const text = 'export function A() { return <p className="text-[11px]" />; }\n';
  const root = tempRepo({ 'package.json': REACT_PKG, 'a.tsx': text });
  // The plugin cache copies the whole plugin, so the copy keeps the host edge at its relative path.
  const dir = mkdtempSync(join(tmpdir(), 'rp-copy-'));
  mkdirSync(join(dir, 'skills', 'react-practices', 'scripts'), { recursive: true });
  const copy = join(dir, 'skills', 'react-practices', 'scripts', 'react-practices.mjs');
  copyFileSync(script, copy);
  cpSync(fileURLToPath(new URL('../../../lib/', import.meta.url)), join(dir, 'lib'), { recursive: true });
  const run = spawnSync(process.execPath, [copy, '--hook'], {
    input: JSON.stringify(writeCall(root, 'a.tsx', text, null)),
    encoding: 'utf8',
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /a\.tsx:1 tailwind-arbitrary: text-\[11px\]/);
});

test('a bracket value with quotes in it is still a bracket value', () => {
  assert.deepEqual(findArbitraryClasses(`<p className="before:content-['·'] p-2" />`), [`before:content-['·']`]);
  assert.deepEqual(findArbitraryClasses(`<p className='after:content-["x"]' />`), [`after:content-["x"]`]);
  assert.deepEqual(findArbitraryClasses(`const v = items['a'] + map["b"];`), [], 'an index into an object is not a class');
});

// ---- Git-backed tests: --all and the commit gate ----

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

function git(root, ...args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: GIT_ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout;
}

/** A git repo with `files` committed as its first commit. */
function gitRepo(files) {
  const root = tempRepo(files);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'init');
  return root;
}

function write(root, name, text) {
  mkdirSync(join(root, name, '..'), { recursive: true });
  writeFileSync(join(root, name), text);
}

/** Run the commit gate as Claude Code does: a PreToolUse Bash payload on stdin. */
function gate(cwd, command, raw) {
  const input = raw ?? JSON.stringify({ cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
  const run = spawnSync(process.execPath, [script, '--commit-hook'], { input, encoding: 'utf8', env: GIT_ENV });
  const decision = run.stdout ? JSON.parse(run.stdout).hookSpecificOutput : null;
  return { status: run.status, stderr: run.stderr, decision: decision?.permissionDecision ?? 'allow', reason: decision?.permissionDecisionReason ?? '' };
}

const CLEAN = 'export function A() { return <p className="p-2" />; }\n';
const OLD_BAD = 'export function A() { return <p className="w-[1px]" />; }\n';
const NEW_BAD = 'export function A() { return <p className="w-[1px] gap-[3px]" />; }\n';

test('gate: a plain commit that stages a new violation is denied, naming file, line and fix', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/a.tsx', OLD_BAD);
  git(root, 'add', 'src/a.tsx');
  const r = gate(root, 'git commit -m "tweak"');
  assert.equal(r.status, 0);
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /src\/a\.tsx:1 tailwind-arbitrary: w-\[1px\]/);
  assert.match(r.reason, /Use a scale step or a token/);
});

test('gate: a commit that edits an old file without adding a violation passes', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': OLD_BAD });
  write(root, 'src/a.tsx', `${OLD_BAD}// note\n`);
  git(root, 'add', 'src/a.tsx');
  assert.equal(gate(root, 'git commit -m x').decision, 'allow');
});

test('gate: a plain commit checks only what is staged', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN, 'src/b.tsx': CLEAN });
  write(root, 'src/a.tsx', `${CLEAN}// staged\n`);
  git(root, 'add', 'src/a.tsx');
  write(root, 'src/b.tsx', OLD_BAD); // unstaged, not part of this commit
  assert.equal(gate(root, 'git commit -m x').decision, 'allow');
});

test('gate: staging in the same command checks the working tree, untracked files included', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/new.tsx', OLD_BAD);
  for (const command of ['git add -A && git commit -m x', 'git add . ; git commit -m x', "git add src && git commit -m 'msg with ; and && in it'"]) {
    const r = gate(root, command);
    assert.equal(r.decision, 'deny', command);
    assert.match(r.reason, /src\/new\.tsx:1 tailwind-arbitrary: w-\[1px\]/);
  }
});

test('gate: commit -a, -am and a commit with paths check the working tree', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/a.tsx', OLD_BAD);
  for (const command of ['git commit -a -m x', 'git commit -am x', 'git commit --all -m x', 'git commit -m x src/a.tsx']) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
});

test('gate: --amend is judged against the parent of the commit it replaces', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/a.tsx', OLD_BAD);
  git(root, 'commit', '-qam', 'adds a violation');
  assert.equal(gate(root, 'git commit --amend --no-edit').decision, 'deny', 'the amended commit still adds w-[1px]');
  const clean = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': OLD_BAD });
  write(clean, 'src/b.tsx', CLEAN);
  git(clean, 'add', '-A');
  git(clean, 'commit', '-qm', 'clean');
  assert.equal(gate(clean, 'git commit --amend -m better').decision, 'allow');
});

test('gate: a merge in progress passes, because the incoming side is not the agent\'s change', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  git(root, 'checkout', '-q', '-b', 'other');
  write(root, 'src/a.tsx', OLD_BAD);
  git(root, 'commit', '-qam', 'theirs');
  git(root, 'checkout', '-q', 'main');
  write(root, 'src/b.tsx', CLEAN);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'ours');
  git(root, 'merge', '-q', '--no-commit', '--no-ff', 'other');
  assert.equal(gate(root, 'git commit -m merge').decision, 'allow');
});

test('gate: the first commit of a repo owns every violation in it', () => {
  const root = tempRepo({ 'package.json': REACT_PKG, 'src/a.tsx': OLD_BAD });
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  assert.equal(gate(root, 'git commit -m init').decision, 'deny');
});

test('gate: moving a file with old violations adds nothing', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': OLD_BAD });
  mkdirSync(join(root, 'src/card'));
  git(root, 'mv', 'src/a.tsx', 'src/card/a.tsx');
  assert.equal(gate(root, 'git commit -m move').decision, 'allow');
});

test('gate: git -C and cd reach the repo the commit runs in', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/a.tsx', OLD_BAD);
  git(root, 'add', '-A');
  const elsewhere = mkdtempSync(join(tmpdir(), 'rp-else-'));
  assert.equal(gate(elsewhere, `git -C "${root}" commit -m x`).decision, 'deny');
  assert.equal(gate(elsewhere, `cd "${root}" && git commit -m x`).decision, 'deny');
  assert.equal(gate(elsewhere, `GIT_EDITOR=true git -c core.quotepath=off -C ${root} commit -m x`).decision, 'deny');
});

test('gate: silent for other commands, other git commands and non-React repos', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/a.tsx', OLD_BAD);
  git(root, 'add', '-A');
  for (const command of ['git status', 'git log --oneline -3', 'echo "git commit -m x"', 'ls', 'git commit --dry-run -m x']) {
    const r = gate(root, command);
    assert.equal(r.decision, 'allow', command);
    assert.equal(r.stderr, '', command);
  }
  const plain = gitRepo({ 'package.json': JSON.stringify({ dependencies: { zod: '4.0.0' } }), 'lib/x.ts': 'export const a = 1;\n' });
  write(plain, 'lib/x.ts', 'export const s = "text-[11px]";\n');
  git(plain, 'add', '-A');
  assert.equal(gate(plain, 'git commit -m x').decision, 'allow');
  assert.equal(gate(mkdtempSync(join(tmpdir(), 'rp-nogit-')), 'git commit -m x').decision, 'allow', 'not a repo: git reports that itself');
});

test('gate: when the gate itself fails it blocks the commit with exit 2 and says why', () => {
  const r = gate('/', '', 'not json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /commit gate failed, so the commit is blocked/);
  assert.doesNotMatch(r.stderr, /\n\s+at /, 'no stack trace');
  const broken = gitRepo({ 'package.json': REACT_PKG, 'lib/x.ts': 'export const a = 1;\n' });
  write(broken, 'package.json', '{ broken');
  write(broken, 'lib/x.ts', 'export const a = 2;\n');
  git(broken, 'add', '-A');
  const b = gate(broken, 'git commit -m x');
  assert.equal(b.status, 2);
  assert.match(b.stderr, /package\.json is not valid JSON/);
});

test('--all scans tracked and untracked React files, skips ignored ones, and sums up by kind and folder', () => {
  const root = gitRepo({
    'package.json': REACT_PKG,
    '.gitignore': 'node_modules\n',
    'src/ui/a.tsx': 'export function A() {}\nexport function B() { return <p className="w-[1px]" />; }\n',
    'src/ui/b.tsx': CLEAN,
  });
  write(root, 'src/pages/new.tsx', OLD_BAD);
  write(root, 'node_modules/lib/x.tsx', OLD_BAD);
  const run = spawnSync(process.execPath, [script, '--all'], { cwd: join(root, 'src'), encoding: 'utf8', env: GIT_ENV });
  assert.equal(run.status, 1);
  // Paths are shown relative to the folder it runs from (src); folders in the summary are from the repo root.
  assert.match(run.stdout, /^ui\/a\.tsx:2 tailwind-arbitrary: w-\[1px\]/m);
  assert.match(run.stdout, /^pages\/new\.tsx:1 tailwind-arbitrary: w-\[1px\]/m);
  assert.doesNotMatch(run.stdout, /node_modules/);
  assert.match(run.stdout, /4 violations in 2 of 3 React files/);
  assert.match(run.stdout, /tailwind-arbitrary\s+2/);
  assert.match(run.stdout, /one-component-per-file\s+2/);
  assert.match(run.stdout, /src\/ui\s+3/);
  assert.match(run.stdout, /src\/pages\s+1/);
  const clean = gitRepo({ 'package.json': REACT_PKG, 'a.tsx': CLEAN });
  const ok = spawnSync(process.execPath, [script, '--all'], { cwd: clean, encoding: 'utf8', env: GIT_ENV });
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /No violations in 1 React file/);
});

// ---- Review round 1: forms the first gate misread ----

/** A repo with a staged clean change and an unstaged new violation, so only working-tree mode denies. */
function stagedCleanUnstagedBad() {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN, 'src/b.tsx': CLEAN });
  write(root, 'src/a.tsx', `${CLEAN}// staged\n`);
  git(root, 'add', 'src/a.tsx');
  write(root, 'src/b.tsx', OLD_BAD);
  return root;
}

test('gate: an attached flag value never swallows the next flag', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['git commit -mtest -a', 'git commit -minit --all', 'git commit -qam x', 'git commit --message=x -a']) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
  const amended = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(amended, 'src/a.tsx', OLD_BAD);
  git(amended, 'commit', '-qam', 'adds a violation');
  assert.equal(gate(amended, 'git commit -mbetter --amend').decision, 'deny', '--amend after an attached -m value');
});

test('gate: letters inside a flag value, -u and -S do not switch to the working tree', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['git commit -minit', 'git commit -mupdate', 'git commit -uno -m x', 'git commit -uall -m x', 'git commit -u -m x', 'git commit -Sabc -m x', 'git commit -s -m x', 'git commit -v -m x']) {
    assert.equal(gate(root, command).decision, 'allow', command);
  }
});

test('gate: redirections and heredocs are not paths', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['git commit -m x 2>&1', 'git commit -m x >/dev/null', 'git commit -m x > out.log', 'git commit -F - < msg.txt', "git commit -F - <<'EOF'\nFix the card\nEOF", 'git commit -F - <<EOF\ndon\'t do it\nEOF']) {
    assert.equal(gate(root, command).decision, 'allow', command);
  }
});

test('gate: a quote in a heredoc body does not hide a later commit', () => {
  const root = stagedCleanUnstagedBad();
  assert.equal(gate(root, "cat > m.txt <<'EOF'\ndon't do it\nEOF\ngit commit -a -F m.txt").decision, 'deny');
  assert.equal(gate(root, "git commit -F - <<-EOF\n\tit's fine\n\tEOF\ngit commit -am again").decision, 'deny', 'a <<- body ends at a tab-indented delimiter');
});

test('gate: a quote that never closes blocks, because the command cannot be read', () => {
  const root = stagedCleanUnstagedBad();
  const r = gate(root, "git commit -m 'oops");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /quote that never closes/);
});

test('gate: commits behind shell keywords, prefixes, subshells and sh -c are seen', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of [
    'if true; then git commit -a -m x; fi',
    'for i in 1; do git commit -a -m x; done',
    '{ git commit -a -m x; }',
    '! git commit -a -m x',
    'env GIT_EDITOR=true git commit -a -m x',
    'command git commit -a -m x',
    'time git commit -a -m x',
    'echo `git commit -a -m x`',
    'echo $(git commit -a -m x)',
    'bash -c "git add -A && git commit -m x"',
    "sh -lc 'git commit -am x'",
  ]) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
});

test('gate: a cd inside a subshell stays in the subshell', () => {
  const root = stagedCleanUnstagedBad();
  const elsewhere = mkdtempSync(join(tmpdir(), 'rp-else-'));
  assert.equal(gate(root, `(cd "${elsewhere}" && ls) && git commit -a -m x`).decision, 'deny', 'the commit runs in root, not in the subshell folder');
});

test('gate: --pathspec-from-file, --patch and --work-tree are understood', () => {
  const root = stagedCleanUnstagedBad();
  assert.equal(gate(root, 'git commit --pathspec-from-file=p -m x').decision, 'deny');
  assert.equal(gate(root, 'git commit --pathspec-from-file p -m x').decision, 'deny');
  const elsewhere = mkdtempSync(join(tmpdir(), 'rp-else-'));
  assert.equal(gate(elsewhere, `git --work-tree=${root} -C ${root} commit -a -m x`).decision, 'deny');
});

test('gate: a plain mv picked up by git add -A is a rename, not a new file', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': OLD_BAD });
  mkdirSync(join(root, 'src/card'));
  spawnSync('mv', [join(root, 'src/a.tsx'), join(root, 'src/card/a.tsx')]);
  assert.equal(gate(root, 'git add -A && git commit -m move').decision, 'allow');
  assert.equal(gate(root, 'git commit -am move').decision, 'allow', '-a leaves the moved file unstaged, so nothing new is committed');
});

test('gate: the working-tree check leaves the real index alone', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/new.tsx', OLD_BAD);
  gate(root, 'git add -A && git commit -m x');
  assert.equal(git(root, 'status', '--porcelain'), '?? src/new.tsx\n', 'new.tsx is still untracked');
});

test('gate: submodules, symlinks and unmerged files are skipped, not read', () => {
  const sub = gitRepo({ 'x.txt': 'x\n' });
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  spawnSync('git', ['-C', root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'src/mod.tsx'], { env: GIT_ENV });
  symlinkSync('a.tsx', join(root, 'src/link.tsx'));
  git(root, 'add', '-A');
  const r = gate(root, 'git commit -m x');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.decision, 'allow');
});

test('gate: a large commit finishes well inside the hook timeout', () => {
  const files = { 'package.json': REACT_PKG };
  for (let i = 0; i < 400; i += 1) files[`src/f${i}.tsx`] = OLD_BAD;
  const root = gitRepo(files);
  for (let i = 0; i < 400; i += 1) write(root, `src/f${i}.tsx`, `${OLD_BAD}// ${i}\n`);
  const start = Date.now();
  const r = gate(root, 'git add -A && git commit -m x');
  assert.equal(r.decision, 'allow');
  assert.ok(Date.now() - start < 15000, `took ${Date.now() - start} ms`);
});

test('--all skips submodules and directories named like source files', () => {
  const sub = gitRepo({ 'x.txt': 'x\n' });
  const root = gitRepo({ 'package.json': REACT_PKG, 'a.tsx': CLEAN });
  spawnSync('git', ['-C', root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'mod.tsx'], { env: GIT_ENV });
  mkdirSync(join(root, 'dir.tsx'));
  writeFileSync(join(root, 'dir.tsx/b.txt'), 'b\n');
  const run = spawnSync(process.execPath, [script, '--all'], { cwd: root, encoding: 'utf8', env: GIT_ENV });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /No violations in 1 React file/);
});

// ---- Review round 2: quoting inside $(...), comments and wrapper flags ----

test('gate: the usual commit message heredoc inside "$(...)" reads, whatever quotes the message holds', () => {
  const root = stagedCleanUnstagedBad();
  const msg = (body) => `git commit -m "$(cat <<'EOF'\n${body}\nEOF\n)"`;
  for (const body of ['fix 5" pipe', "it's done", 'say "hi"', 'a ) b ( c', 'use `x`']) {
    const r = gate(root, msg(body));
    assert.equal(r.status, 0, `${body}: ${r.stderr}`);
    assert.equal(r.decision, 'allow', body);
  }
  assert.equal(gate(root, `git add -A && ${msg('fix 5" pipe')}`).decision, 'deny', 'staging before it still checks the working tree');
});

test('gate: comments, ANSI-C quotes and arithmetic do not confuse the parser', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ["git commit -m x # don't", "# don't git commit yet\nls", "ls; git log --oneline # commit it's", "git commit -m $'it\\'s'", 'x=$((1<<2))\ngit commit -m x']) {
    const r = gate(root, command);
    assert.equal(r.status, 0, `${command}: ${r.stderr}`);
    assert.equal(r.decision, 'allow', command);
  }
  assert.equal(gate(root, 'x=$((1<<2))\ngit commit -am x').decision, 'deny', 'a commit after arithmetic is still seen');
  assert.equal(gate(root, "git commit -am x # it's").decision, 'deny', 'a comment after a commit hides nothing before it');
});

test('gate: commits inside double-quoted $(...), eval, <(...) and behind wrapper flag values are seen', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of [
    'echo "$(git commit -am x)"',
    'X="$(git commit -am x)"',
    "eval 'git commit -am x'",
    'cat <(git commit -am x)',
    'env -u FOO git commit -am x',
    'sudo -u me git commit -am x',
    'xargs -I {} git commit -am x',
  ]) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
});

test('gate: cd resolves ~, and a cd target it cannot resolve blocks', () => {
  const root = stagedCleanUnstagedBad();
  const home = dirname(root);
  const viaHome = spawnSync(process.execPath, [script, '--commit-hook'], {
    input: JSON.stringify({ cwd: '/', tool_name: 'Bash', tool_input: { command: `cd ~/${root.split('/').pop()} && git commit -am x` } }),
    encoding: 'utf8',
    env: { ...GIT_ENV, HOME: home },
  });
  assert.equal(JSON.parse(viaHome.stdout).hookSpecificOutput.permissionDecision, 'deny');
  for (const command of ['cd $R && git commit -am x', 'cd - && git commit -am x']) {
    const r = gate(root, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /cannot tell which folder/);
  }
});

// ---- Review round 3: a $(...) keeps its command whole ----

test('gate: words after a $(...) stay in the same command', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of [
    'git commit -m "$(echo hi)" -a',
    `git commit -m "$(cat <<'EOF'\nmsg\nEOF\n)" -a`,
    'git commit -m "$(echo hi)" --all',
    'git commit -m "$(echo hi)" src/b.tsx',
    'git commit -m `echo hi` -a',
    `git -C "${root}" -c user.name="$(whoami)" commit -am x`,
  ]) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
});

test('gate: a folder the gate cannot know blocks only when a commit runs there', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['git -C "$(pwd)" commit -am x', 'git -C "$R" commit -am x', 'git -C $R commit -m x', 'cd "$(mktemp -d)" && git commit -m x', 'cd "" && git commit -m x']) {
    const r = gate(root, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /cannot tell which folder/, command);
  }
  for (const command of ['cd $R && git log --grep commit', 'cd "$R" && git status # commit later']) {
    assert.equal(gate(root, command).status, 0, command);
  }
  assert.equal(gate(root, `cd $R; cd "${root}" && git commit -am x`).decision, 'deny', 'a later literal cd makes the folder known again');
});

test('gate: a folder set to a literal path earlier in the command is followed', () => {
  const root = stagedCleanUnstagedBad();
  const elsewhere = mkdtempSync(join(tmpdir(), 'rp-else-'));
  const dir = dirname(root);
  const name = root.slice(dir.length + 1);
  for (const command of [
    `R=${root}; git -C $R commit -am x`,
    `W=${root}\ncd $W\ngit add -A && git commit -q -m "x"`,
    `W="${root}" && cd "$W" && git commit -am x`,
    `W='${root}'; git -C "\${W}" commit -am x`,
    `set -e; W=${root}\ncd $W; git commit -am x`,
    `set -euo pipefail\n# the worktree\nW=${root}\ngit -C $W add -A && git -C $W commit -m x`,
    `W=${root} S=${elsewhere}\nls $S && git -C $W commit -am x`,
    `D=${dir}; git -C "$D/${name}" commit -am x`,
    `W=${root}; git -C $W commit -q -F - <<'EOF' -a\nmsg\nEOF`,
    `W=${root}; git -C $W add -A 2>&1 && git -C $W commit -m x`,
  ]) {
    const r = gate(elsewhere, command);
    assert.equal(r.status, 0, `${command}: ${r.stderr}`);
    assert.equal(r.decision, 'deny', command);
  }
});

test('gate: a folder variable that is not certain still blocks', () => {
  const root = stagedCleanUnstagedBad();
  const commit = 'git -C $R commit -m x';
  for (const command of [
    `R=$(pwd); ${commit}`,
    `R=\`pwd\`; ${commit}`,
    `R=${root}$X; ${commit}`,
    `R="${root}"$(echo /x); ${commit}`,
    `R=~/repo; ${commit}`,
    `R=repo; ${commit}`,
    `R=/tmp/*; ${commit}`,
    `R="/tmp/a b"; ${commit}`,
    `R=${root} ${commit}`,
    `R=${root} true; ${commit}`,
    `export R=${root}; ${commit}`,
    `local R=${root}; ${commit}`,
    `R+=${root}; ${commit}`,
    `false && R=${root}; ${commit}`,
    `true || R=${root}; ${commit}`,
    `if true; then R=${root}; fi; ${commit}`,
    `for i in 1; do R=${root}; done; ${commit}`,
    `(R=${root}); ${commit}`,
    `{ R=${root}; }; ${commit}`,
    `f() { R=${root}; }; ${commit}`,
    `x=$(R=${root}); ${commit}`,
    `R=${root} | cat; ${commit}`,
    `R=${root} & ${commit}`,
    `R=${root} || true; ${commit}`,
    `R=${root} && sleep 1 & ${commit}`,
    `${commit}; R=${root}`,
    `R=${root}; R=/tmp; ${commit}`,
    `R=${root} R=/tmp; ${commit}`,
    `R=${root}; R=$(pwd); ${commit}`,
    `R=${root}; if true; then R=/tmp; fi; ${commit}`,
    `R=${root}; unset R; ${commit}`,
    `R=${root}; read R; ${commit}`,
    `R=${root}; read -r "R" <<< /tmp; ${commit}`,
    `R=${root}; printf -vR /tmp; ${commit}`,
    `R=${root}; for R in /tmp; do ${commit}; done`,
    `R=${root}; : \${R:=/tmp}; ${commit}`,
    `R=${root}; ((R=1)); ${commit}`,
    `R=${root}; source ./env.sh; ${commit}`,
    `R=${root}; . ./env.sh; ${commit}`,
    `R=${root}; eval "$SETUP"; ${commit}`,
    `R=${root}; trap 'x' DEBUG; ${commit}`,
    `R=${root}; git -C $R:h commit -m x`,
    `R=${root}; git -C $R[1] commit -m x`,
    `R=${root}; git -C '$R' commit -m x`,
    `R=${root}; git -C \\$R commit -m x`,
    `R=${root}; git -C $$R commit -m x`,
    `R=${root}; git -C $RR commit -m x`,
    `R=${root}; bash -c 'git -C $R commit -m x'`,
    `UID=/tmp; git -C $UID commit -m x`,
    `status=/tmp; git -C $status commit -m x`,
    `cd /tmp && R=${root}; ${commit}`,
    `R=${root}; cd $R(:h) && git commit -m x`,
    `R=${root}; cd $R/wt-* && git commit -m x`,
    `R=${root}; IFS=/; ${commit}`,
    `R=${root}; FOO=1 source ./env.sh; ${commit}`,
    `R=${root}; if . ./env.sh; then ${commit}; fi`,
    `R=${root} && sleep 1 &| ${commit}`,
  ]) {
    const r = gate(root, command);
    assert.equal(r.status, 2, `${command}: ${r.stdout}`);
    assert.match(r.stderr, /cannot tell which folder/, command);
  }
});

test('gate: (( )) arithmetic is not a heredoc', () => {
  const root = stagedCleanUnstagedBad();
  assert.equal(gate(root, '((x=1<<2))\ngit commit -am x').decision, 'deny');
});

test('gate: timeout, nice and similar wrappers do not hide a commit', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['timeout 30 git commit -am x', 'timeout -s KILL 30 git commit -am x', 'nice git commit -am x', 'nice -n 10 git commit -am x', 'caffeinate git commit -am x']) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
});

test('gate: creating a branch from HEAD before a plain commit keeps it judged on the index', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['git checkout -b feat && git commit -m x', 'git switch -c feat && git commit -m x']) {
    assert.equal(gate(root, command).decision, 'allow', command);
  }
  assert.equal(gate(root, 'git checkout other-branch && git commit -m x').decision, 'deny', 'a checkout that can change the tree still counts as staging');
});

// ---- Review round 4: arithmetic after keywords, process substitution, cd flags ----

test('gate: (( )) after a keyword is arithmetic too', () => {
  const root = stagedCleanUnstagedBad();
  for (const head of ['if true; then ((n=1<<2)); fi', 'for ((i=0;i<1<<2;i++)); do :; done', '{ ((n=1<<2)); }', 'while ((i<<1 < 10)); do i=$((i+1)); done', 'if (( x << 2 > 1 )); then echo y; fi']) {
    assert.equal(gate(root, `${head}\ngit commit -am x`).decision, 'deny', head);
  }
});

test('gate: process substitution keeps its command whole', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of ['git commit -F <(echo m) -a', 'git commit -F <(echo m) --all', 'git commit > >(tee log) -m x -a', 'cat < <(git commit -am x)']) {
    assert.equal(gate(root, command).decision, 'deny', command);
  }
  assert.equal(gate(root, 'git commit -F <(echo m)').decision, 'allow', 'the substitution is not a path');
});

test('gate: cd flags are not folders, and pushd moves like cd', () => {
  const root = stagedCleanUnstagedBad();
  const elsewhere = mkdtempSync(join(tmpdir(), 'rp-else-'));
  for (const command of [`cd -P "${root}" && git commit -am x`, `cd -- "${root}" && git commit -am x`, `pushd "${root}" && git commit -am x`, `gtimeout 30 git -C "${root}" commit -am x`]) {
    assert.equal(gate(elsewhere, command).decision, 'deny', command);
  }
  const r = gate(root, 'popd && git commit -m x');
  assert.equal(r.status, 2, 'popd goes somewhere the gate cannot know');
});

test('a new barrel index in an app folder is a violation, a package entry is not', () => {
  const barrel = (root, file) => {
    const text = readFileSync(join(root, file), 'utf8');
    return checkHookInput(writeCall(root, file, text, null)).violations.filter((v) => v.rule === 'barrel-index');
  };
  const app = tempRepo({
    'package.json': REACT_PKG,
    'src/card/index.ts': "export { Card } from './card';\n",
    'src/card/index.tsx': "export * from './card';\n",
    'src/types/index.ts': "export type * from './a';\n",
    'src/card/card.tsx': 'export function Card() { return null; }\n',
  });
  assert.equal(barrel(app, 'src/card/index.ts').length, 1, 'named re-exports are still a barrel');
  assert.equal(barrel(app, 'src/card/index.tsx').length, 1);
  assert.equal(barrel(app, 'src/types/index.ts').length, 1, 'export type * too');
  assert.equal(barrel(app, 'src/card/card.tsx').length, 0, 'only index files');
  const route = tempRepo({
    'package.json': REACT_PKG,
    'pages/index.tsx': 'export default function Home() { return <main />; }\n',
    'src/index.tsx': "import { createRoot } from 'react-dom/client';\ncreateRoot(document.body).render(null);\n",
  });
  assert.equal(barrel(route, 'pages/index.tsx').length, 0, 'a Pages Router route named index is not a barrel');
  assert.equal(barrel(route, 'src/index.tsx').length, 0, 'an app entry that re-exports nothing is not a barrel');
  const pkg = tempRepo({
    'package.json': REACT_PKG,
    'packages/ui/package.json': JSON.stringify({ name: '@acme/ui', main: './src/index.ts' }),
    'packages/ui/src/index.ts': "export * from './button';\n",
    'packages/kit/package.json': JSON.stringify({ name: '@acme/kit', exports: { '.': { import: './index.ts' } } }),
    'packages/kit/index.ts': "export * from './a';\n",
  });
  assert.equal(barrel(pkg, 'packages/ui/src/index.ts').length, 0, 'a package main entry is an import path, not a barrel');
  assert.equal(barrel(pkg, 'packages/kit/index.ts').length, 0, 'an exports entry too');
  const built = tempRepo({
    'package.json': REACT_PKG,
    'a/package.json': JSON.stringify({ main: 'dist/index.js', types: 'dist/index.d.ts' }),
    'a/src/index.ts': "export * from './x';\n",
    'b/package.json': JSON.stringify({ main: './src' }),
    'b/src/index.ts': "export * from './x';\n",
    'c/package.json': JSON.stringify({ main: './src/index' }),
    'c/src/index.ts': "export * from './x';\n",
    'd/package.json': JSON.stringify({ exports: { './*': './src/*/index.ts' } }),
    'd/src/button/index.ts': "export * from './button';\n",
    'e/package.json': JSON.stringify({ main: 'dist/index.js' }),
    'e/src/card/index.ts': "export * from './card';\n",
  });
  assert.equal(barrel(built, 'a/src/index.ts').length, 0, 'main in dist/ maps to the src/ entry');
  assert.equal(barrel(built, 'b/src/index.ts').length, 0, 'main naming a folder means its index');
  assert.equal(barrel(built, 'c/src/index.ts').length, 0, 'main without an extension');
  assert.equal(barrel(built, 'd/src/button/index.ts').length, 0, 'a wildcard export');
  assert.equal(barrel(built, 'e/src/card/index.ts').length, 1, 'a nested barrel in that package is still a barrel');
  const dual = tempRepo({
    'package.json': REACT_PKG,
    'f/package.json': JSON.stringify({ module: 'dist/esm/index.js', main: 'dist/cjs/index.js' }),
    'f/src/index.ts': "export * from './x';\n",
  });
  assert.equal(barrel(dual, 'f/src/index.ts').length, 0, 'a dual build in dist/esm and dist/cjs maps to src/');
  const old = "export { Card } from './card';\n";
  assert.deepEqual(newViolations('src/card/index.ts', old, `${old}export { B } from './b';\n`).filter((v) => v.rule === 'barrel-index'), [], 'an existing barrel stays editable');
});

// Rule 14: Reanimated is for native. In a project that also builds for the web, a file the web
// can load must not import it.
const WEB_AND_NATIVE_PKG = JSON.stringify({ dependencies: { react: '19.0.0', 'react-native-web': '0.21.4', 'react-native-reanimated': '4.7.1' } });
const NATIVE_ONLY_PKG = JSON.stringify({ dependencies: { react: '19.0.0', 'react-native-reanimated': '4.7.1' } });
const EXPO_PKG = JSON.stringify({ dependencies: { react: '19.0.0', expo: '58.0.0', 'react-native-web': '0.21.4', 'react-native-reanimated': '4.7.1' } });
const REANIMATED = "import Animated, { withTiming } from 'react-native-reanimated';\nexport const useFade = () => withTiming(1);\n";

function reanimatedHits(files, file) {
  const root = tempRepo({ '.git/HEAD': 'ref: refs/heads/main\n', ...files });
  const abs = join(root, file);
  return newViolations(file, null, readFileSync(abs, 'utf8'), abs).filter((v) => v.rule === 'reanimated-on-web');
}

test('rule 14: a web-loadable file that imports Reanimated is a violation where the project builds for web', () => {
  const hits = reanimatedHits({ 'package.json': WEB_AND_NATIVE_PKG, 'src/use-fade.ts': REANIMATED }, 'src/use-fade.ts');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 1);
});

test('rule 14: the web dependency may sit in a package.json further up (a monorepo root)', () => {
  const hits = reanimatedHits(
    { 'package.json': WEB_AND_NATIVE_PKG, 'packages/app/package.json': REACT_PKG, 'packages/app/src/use-fade.ts': REANIMATED },
    'packages/app/src/use-fade.ts',
  );
  assert.equal(hits.length, 1);
});

test('rule 14: native files may import Reanimated', () => {
  for (const name of ['src/use-fade.native.ts', 'src/fade.native.tsx', 'src/use-fade.ios.ts', 'src/use-fade.android.ts']) {
    assert.deepEqual(reanimatedHits({ 'package.json': WEB_AND_NATIVE_PKG, [name]: REANIMATED }, name), [], name);
  }
});

test('rule 14: a native-only project is not checked', () => {
  assert.deepEqual(reanimatedHits({ 'package.json': NATIVE_ONLY_PKG, 'src/use-fade.ts': REANIMATED }, 'src/use-fade.ts'), []);
});

test('rule 14: the files of an Expo app itself are not checked, shared packages beside it are', () => {
  const files = {
    'package.json': '{}',
    'apps/mobile/package.json': EXPO_PKG,
    'apps/mobile/app/screen.tsx': REANIMATED,
    'packages/app/package.json': WEB_AND_NATIVE_PKG,
    'packages/app/src/use-fade.ts': REANIMATED,
  };
  assert.deepEqual(reanimatedHits(files, 'apps/mobile/app/screen.tsx'), []);
  assert.equal(reanimatedHits(files, 'packages/app/src/use-fade.ts').length, 1);
});

test('rule 14: type-only imports, comments and other packages pass; require and side-effect imports do not', () => {
  const pkg = { 'package.json': WEB_AND_NATIVE_PKG };
  const pass = [
    "import type { SharedValue } from 'react-native-reanimated';\nexport type V = SharedValue<number>;\n",
    "// import Animated from 'react-native-reanimated';\nexport const a = 1;\n",
    "import { x } from 'react-native-reanimated-carousel';\nexport const a = x;\n",
  ];
  for (const text of pass) assert.deepEqual(reanimatedHits({ ...pkg, 'src/a.ts': text }, 'src/a.ts'), [], text);
  const fail = [
    "const A = require('react-native-reanimated');\nexport const a = A;\n",
    "import 'react-native-reanimated';\nexport const a = 1;\n",
    "export { withTiming } from 'react-native-reanimated';\n",
    "import { type SharedValue, withTiming } from 'react-native-reanimated';\nexport const a = withTiming;\n",
    "const load = () => import('react-native-reanimated');\nexport const a = load;\n",
  ];
  for (const text of fail) assert.equal(reanimatedHits({ ...pkg, 'src/a.ts': text }, 'src/a.ts').length, 1, text);
});

test('rule 14: an edit to a file that already imported Reanimated does not block, and the hook reports a new one', () => {
  const root = tempRepo({ '.git/HEAD': 'ref: refs/heads/main\n', 'package.json': WEB_AND_NATIVE_PKG, 'src/use-fade.ts': REANIMATED });
  const abs = join(root, 'src/use-fade.ts');
  assert.deepEqual(newViolations('src/use-fade.ts', REANIMATED, `${REANIMATED}export const b = 2;\n`, abs).filter((v) => v.rule === 'reanimated-on-web'), []);
  const out = runHook({ tool_name: 'Write', cwd: root, tool_input: { file_path: abs, content: REANIMATED }, tool_response: { originalFile: null } });
  assert.equal(out.status, 2, out.stderr);
  assert.match(out.stderr, /src\/use-fade\.ts:1 reanimated-on-web/);
});

const TWO = 'export function A() { return null; }\nexport function B() { return null; }\n';
const rulesOf = (file, text) => newViolations(file, null, text).map((v) => v.rule);

test('story files: a *.stories.* file may hold several components', () => {
  for (const file of ['button.stories.tsx', 'button.stories.jsx', 'button.stories.js', 'src/ui/Button.stories.tsx']) {
    assert.deepEqual(rulesOf(file, TWO), [], file);
  }
});

test('story files: a name that only looks like one keeps the one-component rule', () => {
  for (const file of ['stories.tsx', 'button.story.tsx', 'button-stories.tsx', 'button.stories.parts.tsx', 'button.storiesx.tsx', 'stories/button.tsx']) {
    assert.deepEqual(rulesOf(file, TWO), ['one-component-per-file', 'one-component-per-file'], file);
  }
});

test('story files: every other check still applies', () => {
  const styled = 'export function A() { return <p className="w-[1px]" />; }\nexport function B() { useQuery(); useRouter(); useMemo(); return null; }\n';
  assert.deepEqual(rulesOf('a.stories.tsx', styled).sort(), ['logic-hook-in-component', 'logic-hook-in-component', 'logic-hook-in-component', 'tailwind-arbitrary']);
  assert.equal(reanimatedHits({ 'package.json': WEB_AND_NATIVE_PKG, 'a.stories.tsx': REANIMATED }, 'a.stories.tsx').length, 1);
});

test('story files: the hook on edit and the commit gate accept several components', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'src/a.tsx': CLEAN });
  write(root, 'src/a.stories.tsx', TWO);
  assert.deepEqual(checkHookInput(writeCall(root, 'src/a.stories.tsx', TWO, null)).violations, []);
  assert.equal(gate(root, 'git add -A && git commit -m x').decision, 'allow');
  write(root, 'src/stories.tsx', TWO);
  assert.equal(checkHookInput(writeCall(root, 'src/stories.tsx', TWO, null)).violations.length, 2);
  assert.match(gate(root, 'git add -A && git commit -m x').reason, /src\/stories\.tsx:1 one-component-per-file: A/);
});

test('a wildcard in a package entry matches folders too, the same text at every star', () => {
  const verdict = (manifest, file) => {
    const root = tempRepo({ '.git/HEAD': '', 'package.json': manifest, [file]: "export * from './x';\n" });
    const abs = join(root, file);
    return newViolations(file, null, readFileSync(abs, 'utf8'), abs).map((v) => v.rule);
  };
  const wildcard = (target) => JSON.stringify({ exports: { './*': target } });
  assert.deepEqual(verdict(wildcard('./src/*/index.ts'), 'src/forms/input/index.ts'), []);
  assert.deepEqual(verdict(wildcard('./src/*/*/index.ts'), 'src/a/a/index.ts'), []);
  assert.deepEqual(verdict(wildcard('./*/*2/index.js'), 'a/a2/index.js'), []);
  assert.deepEqual(verdict(wildcard('./src/*/*/index.ts'), 'src/a/b/index.ts'), ['barrel-index']);
  assert.deepEqual(verdict(wildcard('./*index.ts'), 'index.ts'), ['barrel-index']);
});

test('a package.json that holds null fails with its path', () => {
  const root = tempRepo({ 'package.json': 'null', 'index.ts': '' });
  assert.throws(() => newViolations('index.ts', null, "export * from './x';\n", join(root, 'index.ts')), /package\.json does not hold an object/);
});

test('React.memo and React.forwardRef declare components, as memo and forwardRef do', () => {
  for (const declaration of [
    'const B = React.memo(A);',
    'export const B = React.memo(function B() { return null; });',
    'const B = React.memo<Props>(A);',
    'const B = React.forwardRef((p, ref) => null);',
    'export const B = React.forwardRef<HTMLInputElement, Props>((p, ref) => null);',
    'const B =\n  React.memo(A);',
    'const B = React.memo(A) as typeof A;',
    'const B: Card = React.memo(A);',
  ]) {
    assert.deepEqual(findMultipleComponents(`function A() {}\n${declaration}\n`), ['A', 'B'], declaration);
  }
});

test('other wrappers stay unrecognised, and the guard reads no name for react but React', () => {
  for (const declaration of ['const B = observer(A);', 'const B = React.observer(A);', 'const B = mobx.memo(A);', 'const B = MyReact.memo(A);', 'const B = R.memo(A);']) {
    assert.deepEqual(findMultipleComponents(`function A() {}\n${declaration}\n`), ['A'], declaration);
  }
});

test('a file whose only component is wrapped in React.memo keeps its logic hooks out', () => {
  const text = 'export const Nav = React.memo(() => { useA(); useB(); useC(); return null; });\n';
  assert.deepEqual(newViolations('nav.tsx', null, text).map((v) => v.name), ['useA', 'useB', 'useC']);
});

test('memo and forwardRef are read up to the opening bracket, whatever the type arguments hold', () => {
  for (const declaration of [
    'const B = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((p, ref) => null);',
    'const B = forwardRef<\n  HTMLDivElement,\n  React.HTMLAttributes<HTMLDivElement>\n>((p, ref) => null);',
    'const B = React.memo<React.FC<Props>>(A);',
    'const B = memo<{ on: () => void }>(A);',
  ]) {
    assert.deepEqual(findMultipleComponents(`function A() {}\n${declaration}\n`), ['A', 'B'], declaration);
  }
  assert.deepEqual(findMultipleComponents('function A() {}\nconst B = React_memo(A);\n'), ['A']);
});

// ---- a variable is followed only beside forms known to leave it alone ----

test('gate: a form that is not on the known list leaves a folder variable unknown', () => {
  const root = stagedCleanUnstagedBad();
  const set = join(root, 'set.sh');
  const commit = 'git -C "$W" commit -m x';
  const after = (form) => `W=${root}; ${form}; ${commit}`;
  for (const command of [
    after(`case x in x) . ${set};; esac`),
    after(`>/dev/null . ${set}`),
    after(`2>/dev/null source ${set}`),
    after(`X="a b" source ${set}`),
    after(`X=$(echo 1 2) source ${set}`),
    after(`x=source; $x ${set}`),
    after(`source<${set} ${set}`),
    after(`sour\\\nce ${set}`),
    after(`e\\val $'\\x57=/tmp'`),
    after(`'ev'al W=/tmp`),
    after(`"source" ${set}`),
    after(`\\. ${set}`),
    after(`builtin -- source ${set}`),
    after(`command -p . ${set}`),
    after(`- source ${set}`),
    after(`repeat 1 source ${set}`),
    after(`() source ${set}`),
    after(`emulate sh -c '. ${set}'`),
    after(`export W''W=/tmp`),
    after(`unset W\\W`),
    after(`read W\\\nW <<< /tmp`),
    after(`unset W""W`),
    after(`n=$'\\x57'; export $n=/tmp`),
    after(`unset -m '[V-X]'`),
    after('export OTHER=1'),
    after('printf %d W=5'),
    after('[ W=1 -eq 1 ]'),
    after('[[ W=1 -eq 1 ]]'),
    after('let W=1'),
    after('exit W=1'),
    after('set -A W /tmp'),
    after('SECONDS=W=5'),
    after('HISTSIZE=W=5'),
    after('other=W++'),
    after('echo $((W=5))'),
    after('echo $\\\n((W=5))'),
    after('echo $[W=5]'),
    after('echo $a[W=5]'),
    after('echo $?[W=5]'),
    after('set +e'),
    after('echo ${W:-x}'),
    `W=${root} && echo $((1)) ; ${commit}`,
    `W=${root} && sleep 1 & ${commit}`,
    `W=${root}; W=/tmp true; ${commit}`,
    after('PWD=/tmp true'),
    after('echo "${W::=/tmp}"'),
    after('echo x {W}>/dev/null'),
    after('if true; then :; fi'),
    after('for f in a; do :; done'),
    after('! true'),
    after('time true'),
    after('some-function'),
    `W=${root}; IFS=/ true; ${commit}`,
    `W=${root}; x=$IFS; IFS=$x; ${commit}`,
    `W=${root}; "$W/tool"; ${commit}`,
    `W=${root}; $(echo true); ${commit}`,
  ]) {
    const r = gate(root, command);
    assert.equal(r.status, 2, `${command}: ${r.stdout}`);
    assert.match(r.stderr, /cannot tell which folder/, command);
  }
});

test('gate: a command run inside another never follows variables', () => {
  const root = stagedCleanUnstagedBad();
  for (const command of [`bash -c 'W=${root}; git -C "$W" commit -m x'`, `readonly W=/tmp; eval 'W=${root}\ngit -C "$W" commit -m x'`, `W=${root}; bash -c 'git -C "$W" commit -m x'`]) {
    const r = gate(root, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /cannot tell which folder/, command);
  }
  assert.equal(gate(root, `W=${root}; bash -c "git -C $W commit -am x"`).decision, 'deny', 'the outer shell expands this one');
});

test('gate: the known forms keep a folder variable followed', () => {
  const root = stagedCleanUnstagedBad();
  const commit = 'git -C "$W" commit -am x';
  for (const form of ['ls "$W" | head -3', 'set -e', 'echo "$W: done" # W', 'S=$W/sub; mkdir -p "$S"', 'env -u A true', './tool.sh W', '(cd /tmp && true)', 'python3 - <<\'E\'\nW = 1\nE', 'x=$(git -C $W log -1)', 'exit 0']) {
    const r = gate(root, `W=${root}; ${form}\n${commit}`);
    assert.equal(r.status, 0, `${form}: ${r.stderr}`);
    assert.equal(r.decision, 'deny', form);
  }
});

test('gate: a commit is refused when its folder cannot be found', () => {
  const root = gitRepo({ 'package.json': REACT_PKG });
  const gone = join(root, 'not-yet');
  for (const command of [
    `git -C "${gone}" commit -m x`,
    `cd "${gone}"; git commit -m x`,
    `git worktree add "${gone}" && git -C "${gone}" commit -m x`,
    `W=${gone}; git -C ${root} worktree add $W; cd $W && git commit -m x`,
    `bash -c 'cd "${gone}" && git commit -m x'`,
    'cd not-yet && git commit -m x',
  ]) {
    const r = gate(root, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /does not exist.*commit in a second command/, command);
  }
});

test('gate: a folder that is not a repository yet is refused only when the commit could still work', () => {
  const plain = mkdtempSync(join(tmpdir(), 'rp-nogit-'));
  for (const command of ['git commit -m x', `cd "${plain}" && git commit -m x`, `git -C "${plain}" commit -m x`, 'git add -A && git commit -m x', 'D=/x; git commit -m x']) {
    const r = gate(plain, command);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.decision, 'allow', command);
  }
  for (const command of ['git init && git commit -m x', 'git clone /x . && git commit -m x', './setup.sh && git commit -m x', 'bash setup.sh && git commit -m x', "bash -c 'git init' && git commit -m x", ]) {
    const r = gate(plain, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /not a Git repository.*commit in a second command/, command);
  }
});

test('gate: a relative folder, a link and a linked worktree are found', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'sub/a.tsx': CLEAN });
  const other = mkdtempSync(join(tmpdir(), 'rp-else-'));
  symlinkSync(root, join(other, 'link'));
  git(root, 'worktree', 'add', '-q', join(other, 'tree'), '-b', 'side');
  for (const [cwd, command] of [[root, 'cd sub && git commit -m x'], [other, 'git -C link commit -m x'], [other, 'cd tree && git commit -m x']]) {
    const r = gate(cwd, command);
    assert.equal(r.status, 0, `${command}: ${r.stderr}`);
    assert.equal(r.decision, 'allow', command);
  }
});

// ---- a renamed file ----

/** Commit `files`, rename `from` to `to` in the index, then ask the gate about a plain commit. */
function renamed(from, to, { files = { [from]: OLD_BAD }, edit, command = 'git commit -m x' } = {}) {
  const root = gitRepo({ 'package.json': REACT_PKG, ...files });
  mkdirSync(join(root, to, '..'), { recursive: true });
  git(root, 'mv', from, to);
  if (edit) write(root, to, edit);
  git(root, 'add', '-A');
  return gate(root, command);
}

test('gate: a renamed file is judged by the rules of its new path', () => {
  for (const [from, to] of [['a.test.tsx', 'a.tsx'], ['a.spec.tsx', 'b/a.tsx'], ['notes.txt', 'a.tsx']]) {
    const r = renamed(from, to);
    assert.equal(r.decision, 'deny', `${from} -> ${to}: ${r.stderr}`);
    assert.match(r.reason, /tailwind-arbitrary/);
  }
  const two = 'export function A() { return <p />; }\nexport function B() { return <p />; }\n';
  assert.equal(renamed('a.stories.tsx', 'a.tsx', { files: { 'a.stories.tsx': two } }).decision, 'deny', 'a rule that depends on the name');
});

test('gate: old lines stay quiet across a rename between two checked paths', () => {
  const long = `${OLD_BAD}${'// line\n'.repeat(20)}`;
  for (const [from, to] of [['a.tsx', 'b.tsx'], ['a.tsx', 'sub/a.tsx'], ['a.tsx', 'A.tsx']]) {
    const r = renamed(from, to, { files: { [from]: long } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.decision, 'allow', `${from} -> ${to}: ${r.reason}${r.stderr}`);
  }
  const edited = renamed('a.tsx', 'b.tsx', { files: { 'a.tsx': long }, edit: `${long}export const s = "gap-[3px]";\n` });
  assert.equal(edited.decision, 'deny');
  assert.match(edited.reason, /gap-\[3px\]/);
  assert.doesNotMatch(edited.reason, /w-\[1px\]/);
});

test('gate: a copy of a file counts as added', () => {
  const root = gitRepo({ 'package.json': REACT_PKG, 'a.tsx': OLD_BAD });
  write(root, 'b.tsx', OLD_BAD);
  git(root, 'add', '-A');
  assert.equal(gate(root, 'git commit -m x').decision, 'deny');
});

test('gate: brackets after a variable are read as part of its word', () => {
  const root = gitRepo({ 'package.json': REACT_PKG });
  for (const command of [`R=${root}; git -C $R(:h) commit -m x`, 'git -C "$R"(:h) commit -m x']) {
    const r = gate(root, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /cannot tell which folder/, command);
  }
});

test('gate: a moved package keeps what its old lines were', () => {
  const PKG = JSON.stringify({ dependencies: { react: '19.0.0', 'react-native-web': '0.19.0' } });
  const motion = `import Animated from 'react-native-reanimated';\n${'// line\n'.repeat(20)}`;
  const classes = `export const s = "w-[1px]";\n${'// line\n'.repeat(20)}`;
  const files = (at) => ({ 'package.json': '{}', [`${at}/package.json`]: PKG, [`${at}/src/a.tsx`]: motion, [`${at}/src/b.ts`]: classes });
  for (const [from, to] of [['apps/old', 'apps/new'], ['apps/group/old', 'libs/deep/er/new']]) {
    const quiet = renamed(from, to, { files: files(from) });
    assert.equal(quiet.status, 0, quiet.stderr);
    assert.equal(quiet.decision, 'allow', `${from} -> ${to}`);
    const root = gitRepo(files(from));
    mkdirSync(join(root, to, '..'), { recursive: true });
    git(root, 'mv', from, to);
    write(root, `${to}/src/b.ts`, `${classes}export const t = "gap-[3px]";\n`);
    git(root, 'add', '-A');
    const r = gate(root, 'git commit -m x');
    assert.equal(r.decision, 'deny', to);
    assert.match(r.reason, /gap-\[3px\]/);
    assert.doesNotMatch(r.reason, /w-\[1px\]|reanimated-on-web:|b\.ts:1 /);
  }
});

test('gate: git options that name a repository are read', () => {
  const plain = mkdtempSync(join(tmpdir(), 'rp-nogit-'));
  for (const command of ['git --git-dir=/x/.git commit -m x', `git --git-dir=/x/.git --work-tree="${plain}" commit -m x`, 'GIT_DIR=/x/.git git commit -m x']) {
    const r = gate(plain, command);
    assert.equal(r.status, 0, `${command}: ${r.stderr}`);
    assert.equal(r.decision, 'allow', command);
  }
  for (const before of ['set -e; ', 'echo hi && ', "bash -c 'echo hi' && "]) {
    for (const command of [`git --git-dir=/x/.git --work-tree="${plain}" commit -m x`, 'git --git-dir /x/.git commit -m x', 'GIT_DIR=/x/.git git commit -m x']) {
      const r = gate(plain, before + command);
      assert.equal(r.status, 0, `${before}${command}: ${r.stderr}`);
    }
  }
  assert.equal(gate(plain, `bash -c 'git --git-dir=/x/.git commit -m x'`).status, 0);
  assert.equal(gate(plain, `echo hi && bash -c 'git --git-dir=/x/.git commit -m x'`).status, 0);
  assert.equal(gate(plain, 'git init && git commit -m "about --git-dir"').status, 2, 'a message is not an option');
});

test('gate: more forms leave a folder variable unknown', () => {
  const root = stagedCleanUnstagedBad();
  const commit = 'git -C "$W" commit -m x';
  for (const form of ["echo $$'a'", 'echo $$"a"', 'echo $HOME(N)', 'echo "$HOME"(N)', 'echo $=HOME(N)', 'echo $~HOME(N)', 'echo $^HOME(N)', 'echo $HOME/$(echo .)(N)', 'echo ${HOME}(N)', 'echo $HOME/*(N)', 'echo $\\\n{W::=/tmp}', 'ls; set -A W /tmp', 'ls; set -- a']) {
    const r = gate(root, `W=${root}; ${form}; ${commit}`);
    assert.equal(r.status, 2, `${form}: ${r.stdout}`);
    assert.match(r.stderr, /cannot tell which folder/, form);
  }
  for (const form of ['ls; set -e', 'echo "$(pwd) (x)"', "awk '{print $2,length($3)}' /dev/null"]) {
    assert.equal(gate(root, `W=${root}; ${form}; git -C "$W" commit -am x`).decision, 'deny', form);
  }
});
