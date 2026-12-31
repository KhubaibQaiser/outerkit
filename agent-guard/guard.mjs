#!/usr/bin/env node
// Guard for agent tool calls. One script serves Cursor hooks (beforeShellExecution,
// beforeReadFile) and Claude Code PreToolUse hooks. No dependencies.
//
// It is a seatbelt, not a sandbox: it matches command text, so it catches mistakes, not a
// determined script.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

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

const DENY = [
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
];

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
  /(^|\/)\.codex\/(hooks\.json|config\.toml)$/i.test(p) ||
  /(^|\/)\.(claude|cursor|codex)\/?$/i.test(p);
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
const GUARD_EDIT = ['ask', 'changing agent-guard or the settings that run it'];
const checkGuardEdit = (cmd, cwd) => {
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
    if ([...targets, ...(writes(toks) ? toks : [])].some((t) => guardFile(at(t)))) {
      return GUARD_EDIT;
    }
  }
  return undefined;
};

const REDIRECT = /^(?:&>>|&>|>>|>\||>&|<<<|<<-|<<|<&|<>|>|<)/;
const readCommands = (text, root = {}) => {
  let shell = root;
  const commands = [];
  const heredocs = [];
  let i = 0;
  const until = (end) => {
    const found = text.indexOf(end, i);
    const stop = found === -1 ? text.length : found;
    const piece = text.slice(i, stop);
    i = stop + 1;
    return piece;
  };
  const skipBrackets = () => {
    let depth = 0;
    do {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')') depth -= 1;
      i += 1;
    } while (depth && i < text.length);
  };
  const expansion = (inDouble = false) => {
    const start = i;
    if (text.startsWith('$((', i)) {
      i += 1;
      skipBrackets();
    } else if (text.startsWith('$(', i)) {
      i += 2;
      subshell(')');
    } else if (text.startsWith('${', i)) {
      i += 2;
      while (i < text.length && text[i] !== '}') {
        if (text[i] === '\\') i += 2;
        else if (text[i] === "'" && !inDouble) {
          i += 1;
          until("'");
        } else if (text[i] === '"') {
          i += 1;
          doubleQuoted();
        } else if (expansion(inDouble) === undefined) i += 1;
      }
      i += 1;
    } else if (text[i] === '`') {
      i += 1;
      subshell('`');
    } else return undefined;
    return text.slice(start, i);
  };
  const doubleQuoted = () => {
    let value = '';
    while (i < text.length && text[i] !== '"') {
      if (text[i] === '\\' && '"\\$`\n'.includes(text[i + 1])) {
        if (text[i + 1] !== '\n') value += text[i + 1];
        i += 2;
      } else value += expansion(true) ?? text[i++];
    }
    i += 1;
    return value;
  };
  const ansiQuoted = () => {
    let value = '';
    while (i < text.length && text[i] !== "'") {
      if (text[i] === '\\') i += 1;
      value += text[i++] ?? '';
    }
    i += 1;
    return value;
  };
  const readHeredocs = () => {
    for (const { delimiter, tabs, into } of heredocs.splice(0)) {
      const body = [];
      while (i < text.length) {
        const line = until('\n');
        if ((tabs ? line.replace(/^\t+/, '') : line) === delimiter) break;
        body.push(line);
      }
      into.docs.push(body.join('\n'));
    }
  };
  const list = (close) => {
    let command = { words: [], writes: [], docs: [], shell };
    let word = null;
    let redirect = null;
    const add = (piece) => {
      word = (word ?? '') + piece;
    };
    const endWord = () => {
      if (word === null) return;
      if (!redirect) command.words.push(word);
      else if (redirect === '<<<') command.docs.push(word);
      else if (redirect.startsWith('<<')) heredocs.push({ delimiter: word, tabs: redirect === '<<-', into: command });
      else if (redirect.includes('>')) command.writes.push(word);
      word = null;
      redirect = null;
    };
    const endCommand = (piped) => {
      endWord();
      if (command.words.length || command.writes.length) commands.push(command);
      command = { words: [], writes: [], docs: [], shell, from: piped ? command : undefined };
    };
    while (i < text.length) {
      const c = text[i];
      if (c === close) {
        i += 1;
        break;
      }
      const expanded = expansion();
      if (expanded !== undefined) {
        add(expanded);
        continue;
      }
      if ((c === '<' || c === '>') && text[i + 1] === '(') {
        const start = i;
        i += 2;
        subshell(')');
        add(text.slice(start, i));
        continue;
      }
      const operator = REDIRECT.exec(text.slice(i, i + 3))?.[0];
      if (operator) {
        if (/^\d+$/.test(word ?? '')) word = null;
        endWord();
        i += operator.length;
        const duplicate = operator.endsWith('&') && /^[\d-]+/.exec(text.slice(i, i + 3))?.[0];
        if (duplicate) i += duplicate.length;
        else redirect = operator;
        continue;
      }
      i += 1;
      if (c === ' ' || c === '\t') endWord();
      else if (c === '\n') {
        endCommand();
        readHeredocs();
      } else if (c === '|') {
        const or = text[i] === '|';
        if (or || text[i] === '&') i += 1;
        endCommand(!or);
      } else if (c === ';' || c === '&' || c === ')') endCommand();
      else if (c === '(' && text[i] === '(') {
        i -= 1;
        skipBrackets();
      } else if (c === '(') {
        endCommand();
        subshell(')');
      } else if (c === '#' && word === null) {
        until('\n');
        i -= 1;
      } else if (c === '\\') {
        if (text[i] !== '\n') add(text[i] ?? '');
        i += 1;
      } else if (c === "'") add(until("'"));
      else if (c === '"') add(doubleQuoted());
      else if (c === '$' && text[i] === "'") {
        i += 1;
        add(ansiQuoted());
      } else add(c);
    }
    endCommand();
  };
  const subshell = (close) => {
    const parent = shell;
    shell = { parent };
    list(close);
    shell = parent;
  };
  list();
  return commands;
};

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', 'time']);
const WRAPPERS = new Map([
  ['env', ['-u']],
  ['command', []],
  ['exec', []],
  ['builtin', []],
  ['nohup', []],
  ['nice', ['-n']],
  ['sudo', ['-u', '-g']],
  ['timeout', ['-k', '-s', '--kill-after', '--signal']],
  ['npx', ['-p', '--package']],
  ['bunx', ['-p', '--package']],
  ['xargs', ['-I', '-n', '-P', '-L', '-d', '-E', '-s']],
]);
const RUNNERS = new Set(['pnpm', 'yarn']);
const RUN_NEXT = /^(dlx|exec|t3(@.*)?)$/;
const baseName = (path) => path.split('/').pop();
const program = (all) => {
  let wrapper;
  let i = 0;
  for (; i < all.length; i += 1) {
    const word = all[i];
    if (KEYWORDS.has(word) || /^[A-Za-z_]\w*=/.test(word)) continue;
    if (RUNNERS.has(baseName(word)) && RUN_NEXT.test(all[i + 1] ?? '')) {
      if (/^(dlx|exec)$/.test(all[i + 1])) i += 1;
      wrapper = 'npx';
    } else if (WRAPPERS.has(baseName(word))) wrapper = baseName(word);
    else if (wrapper && word.startsWith('-')) i += WRAPPERS.get(wrapper).includes(word) ? 1 : 0;
    else if (wrapper !== 'timeout' || !/^[\d.]+[smhd]?$/.test(word)) break;
  }
  return [baseName(all[i] ?? '').replace(/^t3@.*/, 't3'), all.slice(i + 1)];
};

