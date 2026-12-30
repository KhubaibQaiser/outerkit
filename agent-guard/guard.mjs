#!/usr/bin/env node
// Guard for agent tool calls. One script serves Cursor hooks (beforeShellExecution,
// beforeReadFile) and Claude Code PreToolUse hooks. No dependencies.
//
// It is a seatbelt, not a sandbox: it matches command text, so it catches mistakes, not a
// determined script.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// What a call gets when the guard itself fails (input that is not hook JSON, or a bug here):
// 'ask' shows the user the error and lets them decide, 'deny' blocks the call, 'allow' lets it
// through unchecked. run.sh reads this line too, for when no Node is found.
const ON_GUARD_ERROR = 'ask';

const argv = process.argv.slice(2);
const tool = argv.includes('--tool') ? argv[argv.indexOf('--tool') + 1] : 'cursor';
const HOME = process.env.HOME;

// Policy switches. Dependency adds are denied for agents (supply-chain risk, and hallucinated
// package names): a human runs them. Set AGENT_GUARD_ALLOW_INSTALL=1 in the environment of the
// Cursor or Claude Code process to turn the deny into a confirmation.
const POLICY = {
  denyDependencyAdds: process.env.AGENT_GUARD_ALLOW_INSTALL !== '1',
  denyPushToMain: true,
};

const readInput = () => {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  if (!input || typeof input !== 'object') throw new Error('hook input is not a JSON object');
  return input;
};

const SAFE_EXAMPLE = /\.(example|sample|template|dist)$/i;
const SAFE_RM_TARGETS =
  /^(\.\/)?(node_modules|dist|build|out|coverage|\.next|\.turbo|\.cache|\.expo|\.vercel|tmp|\.tmp|playwright-report|test-results)\/?$/;
// Flags whose next token is a value, not a package name.
const VALUE_FLAGS = new Set([
  '--filter',
  '-F',
  '--cwd',
  '-C',
  '--dir',
  '--prefix',
  '--registry',
  '--workspace',
]);
// pip: requirement files, constraints, editable paths and indexes are not package names.
const PIP_VALUE_FLAGS = new Set([
  '-r',
  '--requirement',
  '-c',
  '--constraint',
  '-e',
  '--editable',
  '-i',
  '--index-url',
  '--extra-index-url',
  '-t',
  '--target',
  '--prefix',
  '--root',
  '--python',
]);
const JS_ADD = new Set(['add', 'install', 'i']);
const PY_ADD = new Set(['add', 'install']);
const REDIRECTION = /\d*[<>]+&?\d*\s*[^\s;&|]*/g;

