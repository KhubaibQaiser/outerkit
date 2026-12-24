import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const SKILL = /(?:^|\/)SKILL\.md$/;
const BASELINE_RULES = /^(?:home\/CLAUDE\.md|plugins\/khubaib\/rules\/[^/]+\.md)$/;

const [base] = process.argv.slice(2);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (!base || !summary) throw new Error('usage: GITHUB_STEP_SUMMARY=<file> node byte-delta.mjs <base ref>');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: Infinity });
const bytes = (text) => Buffer.byteLength(text);

function description(text, file) {
  const unix = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const front = /^---[ \t]*\n([\s\S]*?)\n---/.exec(unix);
  if (!front) throw new Error(`${file}: no front matter to read the description from`);
  const lines = front[1].split('\n');
  const at = lines.findIndex((line) => line.startsWith('description:'));
  if (at === -1) return '';
  const next = lines.slice(at + 1).find((line) => line.trim() !== '');
  if (/^\s/.test(next ?? '')) throw new Error(`${file}: the description must be on one line to be counted`);
  return lines[at];
}

const fields = git('diff', '--name-status', '--no-renames', '-z', base, 'HEAD').split('\0').filter(Boolean);
const rows = [];
for (let i = 0; i < fields.length; i += 2) {
  const [status, file] = [fields[i], fields[i + 1]];
  const skill = SKILL.test(file);
  if (!skill && !BASELINE_RULES.test(file)) continue;
  const read = (ref) => git('show', `${ref}:${file}`);
  const measured = (text) => (skill ? description(text, file) : text);
  const before = status === 'A' ? '' : measured(read(base));
  const after = status === 'D' ? '' : measured(read('HEAD'));
  if (before === after) continue;
  const change = bytes(after) - bytes(before);
  rows.push(`| \`${file}\`${skill ? ' description' : ''} | ${bytes(before)} | ${bytes(after)} | ${change > 0 ? '+' : ''}${change} |`);
}

const report = rows.length
  ? ['| Always-loaded text | Bytes before | Bytes after | Change |', '|---|---|---|---|', ...rows].join('\n')
  : 'No skill description or baseline rules file changed.';
appendFileSync(summary, `## Always-loaded text\n\n${report}\n`);
