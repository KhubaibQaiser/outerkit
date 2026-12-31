import { spawn } from 'node:child_process';
import { writeSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

import { reply, toolFromArgs } from './host.mjs';
import { record } from './log.mjs';

const GRACE_MS = 500;

const [limit, gate, ...args] = process.argv.slice(2);

function refuse(why, detail = '') {
  const { tool } = toolFromArgs(args);
  const [blocked, instead] = args.includes('--commit-hook') ? ['the commit', 'commit from'] : ['the call', 'do it themselves in'];
  const decision = { kind: 'fault', how: 'block', text: `${gate ? basename(gate) : 'The gate'} ${why}, so ${blocked} is blocked. Fix the cause, or stop and ask the user to ${instead} their own terminal.${detail && `\n${detail}`}` };
  if (gate) record({ metaUrl: pathToFileURL(gate), argv: args, event: 'PreToolUse', decision });
  const out = reply(tool, 'PreToolUse', decision);
  writeSync(2, out.stderr);
  return out.exitCode;
}

function stop(child, signal) {
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

function watch(seconds) {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => end(`was stopped by ${signal}`));
  const child = spawn(process.execPath, [gate, ...args], { detached: true });
  const out = [];
  const err = [];
  let stopped = false;
  const end = (why) => {
    if (stopped) return;
    stopped = true;
    stop(child, 'SIGTERM');
    setTimeout(() => {
      stop(child, 'SIGKILL');
      process.exit(refuse(why));
    }, GRACE_MS);
  };
  const timer = setTimeout(() => end(`did not finish in ${seconds} s`), seconds * 1000);
  child.stdout.on('data', (chunk) => out.push(chunk));
  child.stderr.on('data', (chunk) => err.push(chunk));
  child.stdin.on('error', (error) => {
    if (error.code !== 'EPIPE') end(`could not be given the tool call (${error.message})`);
  });
  process.stdin.pipe(child.stdin);
  child.on('error', (error) => end(`could not start (${error.message})`));
  child.on('close', (status, signal) => {
    if (stopped) return;
    clearTimeout(timer);
    process.stdin.destroy();
    if (status !== 0 && status !== 2) {
      process.exitCode = refuse(`ended with ${signal ? `signal ${signal}` : `exit code ${status}`}`, Buffer.concat(err).toString().trim().slice(-2000));
      return;
    }
    process.stderr.write(Buffer.concat(err));
    process.stdout.write(Buffer.concat(out));
    process.exitCode = status;
  });
}

const seconds = Number(limit);
if (seconds > 0 && gate) watch(seconds);
else process.exitCode = refuse(`needs a limit in seconds and a script, got ${JSON.stringify(limit ?? '')}`);
