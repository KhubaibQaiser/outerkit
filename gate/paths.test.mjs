import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedPaths, checkPaths } from './paths.mjs'

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const statusFile = `docs/plans/status/${work}.md`
const stages = ['align', 'plan', 'tasks', 'build']
const chunk = '01-login-form'

const file = (path, over = {}) => ({ path, mode: '100644', base: 'a\n', head: 'b\n', ...over })
const run = (stage, files, context = { chunks: [chunk], stepsFile: null, notes: [] }) => checkPaths(stage, folder, files, context)
const outside = (stage, entry, context) => !run(stage, [typeof entry === 'string' ? file(entry) : entry], context).ok

test('align, plan and tasks may change only the plan folder', () => {
  for (const stage of ['align', 'plan', 'tasks']) {
    assert.ok(outside(stage, 'src/app.ts'), stage)
    assert.ok(outside(stage, `${folder}-other/plan.md`), stage)
    assert.ok(!outside(stage, `${folder}/plan.md`), stage)
    assert.ok(!outside(stage, `${folder}/tasks/01-a.md`), stage)
  }
})

const rows = (...names) => names.map((name) => `| ${name} | todo |\n`).join('')
const header = '| Chunk | Status |\n| --- | --- |\n'
const newStatus = (head) => file(statusFile, { base: null, head })
const chunkFiles = ['01-a', '02-b'].map((name) => file(`${folder}/tasks/${name}.md`, { base: null }))
const planPr = (head) => run('tasks', [...chunkFiles, newStatus(head)])
const freshStatus = `# Status\n\n${header}${rows('01-a', '02-b')}`

test('the tasks stage may also create the work status file, and nothing else', () => {
  assert.ok(planPr(freshStatus).ok)
  assert.ok(!run('tasks', [...chunkFiles, file(statusFile, { head: freshStatus })]).ok)
  assert.ok(outside('tasks', file('docs/plans/status/2026-01-01-old.md', { base: null })))
  assert.ok(outside('tasks', file('docs/plans/STATUS.md', { base: null })))
  for (const stage of ['align', 'plan']) {
    assert.ok(!run(stage, [...chunkFiles, newStatus(freshStatus)]).ok, stage)
  }
})

test('C: a new status file holds only a title and this work rows, each todo', () => {
  for (const good of [
    `${header}${rows('01-a', '02-b')}`,
    `${header}${rows('02-b', '01-a')}\n\n`,
    freshStatus.replaceAll('\n', '\r\n'),
  ]) {
    assert.ok(planPr(good).ok, good)
  }
  for (const bad of [
    '',
    header,
    `${header}${rows('01-a')}`,
    `${header}${rows('01-a', '02-b', '03-c')}`,
    `${header}${rows('01-a', '01-a', '02-b')}`,
    `${header}${rows('01-a', '02-b').replace('todo', 'done')}`,
    `${freshStatus}\nAll approved.\n`,
    `${freshStatus}\n${header}${rows('01-a')}`,
    `# Status\n# More\n\n${header}${rows('01-a', '02-b')}`,
    `Notes\n\n${header}${rows('01-a', '02-b')}`,
    `| Chunk | Status | Note |\n| --- | --- | --- |\n| 01-a | todo | x |\n| 02-b | todo | y |\n`,
    `| Chunk | Status |\n${rows('01-a', '02-b')}`,
    `${header}| 01-a | todo |\n\n| 02-b | todo |\n`,
    `| Name | State |\n| --- | --- |\n${rows('01-a', '02-b')}`,
    `| Chunk | Status |\nAll approved.\n${rows('01-a', '02-b')}`,
    `${header}| 01-a | todo | x |\n${rows('02-b')}`,
    `${header}x | 01-a | todo |\n${rows('02-b')}`,
  ]) {
    assert.ok(!planPr(bad).ok, String(bad))
  }
})

