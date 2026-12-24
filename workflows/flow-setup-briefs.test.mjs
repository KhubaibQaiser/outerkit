import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setupBuilderBrief, setupPlanBrief, setupPrBrief, setupReviewBrief } from './outerkit-flow/setup-briefs.ts';

const work = '2026-12-24-setup-app';
const rules = (text) => text.split('## Rules')[1].split('## Return')[0];
const commands = ['npx --yes create-next-app@16.5.3 . --yes'];

test('the setup planner names every choice for the person and the commands it may list', () => {
  const text = setupPlanBrief({ work, request: 'a weather page', files: ['README.md'], answers: [] });
  for (const part of [/framework, language, test tool and how the app runs/, /`decision` true/, /pros and cons/, /official starter/, /exact version/, /never `@latest`/, /into the current folder/, /edit, create, delete/]) assert.match(text, part);
  assert.match(text, /a weather page/);
  assert.match(setupPlanBrief({ work, files: [], answers: [], findings: 'use pnpm' }), /use pnpm/);
});

test('the setup builder starts on the commit of the workflow, installs first and leaves the checks to the workflow', () => {
  const base = { work, commands, scripts: ['lint', 'test', 'build'], defaultBranch: 'main', packageManager: 'npm', answers: [] };
  assert.match(setupBuilderBrief({ ...base, packageManager: 'pnpm' }), /keep that field/);
  assert.doesNotMatch(setupBuilderBrief(base), /keep that field/);
  assert.match(setupBuilderBrief(base), /Nothing under `\.github\/`/);
  const text = rules(setupBuilderBrief(base));
  assert.match(setupBuilderBrief(base), /committed it, as the first commit/);
  const order = [/lock file/, /\.gitignore` covers `node_modules`/, /before your first commit/].map((part) => text.search(part));
  assert.ok(order.every((at) => at >= 0) && order[0] < order[1] && order[1] < order[2], String(order));
  assert.match(text, /named in `summary`/);
  assert.match(text, /run none of them again/);
  assert.match(text, /`--force` or `--legacy-peer-deps`/);
  assert.match(setupBuilderBrief(base), /lint, test, build/);
  const clashed = setupBuilderBrief({ ...base, clashes: { folder: '/tmp/x y/app', files: ['.gitignore'] } });
  assert.match(clashed, /\/tmp\/x y\/app/);
  assert.match(rules(clashed), /overwrote nothing/);
  const fixing = setupBuilderBrief({ ...base, findings: 'broken' });
  assert.doesNotMatch(rules(fixing), /before your first commit/);
  assert.match(fixing, /broken/);
});

test('the setup reviewer reads the first commit for anything not approved and every later one in full', () => {
  const text = setupReviewBrief({ work, commands, scripts: ['test'], defaultBranch: 'main', branch: 'setup/outerkit', answers: [] });
  assert.match(text, /origin\/main\.\.\.origin\/setup\/outerkit/);
  assert.match(text, /first commit[\s\S]*not approved/);
  assert.match(text, /later commit[\s\S]*in full/);
  assert.match(text, /edit, create, delete and commit nothing/);
});

test('the setup pull request text holds the commands, the result and the mark, and merges nothing', () => {
  const text = setupPrBrief({ work, branch: 'setup/outerkit', title: 'Set up outerkit', commands, result: 'all fine', crossReviewed: false, answers: [] });
  for (const part of [/gh pr create --head setup\/outerkit/, /create-next-app@16\.5\.3/, /all fine/, /not cross-reviewed/, /Never merge, approve or close/]) assert.match(text, part);
});
