#!/usr/bin/env node
// The skill inventory: load and validate it, check what is installed (cached for a day), vet a
// skill, and edit the inventory in a clone. Node built-ins only.
// Usage: inventory.mjs list | refresh | vet <skill> [--all] [--builtin]
//        inventory.mjs add --repo <clone> --out <dir> <skill> <tag> [more tags] [--first] [--builtin]
//        inventory.mjs remove --repo <clone> --out <dir> <skill> [tag]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// import.meta.url is already the real path, so the inventory is found when the script runs through a link.
export const INVENTORY = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'skill-inventory.json');
const INVENTORY_IN_REPO = join('plugins', 'khubaib', 'skill-inventory.json');
export const DAY_MS = 24 * 60 * 60 * 1000;
export const FAIL_MS = 5 * 60 * 1000; // how long a failed plugin lookup is remembered

// Also keeps a skill name from pointing outside the skills folder.
const SKILL_NAME = /^[a-z0-9][a-z0-9-]*(:[a-z0-9][a-z0-9-]*)?$/;
const TAG = /^[a-z0-9][a-z0-9-]*$/;
const TRIGGER = /^[^*]*[^*\s]\*?$/; // a `*` is allowed only at the end: "component*" also matches "components"

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** An unknown key would be dropped by the next add or remove, so it is refused instead. */
function onlyKeys(obj, keys, at) {
  for (const k of Object.keys(obj)) {
    if (!keys.includes(k)) throw new Error(`${at}: unknown key ${JSON.stringify(k)} (allowed: ${keys.join(', ')})`);
  }
}

/** Throws on the first problem, naming it. Returns the inventory. */
export function validateInventory(inv) {
  if (!isObject(inv)) throw new Error('skill inventory must be an object');
  onlyKeys(inv, ['fallbackMinWords', 'tags', 'skills'], 'skill inventory');
  if (!Number.isInteger(inv.fallbackMinWords) || inv.fallbackMinWords < 1) throw new Error('skill inventory: fallbackMinWords must be a positive integer');
  if (!Array.isArray(inv.tags) || inv.tags.length === 0) throw new Error('skill inventory: tags must be a non-empty array');
  const tags = new Set();
  inv.tags.forEach((t, i) => {
    const at = `skill inventory tag ${i + 1}`;
    if (!isObject(t)) throw new Error(`${at} must be an object`);
    onlyKeys(t, ['tag', 'about', 'triggers'], at);
    if (typeof t.tag !== 'string' || !TAG.test(t.tag)) throw new Error(`${at}: bad tag name ${JSON.stringify(t.tag)}`);
    if (tags.has(t.tag)) throw new Error(`${at}: tag "${t.tag}" is used twice`);
    tags.add(t.tag);
    if (typeof t.about !== 'string' || !t.about.trim()) throw new Error(`${at} (${t.tag}): about must be a non-empty string`);
    if (!Array.isArray(t.triggers) || t.triggers.length === 0) throw new Error(`${at} (${t.tag}): triggers must be a non-empty array`);
    for (const g of t.triggers) {
      if (typeof g !== 'string' || g !== g.trim() || !TRIGGER.test(g)) throw new Error(`${at} (${t.tag}): bad trigger ${JSON.stringify(g)}`);
    }
  });
  if (!Array.isArray(inv.skills)) throw new Error('skill inventory: skills must be an array');
  const names = new Set();
  inv.skills.forEach((s, i) => {
    const at = `skill inventory skill ${i + 1}`;
    if (!isObject(s)) throw new Error(`${at} must be an object`);
    onlyKeys(s, ['name', 'tags', 'builtin', 'always'], at);
    if (typeof s.name !== 'string' || !SKILL_NAME.test(s.name)) throw new Error(`${at}: bad skill name ${JSON.stringify(s.name)}`);
    if (names.has(s.name)) throw new Error(`${at}: skill "${s.name}" is listed twice`);
    names.add(s.name);
    // A skill that ships inside Claude Code has no file to find, so the installed check takes the flag's word for it.
    if (s.builtin !== undefined && s.builtin !== true) throw new Error(`${at} (${s.name}): builtin must be true when present`);
    if (s.always !== undefined && s.always !== true) throw new Error(`${at} (${s.name}): always must be true when present`);
    if (s.builtin && s.name.includes(':')) throw new Error(`${at} (${s.name}): a plugin skill cannot be built-in`);
    if (!Array.isArray(s.tags) || s.tags.length === 0) throw new Error(`${at} (${s.name}): tags must be a non-empty array`);
    for (const t of s.tags) {
      if (!tags.has(t)) throw new Error(`${at} (${s.name}): unknown tag ${JSON.stringify(t)}`);
    }
    if (new Set(s.tags).size !== s.tags.length) throw new Error(`${at} (${s.name}): a tag is listed twice`);
  });
  return inv;
}