const findRuns = (args) => {
  const at = args.findIndex((a) => /^-(exec|execdir|ok|okdir)$/.test(a));
  if (at === -1) return [];
  const end = args.findIndex((a, i) => i > at && (a === ';' || a === '+'));
  const words = args.slice(at + 1, end === -1 ? undefined : end);
  const first = words.indexOf('{}');
  if (first !== -1) words.splice(first, 1, ...found(args));
  const [name, rest] = program(words);
  return [{ name, args: rest, writes: [] }];
};
const found = (args) => {
  const first = args.findIndex((a) => /^[-(!]/.test(a));
  const starts = first === -1 ? args : args.slice(0, first);
  const asked = args.findIndex(
    (a, i) => /^-i?name$/.test(a) && !/^(!|-not)$/.test(args[i - 1]) && args[i + 2] !== '-prune',
  );
  const pattern = asked === -1 ? undefined : args[asked + 1];
  return pattern ? starts.map((s) => `${s}/${pattern}`) : starts;
};

const inputOf = (command) => (command ? [...command.docs, ...inputOf(command.from)] : []);
const commandsRun = (text, shell) => {
  const read = new Set();
  return readCommands(text, shell).flatMap((command) => {
    const [name, args] = program(command.words);
    const inner = [];
    if (SHELLS.has(name)) {
      const flag = args.findIndex((a) => /^-[a-z]*c/.test(a));
      if (flag !== -1) inner.push(args.slice(flag + 1).find((a) => !a.startsWith('-')) ?? '');
      else {
        for (let from = command; from && !read.has(from); from = from.from) {
          read.add(from);
          inner.push(...from.docs);
        }
      }
    }
    return [
      { name, args, writes: command.writes, command, shell: command.shell },
      ...(name === 'find' ? findRuns(args).map((run) => ({ ...run, shell: command.shell })) : []),
      ...inner.flatMap((s) => commandsRun(s, { parent: command.shell })),
      ...(name === 'eval' ? commandsRun(args.join(' '), command.shell) : []),
    ];
  });
};

const options = (args, takesValue) => {
  const rest = [];
  const found = new Map();
  const set = (name, value) => found.set(name, [...(found.get(name) ?? []), value]);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const [name, value] = arg.split(/=(.*)/s);
      set(name, value ?? (takesValue.includes(name) ? args[++i] : true));
    } else if (arg.startsWith('-') && arg.length > 1) {
      for (let j = 1; j < arg.length; j += 1) {
        const name = `-${arg[j]}`;
        if (!takesValue.includes(name)) set(name, true);
        else {
          set(name, arg.slice(j + 1).replace(/^=/, '') || args[++i]);
          break;
        }
      }
    } else rest.push(arg);
  }
  return [rest, found];
};
const valuesOf = (found, ...names) => names.flatMap((name) => found.get(name) ?? []);

