import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
  const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), OUTERKIT_STATE_DIR: join(home, 'state') };
  mkdirSync(join(home, '.claude'));
  if (cursor) mkdirSync(join(home, '.cursor'));
  const personal = (name) => join(home, '.config', 'outerkit', 'personal', name);
  put(personal('rules/tone.md'), 'Be short.\n');
  put(personal('skills/mine/SKILL.md'), '# mine\n');
  put(personal('skills/mine/notes/a.md'), 'a\n');
  return { home, env, personal, at: (path) => join(home, path) };
}

async function run(w, args = [], { answer = 'yes', terminal = true, meanwhile = () => {}, cwd = w.home } = {}) {
  const lines = [];
  const questions = [];
  const code = await runLayers({
    args,
    cwd,
    env: w.env,
    home: w.home,
    terminal,
    ask: async (question) => {
      questions.push(question);
      meanwhile();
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
  const removed = await run(w, ['--remove']);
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

test('--check names a missing item and a drifted copy, and a run rewrites only what is unchanged since it was written', async () => {
  const w = world();
  assert.equal((await run(w, ['--check'])).code, 1);
  await run(w);
  const clean = await run(w, ['--check'], { terminal: false });
  assert.equal(clean.code, 0, clean.out);
  assert.match(clean.out, /^ok\t.*~\/\.cursor\/skills\/mine/m);
  put(w.personal('rules/tone.md'), 'Be shorter.\n');
  const behind = await run(w, ['--check']);
  assert.equal(behind.code, 1);
  assert.match(behind.out, /^fail\t.*~\/\.cursor\/rules\/outerkit-tone\.mdc/m);
  assert.equal((await run(w)).code, 0);
  assert.match(readFileSync(w.at('.cursor/rules/outerkit-tone.mdc'), 'utf8'), /Be shorter\.\n$/);
  assert.equal((await run(w, ['--check'])).code, 0);
});

test('a copy with anything changed or added in it is left as it is, and named', async () => {
  for (const [file, text] of [['.cursor/skills/mine/SKILL.md', 'edited\n'], ['.cursor/skills/mine/own.md', 'own work\n'], ['.cursor/skills/mine/kept/.keep', ''], ['.cursor/rules/outerkit-tone.mdc', 'mine now\n']]) {
    const w = world();
    await run(w);
    put(w.at(file), text);
    const top = file.split('/').slice(0, 3).join('/');
    for (const args of [[], ['--check'], ['--remove']]) {
      const r = await run(w, args);
      assert.ok(r.out.includes(`~/${top}`) && /left alone/.test(r.out), `${file} ${args}: ${r.out}`);
      assert.equal(readFileSync(w.at(file), 'utf8'), text, `${file} ${args}`);
    }
    assert.equal((await run(w, ['--check'])).code, 1);
  }
});

test('folders, files and links you made beside or out of the delivered ones are never touched', async () => {
  const w = world();
  await run(w);
  cpSync(w.at('.cursor/skills/mine'), w.at('.cursor/skills/my-variant'), { recursive: true });
  cpSync(w.at('.cursor/rules/outerkit-tone.mdc'), w.at('.cursor/rules/my-variant.mdc'));
  put(w.at('.cursor/skills/unmarked/SKILL.md'));
  symlinkSync(w.personal('skills/mine'), w.at('.claude/skills/alias'));
  put(w.at('elsewhere/SKILL.md'));
  symlinkSync(w.at('elsewhere'), w.at('.claude/skills/foreign'));
  rmSync(w.personal('skills/mine'), { recursive: true });
  for (const args of [[], ['--remove']]) await run(w, args);
  assert.deepEqual(listed(w, '.cursor/skills'), ['my-variant', 'unmarked']);
  assert.deepEqual(listed(w, '.cursor/rules'), ['my-variant.mdc']);
  assert.deepEqual(readdirSync(w.at('.claude/skills')).sort(), ['alias', 'foreign']);
});

test('a link you put where a delivered one was is left alone', async () => {
  const w = world();
  await run(w);
  rmSync(w.at('.claude/skills/mine'));
  put(w.at('elsewhere/SKILL.md'));
  symlinkSync(w.at('elsewhere'), w.at('.claude/skills/mine'));
  for (const args of [[], ['--remove']]) {
    await run(w, args);
    assert.equal(readlinkSync(w.at('.claude/skills/mine')), w.at('elsewhere'), String(args));
  }
});

test('what was delivered from an earlier place of a layer is still known', async () => {
  const w = world();
  await run(w);
  const before = w.env.XDG_CONFIG_HOME;
  w.env.XDG_CONFIG_HOME = w.at('moved');
  mkdirSync(w.at('moved/outerkit'), { recursive: true });
  renameSync(join(before, 'outerkit', 'personal'), w.at('moved/outerkit/personal'));
  rmSync(w.at('moved/outerkit/personal/rules/tone.md'));
  assert.equal((await run(w, ['--check'])).code, 1);
  await run(w);
  assert.equal(readlinkSync(w.at('.claude/skills/mine')), w.at('moved/outerkit/personal/skills/mine'));
  assert.deepEqual(listed(w, '.claude/rules'), []);
});

test('the file restored is the one this delivery moved away, not an older backup', async () => {
  const w = world();
  put(w.at('.claude-setup-backup/19990101-000000-1/.claude/rules/tone.md'), 'ancient\n');
  put(w.at('.claude/rules/tone.md'), 'my own\n');
  await run(w);
  await run(w, ['--remove']);
  assert.equal(readFileSync(w.at('.claude/rules/tone.md'), 'utf8'), 'my own\n');
});

test('a stop between the backup and the write is repaired by --remove', async () => {
  const w = world();
  put(w.at('.claude/rules/tone.md'), 'my own\n');
  await run(w);
  rmSync(w.at('.claude/rules/tone.md'));
  const r = await run(w, ['--remove']);
  assert.equal(r.code, 0, r.out);
  assert.equal(readFileSync(w.at('.claude/rules/tone.md'), 'utf8'), 'my own\n');
});

test('without the record nothing is deleted, and an unreadable record stops the command', async () => {
  const w = world();
  await run(w);
  const all = () => nothing(w).length;
  const count = all();
  const record = w.at('state/layer-links.json');
  writeFileSync(record, '{');
  rmSync(w.personal('rules/tone.md'));
  for (const args of [[], ['--check'], ['--remove']]) assert.equal((await run(w, args)).code, 1);
  assert.equal(all(), count);
  rmSync(record);
  for (const args of [[], ['--remove']]) await run(w, args);
  assert.equal(all(), count);
});

test('a record that names a place outside the provider folders is refused', async () => {
  const w = world();
  put(w.at('keep.md'), 'keep\n');
  put(w.at('state/layer-links.json'), JSON.stringify({ v: 1, entries: { [w.at('keep.md')]: { kind: 'file', hash: createHash('sha256').update('keep\n').digest('hex'), backup: null } } }));
  assert.equal((await run(w, ['--remove'])).code, 1);
  assert.equal(readFileSync(w.at('keep.md'), 'utf8'), 'keep\n');
});

test('--remove lists the same way and asks for the same yes', async () => {
  const w = world();
  await run(w);
  const count = nothing(w).length;
  for (const options of [{ terminal: false }, { answer: 'no' }]) {
    const r = await run(w, ['--remove'], options);
    assert.equal(r.code, 1);
    assert.ok(r.out.includes('remove ~/.claude/rules/tone.md'), r.out);
    assert.equal(nothing(w).length, count);
  }
  w.env.OUTERKIT_UNATTENDED = '1';
  assert.equal((await run(w, ['--remove'])).code, 1);
  assert.equal(nothing(w).length, count);
});

test('the unattended signal alone stops a first delivery', async () => {
  const w = world();
  w.env.OUTERKIT_UNATTENDED = '1';
  assert.equal((await run(w)).code, 1);
  assert.deepEqual(nothing(w), []);
});

test('nothing is written when a target changed while the question was open', async () => {
  const w = world();
  const r = await run(w, [], { meanwhile: () => put(w.at('.claude/rules/tone.md'), 'just written\n') });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /changed while/);
  assert.equal(readFileSync(w.at('.claude/rules/tone.md'), 'utf8'), 'just written\n');
  assert.deepEqual(listed(w, '.claude/skills'), []);
});

test('a copy holds exactly the files of its skill', async () => {
  const w = world();
  put(w.personal('skills/mine/.DS_Store'));
  await run(w);
  assert.deepEqual(readdirSync(w.at('.cursor/skills/mine'), { recursive: true }).sort(), ['SKILL.md', 'notes', join('notes', 'a.md')]);
});

test('--check fails on a skipped file even when everything else is current', async () => {
  const w = world();
  await run(w);
  put(w.personal('rules/bad.txt'));
  const r = await run(w, ['--check']);
  assert.equal(r.code, 1);
  assert.match(r.out, /^fail\t.*bad\.txt/m);
});

test('control characters in names never reach the terminal', async () => {
  const w = world();
  put(w.personal('skills/od\u0007d\u001b/SKILL.md'));
  put(w.personal('rules/b\u0007d.txt'));
  for (const args of [['--dry-run'], [], ['--check'], ['--remove']]) {
    const { out } = await run(w, args);
    assert.doesNotMatch(out.replaceAll(/[\n\t]/g, ''), /\p{Cc}/u, String(args));
  }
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

test('something left alone names the possible cause and the next step, and the run is not a success', async () => {
  const w = world();
  await run(w);
  put(w.at('.cursor/skills/mine/SKILL.md'), 'half\n');
  for (const [args, code] of [[[], 1], [['--dry-run'], 1], [['--check'], 1], [['--remove'], 0]]) {
    const r = await run(w, args);
    assert.equal(r.code, code, `${args} ${r.out}`);
    assert.match(r.out, /if you didn't change it, a run was stopped: move it away and run again/i, String(args));
  }
});

test('without the record, what looks like outerkit\'s is named and nothing is called ok', async () => {
  const w = world();
  await run(w);
  const count = nothing(w).length;
  rmSync(w.at('state/layer-links.json'));
  for (const args of [[], ['--check'], ['--remove']]) {
    const r = await run(w, args);
    assert.equal(r.code, 1, `${args} ${r.out}`);
    for (const path of ['.claude/skills/mine', '.claude/rules/tone.md', '.cursor/skills/mine', '.cursor/rules/outerkit-tone.mdc']) assert.match(r.out, new RegExp(`~/${path.replaceAll('.', '\\.')} .*not in its record`), `${args} ${path}`);
    assert.doesNotMatch(r.out, /^ok\t/m);
    assert.equal(nothing(w).length, count);
  }
});

test('a second run is refused while one is writing, and the lock is gone afterwards', async () => {
  const w = world();
  put(w.at('state/layer-links.lock'), '4242');
  const r = await run(w);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /another run.*4242.*layer-links\.lock/i);
  assert.deepEqual(nothing(w), []);
  rmSync(w.at('state/layer-links.lock'));
  assert.equal((await run(w)).code, 0);
  assert.equal(existsSync(w.at('state/layer-links.lock')), false);
});

test('a skill renamed only in its capitals is delivered under the new name', async () => {
  const w = world();
  await run(w);
  renameSync(w.personal('skills/mine'), w.personal('skills/Mine'));
  const r = await run(w);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual([listed(w, '.claude/skills'), listed(w, '.cursor/skills')], [['Mine'], ['Mine']]);
  assert.equal((await run(w, ['--check'])).code, 0);
});

test('a rewrite keeps the pointer to the file it once moved away, and no newer backup takes its place', async () => {
  const w = world();
  put(w.at('.claude/rules/tone.md'), 'my own\n');
  await run(w);
  renameSync(w.personal('rules/tone.md'), w.personal('rules/kept.md'));
  renameSync(w.personal('rules/kept.md'), w.personal('rules/tone.md'));
  put(w.personal('rules/tone.md'), 'Changed.\n');
  w.env.XDG_CONFIG_HOME = w.at('moved');
  mkdirSync(w.at('moved/outerkit'), { recursive: true });
  renameSync(w.at('.config/outerkit/personal'), w.at('moved/outerkit/personal'));
  assert.equal((await run(w)).code, 0);
  put(w.at('.claude-setup-backup/29990101-000000-1/.claude/rules/tone.md'), 'someone else\n');
  await run(w, ['--remove']);
  assert.equal(readFileSync(w.at('.claude/rules/tone.md'), 'utf8'), 'my own\n');
});

test('a record whose backup lies outside the backup folder is refused', async () => {
  const w = world();
  put(w.at('keep.md'), 'keep\n');
  put(w.at('state/layer-links.json'), JSON.stringify({ v: 1, entries: { [w.at('.claude/rules/tone.md')]: { kind: 'link', link: 'x', backup: w.at('keep.md') } } }));
  assert.equal((await run(w, ['--remove'])).code, 1);
  assert.equal(readFileSync(w.at('keep.md'), 'utf8'), 'keep\n');
});

test('a file or folder that appears while the run is writing is not overwritten', async () => {
  for (const [path, file] of [['.cursor/rules/outerkit-tone.mdc', '.cursor/rules/outerkit-tone.mdc'], ['.cursor/skills/mine', '.cursor/skills/mine/SKILL.md'], ['.cursor/skills/mine', '.cursor/skills/mine/own.md']]) {
    const w = world();
    let made = false;
    const code = await runLayers({
      args: [],
      env: w.env,
      home: w.home,
      terminal: true,
      ask: async () => 'yes',
      write: (line) => {
        if (!made && line.startsWith('linked ')) {
          put(w.at(file), 'theirs\n');
          made = true;
        }
      },
    });
    assert.deepEqual([made, code, readFileSync(w.at(file), 'utf8')], [true, 1, 'theirs\n'], path);
  }
});

test('the command line counts a pipe as no terminal', () => {
  const w = world();
  const cli = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: w.env, input: 'yes\n' });
  assert.equal(cli.status, 1, cli.stderr);
  assert.match(cli.stdout, /only at a terminal/);
  assert.deepEqual(nothing(w), []);
});

function project(w, at = 'work/app') {
  const root = w.at(at);
  mkdirSync(root, { recursive: true });
  assert.equal(spawnSync('git', ['init', '-q', root], { env: w.env }).status, 0);
  put(join(root, '.outerkit', 'rules', 'house.md'), 'Tabs.\n');
  return root;
}

test("a project's rules are linked inside the project, relatively, for Claude Code only", async () => {
  const w = world();
  const cwd = project(w);
  const r = await run(w, [], { cwd });
  assert.equal(r.code, 0, r.out);
  assert.equal(readlinkSync(join(cwd, '.claude/rules/house.md')), '../../.outerkit/rules/house.md');
  assert.equal(existsSync(join(cwd, '.cursor')), false);
  assert.deepEqual(listed(w, '.claude/rules'), ['tone.md']);
  assert.deepEqual(listed(w, '.cursor/rules'), ['outerkit-tone.mdc']);
  const again = await run(w, [], { cwd });
  assert.deepEqual([again.code, again.questions], [0, []]);
});

test("a run elsewhere leaves a project's links, and a rule removed from the project goes on its next run there", async () => {
  const w = world();
  const [one, two] = [project(w, 'work/one'), project(w, 'work/two')];
  await run(w, [], { cwd: one });
  await run(w, [], { cwd: two });
  await run(w);
  assert.deepEqual([listed(w, 'work/one/.claude/rules'), listed(w, 'work/two/.claude/rules')], [['house.md'], ['house.md']]);
  rmSync(join(one, '.outerkit/rules/house.md'));
  await run(w, [], { cwd: one });
  assert.deepEqual([listed(w, 'work/one/.claude/rules'), listed(w, 'work/two/.claude/rules')], [[], ['house.md']]);
  await run(w, ['--remove']);
  assert.deepEqual([listed(w, 'work/two/.claude/rules'), nothing(w)], [[], []]);
});

test("the project's own file at a target is not replaced", async () => {
  const w = world();
  const cwd = project(w);
  put(join(cwd, '.claude/rules/house.md'), 'committed\n');
  const r = await run(w, [], { cwd });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /work\/app\/\.claude\/rules\/house\.md.*not replaced/);
  assert.equal(readFileSync(join(cwd, '.claude/rules/house.md'), 'utf8'), 'committed\n');
  assert.equal(existsSync(w.at('.claude-setup-backup')), false);
});

test('in a package, the links sit beside the package that holds the rules', async () => {
  const w = world();
  const root = project(w);
  put(join(root, 'web/.outerkit/rules/web.md'));
  await run(w, [], { cwd: join(root, 'web') });
  assert.equal(readlinkSync(join(root, 'web/.claude/rules/web.md')), '../../.outerkit/rules/web.md');
});

test('a project rules folder that leads out of the project, or into .outerkit, skips only that project', async () => {
  for (const [linked, to] of [['.claude/rules', 'elsewhere'], ['.claude/rules', 'work/app/.outerkit/rules'], ['.claude', 'elsewhere']]) {
    const w = world();
    const cwd = project(w);
    put(join(cwd, '.outerkit/rules/tone.md'));
    mkdirSync(w.at('elsewhere'), { recursive: true });
    mkdirSync(dirname(join(cwd, linked)), { recursive: true });
    symlinkSync(w.at(to), join(cwd, linked));
    const r = await run(w, [], { cwd });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /skipped: .*work\/app\/\.claude(\/rules)? is a link/);
    assert.deepEqual([listed(w, '.claude/rules'), listed(w, 'elsewhere'), readdirSync(join(cwd, '.outerkit/rules')).sort()], [['tone.md'], [], ['house.md', 'tone.md']], to);
  }
});

test('a project folder that becomes a link keeps what an earlier run put there', async () => {
  const w = world();
  const cwd = project(w);
  await run(w, [], { cwd });
  renameSync(join(cwd, '.claude'), w.at('elsewhere'));
  symlinkSync(w.at('elsewhere'), join(cwd, '.claude'));
  await run(w, [], { cwd });
  assert.equal(readlinkSync(w.at('elsewhere/rules/house.md')), '../../.outerkit/rules/house.md');
});

test('a record naming a link in a project that outerkit would not make is refused', async () => {
  const w = world();
  const cwd = project(w);
  mkdirSync(join(cwd, '.claude/rules'), { recursive: true });
  symlinkSync(w.at('elsewhere'), join(cwd, '.claude/rules/own.md'));
  put(w.at('state/layer-links.json'), JSON.stringify({ v: 1, entries: { [join(cwd, '.claude/rules/own.md')]: { kind: 'link', link: w.at('elsewhere'), backup: null } } }));
  assert.equal((await run(w, ['--remove'])).code, 1);
  assert.equal(readlinkSync(join(cwd, '.claude/rules/own.md')), w.at('elsewhere'));
});

const linksIn = (root, at = '.') => readdirSync(join(root, at, '.claude', 'rules')).sort();
const commit = (w, root) => assert.equal(spawnSync('git', ['-C', root, 'add', '-A'], { env: w.env }).status, 0);
const linkByHand = (root, name, to = `../../.outerkit/rules/${name}`) => {
  mkdirSync(join(root, '.claude', 'rules'), { recursive: true });
  symlinkSync(to, join(root, '.claude', 'rules', name));
};

test("a run in a package leaves the root's link to a rule the package also has", async () => {
  const w = world();
  const root = project(w);
  put(join(root, '.outerkit/rules/style.md'), 'root\n');
  put(join(root, 'web/.outerkit/rules/style.md'), 'web\n');
  await run(w, [], { cwd: root });
  const r = await run(w, [], { cwd: join(root, 'web') });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual([linksIn(root), linksIn(root, 'web')], [['house.md', 'style.md'], ['style.md']]);
  assert.equal((await run(w, ['--check'], { cwd: root })).code, 0);
});

test('a dangling link of the kind outerkit makes is named and removed without a record', async () => {
  const w = world();
  const root = project(w);
  put(join(root, 'web/.outerkit/rules/web.md'));
  linkByHand(root, 'house.md');
  linkByHand(root, 'gone.md');
  linkByHand(join(root, 'web'), 'old.md');
  linkByHand(root, 'other.md', '../../.outerkit/rules/else.md');
  linkByHand(root, 'own.md', '../../docs/own.md');
  linkByHand(join(root, 'web'), 'web.md');
  commit(w, root);
  const check = await run(w, ['--check'], { cwd: root });
  assert.equal(check.code, 1, check.out);
  assert.match(check.out, /^fail\t.*work\/app\/\.claude\/rules\/gone\.md/m);
  assert.match(check.out, /^fail\t.*work\/app\/web\/\.claude\/rules\/old\.md/m);
  assert.doesNotMatch(check.out, /(other|own)\.md/);
  const r = await run(w, [], { cwd: root });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual([linksIn(root), linksIn(root, 'web')], [['house.md', 'other.md', 'own.md'], ['web.md']]);
});

test('a run that changes project links says to commit them', async () => {
  const w = world();
  const cwd = project(w);
  assert.match((await run(w, [], { cwd })).out, /Commit .*\.claude\/rules/);
  assert.doesNotMatch((await run(world())).out, /Commit /);
});

test('--remove says before the yes that it reaches every project', async () => {
  const w = world();
  const cwd = project(w);
  await run(w, [], { cwd });
  const r = await run(w, ['--remove'], { answer: 'no' });
  assert.match(r.out, /every project/);
  assert.deepEqual(linksIn(cwd), ['house.md']);
  const none = world();
  await run(none);
  assert.doesNotMatch((await run(none, ['--remove'])).out, /every project/);
});

test('a linked rules folder in .outerkit is named, not skipped silently', async () => {
  const w = world();
  const cwd = project(w);
  renameSync(join(cwd, '.outerkit/rules'), join(cwd, 'shared'));
  symlinkSync('../shared', join(cwd, '.outerkit/rules'));
  for (const args of [[], ['--check']]) {
    const r = await run(w, args, { cwd });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /work\/app\/\.outerkit\/rules is a link/, String(args));
  }
});

