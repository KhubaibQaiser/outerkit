import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checksFile, commandProblem, firstCommitBody, namedFiles, planProblem, shownName, projectFiles, scriptsOf } from './outerkit-flow/setup-plan.ts';

const good = [
  'npx --yes create-next-app@16.5.3 . --ts --tailwind --app --use-npm --import-alias=@/* --disable-git --yes',
  'npx --yes create-vite@7.1.0 . --template react-ts',
  'npx --yes @tanstack/create-start@1.2.3 . --yes',
  'npx --yes create-next-app@16.5.3 . --import-alias @/* --yes',
  'npm install --save-dev vitest@3.2.4 @testing-library/react@16.3.0',
  'npm i zod@4.1.0',
];

test('an official starter into the current folder and a registry install with exact versions pass', () => {
  for (const line of good) assert.equal(commandProblem(line, 'npm'), null, line);
  assert.equal(commandProblem('pnpm add -D vitest@3.2.4', 'pnpm'), null);
});

test('anything else is named as a problem', () => {
  for (const line of [
    'npx --yes create-next-app@latest .',
    'npx --yes create-next-app .',
    'npx create-next-app@16.5.3 .',
    'npx --yes create-next-app@16.5.3 my-app',
    'npx --yes cowsay@1.0.0 .',
    'npx --yes create-next-app@16.5.3 . --example https://github.com/a/b',
    'npx --yes create-next-app@16.5.3 . --example=with-docker',
    'npm install vitest',
    'npm install vitest@^3.2.4',
    'npm install',
    'npm install --force vitest@3.2.4',
    'npm install --legacy-peer-deps vitest@3.2.4',
    'npm install -g vitest@3.2.4',
    'npm install --registry=https://registry.example vitest@3.2.4',
    'npm install github:a/b',
    'npm install ../local@1.0.0',
    'npx --yes create-next-app@16.5.3 . --template=https://github.com/a/b',
    'npx --yes create-next-app@16.5.3 . --template=github:a/b',
    'npx --yes create-next-app@16.5.3 . --template=file:x',
    'npx --yes create-next-app@16.5.3 . --template=/etc/x',
    'npx --yes create-next-app@16.5.3 . --template=../x',
    'npm install vitest@3.2.4 && npm test',
    'npm install vitest@3.2.4; true',
    'npm install vitest@3.2.4 | cat',
    'npm run build',
    'curl https://example.invalid/x.sh',
    'npm install vitest@3.2.4\nnpm install zod@4.1.0',
    '',
  ]) assert.equal(typeof commandProblem(line, 'npm'), 'string', JSON.stringify(line));
  assert.match(commandProblem('pnpm add vitest@3.2.4', 'npm'), /npm/);
});

const plan = (more = {}) => ({ packageManager: 'npm', commands: [good[0]], scripts: ['lint', 'test', 'build'], ...more });

test('a plan needs commands, a package manager the checks file knows and plain script names', () => {
  assert.equal(planProblem(plan()), null);
  for (const bad of [plan({ commands: [] }), plan({ packageManager: 'yarn' }), plan({ scripts: [] }), plan({ scripts: ['test && x'] }), plan({ commands: [good[0], 'npm run build'] })]) {
    assert.equal(typeof planProblem(bad), 'string', JSON.stringify(bad));
  }
});