const GH_GLOBAL_FLAGS = ['-R', '--repo'];
const GH_VALUE_FLAGS = {
  api: ['-X', '--method', '-f', '--raw-field', '-F', '--field', '--input', '-H', '--header', '-q', '--jq', '-t', '--template', '-p', '--preview', '--hostname', '--cache'],
  'pr review': ['-b', '--body', '-F', '--body-file'],
  'pr merge': ['-b', '--body', '-F', '--body-file', '-t', '--subject', '-A', '--author-email', '--match-head-commit'],
  'repo edit': ['-d', '--description', '-h', '--homepage', '--default-branch', '--add-topic', '--remove-topic', '--visibility'],
};
const APPROVAL = ['deny', 'approving a pull request is for the user to do'];
const SETTINGS = ['ask', 'changing GitHub merge protection, visibility or workflow settings'];
const GUARDING_MUTATION =
  /\b(?:(?:create|update|delete)(?:BranchProtectionRule|RepositoryRuleset)|deleteRepository)\b/;
const approves = (query) =>
  /\b(?:addPullRequestReview|submitPullRequestReview)\b/.test(query) && /\bAPPROVE\b/.test(query);
const changesVisibility = (query) => /\bupdateRepository\b/.test(query) && /\bvisibility\b/.test(query);
const GUARDED_ENDPOINT =
  /\/branches\/.+\/protection\b|^(?:repos|orgs)\/(?:.+\/)?rulesets(?:\/|$)|\/actions\/(?:workflows\/[^/]+\/disable|permissions)\b/;

