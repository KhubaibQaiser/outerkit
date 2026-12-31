#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WORKFLOWS = ['outerkit-flow', 'outerkit-setup'];
const UNFINISHED = ['running', 'waiting', 'paused'];
const SHIPPED_ROLES = '.outerkit-roles.json';
const COPIED = ['outerkit-flow', 'outerkit-flow.ts', 'outerkit-setup.ts'];
const PAGE = 500;

class Stop extends Error {}

const unreadable = (why, cause) => new Stop(`Can't tell whether a run is open, so nothing was replaced. ${why}`, { cause });

function listRuns(status, before) {
  const args = ['workflow', 'list', '--status', status, '--limit', String(PAGE), '--json', ...(before ? ['--before', before] : [])];
  let output;
  try {
    output = execFileSync('t3', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, maxBuffer: Infinity });
  } catch (error) {
    throw unreadable(`\`t3 ${args.join(' ')}\` failed: ${String(error.stderr ?? '').trim() || error.message}`, error);
  }
  let runs;
  try {
    runs = JSON.parse(output);
  } catch (error) {
    throw unreadable('`t3 workflow list` did not print JSON.', error);
  }
  const isRun = (run) => typeof run?.runId === 'string' && typeof run.workflow === 'string' && run.status === status;
  if (!Array.isArray(runs) || !runs.every(isRun)) throw unreadable('`t3 workflow list` printed something other than the runs asked for.');
  return runs;
}

function openRuns() {
  return UNFINISHED.flatMap((status) => {
    let page = listRuns(status);
    const runs = [...page];
    while (page.length === PAGE) {
      page = listRuns(status, page.at(-1).runId);
      runs.push(...page);
    }
    return runs.filter((run) => WORKFLOWS.includes(run.workflow));
  });
}

function refuseOpenRuns() {
  const runs = openRuns();
  if (runs.length === 0) return;
  const lines = runs.map((run) => `  ${run.runId}  ${run.status}  ${run.workflow}  ${run.title ?? ''}\n    cancel it: t3 workflow cancel ${run.runId}`);
  throw new Stop(
    [
      'Nothing was replaced. These runs are not finished:',
      ...lines,
      'Finish each one, or cancel it, then run this again.',
      'A waiting run needs your answer (t3 workflow questions). A paused run goes on with t3 workflow resume <run id>.',
    ].join('\n'),
  );
}

function read(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function editedRoles(source, target) {
  const installed = join(target, 'outerkit-flow', 'roles.json');
  const mine = read(installed);
  const next = read(join(source, 'outerkit-flow', 'roles.json'));
  const shippedBefore = read(join(target, SHIPPED_ROLES));
  if (mine === null || mine === next || mine === shippedBefore) return null;
  if (next === shippedBefore) return mine;
  throw new Stop(
    `Nothing was replaced. ${installed} is not the file this command last put there, and this version of outerkit ships a different one. Copy your file somewhere else, delete it, run this again, then make your changes in the new file.`,
  );
}

export function swap(work, target, rename = renameSync) {
  const moved = [];
  const move = (from, to) => {
    rename(from, to);
    moved.push([from, to]);
  };
  try {
    for (const item of [...COPIED, SHIPPED_ROLES]) {
      const installed = join(target, item);
      if (lstatSync(installed, { throwIfNoEntry: false })) move(installed, join(work, 'old', item));
      move(join(work, 'new', item), installed);
    }
  } catch (error) {
    try {
      for (const [from, to] of moved.reverse()) rename(to, from);
    } catch (undoError) {
      const stop = new Stop(`Copying failed (${error.message}) and the old files could not be put back. They are in ${join(work, 'old')}.`, {
        cause: new AggregateError([error, undoError]),
      });
      stop.keepWork = true;
      throw stop;
    }
    throw new Stop(`Copying failed, and the old files are back: ${error.message}`, { cause: error });
  }
}

function createWorkFolder(work) {
  try {
    mkdirSync(work);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Stop(
      `${work} already exists: an install is running, or one was interrupted. If none is running, move anything in its "old" folder back beside it, delete ${work}, then run this again.`,
    );
  }
}

function install() {
  if (process.env.T3CODE_WORKFLOWS) {
    throw new Stop("T3CODE_WORKFLOWS is set, so this command can't tell which folder your T3 Code server reads. Nothing was installed.");
  }
  const source = fileURLToPath(new URL('../../../workflows/', import.meta.url));
  if (!existsSync(join(source, 'outerkit-flow.ts'))) throw new Stop(`No workflow files in ${source}. Run this from a clone of the outerkit repository.`);
  const target = join(process.env.T3CODE_HOME?.trim() || join(homedir(), '.t3'), 'workflows');
  mkdirSync(target, { recursive: true });
  const work = join(target, '.outerkit-install');
  createWorkFolder(work);
  let keepWork = false;
  try {
    mkdirSync(join(work, 'old'));
    mkdirSync(join(work, 'new'));
    for (const item of COPIED) cpSync(join(source, item), join(work, 'new', item), { recursive: true });
    cpSync(join(source, 'outerkit-flow', 'roles.json'), join(work, 'new', SHIPPED_ROLES));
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

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    install();
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
