// The host edge: the one place that knows each tool's hook field names, its output shapes and its
// environment variables. Hook scripts call read() for their input and reply() for their output, so
// they never name a tool's own fields. No dependencies.
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Outerkit's own signal that a run is unattended (ruling O3). Only outerkit's launchers set it. */
const UNATTENDED_SIGNAL = 'OUTERKIT_UNATTENDED';
// T3 Code sets these for every provider it starts (seen live for Claude Code and Grok Build, 2026-12-18).
const T3_CODE_VARS = ['T3CODE_CLI_PATH', 'T3CODE_DESKTOP_HOST_SCOPE'];
const HOOKS_DOC = 'https://code.claude.com/docs/en/hooks';
const CODEX_DOC = 'https://learn.chatgpt.com/docs/hooks';

/** Each tool's hook input field for each neutral name. */
export const fields = {
  claude: {
    event: 'hook_event_name',
    sessionId: 'session_id',
    cwd: 'cwd',
    promptId: 'prompt_id',
    agentId: 'agent_id',
    model: 'model',
    toolName: 'tool_name',
    toolInput: 'tool_input',
    toolResponse: 'tool_response',
    prompt: 'prompt',
    lastMessage: 'last_assistant_message',
    stopActive: 'stop_hook_active',
    transcriptPath: 'transcript_path',
  },
};
fields.codex = { ...fields.claude, promptId: 'turn_id' };

/** What each tool's hooks can do. Every value names where it was learned. */
export const caps = {
  claude: {
    ask: true,
    rejectEdit: true,
    promptContext: true,
    sendBack: true,
    sendBackCap: 8,
    source: {
      ask: `${HOOKS_DOC} (PreToolUse permissionDecision "ask")`,
      rejectEdit: `${HOOKS_DOC} (PreToolUse permissionDecision "deny" on Edit and Write)`,
      promptContext: `${HOOKS_DOC} (UserPromptSubmit and SubagentStart additionalContext)`,
      sendBack: `${HOOKS_DOC} (Stop hook output); live in the reply checks since 2026-12-06`,
      sendBackCap: `${HOOKS_DOC} (a turn ends after 8 stop-hook continuations in a row); read in the docs, not run`,
    },
  },
  codex: {
    ask: false,
    rejectEdit: true,
    promptContext: true,
    sendBack: true,
    source: {
      ask: `${CODEX_DOC} (PreToolUse permissionDecision "ask" is not supported and the tool call continues)`,
      rejectEdit: `${CODEX_DOC} (PreToolUse deny with the apply_patch, Edit or Write matcher); read in the docs, not run`,
      promptContext: `${CODEX_DOC} (UserPromptSubmit and SubagentStart additionalContext); read in the docs, not run`,
      sendBack: `${CODEX_DOC} (Stop decision "block" continues the turn); read in the docs, not run`,
    },
  },
};

const KNOWN = Object.keys(fields);

function entry(tool) {
  if (!Object.hasOwn(fields, tool)) throw new Error(`unknown tool ${JSON.stringify(tool)}: known tools are ${KNOWN.join(', ')}`);
  return fields[tool];
}

// A snake_case field written in camelCase: what a tool with camelCase input (Grok Build) sends.
const camel = (name) => name.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

/**
 * The hook input as neutral fields, plus `raw`, the parsed input. A field the input lacks is
 * undefined, never a default. JSON that is not an object has no fields: it comes back as `raw`
 * alone, so each script reports it in its own words.
 */
export function read(tool, stdinText) {
  const map = entry(tool);
  // Input that is not JSON throws JSON.parse's own SyntaxError, so each script words it as before.
  const raw = JSON.parse(stdinText);
  const out = { tool, raw };
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const snake of Object.values(map)) {
    const other = camel(snake);
    if (other !== snake && Object.hasOwn(raw, other)) {
      throw new Error(`the hook input has the field ${other}, which is not a ${tool} field (${tool} sends ${snake}): is --tool right for the tool that ran this hook?`);
    }
  }
  for (const [name, field] of Object.entries(map)) out[name] = raw[field];
  return out;
}