const checkApi = (endpoint, found) => {
  const fields = valuesOf(found, '-f', '--raw-field', '-F', '--field').map(String);
  const input = found.has('--input');
  const [named] = valuesOf(found, '-X', '--method');
  const method = String(named ?? (fields.length || input ? 'POST' : 'GET')).toUpperCase();
  const path = endpoint
    .replace(/^(?:https:\/\/api\.github\.com)?\//, '')
    .replace(/\?.*$/, '')
    .replace(/\/$/, '');
  if (path === 'graphql') {
    const query = fields.join('\n');
    if (approves(query)) return APPROVAL;
    return GUARDING_MUTATION.test(query) || changesVisibility(query) ? SETTINGS : undefined;
  }
  if (method === 'GET') return undefined;
  if (/\/pulls\/[^/]+\/reviews(?:\/|$)/.test(path)) {
    if (fields.includes('event=APPROVE')) return APPROVAL;
    if (input) return ['ask', 'sending a pull request review from a file, which may approve it'];
  }
  const repository =
    /^repos\/(?:[^/]+\/[^/]+|\$[^/]*)$/.test(path) &&
    (method === 'DELETE' || input || fields.some((f) => /^(?:visibility|private)=/.test(f)));
  return GUARDED_ENDPOINT.test(path) || repository ? SETTINGS : undefined;
};

const checkGh = (args) => {
  const [head] = options(args, GH_GLOBAL_FLAGS);
  const key = head[0] === 'api' ? 'api' : head.slice(0, 2).join(' ');
  const [rest, found] = options(args, [...GH_GLOBAL_FLAGS, ...(GH_VALUE_FLAGS[key] ?? [])]);
  if (key === 'api') return checkApi(rest[1] ?? '', found);
  if (key === 'pr review' && valuesOf(found, '-a', '--approve').some((v) => v !== 'false')) return APPROVAL;
  if (key === 'pr merge' && found.has('--admin')) return ['ask', 'merging past the required checks'];
  if (key === 'repo edit' && found.has('--visibility')) return ['ask', 'changing repository visibility'];
  if (key === 'workflow disable') return ['ask', 'switching a GitHub workflow off'];
  return undefined;
};

const checkT3 = (args) => {
  const [[group, action]] = options(args, ['--log-level', '--base-dir', '--completions']);
  if (args.includes('--help') || args.includes('-h')) return undefined;
  return group === 'workflow' && /^(?:signal|withdraw|cancel|store)$/.test(action)
    ? ['deny', 't3 workflow signal, withdraw, cancel and store are for the user to run']
    : undefined;
};

const CONTROL_FILES = [
  [/(^|\/)\.t3\/workflows(\/|$)/i, "T3 Code's workflows folder"],
  [/(^|\/)docs\/plans\/[^/]+\/mode$/i, "a work's mode file"],
  [/(^|[/\s])outerkit-work\.json[)`]?$/i, 'the workflow marker file'],
  [/(^|\/)\.outerkit(\/|$)/i, "the project's outerkit settings"],
  [/(^|\/)docs\/plans\/[^/]+\/record\.json$/i, "a work's stage record"],
  [/(^|[/\s])outerkit-copy-id[)`]?$/i, "the id of this copy's layer notes"],
];
// The same folders as personalDir and statePath in plugins/khubaib/lib, which the guard can't
// import: it is installed apart from the plugin. guard.test.mjs holds them together.
const baseFolder = (...paths) => paths.find((path) => path && isAbsolute(path));
const CONFIG = join(baseFolder(process.env.XDG_CONFIG_HOME, join(homedir(), '.config')), 'outerkit');
const STATE = baseFolder(
  process.env.OUTERKIT_STATE_DIR,
  baseFolder(process.env.XDG_STATE_HOME) && join(process.env.XDG_STATE_HOME, 'outerkit'),
  join(homedir(), '.local', 'state', 'outerkit'),
);
const CONTROL_FOLDERS = [
  [join(CONFIG, 'personal'), "the user's personal outerkit folder"],
  [join(STATE, 'layers'), "outerkit's saved switch answers"],
];
// Removing or replacing one of these takes a protected folder with it.
const HOLDERS = [
  [`${HOME}/.t3`, "T3 Code's folder"],
  [CONFIG, "the folder of the user's personal outerkit settings"],
  [STATE, "outerkit's state folder"],
];
const sameFolder = (path, folder) => path.replace(/\/$/, '').toLowerCase() === folder.toLowerCase();
const inFolder = (path, folder) =>
  sameFolder(path, folder) || path.toLowerCase().startsWith(`${folder.toLowerCase()}/`);