test('a linked .claude that keeps old rule links from being looked at is named', async () => {
  const w = world();
  const cwd = project(w);
  rmSync(join(cwd, '.outerkit/rules'), { recursive: true });
  mkdirSync(w.at('elsewhere'));
  symlinkSync(w.at('elsewhere'), join(cwd, '.claude'));
  for (const args of [[], ['--check']]) assert.match((await run(w, args, { cwd })).out, /work\/app\/\.claude is a link/, String(args));
});

test("a deleted rule's link goes only on a run in its own project", async () => {
  const w = world();
  const [one, two] = [project(w, 'work/app'), project(w, 'work/app-two')];
  await run(w, [], { cwd: one });
  await run(w, [], { cwd: two });
  rmSync(join(two, '.outerkit/rules/house.md'));
  await run(w);
  await run(w, [], { cwd: one });
  assert.deepEqual(linksIn(two), ['house.md']);
});

test("a run at the root removes a package's link only once its source is gone", async () => {
  const w = world();
  const root = project(w);
  put(join(root, 'web/.outerkit/rules/web.md'));
  await run(w, [], { cwd: join(root, 'web') });
  await run(w, [], { cwd: root });
  assert.deepEqual(linksIn(root, 'web'), ['web.md']);
  rmSync(join(root, 'web/.outerkit/rules/web.md'));
  await run(w, [], { cwd: root });
  assert.deepEqual(linksIn(root, 'web'), []);
});