test('build may change ordinary files', () => {
  for (const path of ['src/app.ts', 'docs/gate.md', 'src/gate/a.ts', 'environment.ts']) {
    assert.ok(!outside('build', path), path)
  }
})

const protectedFiles = [
  '.github/workflows/gate.yml',
  '.GitHub/workflows/gate.yml',
  'gate/gate.mjs',
  '.outerkit/config.json',
  'packages/a/.outerkit/config.json',
  'package.json',
  'packages/a/package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'Cargo.toml',
  '.env',
  'apps/web/.env.local',
  '.npmrc',
  'certs/server.pem',
  'eslint.config.mjs',
  '.eslintrc.json',
  '.prettierrc',
  'tsconfig.json',
  'vitest.config.ts',
  'knip.json',
]

test('control, dependency, secret, lint and test configuration files are outside in every stage', () => {
  for (const stage of stages) {
    for (const path of protectedFiles) assert.ok(outside(stage, path), `${stage} ${path}`)
    assert.ok(outside(stage, `${folder}/package.json`), stage)
  }
})

test('.outerkit/design/ is allowed in every stage, and nothing else under .outerkit/', () => {
  for (const stage of stages) {
    assert.ok(!outside(stage, '.outerkit/design/mock.html'), stage)
    assert.ok(outside(stage, '.outerkit/designs/mock.html'), stage)
    assert.ok(outside(stage, '.outerkit/design/package.json'), stage)
    assert.ok(outside(stage, '.outerkit/design/.outerkit/config.json'), stage)
  }
})

test('a chunk PR cannot change the plan, the mode, other chunks or generated status', () => {
  for (const path of [
    `${folder}/plan.md`,
    `${folder}/alignment.md`,
    `${folder}/design.md`,
    `${folder}/mode`,
    `${folder}/tasks/02-b.md`,
    'docs/plans/2026-01-01-old/tasks/01-a.md',
    'docs/plans/2026-01-01-old/mode',
    'docs/plans/status/2026-01-01-old.md',
    'docs/plans/STATUS.md',
  ]) {
    assert.ok(outside('build', path), path)
  }
})

const table = (first, second) => `# Status\n\n| Chunk | Status |\n| --- | --- |\n| ${chunk} | ${first} |\n| 02-b | ${second} |\n`
const status = (over) => file(statusFile, { base: table('planned', 'planned'), head: table('done', 'planned'), ...over })

test('a chunk PR may change its own status row only', () => {
  assert.ok(!outside('build', status()))
  assert.ok(outside('build', status({ head: table('planned', 'done') })))
  assert.ok(outside('build', status({ head: table('done', 'done') })))
  assert.ok(outside('build', status({ head: `${table('done', 'planned')}| 03-c | done |\n` })))
  assert.ok(outside('build', status({ head: table('done', 'planned').replace(`| ${chunk} |`, '| 03-c |') })))
  assert.ok(outside('build', status({ head: table('done | extra', 'planned') })))
  assert.ok(outside('build', status({ head: null })))
  assert.ok(outside('build', status({ base: null })))
  assert.ok(outside('build', status({ mode: '120000', head: 'x' })))
  assert.ok(outside('build', status(), { chunks: [], stepsFile: null, notes: [] }))
  const noTable = status({ base: `| ${chunk} | planned |\n`, head: `| ${chunk} | done |\n` })
  assert.ok(outside('build', noTable))
})

const chunkText = (lines, criteria = 'works') =>
  `# Login form\n\n${lines}\n\n## Acceptance criteria\n\n- ${criteria}\n`
const own = (head, base = chunkText('Status: todo'), over = {}) =>
  file(`${folder}/tasks/${chunk}.md`, { base, head, ...over })