const controlled = (path) =>
  CONTROL_FILES.find(([re]) => re.test(path))?.[1] ??
  CONTROL_FOLDERS.find(([folder]) => inFolder(path, folder))?.[1] ??
  HOLDERS.find(([folder]) => sameFolder(path, folder))?.[1];
const USERS_CHANGE =
  'That change is for the user: ask the user to make it themselves, in their own editor or terminal.';
const checkControlWrite = (paths) => {
  for (const path of paths) {
    const what = controlled(path);
    if (what) return ['deny', `writing ${path} (${what})`, USERS_CHANGE];
  }
  return undefined;
};

const REMOVERS = new Set(['rm', 'rmdir', 'unlink', 'shred', 'tee', 'touch', 'truncate', 'chmod', 'chown', 'sponge', 'patch']);
const COPIERS = new Set(['cp', 'mv', 'ln', 'install', 'rsync']);
const INTERPRETERS = new Set(['node', 'python', 'python3', 'perl', 'ruby', 'bun', 'deno']);
const TEXT = /'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g;
const ARGUMENT = `(?:'[^'\\n]*'|"[^"\\n]*"|\`[^\`]*\`|[^,'"\`()]|\\((?:[^()]|\\([^()]*\\))*\\))+`;
const TARGET = `(${ARGUMENT})`;
const WRITE_CALLS = [
  `\\b(?:writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|unlink|unlinkSync|rmSync|truncateSync|remove|File\\.write)\\(${TARGET}`,
  `\\b(?:rename|renameSync)\\(${TARGET}(?:,${TARGET})?`,
  `\\b(?:copyFile|copyFileSync|cpSync|copyfile|shutil\\.copy|shutil\\.move)\\(${ARGUMENT},${TARGET}`,
  `\\bopen\\(${TARGET},\\s*(?:mode\\s*=\\s*)?['"][wa]`,
  `\\bPath\\(${TARGET}\\)\\s*\\.(?:write_text|write_bytes|unlink|rename|open\\(\\s*['"][wa])`,
].map((source) => new RegExp(source, 'g'));
const namedByWrites = (code) =>
  WRITE_CALLS.flatMap((call) => [...code.matchAll(call)])
    .flatMap((m) => m.slice(1).filter(Boolean))
    .flatMap((argument) => [...argument.matchAll(TEXT)])
    .map((m) => m[1] ?? m[2] ?? m[3]);

const REFERENCE_FLAGS = {
  touch: ['-r', '--reference', '-d', '--date', '-t'],
  truncate: ['-r', '--reference', '-s', '--size'],
};
const ONLY_ADDS_READING = /^[ugoa]*\+[rX]+$/;

const DIFF_HEADER = /^(?:---|\+\+\+) (?:[ab]\/)?([^\t\n]+)/gm;
const namedByPatch = (text) =>
  [...text.matchAll(PATCH_HEADER), ...text.matchAll(DIFF_HEADER)].map((m) => m[1].trim());
