import './test-temp.mjs';

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { TOPICS } from './interview.mjs';
import { scanFacts } from './scan-facts.mjs';

export function repo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'scan-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

const json = (value) => JSON.stringify(value, null, 2);
const planted = ['tok', 'en_', 'Zx9'.repeat(10)].join('');
const at = (facts, topic) => facts.filter((fact) => fact.topic === topic).map(({ source }) => `${source.file}:${source.line}`);

test('an empty project has no facts, nothing skipped and no error', () => {
  assert.deepEqual(scanFacts(repo()), { facts: [], skipped: [], unreadable: [] });
});

test('a folder that does not exist is an error, not an empty answer', () => {
  assert.throws(() => scanFacts(join(repo(), 'gone')), /ENOENT/);
});

test('a workspace gives the shape of the repository, and each package is scanned', () => {
  const root = repo({
    'package.json': json({ name: 'x', workspaces: ['apps/*'], packageManager: 'pnpm@9.1.0' }),
    'apps/web/package.json': json({ dependencies: { next: '15.0.0', 'next-auth': '5.0.0' } }),
    'apps/web/next.config.mjs': 'export default {}\n',
    'apps/api/package.json': json({ scripts: { test: 'node --test' }, dependencies: { express: '5.0.0', pg: '8.0.0' }, devDependencies: { vitest: '3.0.0' } }),
  });
  const { facts } = scanFacts(root);
  assert.deepEqual(at(facts, 'repo-shape'), ['package.json:3']);
  assert.deepEqual(at(facts, 'frontend'), ['apps/web/next.config.mjs:1', 'apps/web/package.json:3']);
  assert.deepEqual(at(facts, 'auth-security'), ['apps/web/package.json:4']);
  assert.deepEqual(at(facts, 'backend'), ['apps/api/package.json:6']);
  assert.deepEqual(at(facts, 'data'), ['apps/api/package.json:7']);
  assert.deepEqual(at(facts, 'testing'), ['apps/api/package.json:3', 'apps/api/package.json:10']);
  assert.ok(at(facts, 'conventions').includes('package.json:6'));
});

test('workflows, hosting files, headings, titles and other manifests are facts with their line', () => {
  const root = repo({
    '.github/workflows/ci.yml': 'name: ci\non:\n  push:\n',
    'vercel.json': '{}\n',
    'README.md': '# Shop for bakers\n\ntext\n\n## Roadmap\n\n```\n# not a heading\n```\n',
    'docs/adr/0001-db.md': '# Use Postgres\n',
    'api/requirements.txt': '# x\nfastapi==1.0\nunknown-thing==1\n',
    'go.mod': 'module x\nrequire github.com/gin-gonic/gin v1.0.0\n',
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });
  const { facts } = scanFacts(root);
  assert.deepEqual(at(facts, 'ci-cd'), ['.github/workflows/ci.yml:2']);
  assert.deepEqual(at(facts, 'hosting'), ['vercel.json:1']);
  assert.deepEqual(at(facts, 'intent-problem'), ['README.md:1']);
  assert.deepEqual(at(facts, 'direction'), ['README.md:5']);
  assert.deepEqual(at(facts, 'backend'), ['api/requirements.txt:2', 'go.mod:2']);
  assert.deepEqual(at(facts, 'conventions'), ['docs/adr/0001-db.md:1', 'pnpm-lock.yaml:1']);
  assert.ok(facts.some(({ statement }) => statement.includes('Shop for bakers')));
  assert.ok(!facts.some(({ statement }) => statement.includes('unknown-thing') || statement.includes('not a heading')));
});

test('secrets files, big files, binary files and dependency folders are skipped and named', () => {
  const root = repo({
    '.env': `API=${planted}\n`,
    'config/.env.production': `API=${planted}\n`,
    'server.pem': planted,
    'secrets.json': planted,
    'big.md': 'x'.repeat(2 * 1024 * 1024),
    'docs/logo.md': Buffer.from([1, 0, 2]),
    'node_modules/a/package.json': json({ dependencies: { next: '1' } }),
    'dist/package.json': json({ dependencies: { next: '1' } }),
    'other/.git/HEAD': 'x',
    'other/package.json': json({ dependencies: { next: '1' } }),
  });
  const result = scanFacts(root);
  assert.deepEqual(result.facts, []);
  assert.deepEqual(result.skipped.map(({ path }) => path), ['.env', 'big.md', 'config/.env.production', 'dist', 'docs/logo.md', 'node_modules', 'other', 'secrets.json', 'server.pem']);
  assert.ok(!JSON.stringify(result).includes(planted));
});