test("a rule that stops being usable loses its link on a run in its own folder", async () => {
  const w = world();
  const cwd = project(w);
  await run(w, [], { cwd });
  writeFileSync(join(cwd, '.outerkit/rules/house.md'), 'x'.repeat(1_000_000));
  const r = await run(w, [], { cwd });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /skipped: .*house\.md/);
  assert.deepEqual(linksIn(cwd), []);
});

test('the home folder is never treated as a project', async () => {
  const w = world();
  project(w, '.');
  const r = await run(w, [], { cwd: w.home });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(listed(w, '.claude/rules'), ['tone.md']);
});

test('a record of a project link in any other shape is refused', async () => {
  const w = world();
  const cwd = project(w);
  const good = { kind: 'link', link: '../../.outerkit/rules/a.md', backup: null };
  for (const [path, entry] of [['.claude/rules/a.md', { ...good, kind: 'file' }], ['.claude/rules/a.md', { ...good, backup: w.at('x') }], ['docs/a.md', good]]) {
    put(w.at('state/layer-links.json'), JSON.stringify({ v: 1, entries: { [join(cwd, path)]: entry } }));
    const r = await run(w, ['--remove']);
    assert.match(r.out, /not a record this command wrote/, JSON.stringify(entry));
  }
});

test("a bad file in a project's rules is reported and fails the run", async () => {
  const w = world();
  const cwd = project(w);
  put(join(cwd, '.outerkit/rules/bad.txt'));
  for (const args of [[], ['--check']]) {
    const r = await run(w, args, { cwd });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /bad\.txt/, String(args));
  }
});

