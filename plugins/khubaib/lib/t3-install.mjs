#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { t3Folders } from './host.mjs';

const WORKFLOWS = ['outerkit-flow', 'outerkit-setup'];
const ENDED = ['completed', 'stopped', 'skipped', 'cancelled'];
const RECORD = '.outerkit-installed.json';
const REPLACED = [RECORD, 'outerkit-flow', 'outerkit-flow.ts', 'outerkit-setup.ts'];
const PAGE = 500;

class Stop extends Error {}

const unreadable = (why, cause) => new Stop(`Can't tell whether a run is open, so nothing was replaced. ${why}`, { cause });

function listRuns(before) {
  const args = ['workflow', 'list', '--limit', String(PAGE), '--json', ...(before ? ['--before', before] : [])];
  let output;
  try {
    output = execFileSync('t3', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, maxBuffer: Infinity });
  } catch (error) {
    if (error.code === 'ENOENT') throw unreadable('The t3 command was not found. Install it, or add it to PATH, then run this again.', error);
    const reason = String(error.stderr ?? '').trim() || error.message;
    throw unreadable(`\`t3 ${args.join(' ')}\` failed: ${reason}\nOpen T3 Code, turn on Workflows in Settings, Labs, then run this again.`, error);
  }
  let runs;
  try {
    runs = JSON.parse(output);
  } catch (error) {
    throw unreadable('`t3 workflow list` did not print JSON.', error);
  }
  const isRun = (run) => [run?.runId, run?.workflow, run?.status].every((field) => typeof field === 'string');
  if (!Array.isArray(runs) || !runs.every(isRun)) throw unreadable('`t3 workflow list` printed something other than a list of runs.');
  return runs;
}

function allRuns() {
  const runs = new Map();
  let page = listRuns();
  while (page.length > 0) {
    for (const run of page) {
      if (runs.has(run.runId)) throw unreadable('`t3 workflow list` gave the same run twice.');
      runs.set(run.runId, run);
    }
    page = listRuns(page.at(-1).runId);
  }
  return [...runs.values()];
}

function refuseOpenRuns() {
  const open = allRuns().filter((run) => WORKFLOWS.includes(run.workflow) && !ENDED.includes(run.status));
  if (open.length === 0) return;
  const lines = open.map((run) => `  ${run.runId}  ${run.status}  ${run.workflow}  ${run.title ?? ''}\n    cancel it: t3 workflow cancel ${run.runId}`);
  throw new Stop(
    [
      'Nothing was replaced. These runs are not finished:',
      ...lines,
      'Finish each one, or cancel it, then run this again.',
      'A waiting run needs your answer (t3 workflow questions). A paused run goes on with t3 workflow resume <run id>.',
    ].join('\n'),
  );
}

function orWhenMissing(fallback, readIt) {
  try {
    return readIt();
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

const read = (file) => orWhenMissing(null, () => readFileSync(file, 'utf8'));

const entries = (folder) => orWhenMissing([], () => readdirSync(folder));

const filesIn = (folder) =>
  orWhenMissing([], () =>
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => relative(folder, join(entry.parentPath, entry.name))),
  );

function lastInstall(target) {
  const file = join(target, RECORD);
  const text = read(file);
  if (text === null) return { files: [], roles: null };
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Stop(`Nothing was replaced. ${file} is damaged: ${error.message}. Delete it, then run this again.`, { cause: error });
  }
}

function refuseOwnFiles(source, target) {
  const folder = join(target, 'outerkit-flow');
  const known = new Set([...filesIn(join(source, 'outerkit-flow')), ...lastInstall(target).files]);
  const own = filesIn(folder).filter((file) => !known.has(file) && basename(file) !== '.DS_Store');
  if (own.length === 0) return;
  throw new Stop(
    [
      `Nothing was replaced. These files in ${folder} are not outerkit's, and replacing the folder would delete them:`,
      ...own.map((file) => `  ${file}`),
      'Move them out of that folder, then run this again.',
    ].join('\n'),
  );
}