const KINDS_BY_EVENT = {
  claude: {
    UserPromptSubmit: ['context'],
    SubagentStart: ['context'],
    PreToolUse: ['deny', 'ask', 'stand'],
    PostToolUse: ['feedback'],
    Stop: ['sendback', 'stand'],
    PermissionRequest: ['deny'],
  },
  codex: {
    PreToolUse: ['deny', 'ask', 'stand'],
  },
};

const line = (text) => `${text}\n`;
const needText = (d) => {
  if (typeof d.text !== 'string' || d.text === '') throw new Error(`a ${d.kind} decision needs its text`);
  return d.text;
};

/**
 * What the hook writes for a decision: { stdout, stderr, exitCode }, plus `weakened` when the tool
 * can't do the kind and a weaker one was written.
 *
 * decision: { kind, text?, notice?, rule?, how?, newline? }
 *   allow     nothing; a notice goes to stderr
 *   context   text is added to the model's context; a notice goes to stderr, `shown` to the user
 *   deny      the tool call is refused, text is the reason; newline ends stdout with a line break,
 *             as the commit gates print it (console.log), while the ask guard does not
 *   ask       the tool's own permission prompt, text is the reason
 *   feedback  text goes back to the model after an edit
 *   sendback  the reply is sent back: text for the model, notice for the user
 *   stand     the reply stands, with a notice for the user
 *   fault     the script itself failed, text says why; how says how it fails:
 *             warn (one line, exit 1, the action goes ahead; a notice line comes first),
 *             block (a commit gate fails closed, exit 2), notice (a reply hook warns and the reply stands)
 * `rule` is for the log and writes nothing.
 */
export function reply(tool, event, decision) {
  entry(tool);
  const d = decision;
  if (d === null || typeof d !== 'object') throw new Error('a decision is an object');
  const notice = d.notice === undefined ? '' : line(d.notice);
  if (d.kind !== 'allow' && d.kind !== 'fault' && !(KINDS_BY_EVENT[tool][event] ?? []).includes(d.kind)) {
    throw new Error(`a ${d.kind} decision does not fit the ${event} event`);
  }
  const json = (value) => JSON.stringify(value);
  if (d.kind === 'ask' && !caps[tool].ask) return { ...reply(tool, event, { ...d, kind: 'deny' }), weakened: 'ask' };
  switch (d.kind) {
    case 'allow':
      return { stdout: '', stderr: notice, exitCode: 0 };
    case 'context':
      return { stdout: json({ hookSpecificOutput: { hookEventName: event, additionalContext: needText(d) }, systemMessage: d.shown }), stderr: notice, exitCode: 0 };
    case 'deny':
    case 'ask': {
      if (tool === 'codex') return { stdout: '', stderr: line(needText(d)), exitCode: 2 };
      const verdict = event === 'PermissionRequest'
        ? { decision: { behavior: 'deny', message: needText(d) } }
        : { permissionDecision: d.kind, permissionDecisionReason: needText(d) };
      const out = json({ hookSpecificOutput: { hookEventName: event, ...verdict } });
      return { stdout: d.newline ? line(out) : out, stderr: '', exitCode: 0 };
    }
    case 'feedback':
      return { stdout: '', stderr: line(needText(d)), exitCode: 2 };
    case 'sendback':
      if (typeof d.notice !== 'string' || d.notice === '') throw new Error('a sendback decision needs its notice');
      return { stdout: json({ hookSpecificOutput: { hookEventName: event, additionalContext: needText(d) }, systemMessage: d.notice }), stderr: '', exitCode: 0 };
    case 'stand':
      if (typeof d.notice !== 'string' || d.notice === '') throw new Error('a stand decision needs its notice');
      return { stdout: json({ systemMessage: d.notice }), stderr: '', exitCode: 0 };
    case 'fault':
      if (d.how === 'warn') return { stdout: '', stderr: notice + line(needText(d)), exitCode: 1 };
      if (d.how === 'block') return { stdout: '', stderr: line(needText(d)), exitCode: 2 };
      if (d.how === 'notice') return { stdout: json({ systemMessage: needText(d) }), stderr: '', exitCode: 0 };
      throw new Error(`a fault decision needs how: warn, block or notice, got ${JSON.stringify(d.how)}`);
    default:
      throw new Error(`unknown decision kind ${JSON.stringify(d.kind)}`);
  }
}