const settingsOf = (root) => join(root, '.claude', 'settings.local.json');
const readSettings = (root) => JSON.parse(readFileSync(settingsOf(root), 'utf8'));
const personalLink = (w, name = 'tone.md') => w.at(join('.claude', 'rules', name));

function sameName(w, name = 'tone.md') {
  const root = project(w);
  put(join(root, '.outerkit/rules', name), 'Be long.\n');
  put(join(root, '.gitignore'), '.claude/settings.local.json\n');
  return root;
}

test("a project rule named like a personal one replaces it there, after the yes", async () => {
  const w = world();
  const cwd = sameName(w);
  const no = await run(w, [], { cwd, answer: 'no' });
  assert.match(no.out, /leave out ~\/\.claude\/rules\/tone\.md .*settings\.local\.json/);
  assert.equal(existsSync(settingsOf(cwd)), false);
  const r = await run(w, [], { cwd });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(readSettings(cwd), { claudeMdExcludes: [personalLink(w)] });
  assert.doesNotMatch(r.out, /both|does not ignore/);
  const again = await run(w, ['--check'], { cwd });
  assert.equal(again.code, 0, again.out);
});

test('the personal rule is left out under its own capitals', async () => {
  const w = world();
  const cwd = sameName(w, 'Tone.md');
  await run(w, [], { cwd });
  assert.deepEqual(readSettings(cwd).claudeMdExcludes, [personalLink(w)]);
});