test('a secret-looking value in a heading or a manifest is never in the output', () => {
  const root = repo({
    'README.md': `# Key ${planted} here\n`,
    'package.json': json({ packageManager: `pnpm@9 ${planted}`, dependencies: { next: `https://u:${planted}@host/x` } }),
  });
  const result = scanFacts(root);
  assert.ok(!JSON.stringify(result).includes(planted));
  assert.equal(at(result.facts, 'intent-problem').length, 1);
});

test('phone numbers and words with an @ are taken out of titles, and dates and years stay', () => {
  const root = repo({
    'README.md': '# Ask planted@contact today\n## Call +1 (555) 010-0100 now\n## Plan 2025 - 2027, since 2026-12-31\n',
    'docs/a.md': '# Desk 555.010.0199\n',
  });
  assert.deepEqual(
    scanFacts(root).facts.map(({ statement }) => statement),
    [
      'README.md has the heading "Ask [removed] today"',
      'README.md has the heading "Call [removed] now"',
      'README.md has the heading "Plan 2025 - 2027, since 2026-12-31"',
      'docs/a.md is titled "Desk [removed]"',
    ],
  );
});

test('only dependency sections and require lines of a manifest give dependencies', () => {
  const root = repo({
    'pyproject.toml': [
      '[project]',
      'keywords = [',
      '  "django",',
      ']',
      'dependencies = [',
      '  "fastapi[standard]>=1",',
      ']',
      '[project.optional-dependencies]',
      'test = ["pytest>=8"]',
      '[tool.poetry.group.dev.dependencies]',
      'sqlalchemy = "^2"',
      '[tool.other]',
      'flask = "1"',
      '',
    ].join('\n'),
    'go.mod': [
      'module x',
      'require (',
      '\tgorm.io/gorm v1.0.0',
      ')',
      'exclude github.com/gin-gonic/gin v1.0.0',
      'exclude (',
      '\tgithub.com/labstack/echo/v4 v4.0.0',
      ')',
      '',
    ].join('\n'),
    'Cargo.toml': ['[features]', 'diesel = []', '[dependencies]', 'axum = "0.8"', '[dependencies.sqlx]', 'version = "0.8"', "[target.'cfg(unix)'.dev-dependencies]", 'actix-web = "4"', ''].join('\n'),
  });
  assert.deepEqual(
    scanFacts(root).facts.map(({ statement, source }) => `${statement} at ${source.line}`),
    [
      'Cargo.toml depends on axum at 4',
      'Cargo.toml depends on sqlx at 5',
      'Cargo.toml depends on actix-web at 8',
      'go.mod depends on gorm.io/gorm at 3',
      'pyproject.toml depends on fastapi at 6',
      'pyproject.toml depends on pytest at 9',
      'pyproject.toml depends on sqlalchemy at 11',
    ],
  );
});

test('a very long line in a heading or a manifest is read quickly', () => {
  const root = repo({
    'README.md': `# a${' '.repeat(80_000)}b\n`,
    'go.mod': `require ${'a'.repeat(80_000)}\n`,
  });
  const started = performance.now();
  scanFacts(root);
  assert.ok(performance.now() - started < 2000);
});

test('Windows line ends lose no heading and no section header', () => {
  const root = repo({
    'README.md': '# Shop\r\n## Roadmap\r\n',
    'docs/adr/0001-db.md': '# Use Postgres\r\n',
    'Cargo.toml': '[dependencies] # x\r\naxum = "0.8"\r\n',
  });
  assert.deepEqual(
    scanFacts(root).facts.map(({ statement }) => statement),
    ['Cargo.toml depends on axum', 'README.md has the heading "Shop"', 'README.md has the heading "Roadmap"', 'docs/adr/0001-db.md is titled "Use Postgres"'],
  );
});

test('a very long section header is read quickly', () => {
  const root = repo({ 'Cargo.toml': `[${']#'.repeat(200_000)}\rx\n` });
  const started = performance.now();
  scanFacts(root);
  assert.ok(performance.now() - started < 2000);
});