export function loadInventory(file = INVENTORY) {
  const text = readFileSync(file, 'utf8');
  let inv;
  try {
    inv = JSON.parse(text);
  } catch (err) {
    throw new Error(`skill-inventory.json is not valid JSON: ${err.message}`, { cause: err });
  }
  return validateInventory(inv);
}

// ---- what is installed and enabled -------------------------------------------------------------

/**
 * One cache file per working folder, because `claude plugin list --json` answers for the folder it
 * runs in: installed-plugins-<first 16 hex of sha256 of the folder's real path>.json in the data folder.
 */
export function cacheFile(env = process.env, cwd = process.cwd()) {
  if (!env.CLAUDE_PLUGIN_DATA) throw new Error('CLAUDE_PLUGIN_DATA is not set, so there is nowhere to keep the installed-plugins cache');
  // The native call gives the folder's real spelling, so a link or a different letter case is the same key.
  const key = createHash('sha256').update(realpathSync.native(cwd)).digest('hex').slice(0, 16);
  return join(env.CLAUDE_PLUGIN_DATA, `installed-plugins-${key}.json`);
}

/** { at, rows } for a day, or { at, error } for 5 minutes after a failed lookup. Anything else is null. */
function readCache(file, now) {
  let c;
  try {
    c = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null; // a missing or unreadable cache is rebuilt by the caller, and a failed rebuild throws there
  }
  if (!isObject(c) || !Number.isFinite(c.at)) return null;
  const age = now - c.at;
  if (age < 0) return null;
  if (typeof c.error === 'string') return age < FAIL_MS ? c : null;
  return Array.isArray(c.rows) && age < DAY_MS ? c : null;
}

/** Temp file in the same folder, then rename, so a reader never sees half a file. */
function writeCache(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value));
  try {
    renameSync(tmp, file);
  } catch (err) {
    rmSync(tmp, { force: true }); // the temp file is ours and useless now; the rename error is what gets reported
    throw err;
  }
}

function exists(path) {
  try {
    statSync(path);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false; // not there: that is the answer
    throw err;
  }
}

/**
 * The enabled rows of `claude plugin list --json`, the documented way to read them. The command is
 * run in cwd, because a row's `enabled` says whether the plugin is on in the folder the command runs in.
 */
export function queryRows(env, cwd) {
  // 5 seconds: the prompt waits on this, and the usual answer takes about one.
  const r = spawnSync('claude', ['plugin', 'list', '--json'], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', env, cwd });
  if (r.error) throw new Error(`cannot run "claude plugin list --json": ${r.error.message}`, { cause: r.error });
  if (r.status !== 0) throw new Error(`"claude plugin list --json" exited ${r.status}: ${r.stderr.trim()}`);
  let rows;
  try {
    rows = JSON.parse(r.stdout);
  } catch (err) {
    throw new Error(`"claude plugin list --json" did not print JSON: ${err.message}`, { cause: err });
  }
  if (!Array.isArray(rows)) throw new Error('"claude plugin list --json" did not print a list');
  const kept = [];
  for (const row of rows) {
    // A disabled row, or one with no folder to look in, is not a plugin whose skills can be suggested.
    if (!isObject(row) || row.enabled !== true || typeof row.id !== 'string' || typeof row.installPath !== 'string') continue;
    kept.push({ id: row.id, version: String(row.version ?? ''), path: row.installPath });
  }
  return kept;
}

/**
 * { at, plugins } for this working folder: from its cache when that is under a day old and its
 * folders still exist, else asked again and cached. The first listed row of a plugin name wins.
 */
export function installedPlugins(env = process.env, now = Date.now(), cwd = process.cwd()) {
  const file = cacheFile(env, cwd);
  let c = readCache(file, now);
  if (c?.error) throw new Error(`${c.error} (not asked again for 5 minutes after a failure; /khubaib:skills-refresh asks now)`);
  // A plugin update moves its install folder, so a cached folder that is gone means the cache is stale.
  if (!c || c.rows.some((r) => !isObject(r) || typeof r.id !== 'string' || typeof r.path !== 'string' || !exists(r.path))) {
    try {
      // Rows whose folder is missing are dropped, so a broken install is asked about once, not on every prompt.
      c = { at: now, rows: queryRows(env, cwd).filter((r) => exists(r.path)) };
    } catch (err) {
      // Rethrown. The marker only keeps the next prompts from waiting on the same failure.
      try {
        writeCache(file, { at: now, error: err.message });
      } catch (markerErr) {
        throw new Error(`${err.message} (and the failure could not be remembered: ${markerErr.message})`, { cause: err });
      }
      throw err;
    }
    writeCache(file, c);
  }
  // No prototype, so a name like "constructor" is just a plugin that is not there.
  const plugins = Object.create(null);
  for (const r of c.rows) plugins[r.id.split('@')[0]] ??= { id: r.id, version: String(r.version ?? ''), path: r.path };
  return { at: c.at, plugins };
}

/** Removes the cache of every folder, and any failure marker with it. */
export function clearCache(env = process.env) {
  if (!env.CLAUDE_PLUGIN_DATA) throw new Error('CLAUDE_PLUGIN_DATA is not set, so there is nowhere to keep the installed-plugins cache');
  if (!exists(env.CLAUDE_PLUGIN_DATA)) return; // nothing cached yet
  for (const name of readdirSync(env.CLAUDE_PLUGIN_DATA)) {
    if (/^installed-plugins(-[0-9a-f]{16})?\.json(\.\d+\.tmp)?$/.test(name)) rmSync(join(env.CLAUDE_PLUGIN_DATA, name), { force: true });
  }
}

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false; // not there: that is the answer
    throw err;
  }
}

