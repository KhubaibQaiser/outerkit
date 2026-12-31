#!/usr/bin/env node
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { personalDir } from './layers.mjs';
import { printable } from './layers-cli.mjs';
import { loadRules } from './rules-loader.mjs';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'usage: setup layers [--dry-run|--check|--remove]';
const SKILL_MARK = '.outerkit-copy';
const RULE_HEADER = '---\ndescription: Copied by outerkit. Edit the source in its layer, not this copy.\nalwaysApply: true\n---\n';
const PERSONAL_PARTS = ['skills', 'rules', 'guardrails.json', 'skills.json', 'lessons.md'];

const statOf = (path) => lstatSync(path, { throwIfNoEntry: false });
const namesIn = (dir) => (statOf(dir) === undefined ? [] : readdirSync(dir).sort());
const visibleIn = (dir) => namesIn(dir).filter((name) => !name.startsWith('.'));

function places({ env, home }) {
  const personal = personalDir(env);
  const folders = [
    { provider: 'claude', type: 'skills', dir: join(home, '.claude', 'skills') },
    { provider: 'claude', type: 'rules', dir: join(home, '.claude', 'rules') },
    { provider: 'cursor', type: 'skills', dir: join(home, '.cursor', 'skills') },
    { provider: 'cursor', type: 'rules', dir: join(home, '.cursor', 'rules') },
  ].filter(({ provider }) => statOf(join(home, `.${provider}`)) !== undefined);
  const sources = [join(personal, 'skills'), join(personal, 'rules'), join(PLUGIN_ROOT, 'rules')];
  return { home, personal, folders, sources };
}

function treeOf(root, dir = root) {
  return namesIn(dir).flatMap((name) => {
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isDirectory()) return treeOf(root, path);
    if (!stat.isFile()) throw new Error(`${relative(root, path)} is a link or not a regular file`);
    return name === SKILL_MARK && dir === root ? [] : [relative(root, path)];
  });
}

function sameTree(source, copy) {
  const [left, right] = [treeOf(source), treeOf(copy)];
  return left.join('\0') === right.join('\0') && left.every((file) => readFileSync(join(source, file)).equals(readFileSync(join(copy, file))));
}

function personalSkills({ personal }, problems) {
  return visibleIn(join(personal, 'skills')).flatMap((name) => {
    const source = join(personal, 'skills', name);
    try {
      if (!lstatSync(source).isDirectory()) throw new Error('not a folder');
      if (!statOf(join(source, 'SKILL.md'))) throw new Error('no SKILL.md');
      treeOf(source);
      return [{ name, source }];
    } catch (error) {
      problems.push(`${source}: ${error.message}`);
      return [];
    }
  });
}

function wanted(at) {
  const problems = [];
  const skills = personalSkills(at, problems);
  const { rules, errors } = loadRules({ baselineDir: PLUGIN_ROOT, personalDir: at.personal, project: { files: [] } });
  problems.push(...errors.map(({ file, message }) => `${file}: ${message}`));
  const roots = { baseline: PLUGIN_ROOT, personal: at.personal };
  const items = at.folders.flatMap(({ provider, type, dir }) => {
    if (type === 'skills') return skills.map(({ name, source }) => ({ kind: provider === 'claude' ? 'link' : 'tree', source, target: join(dir, name) }));
    return rules.flatMap(({ name, layer, text }) => {
      const source = join(roots[layer], 'rules', name);
      if (provider === 'claude') return [{ kind: 'link', source, target: join(dir, name) }];
      if (text.startsWith('---')) {
        problems.push(`${source}: has its own frontmatter, so it is not copied to Grok Build`);
        return [];
      }
      return [{ kind: 'file', source, target: join(dir, `outerkit-${name.slice(0, -3)}.mdc`), content: `${RULE_HEADER}${text}` }];
    });
  });
  return { items, problems };
}

function isOurs({ sources }, path) {
  const stat = statOf(path);
  if (stat === undefined) return false;
  if (stat.isSymbolicLink()) return sources.some((root) => readlinkSync(path).startsWith(`${root}${sep}`));
  if (stat.isDirectory()) return statOf(join(path, SKILL_MARK)) !== undefined;
  return stat.isFile() && path.endsWith('.mdc') && readFileSync(path, 'utf8').startsWith(RULE_HEADER);
}

function isCurrent({ kind, source, target, content }) {
  const stat = statOf(target);
  if (stat === undefined) return false;
  if (kind === 'link') return stat.isSymbolicLink() && readlinkSync(target) === source;
  if (kind === 'file') return stat.isFile() && readFileSync(target, 'utf8') === content;
  return stat.isDirectory() && statOf(join(target, SKILL_MARK)) !== undefined && sameTree(source, target);
}

function ours(at) {
  return at.folders.flatMap(({ dir }) => namesIn(dir).map((name) => join(dir, name))).filter((path) => isOurs(at, path));
}

