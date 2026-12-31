import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { loadInventory, queryRows, skillDir } from '../skills/skill-router/scripts/inventory.mjs';
import { personalDir } from './layers.mjs';

const NOT_THERE = ['ENOENT', 'ENOTDIR'];
const LIST = '"claude mcp list"';
const LIST_TIMEOUT_MS = 120_000;
const HEADING = 'Checking MCP server health…';
const DIAGNOSTICS = 'MCP config diagnostics ⚠';
const PLAIN_NAME = /^[\p{L}\p{N}_.:&()'’/+@-]+(?: [\p{L}\p{N}_.:&()'’/+@-]+)*$/u;
const CONNECTOR_NAME = /^claude\.ai .+?(?=: https?:\/\/)/;
const WITHOUT = 'Answer no to go on without MCP servers.';
const LINE_BREAK = /[\n\r]/;
const NOT_COUNTED =
  / - (?:⏸ Pending approval \(run `claude` here and approve when asked\)|⊘ Disabled for this project \(re-enable via \/mcp\)|✘ Blocked by enterprise managed policy|Rejected \(see disabledMcpjsonServers in settings\)|not configured)$/;
const COUNTED = / - (?:✔ Connected|! Connected · tools fetch failed|! Needs authentication|✘ Failed to connect(?: — .*)?|✘ Connection error|Not checked \(folder not trusted; run `claude` here\))$/;

export const SERVER_LIST_NOTICE =
  'To see which MCP servers you already use, outerkit runs "claude mcp list". That briefly starts the approved servers. If you say no, setup goes on without MCP servers.';

function orWhenAbsent(read, absent) {
  try {
    return read();
  } catch (error) {
    if (!NOT_THERE.includes(error.code)) throw error;
    return absent;
  }
}

const entries = (folder) => orWhenAbsent(() => readdirSync(folder), []).filter((name) => !name.startsWith('.'));
const isThere = (path) => orWhenAbsent(() => statSync(path), null) !== null;

function manifestSkillPaths(pluginPath) {
  const file = join(pluginPath, '.claude-plugin', 'plugin.json');
  const text = orWhenAbsent(() => readFileSync(file, 'utf8'), null);
  if (text === null) return [];
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not JSON`, { cause: error });
  }
  return [manifest.skills ?? []].flat().filter((path) => typeof path === 'string');
}

function pluginSkills(plugins, home) {
  return Object.entries(plugins).flatMap(([plugin, { path }]) =>
    ['skills', ...manifestSkillPaths(path)]
      .flatMap((base) => entries(join(path, base)))
      .map((skill) => `${plugin}:${skill}`)
      .filter((name) => skillDir(name, home, plugins) !== null),
  );
}

const isPlain = (name) => PLAIN_NAME.test(name) && !name.includes('://');
const unread = (what, options) => new Error(`${what}. ${WITHOUT}`, options);
const unknown = (what) => unread(`${LIST} printed ${what}; run it yourself to see it`);

function serverIds(stdout) {
  const lines = stdout.split('\n');
  if (!lines.includes(HEADING)) {
    if (lines.some((line) => line.startsWith('No MCP servers configured'))) return [];
    throw unknown('output that is not recognised');
  }
  const rest = lines.slice(lines.indexOf(HEADING) + 1);
  const from = rest.findIndex((line) => line !== '');
  const after = from === -1 ? [] : rest.slice(from);
  const end = after.includes('') ? after.indexOf('') : after.length;
  const next = after.slice(end).find((line) => line !== '');
  if (next !== undefined && next !== DIAGNOSTICS) throw unknown('a section after the server list that is not recognised');
  if (end === 0) throw unknown('no server under its heading');
  return after.slice(0, end).flatMap((line, index) => {
    const name = CONNECTOR_NAME.exec(line)?.[0] ?? line.slice(0, Math.max(line.indexOf(': '), 0));
    const counted = !NOT_COUNTED.test(line);
    if (!isPlain(name)) throw unknown(`a name that could not be read, on server line ${index + 1}`);
    if (counted && !COUNTED.test(line)) throw unknown(`a status that is not known for server ${JSON.stringify(name)} (line ${index + 1})`);
    return counted ? [name] : [];
  });
}

function problemWith(name, server) {
  if (!isPlain(name) || name.includes(': ')) return 'name';
  const fields = [
    ['command', [server?.command]],
    ['address', [server?.url]],
    ['argument', [server?.args ?? []].flat()],
  ];
  return fields.find(([, values]) => values.some((value) => LINE_BREAK.test(value ?? '')))?.[0];
}

function checkProjectServerFile(file) {
  const text = orWhenAbsent(() => readFileSync(file, 'utf8'), null);
  if (text === null) return;
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw unread(`${file} is not JSON`, { cause: error });
  }
  for (const [name, server] of Object.entries(value?.mcpServers ?? {})) {
    const problem = problemWith(name, server);
    if (problem === 'name') throw unread(`${file}: server ${JSON.stringify(name)} does not have a plain name`);
    if (problem) throw unread(`${file}: server ${JSON.stringify(name)} has a line break in its ${problem}`);
  }
}

function checkProjectServerFiles(folder) {
  checkProjectServerFile(join(folder, '.mcp.json'));
  if (dirname(folder) !== folder) checkProjectServerFiles(dirname(folder));
}

function configuredServers({ env, repoRoot, spawn }) {
  checkProjectServerFiles(resolve(repoRoot));
  const result = spawn('claude', ['mcp', 'list'], { cwd: repoRoot, env, encoding: 'utf8', timeout: LIST_TIMEOUT_MS, killSignal: 'SIGKILL' });
  if (result.error) throw unread(`could not run ${LIST}: ${result.error.message}`, { cause: result.error });
  if (result.status !== 0) throw unread(`${LIST} failed with ${result.signal ?? `exit code ${result.status}`}; run it yourself to see why`);
  return serverIds(result.stdout);
}

function pooled(found) {
  const items = new Map();
  for (const [source, ids] of found) for (const id of ids) if (!items.has(id)) items.set(id, { id, source });
  return [...items.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function trustedPool({ env = process.env, repoRoot, listServers, deps = {} }) {
  if (typeof listServers !== 'boolean') throw new TypeError('trustedPool needs listServers: the answer to SERVER_LIST_NOTICE');
  const { loadInventory: inventory = loadInventory, queryRows: rows = queryRows, spawn = spawnSync } = deps;
  const home = env.HOME || homedir();
  const installed = rows(env, repoRoot).filter(({ path }) => isThere(path));
  const plugins = Object.create(null);
  for (const row of installed) plugins[row.id.split('@')[0]] ??= row;
  const personal = join(personalDir(env), 'skills');
  return {
    skills: pooled([
      ['personal', entries(personal).filter((name) => isThere(join(personal, name, 'SKILL.md')))],
      ['inventory', inventory().skills.filter(({ name, builtin }) => builtin || skillDir(name, home, plugins) !== null).map(({ name }) => name)],
      ['plugin', pluginSkills(plugins, home)],
    ]),
    plugins: pooled([['plugin', installed.map(({ id }) => id)]]),
    mcp: pooled([['configured', listServers ? configuredServers({ env, repoRoot, spawn }) : []]]),
  };
}
