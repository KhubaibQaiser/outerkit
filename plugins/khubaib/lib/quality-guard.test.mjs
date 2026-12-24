// Tests for the shared guard plumbing, with a toy guard. Run: node --test plugins/khubaib/lib/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { read } from './host.mjs';
import { checkCommitInput as checkCommit, checkHookInput as checkHook, isWaived, newViolations } from './quality-guard.mjs';
import './test-temp.mjs';

const EMAIL = ['t', 'example.invalid'].join('@');
// The checks take the input as the host edge reads it; these tests build Claude Code's raw input.
const checkHookInput = (guard, raw) => checkHook(guard, read('claude', JSON.stringify(raw)));
const checkCommitInput = (guard, raw) => checkCommit(guard, read('claude', JSON.stringify(raw)));

// Flags each line that holds the word BAD, in .txt files.
const toy = {
  name: 'toy',
  files: (name) => name.endsWith('.txt'),
  analyze: (text) => text.split('\n').flatMap((line, i) => (line.includes('BAD') ? [{ rule: 'bad', key: `bad:${line.trim()}`, line: i + 1, detail: line.trim() }] : [])),
  guidance: 'no BAD',
};

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: EMAIL, GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: EMAIL };

function repo(files) {
  // The real path, because git reports the repo's top folder that way (macOS links /var to /private/var).
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'qg-')));
  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env: GIT_ENV });
    assert.equal(r.status, 0, r.stderr);
  };
  const write = (name, text) => {
    mkdirSync(join(root, name, '..'), { recursive: true });
    writeFileSync(join(root, name), text);
  };
  git('init', '-q', '-b', 'main');
  for (const [name, text] of Object.entries(files)) write(name, text);
  git('add', '-A');
  git('commit', '-qm', 'first');
  return { root, git, write };
}

const edit = (root, file, originalFile) => ({ cwd: root, tool_name: 'Edit', tool_input: { file_path: join(root, file) }, tool_response: { originalFile } });
const bash = (root, command) => ({ cwd: root, tool_name: 'Bash', tool_input: { command } });

test('only violations the change adds are reported, counted per key', () => {
  assert.deepEqual(newViolations(toy, 'a.txt', 'BAD one\n', 'ok\nBAD one\n', '/a.txt'), []);
  assert.deepEqual(newViolations(toy, 'a.txt', 'BAD one\n', 'BAD one\nBAD one\n', '/a.txt').map((v) => v.line), [2]);
  assert.deepEqual(newViolations(toy, 'a.txt', null, 'BAD new\n', '/a.txt').map((v) => `${v.file}:${v.line} ${v.rule}`), ['a.txt:1 bad']);
});

test('a waiver names the rule and gives a reason, on the line or in the comment lines above it', () => {
  assert.ok(isWaived('x(); // allow bad: legacy call\n', 'bad', 1));
  assert.ok(isWaived('-- allow bad: table is empty\n-- second comment line\nCREATE x;\n', 'bad', 3));
  assert.ok(isWaived('a\n  b -- allow bad: inside the statement\n', 'bad', 1, 2));
  assert.ok(!isWaived('// allow bad:\nx();\n', 'bad', 2), 'a waiver needs a reason');
  assert.ok(!isWaived('// allow other: reason\nx();\n', 'bad', 2), 'a waiver for another rule does not count');
  assert.ok(!isWaived('// allow bad: reason\n\nx();\n', 'bad', 3), 'a blank line ends the comment lines above');
});

test('a waiver can be made to need a match after the colon, such as a link', () => {
  const link = /https?:\/\/[^\s/]+/;
  assert.ok(isWaived('x(); // allow bad: legacy https://example.com/docs\n', 'bad', 1, 1, link));
  assert.ok(isWaived('x(); // allow bad: https://example.com\n', 'bad', 1, 1, link), 'the link may be the whole reason');
  assert.ok(!isWaived('x(); // allow bad: legacy call\n', 'bad', 1, 1, link), 'no link, no waiver');
  assert.ok(!isWaived('// see https://example.com\n// allow bad: legacy\nx();\n', 'bad', 3, 3, link), 'the link must follow the colon, on the same line');
});

test('the edit hook reads only the guard\'s files and tells old violations from new ones', () => {
  const { root, write } = repo({ 'a.txt': 'BAD old\n', 'b.md': 'BAD\n' });
  write('a.txt', 'BAD old\nBAD new\n');
  assert.deepEqual(checkHookInput(toy, edit(root, 'a.txt', 'BAD old\n')).map((v) => v.detail), ['BAD new']);
  assert.deepEqual(checkHookInput(toy, edit(root, 'b.md', null)), []);
  assert.deepEqual(checkHookInput(toy, { tool_name: 'Read' }), []);
  assert.throws(() => checkHookInput(toy, { cwd: root, tool_name: 'Edit', tool_input: { file_path: join(root, 'a.txt') }, tool_response: {} }), /no tool_response\.originalFile/);
});

test('the commit gate judges what the commit would add, staged or staged by the command', () => {
  const { root, git, write } = repo({ 'a.txt': 'BAD old\n' });
  write('a.txt', 'BAD old\nfine\n');
  write('new.txt', 'BAD fresh\n');
  assert.deepEqual(checkCommitInput(toy, bash(root, 'git commit -m x')), [], 'nothing staged');
  assert.deepEqual(checkCommitInput(toy, bash(root, 'git add -A && git commit -m x')).map((v) => `${v.file}:${v.line}`), ['new.txt:1']);
  git('add', 'new.txt');
  assert.deepEqual(checkCommitInput(toy, bash(root, `git -C ${root} commit -m x`)).map((v) => v.detail), ['BAD fresh']);
  assert.deepEqual(checkCommitInput(toy, bash(root, 'git status')), []);
  assert.deepEqual(checkCommitInput(toy, bash(root, 'echo commit')), []);
});