test("the user's settings and excludes are kept, and only outerkit's entry is taken out again", async () => {
  const w = world();
  const cwd = sameName(w);
  put(join(cwd, '.outerkit/rules/mine.md'));
  put(w.personal('rules/mine.md'));
  put(settingsOf(cwd), JSON.stringify({ model: 'x', claudeMdExcludes: ['**/other.md', personalLink(w, 'mine.md')] }));
  await run(w, [], { cwd });
  assert.deepEqual(readSettings(cwd), { model: 'x', claudeMdExcludes: ['**/other.md', personalLink(w, 'mine.md'), personalLink(w)] });
  rmSync(join(cwd, '.outerkit/rules/tone.md'));
  rmSync(join(cwd, '.outerkit/rules/mine.md'));
  const r = await run(w, [], { cwd });
  assert.match(r.out, /load ~\/\.claude\/rules\/tone\.md again/);
  assert.deepEqual(readSettings(cwd), { model: 'x', claudeMdExcludes: ['**/other.md', personalLink(w, 'mine.md')] });
});

test('--remove takes the entry out, and a run elsewhere leaves it', async () => {
  const w = world();
  const cwd = sameName(w);
  await run(w, [], { cwd });
  const other = project(w, 'work/other');
  await run(w, [], { cwd: other });
  await run(w);
  assert.deepEqual(readSettings(cwd).claudeMdExcludes, [personalLink(w)]);
  const r = await run(w, ['--remove']);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(readSettings(cwd), {});
});