/** Writes a reply and sets the exit code. */
export function emit({ stdout, stderr, exitCode }) {
  // stderr first: the router wrote its warning before its note, which a merged capture shows.
  if (stderr) process.stderr.write(stderr);
  if (stdout) process.stdout.write(stdout);
  process.exitCode = exitCode;
}

/**
 * Whether a person is watching (ruling O3). Never `attended` today: callers treat `unknown` as attended.
 * 1. OUTERKIT_UNATTENDED=1, in every tool. 2. For claude only, an entrypoint starting with `sdk`.
 */
export function attended(tool, env = process.env, _event = undefined) {
  entry(tool);
  if (env[UNATTENDED_SIGNAL] === '1') return { state: 'unattended', source: 'outerkit_signal' };
  if (tool === 'claude' && (env.CLAUDE_CODE_ENTRYPOINT ?? '').startsWith('sdk')) return { state: 'unattended', source: 'sdk_prefix_fallback' };
  return { state: 'unknown', source: 'unknown' };
}

export function t3Folders(env = process.env) {
  const raw = env.T3CODE_HOME?.trim() || '~/.t3';
  const home = resolve(raw === '~' || raw.startsWith('~/') ? join(homedir(), raw.slice(1)) : raw);
  return { home, workflowsOverride: env.T3CODE_WORKFLOWS ? 'T3CODE_WORKFLOWS' : undefined };
}

/** The folder the session started in, or undefined when the tool gave none. */
export function sessionFolder(tool, env = process.env) {
  entry(tool);
  return (tool === 'claude' && env.CLAUDE_PROJECT_DIR) || undefined;
}

/**
 * The tool named by `--tool <name>`, and the arguments left. With no `--tool` the tool is claude:
 * the plugin's hooks.json is Claude Code's own file (his ruling of 2026-12-17).
 */
export function toolFromArgs(argv) {
  const i = argv.indexOf('--tool');
  if (i === -1) return { tool: 'claude', rest: [...argv] };
  const tool = argv[i + 1];
  if (tool === undefined || tool.startsWith('--')) throw new Error('--tool needs a tool name');
  entry(tool);
  return { tool, rest: [...argv.slice(0, i), ...argv.slice(i + 2)] };
}

/**
 * The tool's version when a hook can learn it, else undefined. For claude it comes from AI_AGENT
 * (`claude-code_2-1-345_agent`), which Claude Code sets but does not document: seen live on
 * 2.1.345 (task 1.2, step 6). It is logged only, never used to decide anything.
 */
export function toolVersion(tool, env = process.env) {
  entry(tool);
  const m = tool === 'claude' ? /^claude-code_(\d+)-(\d+)-(\d+)(?:_|$)/.exec(env.AI_AGENT ?? '') : null;
  return m ? `${m[1]}.${m[2]}.${m[3]}` : undefined;
}

/**
 * The tool a command line names, and the arguments without the `--tool` pair. Never throws, so a
 * fault path can still say which tool and mode a bad command line meant.
 */
export function withoutTool(argv) {
  const i = argv.indexOf('--tool');
  if (i === -1) return { named: 'claude', args: [...argv] };
  return { named: argv[i + 1], args: [...argv.slice(0, i), ...argv.slice(i + 2)] };
}

/**
 * Which program started the tool: `t3-code` when T3 Code's variables are present, for every tool;
 * otherwise, for claude, its entrypoint when that is lower-case letters, digits and hyphens.
 * It reads the T3 Code variables' presence, never their values.
 */
export function launcher(tool, env = process.env) {
  entry(tool);
  if (T3_CODE_VARS.some((name) => env[name] !== undefined)) return 't3-code';
  if (tool === 'claude' && /^[a-z0-9-]+$/.test(env.CLAUDE_CODE_ENTRYPOINT ?? '')) return env.CLAUDE_CODE_ENTRYPOINT;
  return undefined;
}