function editedRoles(source, target) {
  const installed = join(target, 'outerkit-flow', 'roles.json');
  const mine = read(installed);
  const next = read(join(source, 'outerkit-flow', 'roles.json'));
  const shippedBefore = lastInstall(target).roles;
  if (mine === null || mine === next || mine === shippedBefore) return null;
  if (next === shippedBefore) return mine;
  throw new Stop(
    `Nothing was replaced. ${installed} is not the file this command last put there, and this version of outerkit ships a different one. Copy your file somewhere else, delete it, run this again, then make your changes in the new file.`,
  );
}

function swap(work, target) {
  const moved = [];
  const move = (from, to) => {
    renameSync(from, to);
    moved.push([from, to]);
  };
  try {
    for (const item of REPLACED) {
      const installed = join(target, item);
      if (lstatSync(installed, { throwIfNoEntry: false })) move(installed, join(work, 'old', item));
      move(join(work, 'new', item), installed);
    }
    move(join(work, 'old'), join(work, 'replaced'));
  } catch (error) {
    try {
      for (const [from, to] of moved.reverse()) renameSync(to, from);
    } catch (undoError) {
      const stop = new Stop(
        `Copying failed (${error.message}) and the old files could not be put back. They are in ${join(work, 'old')}. Run this again to restore them.`,
        { cause: new AggregateError([error, undoError]) },
      );
      stop.keepWork = true;
      throw stop;
    }
    throw new Stop(`Copying failed, and the old files are back: ${error.message}`, { cause: error });
  }
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code === 'EPERM') return true;
    throw error;
  }
}

function clearInterrupted(work, target) {
  const owner = join(work, 'pid');
  const pid = Number(read(owner));
  if (pid && isRunning(pid)) throw new Stop(`Another install is running (process ${pid}). If none is, delete ${owner} and run this again.`);
  const old = entries(join(work, 'old'));
  if (old.length > 0) {
    refuseOpenRuns();
    for (const item of old) {
      rmSync(join(target, item), { recursive: true, force: true });
      renameSync(join(work, 'old', item), join(target, item));
    }
    console.log('An earlier install was interrupted. Put the old files back.');
  }
  rmSync(work, { recursive: true, force: true });
}

function install() {
  const { home, workflowsOverride } = t3Folders();
  if (workflowsOverride) {
    throw new Stop(`${workflowsOverride} is set, so this command can't tell which folder your T3 Code server reads. Nothing was installed.`);
  }
  const source = fileURLToPath(new URL('../../../workflows/', import.meta.url));
  if (!existsSync(join(source, 'outerkit-flow.ts'))) throw new Stop(`No workflow files in ${source}. Run this from a clone of the outerkit repository.`);
  const target = join(home, 'workflows');
  mkdirSync(target, { recursive: true });
  const work = join(target, '.outerkit-install');
  clearInterrupted(work, target);
  refuseOwnFiles(source, target);
  mkdirSync(work);
  let keepWork = false;
  try {
    writeFileSync(join(work, 'pid'), String(process.pid));
    mkdirSync(join(work, 'old'));
    mkdirSync(join(work, 'new'));
    for (const item of REPLACED.filter((name) => name !== RECORD)) cpSync(join(source, item), join(work, 'new', item), { recursive: true });
    const record = { files: filesIn(join(source, 'outerkit-flow')), roles: read(join(source, 'outerkit-flow', 'roles.json')) };
    writeFileSync(join(work, 'new', RECORD), JSON.stringify(record));
    const roles = editedRoles(source, target);
    if (roles !== null) writeFileSync(join(work, 'new', 'outerkit-flow', 'roles.json'), roles);
    refuseOpenRuns();
    swap(work, target);
    console.log(`Installed outerkit's workflows in ${target}.`);
    if (roles !== null) console.log('Kept your outerkit-flow/roles.json.');
    console.log('No restart is needed: T3 Code 0.1.18 reloads changed workflows and their helper files by itself.');
  } catch (error) {
    keepWork = error.keepWork === true;
    throw error;
  } finally {
    if (!keepWork) rmSync(work, { recursive: true, force: true });
  }
}

try {
  install();
} catch (error) {
  if (error instanceof Stop) console.error(error.message);
  else if (error.code) console.error(`Install failed: ${error.message}\nFix that, then run this again.`);
  else throw error;
  process.exitCode = 1;
}