test('a chunk PR may change only the status line of its own chunk file', () => {
  for (const value of ['todo', 'building', 'in review', 'done', 'stopped']) {
    assert.ok(!outside('build', own(chunkText(`Status: ${value}`))), value)
  }
  for (const head of [
    chunkText('Status: shipped'),
    chunkText('Status:done'),
    chunkText('Status: done', 'nothing'),
    chunkText('Status: todo', 'nothing'),
    chunkText('Status: done\nStatus: done'),
    chunkText('done'),
    `${chunkText('Status: done')}more\n`,
    null,
  ]) {
    assert.ok(outside('build', own(head)), String(head))
  }
  const twice = chunkText('Status: todo\n\nStatus: todo')
  assert.ok(outside('build', own(chunkText('Status: done\n\nStatus: todo'), twice)))
  assert.ok(outside('build', own(chunkText('issue: DEMO-2'), chunkText('issue: DEMO-1'))))
  assert.ok(outside('build', own(chunkText('Status: done'), null)))
  assert.ok(outside('build', own(chunkText('Status: done'), undefined, { mode: '120000' })))
  assert.ok(outside('build', own(chunkText('Status: done')), { chunks: [], stepsFile: null, notes: [] }))
})

const manifest = (dependencies, scripts = { test: 'node --test' }) =>
  `${JSON.stringify({ name: 'demo', scripts, dependencies }, null, 2)}\n`
const before = manifest({ 'left-pad': '1.0.0', zod: '3.0.0' })
const after = manifest({ 'left-pad': '1.0.0', zod: '3.1.0' })
const notes = ['# Decision\n\nChosen: zod@3.1.0\n']
const pkg = (head, base = before) => file('package.json', { base, head })

test('package.json may change exactly the approved package line', () => {
  const context = { chunks: [chunk], stepsFile: null, notes }
  assert.ok(!outside('build', pkg(after), context))
  assert.ok(!outside('build', file('apps/a/package.json', { base: before, head: after }), context))
  const added = manifest({ 'left-pad': '1.0.0', zod: '3.0.0', '@a/b': '2.0.0' })
  assert.ok(!outside('build', pkg(added), { chunks: [chunk], stepsFile: null, notes: ['Chosen: @a/b@2.0.0'] }))
  for (const head of [
    manifest({ 'left-pad': '1.0.0', zod: '^3.1.0' }),
    manifest({ 'left-pad': '1.0.0', zod: '3.2.0' }),
    manifest({ 'left-pad': '2.0.0', zod: '3.1.0' }),
    manifest({ 'left-pad': '1.0.0', zod: '3.1.0', evil: '1.0.0' }),
    manifest({ 'left-pad': '1.0.0' }),
    manifest({ 'left-pad': '1.0.0', zod: '3.1.0' }, { test: 'true' }),
    manifest({ 'left-pad': '1.0.0', zod: '3.1.0' }, { test: 'node --test', zod: '3.1.0' }),
    JSON.stringify(JSON.parse(after)),
    before,
    null,
  ]) {
    assert.ok(outside('build', pkg(head), context), String(head))
  }
  assert.ok(outside('build', pkg(after, null), context))
  assert.ok(outside('build', pkg(after), { chunks: [chunk], stepsFile: null, notes: [] }))
  assert.ok(outside('plan', pkg(after), context))
  assert.ok(outside('build', file('gate/package.json', { base: before, head: after }), context))
})

test('a lock file may change only when package.json passes', () => {
  const context = { chunks: [chunk], stepsFile: null, notes }
  const lock = file('package-lock.json')
  assert.ok(run('build', [pkg(after), lock], context).ok)
  assert.deepEqual(run('build', [lock], context).outside, ['package-lock.json'])
  const bad = pkg(manifest({ 'left-pad': '2.0.0', zod: '3.1.0' }))
  assert.deepEqual(run('build', [bad, lock], context).outside, ['package.json', 'package-lock.json'])
  assert.ok(!run('build', [pkg(after), file('Cargo.lock')], context).ok)
})

test('a package.json that is not JSON throws', () => {
  assert.throws(() => run('build', [pkg('{')], { chunks: [chunk], stepsFile: null, notes }), SyntaxError)
})

