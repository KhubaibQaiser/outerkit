import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { runLayers } from './layer-links.mjs';
import './test-temp.mjs';

const SCRIPT = fileURLToPath(new URL('./layer-links.mjs', import.meta.url));

function put(file, text = 'x\n') {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function world({ cursor = true } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'links-'));
  const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: join(home, '.config') };
  mkdirSync(join(home, '.claude'));
  if (cursor) mkdirSync(join(home, '.cursor'));
  const personal = (name) => join(home, '.config', 'outerkit', 'personal', name);
  put(personal('rules/tone.md'), 'Be short.\n');
  put(personal('skills/mine/SKILL.md'), '# mine\n');
  put(personal('skills/mine/notes/a.md'), 'a\n');
  return { home, env, personal, at: (path) => join(home, path) };
}

async function run(w, args = [], { answer = 'yes', terminal = true } = {}) {
  const lines = [];
  const questions = [];
  const code = await runLayers({
    args,
    env: w.env,
    home: w.home,
    terminal,
    ask: async (question) => {
      questions.push(question);
      return answer;
    },
    write: (line) => lines.push(line),
  });
  return { code, out: lines.join('\n'), questions };
}

const listed = (w, path) => (existsSync(w.at(path)) ? readdirSync(w.at(path)).sort() : []);
const nothing = (w) => ['.claude/skills', '.claude/rules', '.cursor/skills', '.cursor/rules'].flatMap((path) => listed(w, path));

test('--dry-run lists what the personal folder holds and each change, and writes nothing', async () => {
  const w = world();
  put(w.personal('lessons.md'));
  put(w.personal('guardrails.json'), '{}');
  const r = await run(w, ['--dry-run']);
  assert.equal(r.code, 0, r.out);
  for (const held of ['skills/mine', 'rules/tone.md', 'lessons.md', 'guardrails.json']) assert.match(r.out, new RegExp(held));
  for (const target of ['.claude/skills/mine', '.claude/rules/tone.md', '.cursor/skills/mine', '.cursor/rules/outerkit-tone.mdc']) assert.ok(r.out.includes(`~/${target}`), target);
  assert.deepEqual([nothing(w), r.questions], [[], []]);
});

test('after a yes, Claude Code gets links and Grok Build gets copies, and a second run changes nothing', async () => {
  const w = world();
  const r = await run(w);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.questions.length, 1);
  assert.equal(readlinkSync(w.at('.claude/skills/mine')), w.personal('skills/mine'));
  assert.equal(readlinkSync(w.at('.claude/rules/tone.md')), w.personal('rules/tone.md'));
  assert.equal(lstatSync(w.at('.cursor/skills/mine')).isDirectory(), true);
  assert.equal(readFileSync(w.at('.cursor/skills/mine/notes/a.md'), 'utf8'), 'a\n');
  assert.match(readFileSync(w.at('.cursor/rules/outerkit-tone.mdc'), 'utf8'), /^---\ndescription: .*outerkit.*\nalwaysApply: true\n---\nBe short\.\n$/);
  const again = await run(w);
  assert.deepEqual([again.code, again.questions], [0, []]);
  assert.match(again.out, /nothing to change/);
});

test('any answer but yes writes nothing', async () => {
  const w = world();
  const r = await run(w, [], { answer: 'y' });
  assert.equal(r.code, 1);
  assert.deepEqual(nothing(w), []);
});

test('it refuses without a terminal, and from an agent', async () => {
  const w = world();
  assert.equal((await run(w, [], { terminal: false })).code, 1);
  w.env.CLAUDECODE = '1';
  assert.equal((await run(w)).code, 1);
  const cli = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: w.env, input: 'yes\n' });
  assert.equal(cli.status, 1, cli.stderr);
  assert.match(cli.stdout, /only at a terminal/);
  assert.deepEqual(nothing(w), []);
});

test('a provider whose folder is absent gets nothing', async () => {
  const w = world({ cursor: false });
  assert.equal((await run(w)).code, 0);
  assert.equal(existsSync(w.at('.cursor')), false);
});