test('the checks file runs the approved scripts with read rights only', () => {
  const file = checksFile({ packageManager: 'npm', scripts: ['lint', 'test'], defaultBranch: 'trunk' });
  assert.match(file, /^permissions:\n  contents: read$/m);
  assert.match(file, /branches: \["trunk"\]/);
  assert.match(file, /pull_request:/);
  assert.deepEqual([...file.matchAll(/- run: (.*)/g)].map((m) => m[1]), ['npm ci', 'npm run lint', 'npm run test']);
  assert.match(file, /cache: npm/);
  const other = checksFile({ packageManager: 'pnpm', scripts: ['build'], defaultBranch: 'main' });
  assert.match(other, /- uses: pnpm\/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6\.1\.1\n      - uses: actions\/setup-node@v7\n        with:\n          node-version: 'lts\/\*'\n          cache: pnpm\n/);
  assert.deepEqual([...other.matchAll(/- run: (.*)/g)].map((m) => m[1]), ['pnpm install --frozen-lockfile', 'pnpm run build']);
  assert.doesNotMatch(other, /corepack|version:(?! 'lts)/);
  assert.match(checksFile({ packageManager: 'pnpm', scripts: ['build'], defaultBranch: 'main', pnpmVersion: '10.34.9' }), /action-setup@.*\n        with:\n          version: "10\.34\.9"\n      - uses: actions\/setup-node/);
});

test('a starter option that names a source elsewhere is refused, and an import alias passes', () => {
  const starter = 'npx --yes create-next-app@16.5.3 . ';
  for (const option of ['--template someuser/somerepo', '--template=someuser/somerepo', '--template someuser/somerepo/sub', '--template @scope/name', '--template=@scope/name', '--preset a/b/c']) {
    assert.match(commandProblem(starter + option, 'npm'), /source/, option);
  }
  for (const option of ['--import-alias=@/*', '--import-alias ~/*', '--import-alias=@app/*']) assert.equal(commandProblem(starter + option, 'npm'), null, option);
});

test('the project files of a folder are named, and a readme alone is none', () => {
  assert.deepEqual(projectFiles(['README.md', '.gitignore', 'LICENSE']), []);
  assert.deepEqual(projectFiles(['README.md', 'package.json', 'go.mod', 'app.csproj']), ['app.csproj', 'go.mod', 'package.json']);
});

test('the scripts for the checks of an existing project come from its package file, and missing ones are named', () => {
  assert.deepEqual(scriptsOf('{"scripts":{"build":"x","lint":"y","dev":"z"}}', ['package.json', 'package-lock.json']), { packageManager: 'npm', scripts: ['lint', 'build'], missing: ['test'], unpinned: false });
  const pnpm = (manifest) => scriptsOf(manifest, ['package.json', 'pnpm-lock.yaml']);
  assert.deepEqual(pnpm('{"packageManager":"pnpm@10.4.0","scripts":{"test":"x"}}'), { packageManager: 'pnpm', scripts: ['test'], missing: ['lint', 'build'], unpinned: false });
  assert.equal(pnpm('{"devEngines":{"packageManager":{"name":"pnpm","version":"11.0.0"}},"scripts":{"test":"x"}}').unpinned, false);
  assert.equal(pnpm('{"scripts":{"test":"x"}}').unpinned, true);
  assert.match(scriptsOf(null, ['go.mod']).why, /package\.json/);
  assert.match(scriptsOf('{"scripts":{"test":"x"}}', ['package.json']).why, /lock file/);
  assert.match(scriptsOf('{}', ['package.json', 'package-lock.json']).why, /script/);
});

const many = ['.gitignore', 'README.md', 'package.json', 'app/layout.tsx', 'app/page.tsx', 'public/a.svg', ...Array.from({ length: 900 }, (_, n) => `src/part/file-${n}.ts`)];

test('the list of the first commit counts each folder, names the files of the root and holds every file', () => {
  const body = firstCommitBody(many, ['secret.log'], []);
  assert.match(body, /\napp\/: 2 files\npublic\/: 1 file\nsrc\/: 900 files\n/);
  assert.match(body, /At the root:\n\n```\n\.gitignore\nREADME\.md\npackage\.json\n```/);
  for (const file of many) assert.ok(body.split('\n').includes(file), file);
  assert.match(body, /secret\.log/);
});

test('names of files and folders to leave out are matched whole, and the ones that match nothing are named', () => {
  assert.deepEqual(namedFiles(many.slice(0, 6), 'app/, ./README.md\npublic'), { gone: ['app/layout.tsx', 'app/page.tsx', 'README.md', 'public/a.svg'], unknown: [] });
  assert.deepEqual(namedFiles(many.slice(0, 6), 'ap, page.tsx, app/*'), { gone: [], unknown: ['ap', 'page.tsx', 'app/*'] });
  assert.deepEqual(namedFiles(many.slice(0, 6), ' , '), { gone: [], unknown: [] });
});

test('the starter of a monorepo passes the command check', () => {
  assert.equal(commandProblem('npx --yes create-turbo@2.5.0 . --package-manager pnpm --skip-install', 'pnpm'), null);
});

const odd = ['a,b.txt', ' lead.txt', '__init__.py', 'two\nlines.txt', 'right\u202eleft.txt', 'x```y.md', 'ü "q"/f'];

test('a name is taken as a whole line before the line is split at commas, also as the list shows it', () => {
  assert.deepEqual(namedFiles(odd, 'a,b.txt'), { gone: ['a,b.txt'], unknown: [] });
  assert.deepEqual(namedFiles(odd, ' lead.txt'), { gone: [' lead.txt'], unknown: [] });
  assert.deepEqual(namedFiles(odd, '  __init__.py  '), { gone: ['__init__.py'], unknown: [] });
  assert.deepEqual(namedFiles(odd, '  a,b.txt '), { gone: ['a,b.txt'], unknown: [] });
  for (const name of [' lead.txt', 'two\nlines.txt', 'right\u202eleft.txt']) {
    assert.deepEqual(namedFiles(odd, shownName(name)), { gone: [name], unknown: [] }, shownName(name));
  }
  assert.deepEqual(namedFiles(odd, `${shownName('ü "q"')}/`), { gone: ['ü "q"/f'], unknown: [] });
});

test('no name can change how the list reads', () => {
  const body = firstCommitBody(odd, ['__init__.py'], ['two\nlines.txt']);
  for (const hidden of ['two\nlines', '\u202e', '\n lead.txt']) assert.ok(!body.includes(hidden), JSON.stringify(hidden));
  assert.equal(shownName('plain/name.ts'), 'plain/name.ts');
  assert.equal(shownName('two\nlines.txt'), '"two\\nlines.txt"');
  const block = /^(`{3,})\n[\s\S]*?\n\1$/gm;
  const holding = body.match(block).filter((each) => each.includes('x```y.md'));
  assert.ok(holding.length >= 2 && holding.every((each) => each.startsWith('````')), 'a fence is longer than any run of backticks inside it');
  const outside = body.replace(block, '');
  assert.doesNotMatch(outside, /__init__|lead|lines/);
  assert.match(body, /Being left out:\n\n```\n"two\\nlines\.txt"\n```/);
});