test('a settings file that cannot be merged stops the run and stays as it is', async () => {
  for (const text of ['{', '[]', '{"claudeMdExcludes":"a"}', '{"claudeMdExcludes":[1]}']) {
    const w = world();
    const cwd = sameName(w);
    put(settingsOf(cwd), text);
    const r = await run(w, [], { cwd });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /settings\.local\.json/);
    assert.deepEqual([readFileSync(settingsOf(cwd), 'utf8'), r.questions, nothing(w)], [text, [], []], text);
  }
});

test('a settings file that is a link is not written through', async () => {
  const w = world();
  const cwd = sameName(w);
  put(w.at('elsewhere.json'), '{}');
  mkdirSync(join(cwd, '.claude'), { recursive: true });
  symlinkSync(w.at('elsewhere.json'), settingsOf(cwd));
  const r = await run(w, [], { cwd });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /settings\.local\.json is a link/);
  assert.equal(readFileSync(w.at('elsewhere.json'), 'utf8'), '{}');
});

test('a settings file git does not ignore is named', async () => {
  const w = world();
  const cwd = sameName(w);
  rmSync(join(cwd, '.gitignore'));
  assert.match((await run(w, [], { cwd })).out, /git does not ignore .*settings\.local\.json/);
});

test("in a worktree the entry goes into the main checkout's settings, which Claude Code reads there", async () => {
  const w = world();
  const main = sameName(w);
  const git = (...args) => assert.equal(spawnSync('git', ['-C', main, '-c', 'user.name=t', '-c', 'user.email=t', ...args], { env: w.env }).status, 0, args.join(' '));
  git('add', '-A');
  git('commit', '-qm', 'x');
  git('worktree', 'add', '-q', '../tree');
  const tree = w.at('work/tree');
  const r = await run(w, [], { cwd: tree });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(readSettings(main).claudeMdExcludes, [personalLink(w)]);
  assert.equal(existsSync(settingsOf(tree)), false);
});