function refuseTargetsInsideSources({ folders, sources }) {
  for (const { dir } of folders) {
    if (statOf(dir) === undefined) continue;
    const real = `${realpathSync(dir)}${sep}`;
    if (sources.some((root) => statOf(root) !== undefined && real.startsWith(`${realpathSync(root)}${sep}`))) throw new Error(`${dir} is inside a layer folder, so nothing is written`);
  }
}

function plan(at) {
  refuseTargetsInsideSources(at);
  const { items, problems } = wanted(at);
  const targets = new Set(items.map(({ target }) => target));
  const changes = items.filter((item) => !isCurrent(item)).map((item) => {
    if (statOf(item.target) === undefined) return { ...item, action: 'add' };
    return { ...item, action: isOurs(at, item.target) ? 'rewrite' : 'back up and replace' };
  });
  const stale = ours(at).filter((target) => !targets.has(target)).map((target) => ({ action: 'remove', target }));
  return { items, problems, changes: [...changes, ...stale] };
}

const backupRoot = ({ home }) => join(home, '.claude-setup-backup');

function backUp(at, target, stamp) {
  const to = join(backupRoot(at), stamp, relative(at.home, target));
  mkdirSync(dirname(to), { recursive: true });
  renameSync(target, to);
}

function restore(at, target) {
  const rel = relative(at.home, target);
  const oldest = namesIn(backupRoot(at)).map((stamp) => join(backupRoot(at), stamp, rel)).find((path) => statOf(path) !== undefined);
  if (oldest !== undefined) renameSync(oldest, target);
  return oldest !== undefined;
}

function copyTree(source, target) {
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, SKILL_MARK), 'Copied by outerkit. Edit the source in its layer, not this copy.\n');
  for (const file of treeOf(source)) {
    mkdirSync(dirname(join(target, file)), { recursive: true });
    copyFileSync(join(source, file), join(target, file));
  }
}

function apply(at, changes, { now, say }) {
  const stamp = `${now.toISOString().replaceAll(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${process.pid}`;
  for (const { action, kind, source, target, content } of changes) {
    if (action === 'back up and replace') {
      backUp(at, target, stamp);
      say(`backed up ${target}`);
    } else if (action !== 'add') {
      rmSync(target, { recursive: true });
    }
    if (action === 'remove') {
      say(restore(at, target) ? `removed ${target} and restored what was there before` : `removed ${target}`);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    if (kind === 'link') symlinkSync(source, target);
    else if (kind === 'file') writeFileSync(target, content);
    else copyTree(source, target);
    say(`${kind === 'link' ? 'linked' : 'copied'} ${target}`);
  }
}

export async function runLayers({ args, env = process.env, home = homedir(), terminal, ask, write, now = new Date() }) {
  const say = (line) => write(printableLine(line, home));
  const [option, ...rest] = args;
  if (rest.length > 0 || ![undefined, '--dry-run', '--check', '--remove'].includes(option)) {
    write(USAGE);
    return 2;
  }
  try {
    const at = places({ env, home });
    if (option === '--remove') {
      apply(at, ours(at).map((target) => ({ action: 'remove', target })), { now, say });
      return 0;
    }
    const { items, problems, changes } = plan(at);
    if (option === '--check') {
      const behind = new Set(changes.map(({ target }) => target));
      for (const { target } of items.filter((item) => !behind.has(item.target))) write(`ok\t${printableLine(target, home)}`);
      for (const { action, target } of changes) write(`fail\t${printableLine(`${target} is out of date (${action})`, home)}`);
      for (const problem of problems) write(`fail\t${printableLine(problem, home)}`);
      return changes.length + problems.length === 0 ? 0 : 1;
    }
    say(`${at.personal} holds: ${PERSONAL_PARTS.flatMap((name) => (['skills', 'rules'].includes(name) ? visibleIn(join(at.personal, name)).map((file) => `${name}/${file}`) : [name].filter(() => statOf(join(at.personal, name))))).join(', ') || 'nothing'}`);
    for (const problem of problems) say(`skipped: ${problem}`);
    for (const { action, kind, target } of changes) say(`${action}${kind === undefined ? '' : ` (${kind === 'link' ? 'link' : 'copy'})`} ${target}`);
    if (changes.length === 0) say('nothing to change');
    if (option !== '--dry-run' && changes.length > 0) {
      if (!terminal || env.CLAUDECODE || env.OUTERKIT_UNATTENDED === '1') {
        say('These changes are written only at a terminal, by you: not from a script or an agent.');
        return 1;
      }
      if ((await ask('Make these changes? Type yes: ')) !== 'yes') {
        say('nothing was changed');
        return 1;
      }
      apply(at, changes, { now, say });
    }
    return problems.length === 0 ? 0 : 1;
  } catch (error) {
    say(`setup layers: ${error.message}`);
    return 1;
  }
}

const printableLine = (line, home) => printable(line.replaceAll(home, '~'));

async function ask(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  runLayers({ args: process.argv.slice(2), terminal, ask, write: (line) => process.stdout.write(`${line}\n`) }).then((code) => {
    process.exitCode = code;
  });
}