const sensitivePath = (p) => {
  if (!p) return false;
  // Lower case: macOS file names are case-insensitive by default, so .ENV opens .env.
  const s = String(p)
    .replace(/^['"]|['"]$/g, '')
    .replace(/^~(?=\/|$)/, '$HOME')
    .toLowerCase();
  const base = s.split('/').pop();
  // A trailing * covers globs such as Grep's glob field.
  if (/^\.env([.*].*)?$/.test(base)) return !SAFE_EXAMPLE.test(base);
  // The folders themselves count, since Grep and Glob take a folder as their path.
  if (/(^|\/)\.(ssh|gnupg|aws)(\/|$)/.test(s) && !/\.pub$/.test(base)) return true;
  if (/^id_(rsa|ed25519|ecdsa|dsa)$/.test(base)) return true;
  if (/\.(pem|p12|pfx|keystore)$/i.test(base)) return true;
  if (/^\.(netrc|pgpass)$/.test(base)) return true;
  if (/\.tfstate(\..+)?$/.test(base) || /\.tfvars$/.test(base)) return true;
  return false;
};

const CALL = String.raw`(?:^|[;&|(\n])\s*(?:(?:[A-Za-z_]\w*=\S*|env|command|nohup|time|npx)\s+)*(?:[^\s'"]*\/)?`;
const FLAGS = String.raw`(?:\s+-[^\s;&|]+(?:\s+[^-\s;&|][^\s;&|]*)?)*?`;
const cli = (name, ...subcommands) =>
  CALL + name + subcommands.map((s) => String.raw`${FLAGS}\s+(?:${s})(?![\w-])`).join('');
const T3_CONTROL = new RegExp(cli('t3', 'workflow', 'signal|withdraw|cancel|store'));
const PR_APPROVE = new RegExp(cli('gh', 'pr', 'review') + String.raw`[^;&|\n]*\s(?:--approve|-a)(?![\w-])`);
const GH_API = new RegExp(cli('gh', 'api'));

const DENY = [
  [T3_CONTROL, 't3 workflow signal, withdraw, cancel and store are for the user to run'],
  [PR_APPROVE, 'approving a pull request is for the user to do'],
  [
    /\bgit\s+push\b[^;&|\n]*(\s--force(?!-with-lease)(\s|=|$)|\s-f(\s|$))/,
    'force push (use --force-with-lease, and only on your own branch)',
  ],
  [
    /\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(ba|z|da|k)?sh\b/,
    'piping a download straight into a shell',
  ],
  [/\bchmod\b[^;&|\n]*\b0?777\b/, 'chmod 777'],
  [/\bdd\b[^;&|\n]*\bof=\/dev\//, 'writing to a block device'],
];

const ASK = [
  [/\bgit\s+reset\s+--hard\b/, 'git reset --hard discards local changes'],
  [/\bgit\s+clean\s+-[a-zA-Z]*f/, 'git clean deletes untracked files'],
  [/\bgit\s+(checkout|restore)\s+(--\s+)?\.(\s|$)/, 'discarding all working-tree changes'],
  [/\bgit\s+branch\s+-D\b/, 'force-deleting a branch'],
  [/(^|[;&|]\s*)sudo\b/, 'sudo'],
  [/\b(npm|pnpm|yarn)\s+(publish|unpublish)\b/, 'publishing a package'],
  [/\bcdk\s+(destroy|deploy)\b/, 'CDK deploy or destroy'],
  [/\bterraform\s+(destroy|apply)\b/, 'Terraform apply or destroy'],
  [/\baws\b[^;&|\n]*\b(delete|terminate|remove|rb)\b/, 'destructive AWS CLI call'],
  [/\baws\s+s3\s+rm\b[^;&|\n]*--recursive/, 'recursive S3 delete'],
  [/\bkubectl\s+delete\b/, 'kubectl delete'],
  [/\bdocker\s+(system|volume|image)\s+prune\b/, 'docker prune'],
  [/\bgh\s+(repo|release)\s+delete\b/, 'deleting a GitHub repo or release'],
  [/\bvercel\b[^;&|\n]*--prod\b/, 'production deploy'],
  [/\bdrop\s+(table|database|schema)\b/i, 'SQL DROP'],
  [new RegExp(cli('gh', 'repo', 'edit') + String.raw`[^;&|\n]*\s--visibility\b`), 'changing repository visibility'],
  [new RegExp(cli('gh', 'workflow', 'disable')), 'switching a GitHub workflow off'],
  [new RegExp(cli('gh', 'pr', 'merge') + String.raw`[^;&|\n]*\s--admin\b`), 'merging past the required checks'],
];

const changesGitHubSettings = (seg) => {
  const method = /\s(?:-X|--method)(?:\s+|=)?['"]?([a-z]+)/i.exec(seg)?.[1].toUpperCase();
  const hasBody = /\s(?:-[fF]|--(?:raw-)?field\b|--input\b)/.test(seg);
  if (method ? method === 'GET' : !hasBody) return false;
  if (/\/branches\/[^\s'"]+\/protection\b|\b(?:repos|orgs)\/[^\s'"]+\/rulesets\b/.test(seg)) return true;
  if (/\/actions\/(?:workflows\/[^\s'"/]+\/disable|permissions)\b/.test(seg)) return true;
  if (!/\brepos\/(?:[^\s'"/]+\/[^\s'"/]+|\$\{?\w+\}?)\/?(?=['"\s]|$)/.test(seg)) return false;
  return method === 'DELETE' || /\b(?:visibility|private)=|\s--input\b/.test(seg);
};
const GUARDING_MUTATION =
  /\b(?:(?:create|update|delete)(?:BranchProtectionRule|RepositoryRuleset)|deleteRepository)\b/;

const API_REVIEW = /\/pulls\/[^\s'"]+\/reviews\b/;
const APPROVE_FIELD = /\s(?:-[fF]|--(?:raw-)?field)[\s=]*['"]?event=['"]?APPROVE\b/;
const APPROVE_MUTATION = /\b(?:addPullRequestReview|submitPullRequestReview)\b[\s\S]*\bAPPROVE\b/;

const checkApiApproval = (cmd) => {
  const joined = cmd.replace(/\\\n/g, ' ');
  if (!GH_API.test(joined)) return undefined;
  const found =
    APPROVE_MUTATION.test(joined) ||
    segments(joined).some((seg) => API_REVIEW.test(seg) && APPROVE_FIELD.test(seg));
  return found ? ['deny', 'approving a pull request is for the user to do'] : undefined;
};

const checkGitHubSettings = (cmd) => {
  const joined = cmd.replace(/\\\n/g, ' ');
  if (!GH_API.test(joined)) return undefined;
  const found =
    GUARDING_MUTATION.test(joined) ||
    segments(joined).some((seg) => GH_API.test(seg) && changesGitHubSettings(seg));
  return found ? ['ask', 'changing GitHub merge protection, visibility or workflow settings'] : undefined;
};

const checkRm = (cmd) => {
  for (const m of cmd.matchAll(/(?:^|[;&|(]\s*|\s)rm\s+([^;&|\n]*)/g)) {
    const toks = m[1].trim().split(/\s+/).filter(Boolean);
    const flags = toks.filter((t) => t.startsWith('-')).join('');
    const targets = toks
      .filter((t) => !t.startsWith('-'))
      .map((t) => t.replace(/^['"]|['"]$/g, ''));
    if (!/-[a-zA-Z]*[rR]|--recursive/.test(flags)) continue;
    if (targets.some((t) => /^(\/|~|\$HOME|\/\*|~\/\*|\.|\.\.|\*|\.\/\*)$/.test(t))) {
      return ['deny', 'recursive delete of root, home, current or parent directory'];
    }
    if (!targets.every((t) => SAFE_RM_TARGETS.test(t))) {
      return ['ask', 'recursive delete outside build and cache folders'];
    }
  }
  return undefined;
};

const checkPushToMain = (cmd) => {
  if (!POLICY.denyPushToMain) return undefined;
  for (const m of cmd.matchAll(/\bgit\s+push\b([^;&|\n]*)/g)) {
    const refs = m[1]
      .trim()
      .split(/\s+/)
      .filter((t) => t && !t.startsWith('-'))
      .flatMap((t) => t.split(':'));
    if (refs.some((r) => /^(refs\/heads\/)?(main|master)$/.test(r))) {
      return ['deny', 'pushing to main or master (open a pull request from a branch instead)'];
    }
  }
  return undefined;
};

// Package names an install command would add. Flags (with their values) may come before the
// subcommand, as in "pnpm --filter web add zod". Redirections, local paths and requirement files
// are not packages, so restoring from a lockfile adds nothing.
const addedPackages = (args, subcommands, valueFlags) => {
  const toks = args.replace(REDIRECTION, ' ').trim().split(/\s+/).filter(Boolean);
  let i = 0;
  const skipFlags = () => {
    while (toks[i]?.startsWith('-')) i += valueFlags.has(toks[i]) ? 2 : 1;
  };
  skipFlags();
  if (toks[i] === 'pip') {
    i += 1; // "uv pip install"
    skipFlags();
  }
  if (!subcommands.has(toks[i])) return [];
  const names = [];
  for (i += 1; i < toks.length; i += 1) {
    if (valueFlags.has(toks[i])) i += 1;
    else if (!/^[-./~]/.test(toks[i])) names.push(toks[i]);
  }
  return names;
};

const checkInstall = (cmd) => {
  const found = [];
  for (const m of cmd.matchAll(/\b(?:npm|pnpm|yarn|bun)\s+([^;&|\n]*)/g)) {
    found.push(...addedPackages(m[1], JS_ADD, VALUE_FLAGS));
  }
  for (const m of cmd.matchAll(/\b(?:pip3?|uv)\s+([^;&|\n]*)/g)) {
    found.push(...addedPackages(m[1], PY_ADD, PIP_VALUE_FLAGS));
  }
  if (found.length === 0) return undefined;
  const what = `adding dependency ${found.slice(0, 3).join(', ')}`;
  return POLICY.denyDependencyAdds
    ? ['deny', `${what}. Dependencies are added by a human: ask the user to run it`]
    : ['ask', `${what}: confirm it exists and is intended`];
};

const SECRETS = 'touching a secrets file (.env, SSH or AWS keys, PEM, Terraform state)';
const words = (s) => s.split(/[\s'"`=<>|;&()]+/).filter(Boolean);
// `>|` is a forced redirect, not a pipe: fold it to `>` before splitting on `|`.
const segments = (cmd) => cmd.replace(/>\|/g, '>').split(/[;&|\n]+/);
// The one exemption: writing a secrets file's name into .gitignore, as in echo .env >> .gitignore.
const IGNORE_ENTRY = /^\s*(echo|printf)\s[^$`<>]*>>?\s*['"]?[^\s'"]*\.gitignore['"]?\s*$/;
const touchesSecrets = (cmd) =>
  segments(cmd).some((seg) => !IGNORE_ENTRY.test(seg) && words(seg).some(sensitivePath));

// The guard and the settings that run it: agents change them only after the user says yes.
// Any project's .claude/settings.local.json can set disableAllHooks, and Cursor wires the guard
// from .cursor/hooks.json. The bare folders count too, as in cp -r x ~/.claude.
// Case-insensitive, as macOS file names are.
const guardFile = (p) =>
  /(^|\/)\.?agent-guard(\/|$)/i.test(p) ||
  /(^|\/)home\/settings\.json$/i.test(p) ||
  /(^|\/)\.claude\/settings(\.local)?\.json$/i.test(p) ||
  /(^|\/)\.cursor\/hooks\.json$/i.test(p) ||
  /(^|\/)\.(claude|cursor)\/?$/i.test(p);
const WRITERS = new Set(
  'cp mv ln rm rmdir install rsync tee touch truncate chmod chown unlink shred dd sponge patch'
    .split(' '),
);
const writes = (toks) => {
  const names = toks.map((t) => t.split('/').pop());
  const has = (re) => names.some((n) => re.test(n));
  return (
    names.some((n) => WRITERS.has(n)) ||
    (has(/^(g?sed|perl)$/) && has(/^(-[a-zA-Z]*i|--in-place)/)) ||
    (has(/^(node|python3?|perl|ruby|bun|deno)$/) && has(/^(-[ecp]|--eval|--print)$/)) ||
    (names.includes('git') && has(/^(checkout|restore)$/))
  );
};
const CONTROL_FILES = [
  [/(^|\/)\.t3(\/workflows(\/|$)|\/?$)/i, "T3 Code's workflows folder"],
  [/(^|\/)docs\/plans\/[^/]+\/mode$/i, "a work's mode file"],
  [/(^|\/)outerkit-work\.json$/i, 'the workflow marker file'],
];
const checkControlWrite = (paths) => {
  for (const path of paths) {
    const what = CONTROL_FILES.find(([re]) => re.test(path))?.[1];
    if (what) return ['deny', `writing ${path} (${what}). That change is for the user to make`];
  }
  return undefined;
};

const checkShellWrites = (cmd, cwd) => {
  let ask;
  let dir = cwd;
  const at = (t) =>
    resolve(dir, t.replace(/^['"]|['"]$/g, '').replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, HOME));
  for (const seg of segments(cmd)) {
    const toks = words(seg);
    if (toks[0] === 'cd') {
      dir = at(toks[1] ?? '~');
      continue;
    }
    const targets = [...seg.matchAll(/>\|?\s*([^\s;&|<>()]+)/g)].map((m) => m[1]);
    const written = [...targets, ...(writes(toks) ? toks : [])].map(at);
    const control = checkControlWrite(written);
    if (control) return control;
    if (written.some(guardFile)) ask = ['ask', 'changing agent-guard or the settings that run it'];
  }
  return ask;
};

const decide = ({ command, paths, written, cwd }) => {
  if (paths.some(sensitivePath)) return ['deny', SECRETS];
  const control = checkControlWrite(written.map((p) => resolve(cwd, p)));
  if (control) return control;
  if (!command) return ['allow'];
  if (touchesSecrets(command)) return ['deny', SECRETS];
  // Every deny rule runs before any ask rule.
  const rm = checkRm(command);
  if (rm?.[0] === 'deny') return rm;
  const push = checkPushToMain(command);
  if (push) return push;
  const approval = checkApiApproval(command);
  if (approval) return approval;
  for (const [re, why] of DENY) if (re.test(command)) return ['deny', why];
  const shellWrite = checkShellWrites(command, cwd);
  if (shellWrite?.[0] === 'deny') return shellWrite;
  const early = checkInstall(command) ?? rm ?? shellWrite ?? checkGitHubSettings(command);
  if (early) return early;
  for (const [re, why] of ASK) if (re.test(command)) return ['ask', why];
  return ['allow'];
};

const respond = (decision, why) => {
  const msg =
    decision === 'deny'
      ? `Blocked by guard: ${why}. If this is intended, ask the user to run it manually.`
      : `Confirm: ${why}`;
  if (tool === 'claude') {
    if (decision === 'allow') return;
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: decision,
          permissionDecisionReason: msg,
        },
      }),
    );
    return;
  }
  process.stdout.write(
    JSON.stringify(
      decision === 'allow'
        ? { permission: 'allow' }
        : { permission: decision, user_message: msg, agent_message: msg },
    ),
  );
};

// The tool_input fields that name a file, per Claude Code tool. Grep's pattern is the text it
// searches for, not a file, so it is left out.
const PATH_FIELDS = {
  Read: ['file_path'],
  Write: ['file_path'],
  Edit: ['file_path'],
  MultiEdit: ['file_path'],
  NotebookEdit: ['notebook_path'],
  Grep: ['path', 'glob'],
  Glob: ['path', 'pattern'],
};

const FILE_WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

try {
  const input = readInput();
  let command = '';
  const paths = [];
  let written = [];
  const cwd = typeof input.cwd === 'string' ? input.cwd : process.cwd();
  if (tool === 'cursor') {
    if (typeof input.command === 'string') command = input.command;
    if (typeof input.file_path === 'string') paths.push(input.file_path);
  } else {
    // Cursor also imports Claude hooks and translates tool names. Its native hooks already cover
    // that call, so stay silent instead of running twice.
    const fromCursor =
      input.conversation_id || input.generation_id || input.model_id || input.workspace_roots;
    if (fromCursor || input.tool_name === 'Shell') process.exit(0);
    const toolInput = input.tool_input ?? {};
    if (input.tool_name === 'Bash') command = String(toolInput.command ?? '');
    for (const field of PATH_FIELDS[input.tool_name] ?? []) {
      if (typeof toolInput[field] === 'string') paths.push(toolInput[field]);
    }
    if (FILE_WRITERS.has(input.tool_name)) written = paths;
  }
  const [decision, why] = decide({ command, paths, written, cwd });
  respond(decision, why);
} catch (error) {
  const cause = error instanceof Error ? error.message : String(error);
  const why = `the guard could not check this call (${cause})`;
  process.stderr.write(`agent-guard: ${why}\n`);
  respond(ON_GUARD_ERROR, why);
}
process.exitCode = 0;