test("a package's rule cannot replace a personal one for the package only, so both load and the run says it", async () => {
  const w = world();
  const root = project(w);
  put(join(root, 'web/.outerkit/rules/tone.md'));
  const r = await run(w, [], { cwd: join(root, 'web') });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /tone\.md.*both/);
  assert.equal(existsSync(settingsOf(root)), false);
  assert.equal(existsSync(settingsOf(join(root, 'web'))), false);
});

test("a run in a package keeps the root's replacement", async () => {
  const w = world();
  const root = sameName(w);
  put(join(root, 'web/.outerkit/rules/tone.md'));
  await run(w, [], { cwd: root });
  const r = await run(w, [], { cwd: join(root, 'web') });
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /load .* again/);
  assert.deepEqual(readSettings(root).claudeMdExcludes, [personalLink(w)]);
});

test('a record naming settings entries outerkit would not write is refused', async () => {
  const w = world();
  const cwd = sameName(w);
  for (const entry of [{ kind: 'excludes', excludes: ['**/x.md'], backup: null }, { kind: 'excludes', excludes: 'x', backup: null }]) {
    put(w.at('state/layer-links.json'), JSON.stringify({ v: 1, entries: { [settingsOf(cwd)]: entry } }));
    assert.match((await run(w, ['--remove'])).out, /not a record this command wrote/, JSON.stringify(entry));
  }
});