const ONLY_READS_PATCH = new Set(['--check', '--stat', '--numstat', '--summary', '--dry-run']);
const inRepository = (dir) =>
  existsSync(join(dir, '.git')) || (dirname(dir) !== dir && inRepository(dirname(dir)));

const filesWritten = ({ name, args, command }, at) => {
  const patchTool = name === 'patch' || name === 'apply_patch';
  if (patchTool || (name === 'git' && options(args, ['-C', '-c'])[0][0] === 'apply')) {
    if (args.some((a) => ONLY_READS_PATCH.has(a))) return [];
    const [rest, flags] = options(args, ['-C', '-c']);
    const [folder] = patchTool ? [] : valuesOf(flags, '-C');
    const named = inputOf(command).flatMap(namedByPatch).map((path) => (folder ? resolve(at(folder), path) : path));
    return name === 'patch' ? [...rest, ...named] : named;
  }
  if (name === 'chmod' && args.some((a) => ONLY_ADDS_READING.test(a))) return [];
  if (REMOVERS.has(name)) return options(args, REFERENCE_FLAGS[name] ?? [])[0];
  if (name === 'find') return args.includes('-delete') ? found(args) : [];
  if (COPIERS.has(name)) {
    const targetFlags = name === 'rsync' ? [] : ['-t', '--target-directory'];
    const [rest, flags] = options(args, targetFlags);
    const [named] = valuesOf(flags, ...targetFlags);
    const to = named ?? (rest.length > 1 ? rest.at(-1) : undefined);
    const from = named ? rest : rest.slice(0, -1);
    if (to === undefined) return [];
    // Copying a control file out of every repository is reading it.
    const landing = inRepository(at(to)) ? from : from.filter((f) => !controlled(at(f)));
    return [to, ...landing.map((f) => `${to}/${baseName(f)}`), ...(name === 'mv' ? from : [])];
  }
  if (name === 'dd') return args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3));
  if (name === 'git') {
    const [[action, ...rest], flags] = options(args, ['-C', '-c']);
    const indexOnly =
      action === 'restore' &&
      (args.includes('--staged') || args.includes('-S')) &&
      !args.includes('--worktree') &&
      !args.includes('-W');
    const newBranch = action === 'checkout' && ['-b', '-B', '--orphan'].some((f) => flags.has(f));
    if (indexOnly || newBranch || !['checkout', 'restore', 'rm', 'mv'].includes(action)) return [];
    const [folder] = valuesOf(flags, '-C');
    return folder ? rest.map((path) => (/^[/~$]/.test(path) ? path : `${folder}/${path}`)) : rest;
  }
  const inPlace = args.some((a) => /^(-[a-zA-Z]*i|--in-place)/.test(a));
  if (['sed', 'gsed', 'perl'].includes(name) && inPlace) {
    const [rest, flags] = options(args, ['-e', '-f']);
    const files = rest.filter(Boolean);
    return flags.has('-e') || flags.has('-f') ? files : files.slice(1);
  }
  if (!INTERPRETERS.has(name)) return [];
  const [rest, flags] = options(args, ['-e', '-c', '-p', '--eval', '--print']);
  const given = valuesOf(flags, '-e', '-c', '-p', '--eval', '--print').map(String);
  const fromInput = given.length === 0 && (rest[0] === undefined || rest[0] === '-');
  return (fromInput ? inputOf(command) : given).flatMap(namedByWrites);
};

const checkWorkflowControls = (command, cwd) => {
  const folders = new Map();
  const folderOf = (shell) => (shell ? (folders.get(shell) ?? folderOf(shell.parent)) : cwd);
  let ask;
  for (const run of commandsRun(command)) {
    const at = (path) => resolve(folderOf(run.shell), path.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, HOME));
    if (run.name === 'cd') {
      folders.set(run.shell, at(run.args.find((a) => !/^-[LPe@-]+$/.test(a)) ?? '~'));
      continue;
    }
    const found =
      checkControlWrite([...run.writes, ...filesWritten(run, at)].map(at)) ??
      (run.name === 'gh' ? checkGh(run.args) : run.name === 't3' ? checkT3(run.args) : undefined);
    if (found?.[0] === 'deny') return found;
    ask ??= found;
  }
  return ask;
};