test('a real file at a target is backed up, and --remove puts it back', async () => {
  const w = world();
  put(w.at('.claude/rules/tone.md'), 'my own\n');
  const r = await run(w);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /backed up ~\/\.claude\/rules\/tone\.md/);
  put(w.at('.claude/rules/other.md'), 'not ours\n');
  const removed = await run(w, ['--remove'], { terminal: false });
  assert.equal(removed.code, 0, removed.out);
  assert.equal(readFileSync(w.at('.claude/rules/tone.md'), 'utf8'), 'my own\n');
  assert.deepEqual(listed(w, '.claude/rules'), ['other.md', 'tone.md']);
  assert.deepEqual([listed(w, '.claude/skills'), listed(w, '.cursor/skills'), listed(w, '.cursor/rules')], [[], [], []]);
});

test('a file removed from the personal folder leaves every provider on the next run', async () => {
  const w = world();
  await run(w);
  rmSync(w.personal('rules/tone.md'));
  rmSync(w.personal('skills/mine'), { recursive: true });
  const r = await run(w);
  assert.match(r.out, /remove ~\/\.claude\/rules\/tone\.md/);
  assert.deepEqual(nothing(w), []);
});

test('--check names a missing item and a drifted copy, and a run rewrites the copy', async () => {
  const w = world();
  assert.equal((await run(w, ['--check'])).code, 1);
  await run(w);
  const clean = await run(w, ['--check'], { terminal: false });
  assert.equal(clean.code, 0, clean.out);
  assert.match(clean.out, /^ok\t.*~\/\.cursor\/skills\/mine/m);
  put(w.at('.cursor/skills/mine/SKILL.md'), 'edited\n');
  put(w.personal('rules/tone.md'), 'Be shorter.\n');
  const r = await run(w, ['--check']);
  assert.equal(r.code, 1);
  assert.match(r.out, /^fail\t.*~\/\.cursor\/skills\/mine/m);
  assert.match(r.out, /^fail\t.*~\/\.cursor\/rules\/outerkit-tone\.mdc/m);
  await run(w);
  assert.equal(readFileSync(w.at('.cursor/skills/mine/SKILL.md'), 'utf8'), '# mine\n');
  assert.equal((await run(w, ['--check'])).code, 0);
});

test('a bad file is reported and skipped, and the rest is still delivered', async () => {
  const w = world();
  put(w.personal('rules/bad.txt'));
  put(w.personal('rules/fronted.md'), '---\npaths: ["a"]\n---\nOnly there.\n');
  mkdirSync(w.personal('skills/empty'), { recursive: true });
  put(w.personal('skills/linked/SKILL.md'));
  symlinkSync(w.at('.config'), w.personal('skills/linked/out'));
  const r = await run(w);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /bad\.txt.*not a \.md rule file/);
  assert.match(r.out, /fronted\.md.*frontmatter/);
  assert.match(r.out, /skills\/empty.*no SKILL\.md/);
  assert.match(r.out, /skills\/linked.*link/);
  assert.deepEqual(listed(w, '.claude/rules'), ['fronted.md', 'tone.md']);
  assert.deepEqual(listed(w, '.cursor/rules'), ['outerkit-tone.mdc']);
  assert.deepEqual(listed(w, '.cursor/skills'), ['mine']);
});

test('a target folder that is inside the personal folder is refused before anything moves', async () => {
  const w = world();
  symlinkSync(w.personal('rules'), w.at('.claude/rules'));
  const r = await run(w);
  assert.equal(r.code, 1);
  assert.match(r.out, /inside/);
  assert.equal(readFileSync(w.personal('rules/tone.md'), 'utf8'), 'Be short.\n');
  assert.deepEqual(listed(w, '.claude/skills'), []);
});

test('an unknown option prints the usage', async () => {
  const r = await run(world(), ['--force']);
  assert.deepEqual([r.code, r.out], [2, 'usage: setup layers [--dry-run|--check|--remove]']);
});