test('a project that replaces nothing leaves a settings file unread', async () => {
  const w = world();
  const cwd = project(w);
  put(settingsOf(cwd), '{');
  assert.equal((await run(w, [], { cwd })).code, 0);
});

test('an entry that is already gone from the settings is only forgotten', async () => {
  const w = world();
  const cwd = sameName(w);
  await run(w, [], { cwd });
  rmSync(settingsOf(cwd));
  const r = await run(w, ['--remove']);
  assert.equal(r.code, 0, r.out);
  assert.equal(existsSync(settingsOf(cwd)), false);
  assert.doesNotMatch(r.out, /wrote/);
});

test('without a Claude Code folder a project gets nothing', async () => {
  const w = world();
  rmSync(w.at('.claude'), { recursive: true });
  const cwd = project(w);
  const r = await run(w, [], { cwd });
  assert.equal(r.code, 0, r.out);
  assert.equal(existsSync(join(cwd, '.claude')), false);
});

test('a dangling link reached through a linked folder is not removed', async () => {
  const w = world();
  const cwd = project(w);
  linkByHand(cwd, 'gone.md');
  commit(w, cwd);
  rmSync(join(cwd, '.outerkit/rules'), { recursive: true });
  renameSync(join(cwd, '.claude/rules'), join(cwd, 'moved'));
  symlinkSync('../moved', join(cwd, '.claude/rules'));
  await run(w, [], { cwd });
  assert.deepEqual(readdirSync(join(cwd, 'moved')), ['gone.md']);
});
