import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedPaths, checkPaths } from './paths.mjs'

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const statusFile = `docs/plans/status/${work}.md`
const stages = ['align', 'plan', 'tasks', 'build']
const chunk = '01-login-form'

const file = (path, over = {}) => ({ path, mode: '100644', base: 'a\n', head: 'b\n', ...over })
const run = (stage, files, context = { chunk, notes: [] }) => checkPaths(stage, folder, files, context)
const outside = (stage, entry, context) => !run(stage, [typeof entry === 'string' ? file(entry) : entry], context).ok

test('align, plan and tasks may change only the plan folder', () => {
  for (const stage of ['align', 'plan', 'tasks']) {
    assert.ok(outside(stage, 'src/app.ts'), stage)
    assert.ok(outside(stage, `${folder}-other/plan.md`), stage)
    assert.ok(!outside(stage, `${folder}/plan.md`), stage)
    assert.ok(!outside(stage, `${folder}/tasks/01-a.md`), stage)
  }
})

test('the plan stage may also create the work status file, and nothing else', () => {
  assert.ok(!outside('plan', file(statusFile, { base: null })))
  assert.ok(outside('plan', statusFile))
  assert.ok(outside('plan', file('docs/plans/status/2026-01-01-old.md', { base: null })))
  assert.ok(outside('plan', file('docs/plans/STATUS.md', { base: null })))
  assert.ok(outside('align', file(statusFile, { base: null })))
  assert.ok(outside('tasks', file(statusFile, { base: null })))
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
    assert.ok(!outside(stage, 'packages/a/.outerkit/design/mock.html'), stage)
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
  assert.ok(outside('build', status(), { notes: [] }))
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
  assert.ok(outside('build', own(chunkText('Status: done')), { notes: [] }))
})

const manifest = (dependencies, scripts = { test: 'node --test' }) =>
  `${JSON.stringify({ name: 'demo', scripts, dependencies }, null, 2)}\n`
const before = manifest({ 'left-pad': '1.0.0', zod: '3.0.0' })
const after = manifest({ 'left-pad': '1.0.0', zod: '3.1.0' })
const notes = ['# Decision\n\nChosen: zod@3.1.0\n']
const pkg = (head, base = before) => file('package.json', { base, head })

test('package.json may change exactly the approved package line', () => {
  const context = { chunk, notes }
  assert.ok(!outside('build', pkg(after), context))
  assert.ok(!outside('build', file('apps/a/package.json', { base: before, head: after }), context))
  const added = manifest({ 'left-pad': '1.0.0', zod: '3.0.0', '@a/b': '2.0.0' })
  assert.ok(!outside('build', pkg(added), { chunk, notes: ['Chosen: @a/b@2.0.0'] }))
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
  assert.ok(outside('build', pkg(after), { chunk, notes: [] }))
  assert.ok(outside('plan', pkg(after), context))
  assert.ok(outside('build', file('gate/package.json', { base: before, head: after }), context))
})

test('a lock file may change only when package.json passes', () => {
  const context = { chunk, notes }
  const lock = file('package-lock.json')
  assert.ok(run('build', [pkg(after), lock], context).ok)
  assert.deepEqual(run('build', [lock], context).outside, ['package-lock.json'])
  const bad = pkg(manifest({ 'left-pad': '2.0.0', zod: '3.1.0' }))
  assert.deepEqual(run('build', [bad, lock], context).outside, ['package.json', 'package-lock.json'])
  assert.ok(!run('build', [pkg(after), file('Cargo.lock')], context).ok)
})

test('a package.json that is not JSON throws', () => {
  assert.throws(() => run('build', [pkg('{')], { chunk, notes }), SyntaxError)
})

test('a symlink that escapes the repository is outside', () => {
  const link = (path, head) => file(path, { mode: '120000', base: null, head })
  for (const target of ['/etc/hosts', '../../x', '../..', 'a/../../../x']) {
    assert.ok(outside('build', link('src/link', target)), target)
  }
  assert.ok(!outside('build', link('src/link', '../lib/a.ts')))
  assert.ok(!outside('build', link('src/link', '..')))
  assert.ok(outside('plan', link(`${folder}/link`, '../../../../x')))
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
  for (const bad of ['', 'docs/plans', `${folder}/`, 'docs/plans/../..', 'src']) {
    assert.throws(() => allowedPaths('build', bad), /plan folder/, bad)
  }
})
