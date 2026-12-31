import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { loadInventory, queryRows, skillDir } from '../skills/skill-router/scripts/inventory.mjs';
import { personalDir } from './layers.mjs';

const NOT_THERE = ['ENOENT', 'ENOTDIR'];
const LIST = '"claude mcp list"';
const LIST_TIMEOUT_MS = 120_000;
const SERVER_LINE = /^(.+?): .* - \S/;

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

function serverIds(stdout) {
  const lines = stdout.split('\n');
  const header = lines.findIndex((line) => line.startsWith('Checking MCP server health'));
  if (header === -1) {
    if (lines.some((line) => line.startsWith('No MCP servers configured'))) return [];
    throw new Error(`${LIST} printed output that is not recognised; run it yourself to see it`);
  }
  const rest = lines.slice(header + 1);
  const from = rest.findIndex((line) => line !== '');
  const after = from === -1 ? [] : rest.slice(from);
  const end = after.indexOf('');
  const listed = end === -1 ? after : after.slice(0, end);
  if (listed.length === 0) throw new Error(`${LIST} printed no server under its heading; run it yourself to see why`);
  return listed.map((line, index) => {
    const match = SERVER_LINE.exec(line);
    if (match === null) throw new Error(`${LIST} printed a line that is not recognised (server line ${index + 1}); run it yourself to see it`);
    return match[1];
  });
}

function configuredServers({ env, repoRoot, spawn }) {
  const result = spawn('claude', ['mcp', 'list'], { cwd: repoRoot, env, encoding: 'utf8', timeout: LIST_TIMEOUT_MS, killSignal: 'SIGKILL' });
  if (result.error) throw new Error(`could not run ${LIST}: ${result.error.message}`, { cause: result.error });
  if (result.status !== 0) throw new Error(`${LIST} failed with ${result.signal ?? `exit code ${result.status}`}; run it yourself to see why`);
  return serverIds(result.stdout);
}

function pooled(found) {
  const items = new Map();
  for (const [source, ids] of found) for (const id of ids) if (!items.has(id)) items.set(id, { id, source });
  return [...items.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function trustedPool({ env = process.env, repoRoot, deps = {} }) {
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
    mcp: pooled([['configured', configuredServers({ env, repoRoot, spawn })]]),
  };
}