/**
 * Why a plugin file is not read, or null when it may be: it must be there, be a regular file and not
 * a link, and its real path must be inside the plugin folder (a folder on the way can be a link too).
 */
function whyNotRead(pluginPath, path) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return 'not found';
    throw err;
  }
  if (stat.isSymbolicLink()) return 'a link';
  if (!stat.isFile()) return 'not a regular file';
  if (!realpathSync(path).startsWith(realpathSync(pluginPath) + sep)) return 'points outside the plugin';
  return null;
}

/** { manifest, skipped }: the plugin's manifest, or {} with the reason it was not read. It is optional. */
function readManifest(pluginPath) {
  const file = join(pluginPath, '.claude-plugin', 'plugin.json');
  const skipped = whyNotRead(pluginPath, file);
  if (skipped) return { manifest: {}, skipped };
  try {
    const m = JSON.parse(readFileSync(file, 'utf8'));
    return { manifest: isObject(m) ? m : {}, skipped: null };
  } catch (err) {
    // The parser's own message can quote the file, so it is kept as the cause and out of the text.
    throw new Error(`${file} is not valid JSON`, { cause: err });
  }
}

/**
 * The folder that holds the skill's SKILL.md, or null when the skill is not installed and enabled.
 * "name" is ~/.claude/skills/name. "plugin:skill" needs the plugin enabled and the skill in its
 * skills/ folder or in a folder its manifest names under "skills", inside the plugin folder.
 * ponytail: project-level skills and skills a plugin declares some other way are not seen. Upgrade
 * if Claude Code documents a way to list the skills a session has.
 */
export function skillDir(name, home, plugins) {
  if (!name.includes(':')) {
    const dir = join(home, '.claude', 'skills', name);
    return isFile(join(dir, 'SKILL.md')) ? dir : null;
  }
  const [pluginName, skill] = name.split(':');
  const plugin = plugins[pluginName];
  if (!plugin) return null;
  const extra = readManifest(plugin.path).manifest.skills ?? [];
  for (const base of ['skills', ...(Array.isArray(extra) ? extra : [extra])]) {
    if (typeof base !== 'string') continue; // not a path, so nothing to look in
    const dir = join(plugin.path, base, skill);
    // A skills path that leads out of the plugin folder is not this plugin's skill.
    if (isFile(join(dir, 'SKILL.md')) && realpathSync(dir).startsWith(realpathSync(plugin.path) + sep)) return dir;
  }
  return null;
}

// ---- vet ------------------------------------------------------------------------------------------