test('a path that escapes the repository is outside', () => {
  for (const path of ['../x', 'src/../../x', `${folder}/../../../x`, '/etc/hosts', 'src//a', './a', 'a\\..\\b', '']) {
    for (const stage of stages) assert.ok(outside(stage, path), `${stage} ${path}`)
  }
})

test('checkPaths names every outside file', () => {
  const files = ['src/a.ts', 'package.json', '.env'].map((path) => file(path))
  assert.deepEqual(run('build', files), { ok: false, outside: ['package.json', '.env'] })
  assert.deepEqual(run('build', []), { ok: true, outside: [] })
})

test('allowedPaths lists what each stage allows and denies', () => {
  assert.ok(allowedPaths('plan', folder).allow.some((pattern) => pattern.includes(work)))
  assert.ok(allowedPaths('build', folder).deny.length > allowedPaths('plan', folder).deny.length)
})

test('an unknown stage or a plan folder of another shape throws', () => {
  assert.throws(() => allowedPaths('design', folder), /unknown stage/)
  for (const bad of [
    '',
    'docs/plans',
    'docs/plans/demo',
    `${folder}/`,
    `${folder}/tasks`,
    `x/${folder}`,
    'docs/plans/2026-01-02-demo(.*)',
    'docs/plans/../..',
    'src',
  ]) {
    assert.throws(() => allowedPaths('build', bad), /plan folder/, bad)
  }
})

const approved = { chunks: [chunk], stepsFile: null, notes }

test('a: every added or changed link and submodule is outside in every stage', () => {
  for (const mode of ['120000', '160000']) {
    for (const stage of stages) {
      for (const path of ['src/link', `${folder}/link`, '.outerkit/design/link']) {
        assert.ok(outside(stage, file(path, { mode, base: null, head: 'x' })), `${mode} ${stage} added ${path}`)
        assert.ok(outside(stage, file(path, { mode, base: 'y', head: 'x' })), `${mode} ${stage} changed ${path}`)
      }
    }
    assert.ok(!outside('build', file('src/link', { mode, base: 'x', head: null })), mode)
    assert.ok(!outside('plan', file(`${folder}/link`, { mode, base: 'x', head: null })), mode)
    assert.ok(outside('plan', file('src/link', { mode, base: 'x', head: null })), mode)
    assert.ok(outside('build', file('package.json', { mode, base: before, head: 'x' }), approved), mode)
  }
})

const listed = [
  '.github/workflows/a.yml',
  'gate/a.mjs',
  '.outerkit/a',
  'a/.outerkit/a',
  '.claude/a',
  'a/.claude/b/c',
  '.cursor/a',
  'a/.cursor/b/c',
  '.mcp.json',
  'a/.mcp.json',
  '.github/actions/a/action.yml',
  '.gitattributes',
  'a/.gitattributes',
  '.gitmodules',
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'bun.lock',
  'bun.lockb',
  'deno.json',
  'deno.jsonc',
  'deno.lock',
  'Cargo.toml',
  'Cargo.lock',
  'go.mod',
  'go.sum',
  'go.work',
  'pyproject.toml',
  'requirements-dev.txt',
  'requirements/base.txt',
  'constraints.txt',
  'setup.py',
  'Pipfile',
  'Pipfile.lock',
  'poetry.lock',
  'uv.lock',
  'Gemfile',
  'Gemfile.lock',
  'composer.json',
  'composer.lock',
  'Brewfile',
  'Brewfile.lock.json',
  '.pnpmfile.cjs',
  '.yarnrc.yml',
  '.yarn/releases/a.cjs',
  'bunfig.toml',
  'patches/a.patch',
  'Podfile',
  'Podfile.lock',
  'Package.swift',
  'Package.resolved',
  'build.gradle',
  'build.gradle.kts',
  'pom.xml',
  'pubspec.yaml',
  'App.csproj',
  '.env.local',
  '.env',
  'prod.env',
  '.envrc',
  '.npmrc',
  '.netrc',
  '.pypirc',
  'secret',
  'secrets.yml',
  'secrets/a.txt',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'id_ed25519_sk',
  'credentials',
  'credentials.json',
  '.git-credentials',
  'a.pem',
  'a.key',
  'a.p8',
  'a.p12',
  'a.pfx',
  'a.jks',
  'a.keystore',
  'a.tfstate',
  'a.tfvars',
  'eslint.config.mjs',
  '.eslintrc',
  '.eslintignore',
  'biome.json',
  'biome.jsonc',
  '.prettierrc',
  '.prettierignore',
  'prettier.config.js',
  '.stylelintrc',
  'stylelint.config.js',
  '.shellcheckrc',
  'knip.ts',
  'tsconfig.build.json',
  'jsconfig.json',
  'jest.config.js',
  'vitest.workspace.ts',
  'playwright.config.ts',
  'cypress.setup.js',
  '.mocharc.json',
  'vite.config.ts',
  'babel.config.json',
  '.oxlintrc.json',
  '.editorconfig',
  'pytest.ini',
  'tox.ini',
  'ruff.toml',
  '.golangci.yml',
  '.rubocop.yml',
  '.swiftlint.yml',
  '.husky/pre-commit',
  'lefthook.yml',
  '.pre-commit-config.yaml',
]

