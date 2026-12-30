import { isUtf8 } from 'node:buffer';
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const LEAKS = 2;
const OPTIONS = ['--redact', '--no-banner', '--verbose', '--ignore-gitleaks-allow', `--exit-code=${LEAKS}`];

const [program, root = '.'] = process.argv.slice(2);
if (!program) throw new Error('usage: node scan-secrets.mjs <gitleaks program> [repository]');
const gitleaks = resolve(program);

const { GITLEAKS_CONFIG, ...inherited } = process.env;
const env = { ...inherited, GITLEAKS_CONFIG_TOML: '[extend]\nuseDefault = true\n' };

function leaks(args, run) {
  const { status, error } = spawnSync(gitleaks, [...args, ...OPTIONS], { env, ...run });
  if (status !== 0 && status !== LEAKS) throw new Error(`gitleaks did not finish (status ${status})`, { cause: error });
  return status === LEAKS;
}

const content = (file) => (lstatSync(file).isSymbolicLink() ? readlinkSync(file, 'buffer') : readFileSync(file));

const work = mkdtempSync(join(tmpdir(), 'secrets-'));
try {
  execFileSync('git', ['-C', root, 'checkout-index', '--all', `--prefix=${join(work, 'tree')}/`]);
  let failed = leaks(['dir', '.'], { cwd: work, stdio: 'inherit' });
  const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: Infinity });
  for (const name of tracked.split('\0').filter(Boolean)) {
    const input = content(join(work, 'tree', name));
    if (!isUtf8(input) || input.includes(0)) {
      console.log(`${name}: not plain text, so it cannot be checked`);
      failed = true;
      continue;
    }
    if (!leaks(['stdin'], { cwd: work, input, stdio: ['pipe', 'inherit', 'inherit'] })) continue;
    console.log(`secret found in ${name}`);
    failed = true;
  }
  if (failed) process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true });
}
