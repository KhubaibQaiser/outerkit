import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const files = [
  new URL('./outerkit-flow.ts', import.meta.url),
  new URL('./outerkit-setup.ts', import.meta.url),
  new URL('./outerkit-allow.ts', import.meta.url),
  ...readdirSync(new URL('./outerkit-flow/', import.meta.url)).filter((f) => f.endsWith('.ts') && f !== 'briefs.ts').map((f) => new URL(`./outerkit-flow/${f}`, import.meta.url)),
];
const calls = [
  /pullRequests\s*\.\s*(act|comment)\b/,
  /pullRequests\s*\[/,
  /\bact\s*\}\s*=\s*pullRequests/,
  /['"`]gh['"`](?!, \['(pr', '(?:view|checks|list)'|pr', 'comment'|run', '(?:rerun|view)'|repo', 'view'|auth', 'status'))/,
  /['"`\s]gh['"`,\s]+(pr|api)['"`,\s]+(merge|close|review|-X|graphql)/,
  /['"`]push['"`][^\n]*(--force|-f\b|\+HEAD)/,
  /['"`]push['"`][^\n]*(defaultBranch|\bmain\b)/,
];

test('nothing in the workflow merges, approves or closes a pull request', () => {
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const call of calls) assert.doesNotMatch(source, call, `${file.pathname}: ${call}`);
  }
});

test('the only other calls of the GitHub command read, comment or run a check again', () => {
  const allowed = calls[3];
  for (const read of ["run('gh', ['pr', 'view', url])", "run('gh', ['pr', 'checks', url])", "run('gh', ['pr', 'list'])", "run('gh', ['repo', 'view', name])", "succeeds('gh', ['auth', 'status'])"]) {
    assert.doesNotMatch(read, allowed, read);
  }
  for (const [area, verb] of [['repo', 'edit'], ['repo', 'delete'], ['pr', 'merge'], ['pr', 'close'], ['pr', 'review'], ['pr', 'create'], ['auth', 'token'], ['auth', 'refresh'], ['api', 'graphql'], ['secret', 'set']]) {
    assert.match(`run('gh', ['${area}', '${verb}'])`, allowed, `${area} ${verb}`);
  }
});