test('b, c, l: one name of each protected entry is outside in every stage', () => {
  for (const stage of stages) {
    for (const path of listed) {
      assert.ok(outside(stage, path), `${stage} ${path}`)
      assert.ok(outside(stage, `${folder}/${path}`) || /^(gate|\.github|patches)\//.test(path), `${stage} in folder ${path}`)
    }
  }
})

test('D1: patches/ is protected at the root and directly inside a workspace package', () => {
  for (const stage of stages) {
    for (const path of ['patches/a.patch', 'packages/a/patches/a.patch', 'apps/web/patches/a.patch']) {
      assert.ok(outside(stage, path), `${stage} ${path}`)
    }
  }
  for (const path of [
    'src/patches/apply.ts',
    'packages/a/src/patches/apply.ts',
    'packages/patches/a.ts',
    'x/packages/a/patches/a.ts',
    'tools/a/patches/a.ts',
  ]) {
    assert.ok(!outside('build', path), path)
  }
})

test('R1: a note with markup or an unseparated Chosen: line is refused', () => {
  const check = (note) => run('build', [pkg(after)], { chunks: [chunk], stepsFile: null, notes: [note] })
  for (const bad of [
    '<div hidden>\n\nChosen: zod@3.1.0',
    '<!DOCTYPE\n\nChosen: zod@3.1.0',
    '<?php\n\nChosen: zod@3.1.0',
    '</p\n\nChosen: zod@3.1.0',
    '<details>\n\nChosen: zod@3.1.0',
    'A claim.[^1]\n\n[^1]: the source\nChosen: zod@3.1.0',
    '- Trade-offs: size\nChosen: zod@3.1.0',
    'Chosen: zod@1.0.0\n\nChosen: zod@3.1.0',
  ]) {
    assert.throws(() => check(bad), /approval note/, bad)
  }
  for (const good of [
    'Chosen: zod@3.1.0',
    '## Options\n\n### Option zod\n\nTrade-offs:\n\n- under <1 MB, a < b\n\nChosen: zod@3.1.0\n',
    '## Options\r\n\r\nChosen: zod@3.1.0\r\n',
  ]) {
    assert.ok(check(good).ok, good)
  }
})

test('R1: only spaces and tabs make a line blank, and only LF, CRLF and CR end one', () => {
  const check = (note) => run('build', [pkg(after)], { chunks: [chunk], stepsFile: null, notes: [note] })
  for (const look of ['\u00A0', '\f', '\v', '\u3000', '\u2028', '\uFEFF', '\u2002']) {
    const code = look.codePointAt(0).toString(16)
    assert.throws(() => check(`text\n${look}\nChosen: zod@3.1.0`), /approval note/, `before ${code}`)
    assert.throws(() => check(`Chosen: zod@3.1.0\n${look}\n`), /approval note/, `after ${code}`)
    assert.throws(() => check(`Chosen: zod@3.1.0${look}`), /approval note/, `end of line ${code}`)
  }
  for (const good of ['text\n \t\nChosen: zod@3.1.0 \t\n \t\n', 'text\r\rChosen: zod@3.1.0\r']) {
    assert.ok(check(good).ok, JSON.stringify(good))
  }
  assert.throws(() => check('Chosen: zod@3.1.0\rmore'), /approval note must/)
  assert.throws(() => check('text\r\nChosen: zod@3.1.0'), /approval note must/)
  assert.ok(check('text\r\n\r\nChosen: zod@3.1.0\r\n').ok)
})

test('R2: sharp s in a protected name is outside', () => {
  for (const path of ['cypre\u00DF.config.ts', 'e2e/cypre\u1E9E.setup.js']) {
    assert.ok(outside('build', path), path)
  }
  assert.ok(!outside('build', 'src/stra\u00DFe.ts'))
})

test('R3: a row with cells after an empty one is refused', () => {
  assert.ok(!planPr(`${header}| 01-a | todo || x |\n${rows('02-b')}`).ok)
})

test('R3: a new status file needs at least one chunk file', () => {
  assert.ok(!run('tasks', [newStatus(header)]).ok)
})

test('R3: a deleted chunk file needs no row', () => {
  const deleted = file(`${folder}/tasks/03-c.md`, { head: null })
  assert.ok(run('tasks', [...chunkFiles, deleted, newStatus(freshStatus)]).ok)
})

test('R3: a file that is not .md needs no row', () => {
  const notes = file(`${folder}/tasks/notes.txt`, { base: null })
  assert.ok(run('tasks', [...chunkFiles, notes, newStatus(freshStatus)]).ok)
})

const codeEndings = 'ts tsx mts cts js jsx mjs cjs py go rs rb java kt swift cs php vue svelte'.split(' ')

test('D2: a secret or secrets file is ordinary only with a code ending', () => {
  for (const ending of codeEndings) {
    for (const stem of ['secret', 'src/secrets', 'src/Secrets', 'src/secrets.test']) {
      assert.ok(!outside('build', `${stem}.${ending}`), `${stem}.${ending}`)
    }
    assert.ok(outside('build', `secrets/a.${ending}`), ending)
    assert.ok(outside('build', `src/secrets/secrets.${ending}`), ending)
  }
  for (const stem of ['secret', 'src/secrets']) {
    for (const ending of ['', '.json', '.yml', '.yaml', '.toml', '.txt', '.ini', '.enc', '.sh', '.tsv', '.ts.bak', '.unknown']) {
      assert.ok(outside('build', `${stem}${ending}`), `${stem}${ending}`)
    }
  }
})

test('3: a note with an HTML comment or a code fence anywhere is refused', () => {
  const check = (note) => run('build', [pkg(after)], { chunks: [chunk], stepsFile: null, notes: [note] })
  for (const bad of [
    '<!--\n\nChosen: zod@3.1.0',
    '```\n\nChosen: zod@3.1.0',
    '~~~\n\nChosen: zod@3.1.0',
    '- item\n\n  ```\n\nChosen: zod@3.1.0',
    'text <!-- note --> text\n\nChosen: zod@3.1.0',
    '```js\ncode\n```\n\nChosen: zod@3.1.0',
  ]) {
    assert.throws(() => check(bad), /approval note/, bad)
  }
  assert.ok(check('Use `npm ci` here.\n\nChosen: zod@3.1.0').ok)
})

test('b, c: names beside the protected ones stay ordinary', () => {
  for (const path of [
    'agent-guard/guard.mjs',
    'plugins/a/b.mjs',
    'tests/run.sh',
    'src/credentials.ts',
    'src/environment.ts',
    'docs/patches.md',
    'src/id_rsa.pub.md',
  ]) {
    assert.ok(!outside('build', path), path)
  }
})

test('d: an own status row takes only the five words', () => {
  for (const value of ['todo', 'building', 'in review', 'done', 'stopped']) {
    assert.ok(!outside('build', status({ head: table(value, 'planned') })), value)
  }
  for (const value of ['planned', 'shipped', 'Done', '']) {
    assert.ok(outside('build', status({ base: table('todo', 'planned'), head: table(value, 'planned') })), value)
  }
})

test('f: in build every work plan folder is outside', () => {
  for (const path of [
    'docs/plans/2026-01-01-old/plan.md',
    'docs/plans/2026-01-01-old/alignment.md',
    'docs/plans/2026-01-01-old/decisions/01-zod.md',
    'docs/plans/2026-01-01-old/notes/a.txt',
  ]) {
    assert.ok(outside('build', path), path)
  }
  assert.ok(!outside('build', 'docs/plans/roadmap.md'))
})

test('B, E, g: an approval note ends with its only Chosen: line, at an exact version', () => {
  const check = (note) => run('build', [pkg(after)], { chunks: [chunk], stepsFile: null, notes: [note] })
  for (const good of [
    'Chosen: zod@3.1.0',
    'Chosen: zod@3.1.0\r\n\r\n',
    '# Decision\n\n  Chosen: is written last.\n\nChosen: zod@3.1.0  \n\n  \n',
  ]) {
    assert.ok(check(good).ok, good)
  }
  assert.ok(run('build', [], { chunks: [chunk], stepsFile: null, notes: ['Chosen: @a/b@1.2.3-rc.1+build.5'] }).ok)
  for (const bad of [
    '',
    '  Chosen: zod@3.1.0',
    '- item\n\n  ```\nChosen: zod@3.1.0\n  ```\n',
    '<!--\nChosen: zod@3.1.0\n-->\n',
    'Chosen: zod@3.1.0\n\nNot yet.\n',
    'Chosen: zod@1.0.0\nChosen: zod@3.1.0',
    '```\nChosen: zod@1.0.0\n```\nChosen: zod@3.1.0',
    'Chosen: zod@3.1.0\nChosen: nothing yet',
    'Chosen: zod',
    'Chosen: zod@^3.1.0',
    'Chosen: zod@~3.1.0',
    'Chosen: zod@3.1',
    'Chosen: zod@3.x',
    'Chosen: zod@03.1.0',
    'Chosen: zod@3.1.0.1',
    'Chosen: zod@3.1.0/x',
    'Chosen: zod@v3.1.0',
    'Chosen: zod@latest',
    'Chosen: zod@*',
    'Chosen: zod@npm:evil@3.1.0',
    'Chosen: zod@https://example.com/zod.tgz',
    'Chosen: zod@3.1.0 and left-pad@2.0.0',
  ]) {
    assert.throws(() => check(bad), /approval note/, bad)
  }
})

test('h: Unicode case look-alikes of protected names are outside', () => {
  for (const path of [
    '.github/workflow\u017f/a.yml',
    'pac\u212Aage.json',
    'pac\u212Aage-lock.json',
    '.hu\u017f\u212Ay/a',
    '.cur\u017for/a',
  ]) {
    assert.ok(outside('build', path), path)
  }
})

test('A: ligatures and compatibility letters in protected names are outside', () => {
  for (const path of [
    '.github/work\uFB02ows/a.yml',
    'Pip\uFB01le',
    'con\uFB06raints.txt',
    'vite\uFB06.config.ts',
    '.hu\u017F\u212Ay/a',
    'docs/plans/\uFB06atus/2026-01-01-old.md',
  ]) {
    assert.ok(outside('build', path), path)
  }
  assert.ok(!outside('build', 'src/\uFB01le.ts'))
  assert.ok(!outside('build', 'src/caf\u00E9.ts'))
})

test('i: a malformed entry throws and is never a pass', () => {
  const good = file('src/a.ts')
  const missing = ({ base, ...entry }) => entry
  for (const bad of [
    null,
    'src/a.ts',
    missing(good),
    { ...good, path: 1 },
    { ...good, path: undefined },
    { ...good, mode: 100644 },
    { ...good, mode: '040000' },
    { ...good, mode: '000000' },
    { ...good, base: undefined },
    { ...good, head: 1 },
    { ...good, base: null, head: null },
    { ...good, previous_filename: 'gate/a.mjs' },
  ]) {
    assert.throws(() => run('build', [bad]), /file entry/, JSON.stringify(bad))
  }
  assert.throws(() => run('build', { length: 0 }), /must be a list/)
  assert.ok(run('build', [file('src/a.sh', { mode: '100755' })]).ok)
})

const locks = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb']
const manifestAt = (path) => file(path, { base: before, head: after })

test('j, l: each lock kind beside an approved package.json may be edited', () => {
  for (const lock of locks) {
    assert.ok(run('build', [pkg(after), file(lock)], approved).ok, lock)
    assert.ok(run('build', [manifestAt('apps/a/package.json'), file(`apps/a/${lock}`)], approved).ok, lock)
  }
})

test('j: the lock exception takes only an edited lock in that folder or the nearest one above', () => {
  const app = manifestAt('apps/a/package.json')
  const lockOutside = (lock, others = [app]) => run('build', [...others, lock], approved).outside.includes(lock.path)
  assert.ok(!lockOutside(file('package-lock.json')))
  assert.ok(!lockOutside(file('apps/package-lock.json')))
  assert.ok(lockOutside(file('package-lock.json'), [app, file('apps/package-lock.json')]))
  assert.ok(lockOutside(file('apps/b/package-lock.json')))
  assert.ok(lockOutside(file('apps/a/sub/package-lock.json')))
  const bad = file('apps/b/package.json', { base: before, head: before })
  assert.ok(lockOutside(file('apps/a/package-lock.json'), [app, bad]))
  assert.ok(lockOutside(file('package-lock.json', { head: null })))
  assert.ok(lockOutside(file('package-lock.json', { base: null })))
  assert.ok(lockOutside(file('package-lock.json', { mode: '120000' })))
})

test('k: .outerkit/design/ counts only at the repository root', () => {
  for (const stage of stages) {
    assert.ok(outside(stage, 'packages/a/.outerkit/design/mock.html'), stage)
    assert.ok(outside(stage, `${folder}/.outerkit/design/mock.html`), stage)
  }
})

test('l: a status file keeps its row count, and another row cannot become the own one', () => {
  const trimmed = table('todo', 'planned').trimEnd()
  assert.ok(outside('build', status({ base: trimmed, head: `${trimmed}\n| ${chunk} | done |` })))
  assert.ok(outside('build', status({ head: table('planned', 'planned').replace('| 02-b | planned |', `| ${chunk} | done |`) })))
  const text = chunkText('Status: todo').trimEnd()
  assert.ok(outside('build', own(`${text}\nmore`, text)))
})

test('l: the path deny holds for lock files', () => {
  const lockOutside = (files, lock) => run('build', files, approved).outside.includes(lock)
  assert.ok(lockOutside([manifestAt('gate/package.json'), file('gate/package-lock.json')], 'gate/package-lock.json'))
  const design = [manifestAt('.outerkit/design/package.json'), file('.outerkit/package-lock.json')]
  assert.ok(lockOutside(design, '.outerkit/package-lock.json'))
})

test('l: an approved package change is allowed in build only', () => {
  for (const stage of ['align', 'plan', 'tasks']) {
    const files = [manifestAt(`${folder}/package.json`), file(`${folder}/package-lock.json`)]
    assert.equal(run(stage, files, approved).outside.length, 2, stage)
  }
})