const decide = ({ command, paths, written, patched, cwd }) => {
  if (paths.some(sensitivePath)) return ['deny', SECRETS];
  const control = checkControlWrite(written.map((p) => resolve(cwd, p)));
  if (control) return control;
  if (!command) {
    return patched.some((p) => guardFile(resolve(cwd, p))) ? GUARD_EDIT : ['allow'];
  }
  if (touchesSecrets(command)) return ['deny', SECRETS];
  // Every deny rule runs before any ask rule.
  const rm = checkRm(command);
  if (rm?.[0] === 'deny') return rm;
  const push = checkPushToMain(command);
  if (push) return push;
  for (const [re, why] of DENY) if (re.test(command)) return ['deny', why];
  const install = checkInstall(command);
  if (install?.[0] === 'deny') return install;
  const controls = checkWorkflowControls(command, cwd);
  if (controls?.[0] === 'deny') return controls;
  const early = install ?? rm ?? checkGuardEdit(command, cwd) ?? controls;
  if (early) return early;
  for (const [re, why] of ASK) if (re.test(command)) return ['ask', why];
  return ['allow'];
};

const message = (decision, why, next = 'If this is intended, ask the user to run it manually.') => {
  if (decision === 'deny') return `Blocked by guard: ${why}. ${next}`;
  return tool === 'codex'
    ? `Blocked by guard: ${why}. Codex can't ask you to confirm, so it is refused. If this is intended, ask the user to do it themselves in their own terminal or editor.`
    : `Confirm: ${why}`;
};

const respond = (answer, why, next) => {
  const msg = message(answer, why, next);
  const decision = tool === 'codex' && answer === 'ask' ? 'deny' : answer;
  if (tool === 'codex') {
    if (decision === 'allow') return;
    process.stderr.write(`${msg}\n`);
    process.exitCode = 2;
    return;
  }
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

const PATCH_HEADER = /^\s*\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/gm;
const patchedFiles = (patch) => {
  const files = [...patch.matchAll(PATCH_HEADER)].map((m) => m[1].trim());
  if (!patch.includes('*** Begin Patch') || files.length === 0) {
    throw new Error('the patch names no file');
  }
  return files;
};

const codexCall = ({ tool_name: name, tool_input: input }) => {
  if (name !== 'Bash' && name !== 'apply_patch') throw new Error(`unknown Codex tool ${name}`);
  if (typeof input?.command !== 'string') throw new Error(`${name} came without a command`);
  if (name === 'Bash') return { command: input.command, patched: [] };
  return { command: '', patched: patchedFiles(input.command) };
};

const guardCall = () => {
  const input = readInput();
  let command = '';
  const paths = [];
  let written = [];
  let patched = [];
  const cwd = typeof input.cwd === 'string' ? input.cwd : process.cwd();
  if (tool === 'cursor') {
    if (typeof input.command === 'string') command = input.command;
    if (typeof input.file_path === 'string') paths.push(input.file_path);
  } else if (tool === 'codex') {
    ({ command, patched } = codexCall(input));
    paths.push(...patched);
    written = patched;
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
  respond(...decide({ command, paths, written, patched, cwd }));
};

if (argv[0] === '--read') {
  process.stdout.write(JSON.stringify(readCommands(readFileSync(0, 'utf8'))));
} else {
  try {
    guardCall();
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    const why = `the guard could not check this call (${cause})`;
    process.stderr.write(`agent-guard: ${why}\n`);
    respond(ON_GUARD_ERROR, why);
  }
}