test('package names, versions, dates and build numbers stay in titles', () => {
  const kept = [
    'Move to @acme/ui and pkg@1.2.0',
    'Using `@acme/ui`',
    'Setup (@acme/cli)',
    '[@scope/ui] 2.0.0',
    'On 20261231, 2026-12-31 and 31.12.2026',
    'v20261231 build 1234567 release-7654321 rc 1234567',
    'Version 10.0.19045.3803',
  ];
  const root = repo({ 'README.md': kept.map((title) => `## ${title}\n`).join('') });
  assert.deepEqual(
    scanFacts(root).facts.map(({ statement }) => statement),
    kept.map((title) => `README.md has the heading "${title}"`),
  );
});

test('a number that is no date goes, and one that starts with + or ( goes with 7 digits', () => {
  const root = repo({ 'README.md': '## Order 20261399\n## Desk +1 555 010 0100\n## Changes (2024)\n## Desk +1 555\n## Years (2024 - 2025)\n' });
  assert.deepEqual(
    scanFacts(root).facts.map(({ statement }) => statement),
    ['Order [removed]', 'Desk [removed]', 'Changes (2024)', 'Desk +1 555', 'Years (2024 - 2025)'].map((title) => `README.md has the heading "${title}"`),
  );
});

test('a full date in brackets stays', () => {
  const kept = ['1.2.0 (2026-12-31)', '[1.3.0] (2026-12-31)', 'Released (31.12.2026)'];
  const root = repo({ 'README.md': kept.map((title) => `## ${title}\n`).join('') });
  assert.deepEqual(
    scanFacts(root).facts.map(({ statement }) => statement),
    kept.map((title) => `README.md has the heading "${title}"`),
  );
});

test('optional dependencies of a package are facts', () => {
  const root = repo({ 'package.json': json({ optionalDependencies: { pg: '8' } }) });
  assert.deepEqual(at(scanFacts(root).facts, 'data'), ['package.json:3']);
});

test('source files and dated documents keep their names', () => {
  const root = repo({
    'src/secret-scan.test.mjs': 'x\n',
    'docs/plans/2026-12-19-milestones-6-7-8-9-plan.md': '# The plan\n',
  });
  const { facts, skipped } = scanFacts(root);
  assert.deepEqual(skipped, []);
  assert.equal(facts[0].statement, 'docs/plans/2026-12-19-milestones-6-7-8-9-plan.md is titled "The plan"');
});

test('links are never followed, loops included', () => {
  const outside = repo({ 'package.json': json({ workspaces: [] }) });
  const root = repo();
  symlinkSync(outside, join(root, 'out'));
  symlinkSync(join(outside, 'package.json'), join(root, 'package.json'));
  symlinkSync('.', join(root, 'self'));
  symlinkSync('loop', join(root, 'loop'));
  const { facts, skipped } = scanFacts(root);
  assert.deepEqual(facts, []);
  assert.deepEqual(skipped.map(({ path, reason }) => `${path} ${reason}`), ['loop a link', 'out a link', 'package.json a link', 'self a link']);
});

test('what cannot be read is named, never taken as nothing found', (context) => {
  if (process.getuid() === 0) return context.skip('root reads everything');
  const root = repo({ 'locked/package.json': '{}', 'package.json': '{}', 'bad/package.json': `{ "a": ${planted}` });
  chmodSync(join(root, 'locked'), 0o000);
  chmodSync(join(root, 'package.json'), 0o000);
  const result = scanFacts(root);
  assert.deepEqual(result.unreadable.map(({ path }) => path), ['bad/package.json', 'locked', 'package.json']);
  assert.ok(!JSON.stringify(result).includes(planted));
});

test('a big folder is scanned whole, and two runs give the same answer', () => {
  const files = { 'package.json': json({ workspaces: ['p/*'] }) };
  for (let i = 0; i < 2000; i += 1) files[`p/${i}/package.json`] = json({ dependencies: { react: '19' } });
  const root = repo(files);
  const first = scanFacts(root);
  assert.equal(first.facts.length, 2001);
  assert.deepEqual(scanFacts(root), first);
});

test('every fact has a known topic and a line inside its file', () => {
  const root = repo({ 'package.json': '{"dependencies":{"react":"19"},"workspaces":[]}', 'tsconfig.json': '', 'Dockerfile': 'FROM node\n' });
  const { facts } = scanFacts(root);
  assert.equal(facts.length, 3);
  for (const { topic, source } of facts) {
    assert.ok(TOPICS.some(({ key }) => key === topic));
    assert.ok(source.line >= 1 && source.line <= readFileSync(join(root, source.file), 'utf8').split('\n').length);
  }
});
