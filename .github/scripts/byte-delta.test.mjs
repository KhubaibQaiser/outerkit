import '../../plugins/khubaib/lib/test-temp.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./byte-delta.mjs', import.meta.url));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const SKILL = 'plugins/p/skills/s/SKILL.md';
const skill = (description, body = 'body\n') => `---\nname: s\n${description}\n---\n${body}`;

const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', `user.email=${['t', 'example.invalid'].join('@')}`, ...args], { env }).status, 0);

function commit(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    if (text === null) {
      rmSync(join(dir, name));
      continue;
    }
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'c', '--allow-empty');
}

function report(before, after, base = 'HEAD^1') {
  const dir = mkdtempSync(join(tmpdir(), 'delta-'));
  git(dir, 'init', '-q');
  commit(dir, before);
  commit(dir, after);
  const summary = join(dir, '.git', 'summary.md');
  const r = spawnSync(process.execPath, [SCRIPT, base], { cwd: dir, encoding: 'utf8', env: { ...env, GITHUB_STEP_SUMMARY: summary } });
  return { ...r, summary: r.status === 0 ? readFileSync(summary, 'utf8') : '' };
}

test('a changed description is reported in bytes, key included', () => {
  const r = report({ [SKILL]: skill('description: ab') }, { [SKILL]: skill('description: abé') });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.summary, /\| `plugins\/p\/skills\/s\/SKILL\.md` description \| 15 \| 17 \| \+2 \|/);
});

test('a description changed to another of the same length is reported', () => {
  const r = report({ [SKILL]: skill('description: ab') }, { [SKILL]: skill('description: cd') });
  assert.match(r.summary, /\| 15 \| 15 \| 0 \|/);
});

test('a change to the body of a skill alone is not reported', () => {
  const r = report({ [SKILL]: skill('description: ab') }, { [SKILL]: skill('description: ab', 'other\n') });
  assert.match(r.summary, /No skill description or baseline rules file changed/);
});

test('added and removed skills are reported', () => {
  const added = report({ 'a.md': 'a' }, { [SKILL]: skill('description: ab') });
  assert.match(added.summary, /\| 0 \| 15 \| \+15 \|/);
  const removed = report({ [SKILL]: skill('description: ab') }, { [SKILL]: null });
  assert.match(removed.summary, /\| 15 \| 0 \| -15 \|/);
});

test('each changed baseline rules file is reported by its whole size', () => {
  const r = report(
    { 'home/CLAUDE.md': 'ab', 'plugins/khubaib/rules/one.md': 'abc', 'docs/x.md': 'a' },
    { 'home/CLAUDE.md': 'abcd', 'plugins/khubaib/rules/one.md': 'a', 'docs/x.md': 'aa' },
  );
  assert.match(r.summary, /\| `home\/CLAUDE\.md` \| 2 \| 4 \| \+2 \|/);
  assert.match(r.summary, /\| `plugins\/khubaib\/rules\/one\.md` \| 3 \| 1 \| -2 \|/);
  assert.doesNotMatch(r.summary, /docs/);
});

test('a description over more than one line fails instead of being counted short', () => {
  const r = report({ 'a.md': 'a' }, { [SKILL]: skill('description: >\n  long text') });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /one line/);
});

test('an unknown base fails', () => {
  const r = report({ 'a.md': 'a' }, { 'a.md': 'b' }, 'no-such-ref');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no-such-ref/);
});

const BOM = String.fromCharCode(0xfeff);
const windows = (text) => text.replaceAll('\n', '\r\n');

test('a changed description is reported in a file with Windows line ends or a byte order mark', () => {
  for (const shape of [windows, (text) => `${BOM}${text}`, (text) => `${BOM}${windows(text)}`]) {
    const r = report({ [SKILL]: shape(skill('description: ab')) }, { [SKILL]: shape(skill('description: abcd')) });
    assert.match(r.summary, /\| 15 \| 17 \| \+2 \|/, r.stderr);
  }
});

test('a description that continues after a blank line fails instead of being counted short', () => {
  for (const shape of [(text) => text, windows]) {
    const r = report({ 'a.md': 'a' }, { [SKILL]: shape(skill('description: >\n\n  long text')) });
    assert.notEqual(r.status, 0, r.summary);
    assert.match(r.stderr, /one line/);
  }
});

test('a skill file with no front matter fails instead of counting nothing', () => {
  const r = report({ 'a.md': 'a' }, { [SKILL]: 'description: ab\n' });
  assert.notEqual(r.status, 0, r.summary);
  assert.match(r.stderr, /front matter/);
});