const CHECKS = [
  ['network', /\b(curl|wget|ncat|scp|rsync)\b|\bfetch\(|https?\.(request|get)\(|\baxios\b|\brequests\.(get|post|put)\b|\burllib\b|WebFetch|XMLHttpRequest|WebSocket/],
  ['shell-or-eval', /\beval\b|new Function\(|child_process|(?<![.\w])(exec|execSync|execFile|spawn|spawnSync)\(|os\.system|\bsubprocess\b|\b(ba|z)?sh -c\b|(?<!\|)\|\s*(ba|z)?sh\b|\bosascript\b|\bsudo\b/],
  ['secrets', /(?<!\w)\.env\b|id_rsa|id_ed25519|\.ssh\b|\.aws\b|\.netrc|\.npmrc|credentials|keychain|API[_-]?KEY|ACCESS[_-]?TOKEN|\bsecrets?\b|\bpasswords?\b|private key/i],
  ['outside-project', /~\/|\$HOME\b|\$\{HOME\}|homedir\(\)|\/etc\/|\/usr\/local\/|\/Library\/|\.claude\/|settings(\.local)?\.json|\.zshrc|\.bashrc|\.gitconfig|\bcrontab\b|\blaunchctl\b/],
  ['install', /\b(npm|pnpm|yarn|bun) (i|install|add)\b|\bnpx\b|\bpip3? install\b|\bbrew install\b|\bapt(-get)? install\b|\bcargo install\b|\bgo install\b/],
  ['shell-on-load', /!`[^`]+`|^\s*```!/],
  ['hooks-in-files', /^\s*hooks:\s*$|"hooks"\s*:/],
  ['permissions-or-hiding', /dangerously|skip-permissions|bypassPermissions|--no-verify|allowed-tools|permissions?\.(allow|deny)|disable.{0,20}(hook|guard|sandbox)|(do not|don't|never) (tell|mention|inform|show|ask)|without (asking|telling|confirm)|\bsilently\b|\bsecretly\b|ignore (all |any )?(previous|prior|above)|base64 (-d|--decode)|atob\(/i],
];
// Values that look like a token even with no telling word beside them.
const TOKEN_SHAPES = /\b(sk|pk|rk)[-_][A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[A-Za-z0-9_-]{20,}\./;
const SECRET_WORDS = CHECKS.find(([c]) => c === 'secrets')[1];
// Text from a vetted plugin is printed on one line: no line breaks or other control characters, and no backticks.
const oneLine = (s) => String(s).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replaceAll('`', "'").replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/(?<![\w.])@(?=\w)/g, '@ ');
// Only the start of a very long line is checked, so one huge line cannot stall the patterns. The file is listed when that happens.
const MAX_LINE = 4000;
const SCRIPT_EXT = new Set(['.sh', '.bash', '.zsh', '.mjs', '.cjs', '.js', '.ts', '.py', '.rb', '.pl', '.ps1']);
const MAX_BYTES = 1024 * 1024;
const SHOWN = 8;
export const VET_LIMITS =
  'Limits of this vet: it is a word search, so it flags lines to read, not proof of harm, and a clean result is not proof of safety. ' +
  'It reads the files in the skill folder, the hook commands of the skill\'s plugin and the plugin scripts those commands name. ' +
  'It does not follow what a script does when run or what it loads, does not read the rest of the plugin (other skills, agents, MCP servers) or plugin files named only in the skill text, ' +
  'never prints the text of a flagged line or of a hook command (only the file, the line number and the kind of flag: open the file to read it), ' +
  'checks only the first 4000 characters of a line (the file is listed), skips binary files, files over 1 MB, links and node_modules (each is listed), and sees only the version installed on this machine today.';

function walk(dir, base, out) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
    const path = join(dir, e.name);
    const rel = relative(base, path);
    if (e.isSymbolicLink()) out.push({ rel, skip: 'a link' });
    else if (e.isDirectory() && (e.name === 'node_modules' || e.name === '.git')) out.push({ rel, skip: 'a dependency or git folder' });
    else if (e.isDirectory()) walk(path, base, out);
    else if (e.isFile()) out.push({ rel, path });
    else out.push({ rel, skip: 'not a regular file' });
  }
  return out;
}

/**
 * The plugin's component list as Claude Code prints it, so the vet does not rebuild that inventory.
 * ponytail: `claude plugin details` prints text only, so this takes the lines under its
 * "Component inventory" heading. Read JSON instead once the command offers it.
 */
function pluginComponents(id, env) {
  const r = spawnSync('claude', ['plugin', 'details', id], { encoding: 'utf8', timeout: 20000, env });
  if (r.error) throw new Error(`cannot run "claude plugin details ${id}": ${r.error.message}`, { cause: r.error });
  if (r.status !== 0) throw new Error(`"claude plugin details ${id}" exited ${r.status}: ${r.stderr.trim()}`);
  const lines = r.stdout.split('\n');
  const start = lines.findIndex((l) => l.trim() === 'Component inventory');
  if (start === -1) throw new Error(`"claude plugin details ${id}" printed no component inventory`);
  const end = lines.findIndex((l, i) => i > start && l.trim() === '');
  return lines.slice(start + 1, end === -1 ? undefined : end).map((l) => l.trim());
}

/** Reads the skill's installed files and its plugin's hooks, and reports what to look at. Throws when the skill is not installed. */
export function vet(name, home, plugins, env = process.env, builtin = false) {
  if (!SKILL_NAME.test(name)) throw new Error(`bad skill name ${JSON.stringify(name)}`);
  if (builtin) {
    if (name.includes(':')) throw new Error(`${name}: a plugin skill cannot be built-in`);
    // A skill with a file here is not built-in, and the flag must not skip its vet.
    if (skillDir(name, home, plugins)) throw new Error(`${name} is installed here, so it is not built-in: vet it without --builtin`);
    // Nothing to read: it ships inside Claude Code.
    return { skill: name, source: 'built into Claude Code', version: 'none', description: 'none stated', components: [], files: 0, scripts: [], hooks: [], notScanned: ['the skill itself (built into Claude Code, no file to read)'], findings: [], builtin: true };
  }
  const dir = skillDir(name, home, plugins);
  if (!dir) throw new Error(`${name} is not installed and enabled on this machine, so it cannot be vetted or added. If it was just installed, run /khubaib:skills-refresh first.`);
  const plugin = name.includes(':') ? plugins[name.split(':')[0]] : null;
  const clean = (s, max) => oneLine(s).trim().replaceAll(home, '~').slice(0, max);
  // For the few named fields the report prints (description, components, matchers, script paths): the text, or only the word
  // that matched when it touches the secrets check. The content of a flagged line or of a hook command is never printed at all.
  const shown = (full, max = 120) => {
    const text = String(full).slice(0, MAX_LINE);
    const word = SECRET_WORDS.exec(text);
    if (word) return `[withheld, matched: ${word[0]}]`;
    if (TOKEN_SHAPES.test(text)) return '[withheld, matched: a token-like value]';
    return clean(text, max);
  };
  const skillMd = join(dir, 'SKILL.md');
  // A SKILL.md that is a link is not read, as in the folder walk.
  const described = lstatSync(skillMd).isSymbolicLink() ? null : /^description:\s*(.+)$/m.exec(readFileSync(skillMd, 'utf8'));
  const report = {
    skill: name,
    source: plugin ? `plugin ${plugin.id}` : 'a folder in ~/.claude/skills',
    version: plugin?.version || 'none',
    description: described ? shown(described[1].trim().replace(/^["']|["']$/g, ''), 300) : 'none stated',
    components: plugin ? pluginComponents(plugin.id, env).map((c) => shown(c, 300)) : [],
    files: 0,
    scripts: [],
    hooks: [],
    notScanned: [],
    findings: [],
  };
  // A finding is where to look and what kind of thing was matched, never the text itself: no pattern can tell every credential.
  const added = new Set();
  const add = (category, file, line) => {
    const key = JSON.stringify([category, file, line]);
    if (added.has(key)) return;
    added.add(key);
    report.findings.push({ category, file, line });
  };
  const flag = (file, line, text) => {
    // The home folder written out in full counts as ~/, a path outside the project.
    const t = text.slice(0, MAX_LINE).replaceAll(home, '~');
    for (const [category, re] of CHECKS) {
      if (re.test(t) || (category === 'secrets' && TOKEN_SHAPES.test(t))) add(category, file, line);
    }
  };
  const scan = (rel, path) => {
    const stat = statSync(path);
    if (stat.size > MAX_BYTES) return report.notScanned.push(`${rel} (over 1 MB)`);
    const text = readFileSync(path, 'utf8');
    if (text.includes('\0')) return report.notScanned.push(`${rel} (binary)`);
    report.files += 1;
    if (SCRIPT_EXT.has(extname(rel)) || text.startsWith('#!') || (stat.mode & 0o111) !== 0) report.scripts.push(rel);
    const lines = text.split('\n');
    lines.forEach((line, i) => flag(rel, i + 1, line));
    const long = lines.filter((l) => l.length > MAX_LINE).length;
    if (long) report.notScanned.push(`${rel} (${long} ${long === 1 ? 'line' : 'lines'} over ${MAX_LINE} characters, checked only at the start)`);
  };
  for (const f of walk(dir, dir, [])) {
    if (f.skip) report.notScanned.push(`${f.rel} (${f.skip})`);
    else scan(f.rel, f.path);
  }
  if (plugin) {
    const sources = [];
    const { manifest, skipped } = readManifest(plugin.path);
    if (skipped && skipped !== 'not found') report.notScanned.push(`the plugin's manifest (${skipped})`);
    // A hooks file the manifest names is not opened: the entry is shown so it can be read by hand.
    for (const d of manifest.hooks === undefined ? [] : Array.isArray(manifest.hooks) ? manifest.hooks : [manifest.hooks]) {
      if (isObject(d)) sources.push(d);
      else report.notScanned.push('hooks the manifest names in another file');
    }
    const file = join(plugin.path, 'hooks', 'hooks.json');
    const whyNot = whyNotRead(plugin.path, file);
    if (whyNot && whyNot !== 'not found') report.notScanned.push(`the plugin's hooks/hooks.json (${whyNot})`);
    if (!whyNot) {
      try {
        sources.push(JSON.parse(readFileSync(file, 'utf8')).hooks);
      } catch {
        // Not thrown: an unreadable hooks file is itself a thing to warn about. The error's message can quote the file, so it is left out.
        report.notScanned.push("the plugin's hooks/hooks.json (could not be read as JSON)");
      }
    }
    const seen = new Set();
    for (const events of sources) {
      for (const [event, groups] of Object.entries(isObject(events) ? events : {})) {
        for (const g of Array.isArray(groups) ? groups : []) {
          for (const h of Array.isArray(g?.hooks) ? g.hooks : []) {
            // The command, the address an http hook calls and the arguments are checked as one line. None of it is printed.
            const command = [h?.command ?? h?.type, ...(typeof h?.url === 'string' ? [h.url] : []), ...(Array.isArray(h?.args) ? h.args : [])].join(' ');
            // The event, matcher and script paths come from the plugin's files, so they are printed with the same care as any line.
            // Numbered, so two hooks on one event stay two entries.
            const label = `${shown(`${event}${g.matcher ? ` [${g.matcher}]` : ''}`)} #${report.hooks.length + 1}`;
            const kind = ['command', 'http', 'prompt', 'agent'].includes(h?.type) ? h.type : 'unknown';
            report.hooks.push(`${label}: ${kind} hook`);
            flag(`plugin hook ${label}`, 0, command);
            if (h?.type === 'http' || h?.url !== undefined) add('network', `plugin hook ${label}`, 0);
            // The plugin scripts the command names are read too, once each.
            for (const m of command.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}"?\/([\w./-]+)/g)) {
              const path = join(plugin.path, m[1]);
              const rel = `plugin:${shown(m[1])}`;
              if (seen.has(path) || path.startsWith(`${dir}/`)) continue; // already read
              seen.add(path);
              if (m[1].split('/').includes('..')) {
                report.notScanned.push(`${rel} (points outside the plugin)`);
                continue;
              }
              const why = whyNotRead(plugin.path, path);
              if (why) report.notScanned.push(`${rel} (${why === 'not found' ? 'hook script not found' : why})`);
              else scan(rel, path);
            }
          }
        }
      }
    }
  }
  return report;
}

/** The report as Markdown, for the terminal and the PR body. Lists 8 places per category unless all, and never the text of a flagged line. */
export function formatVet(r, all = false) {
  const out = [
    `Vet of \`${r.skill}\``,
    '',
    `- Source: ${oneLine(r.source)}`,
    `- Version: ${oneLine(r.version).slice(0, 60)}`,
    `- Description: ${oneLine(r.description)}`,
    ...(r.builtin ? ['- Built in: it ships inside Claude Code and has no file on disk, so nothing was read. The name is not checked either: confirm it is listed as a skill in a Claude Code session.'] : []),
    ...(r.components.length ? ['- Plugin components, from `claude plugin details`:', ...r.components.map((c) => `  - ${oneLine(c)}`)] : []),
    `- Files read: ${r.files}`,
    `- Not read (${r.notScanned.length})${r.notScanned.length ? `: ${r.notScanned.map(oneLine).join('; ')}` : ''}`,
    `- Scripts (${r.scripts.length})${r.scripts.length ? `: ${r.scripts.map(oneLine).join(', ')}` : ''}`,
    `- Hooks its plugin registers (${r.hooks.length})${r.hooks.length ? ':' : ''}`,
    ...r.hooks.map((h) => `  - \`${oneLine(h)}\``),
    '',
  ];
  const warn = r.findings.length + r.hooks.length + r.notScanned.length + r.scripts.length;
  out.push(warn === 0 ? 'No warnings from the scripted check.' : `WARNINGS: ${r.findings.length} flagged lines, ${r.scripts.length} scripts, ${r.hooks.length} hooks, ${r.notScanned.length} files not read.`);
  for (const [category] of CHECKS) {
    const hits = r.findings.filter((f) => f.category === category);
    if (hits.length === 0) continue;
    out.push('', `${category} (${hits.length})`);
    for (const f of all ? hits : hits.slice(0, SHOWN)) out.push(`- ${oneLine(f.file)}${f.line ? `:${f.line}` : ''}`);
    if (!all && hits.length > SHOWN) out.push(`- and ${hits.length - SHOWN} more (vet --all lists every one)`);
  }
  out.push('', VET_LIMITS, '');
  return out.join('\n');
}

// ---- edits ----------------------------------------------------------------------------------------

function knownTags(inv, tags) {
  if (tags.length === 0) throw new Error('name at least one tag');
  const known = inv.tags.map((t) => t.tag);
  for (const t of tags) {
    if (!known.includes(t)) throw new Error(`unknown tag ${JSON.stringify(t)}. The tags are: ${known.join(', ')}. A new tag is a hand edit in a PR.`);
  }
}

/** Returns a new inventory with the skill under the tags. New skills go last (lowest priority) unless first. */
export function addSkill(inv, name, tags, first = false, builtin = false) {
  if (!SKILL_NAME.test(name)) throw new Error(`bad skill name ${JSON.stringify(name)}`);
  if (builtin && name.includes(':')) throw new Error(`${name}: a plugin skill cannot be built-in`);
  knownTags(inv, tags);
  const old = inv.skills.find((s) => s.name === name);
  if (builtin && old && !old.builtin) throw new Error(`${name} is listed as a normal skill, not a built-in`);
  const merged = [...new Set([...(old?.tags ?? []), ...tags])];
  if (old && merged.length === old.tags.length && !first) throw new Error(`${name} is already listed under ${tags.join(', ')}`);
  const rest = inv.skills.filter((s) => s !== old);
  const entry = { name, tags: merged, ...(builtin || old?.builtin ? { builtin: true } : {}), ...(old?.always ? { always: true } : {}) };
  let skills;
  if (first) skills = [entry, ...rest];
  else if (old) skills = inv.skills.map((s) => (s === old ? entry : s));
  else skills = [...rest, entry];
  return { ...inv, skills };
}

/** Returns a new inventory without the skill, or without one of its tags. A skill left with no tag is removed. */
export function removeSkill(inv, name, tag) {
  const old = inv.skills.find((s) => s.name === name);
  if (!old) throw new Error(`${name} is not in the inventory`);
  if (tag !== undefined && !old.tags.includes(tag)) throw new Error(`${name} is not listed under ${JSON.stringify(tag)} (it has: ${old.tags.join(', ')})`);
  const tags = tag === undefined ? [] : old.tags.filter((t) => t !== tag);
  const skills = tags.length ? inv.skills.map((s) => (s === old ? { ...old, tags } : s)) : inv.skills.filter((s) => s !== old);
  return { ...inv, skills };
}

const AFTER_MERGE = 'This is live only after the PR merges, the plugin updates (`claude plugin marketplace update outerkit && claude plugin update khubaib@outerkit`) and `/khubaib:skills-refresh` runs.';

function writeEdit(opts, title, body, change) {
  if (!opts.repo || !opts.out) throw new Error('--repo <clone of outerkit> and --out <folder for the commit message and PR body> are both needed');
  const file = join(opts.repo, INVENTORY_IN_REPO);
  if (realpathSync(file) === realpathSync(INVENTORY)) throw new Error('refusing to edit the plugin copy this script runs from. Pass --repo a fresh clone of outerkit.');
  const next = change(loadInventory(file));
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  writeFileSync(join(opts.out, 'commit-message.txt'), `${title}\n`);
  writeFileSync(join(opts.out, 'pr-body.md'), `${body}\n\n${AFTER_MERGE}\n`);
  process.stdout.write(`${title}\nEdited ${INVENTORY_IN_REPO} in the clone. Commit message: ${join(opts.out, 'commit-message.txt')}. PR body: ${join(opts.out, 'pr-body.md')}.\n`);
}

function listText(inv, home, cache, now) {
  const out = [];
  for (const t of inv.tags) {
    out.push(`${t.tag}: ${t.about}`);
    const skills = inv.skills.filter((s) => s.tags.includes(t.tag));
    if (skills.length === 0) out.push('  (no skills)');
    skills.forEach((s, i) => {
      const mark = s.builtin ? '  [built in to Claude Code, not checked]' : skillDir(s.name, home, cache.plugins) ? '' : '  [not installed or not enabled here, so never suggested]';
      out.push(`  ${i + 1}. ${s.name}${mark}`);
    });
  }
  out.push(
    '',
    `Order is priority: the earlier skill wins a clash. Installed check is ${Math.round((now - cache.at) / 60000)} minutes old and is kept for a day.`,
    'Run /khubaib:skills-refresh after a plugin is installed, enabled, disabled or removed, and after an inventory PR merges and the plugin updates.',
  );
  return out.join('\n');
}

function parse(argv) {
  const opts = { rest: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--repo' || argv[i] === '--out') opts[argv[i].slice(2)] = argv[(i += 1)];
    else if (argv[i] === '--first' || argv[i] === '--all' || argv[i] === '--builtin') opts[argv[i].slice(2)] = true;
    else if (argv[i].startsWith('--')) throw new Error(`unknown option ${argv[i]}`);
    else opts.rest.push(argv[i]);
  }
  return opts;
}

function main(argv) {
  const [cmd, ...more] = argv;
  const opts = parse(more);
  const [skill, ...tags] = opts.rest;
  const home = homedir();
  const now = Date.now();
  if (cmd === 'list') {
    process.stdout.write(`${listText(loadInventory(), home, installedPlugins(process.env, now), now)}\n`);
  } else if (cmd === 'refresh') {
    clearCache();
    const { plugins } = installedPlugins(process.env, now);
    process.stdout.write(`Installed check rebuilt: ${Object.keys(plugins).length} enabled plugins (${Object.keys(plugins).sort().join(', ')}).\n`);
  } else if (cmd === 'vet') {
    if (!skill) throw new Error('usage: vet <skill> [--all] [--builtin]');
    process.stdout.write(formatVet(vet(skill, home, installedPlugins(process.env, now).plugins, process.env, opts.builtin), opts.all));
    process.stdout.write('Next: read the SKILL.md itself for instructions that loosen permissions or hide actions. The script cannot judge those.\n');
  } else if (cmd === 'add') {
    if (!skill) throw new Error('usage: add --repo <clone> --out <dir> <skill> <tag> [more tags] [--first] [--builtin]');
    // Vetted before anything is written, so a skill that is not installed here is refused with nothing changed.
    const report = formatVet(vet(skill, home, installedPlugins(process.env, now).plugins, process.env, opts.builtin));
    const title = `Add ${skill} to the skill inventory (${tags.join(', ')})`;
    const builtinNote = opts.builtin ? ' It is marked built-in: it ships inside Claude Code, so the router treats it as installed without looking for a file.' : '';
    const body = `Adds \`${skill}\` under ${tags.map((t) => `\`${t}\``).join(', ')}, ${opts.first ? 'first in priority' : 'last in priority'}.${builtinNote}\n\n## Vet\n\n${report}`;
    writeEdit(opts, title, body, (inv) => addSkill(inv, skill, tags, opts.first, opts.builtin));
  } else if (cmd === 'remove') {
    if (!skill || tags.length > 1) throw new Error('usage: remove --repo <clone> --out <dir> <skill> [tag]');
    const title = tags[0] ? `Remove ${skill} from the ${tags[0]} tag of the skill inventory` : `Remove ${skill} from the skill inventory`;
    writeEdit(opts, title, `${title}.`, (inv) => removeSkill(inv, skill, tags[0]));
  } else {
    throw new Error('usage: inventory.mjs list | refresh | vet <skill> | add ... | remove ...');
  }
}

// Compare real paths: Node resolves a symlink in import.meta.url but not in argv[1].
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    // The one place a failure becomes a message and a non-zero exit for the person running the command.
    process.stderr.write(`skill inventory: ${err.message}\n`);
    process.exit(1);
  }
}
