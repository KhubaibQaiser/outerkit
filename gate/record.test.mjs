import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRecord } from './record.mjs'

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const whats = ['alignment', 'plan', 'chunks']

const approval = (what, over = {}) => ({
  what,
  answeredBy: 'T3 Code Desktop',
  at: `2026-01-02T0${whats.indexOf(what)}:00:00Z`,
  ...over,
})
const approvals = (count) => whats.slice(0, count).map((what) => approval(what))
const planRecord = (over = {}) => ({
  v: 1,
  work,
  kind: 'plan',
  stage: 'tasks',
  approvals: approvals(3),
  run: 'run-1',
  ...over,
})
const chunkRecord = (over = {}) =>
  planRecord({ kind: 'chunk', pr: 8, chunk: '01-login-form', stage: 'build', approvals: approvals(3), ...over })
const without = (record, key) => Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))

const problemsOf = (record) => validateRecord(record, folder).problems
const passes = (record) => assert.deepEqual(validateRecord(record, folder), { ok: true, problems: [] })
const fails = (record, ...named) => {
  const { ok, problems } = validateRecord(record, folder)
  assert.equal(ok, false, JSON.stringify(record))
  for (const name of named) {
    assert.ok(
      problems.some((problem) => problem.startsWith(`${name}: `)),
      `no problem for ${name} in ${JSON.stringify(problems)}`,
    )
  }
}

test('a full plan record and a full chunk record pass, in any approval order', () => {
  passes(planRecord())
  passes(chunkRecord())
  passes(chunkRecord({ approvals: approvals(3).reverse() }))
  passes(JSON.parse(JSON.stringify(chunkRecord())))
})

test('a record that is not an object fails', () => {
  for (const bad of [undefined, null, 1, 'x', true, [], [planRecord()]]) fails(bad, 'record')
})

test('an unknown key fails at every level, names such as __proto__ included', () => {
  for (const key of ['extra', 'qa', '__proto__', 'constructor', 'toString']) {
    const extra = JSON.parse(`{${JSON.stringify(key)}: 1}`)
    fails({ ...planRecord(), ...extra, [key]: 1 }, 'record')
    fails(JSON.parse(`{${JSON.stringify(key)}: 1, ${JSON.stringify(planRecord()).slice(1)}`), 'record')
    const inner = JSON.parse(`{${JSON.stringify(key)}: 1, ${JSON.stringify(approval('chunks')).slice(1)}`)
    fails(planRecord({ approvals: [...approvals(2), inner] }), 'approvals[2]')
  }
})

test('an unknown key is quoted, so it cannot start a line of its own in a log', () => {
  const problems = problemsOf(planRecord({ 'a\n::error::b': 1 }))
  assert.equal(problems.length, 1)
  assert.ok(!problems[0].includes('\n'), problems[0])
})

test('a missing key fails and is named', () => {
  for (const key of ['v', 'work', 'kind', 'stage', 'approvals', 'run']) fails(without(planRecord(), key), key)
  for (const key of ['what', 'answeredBy', 'at']) {
    fails(planRecord({ approvals: [...approvals(2), without(approval('chunks'), key)] }), `approvals[2].${key}`)
  }
})

test('inherited keys do not count as present', () => {
  fails(Object.create(planRecord()), 'v', 'work', 'approvals')
})

test('a wrong v fails', () => {
  for (const v of [0, 2, '1', null]) fails(planRecord({ v }), 'v')
})

test('work must be the plan folder of the PR', () => {
  for (const other of ['2026-01-02-other', `${work} `, folder, '__proto__', 1, null]) {
    fails(planRecord({ work: other }), 'work')
  }
})

test('a plan folder that is not one is a caller error, not a record problem', () => {
  for (const bad of ['docs/plans', `${folder}/`, 'src', undefined]) {
    assert.throws(() => validateRecord(planRecord(), bad), /not a plan folder/u, String(bad))
  }
})

test('an unknown kind or stage fails', () => {
  for (const kind of ['other', '__proto__', null]) fails(planRecord({ kind }), 'kind')
  for (const stage of ['design', 'Build', '__proto__', 'constructor', 1, null]) fails(planRecord({ stage }), 'stage')
})

test('a plan record holds no chunk and a chunk record holds one', () => {
  fails(planRecord({ chunk: '01-login-form' }), 'chunk')
  fails(without(chunkRecord(), 'chunk'), 'chunk')
  for (const chunk of ['', 'login', '1-a', '01-A', '01-a/../b', 'x01-a', '../01-a', '__proto__', 1, null]) {
    fails(chunkRecord({ chunk }), 'chunk')
  }
})

test('a plan record is at the tasks stage and a chunk record at the build stage', () => {
  for (const stage of ['align', 'plan', 'build']) fails(planRecord({ stage }), 'stage')
  for (const stage of ['align', 'plan', 'tasks']) fails(chunkRecord({ stage }), 'stage')
})

test('run is a non-empty id of plain visible characters', () => {
  for (const run of ['', ' ', 'a b', 'a\u200b', 'a\0', '\u202ea', 'a\n', 1, null]) fails(planRecord({ run }), 'run')
})

test('a plan record needs the alignment and the plan approval', () => {
  passes(planRecord({ approvals: approvals(2) }))
  for (const missing of ['alignment', 'plan']) {
    const left = approvals(3).filter(({ what }) => what !== missing)
    assert.deepEqual(problemsOf(planRecord({ approvals: left })), [`approvals: the ${missing} approval is missing`])
  }
})

test('a chunk record needs every approval', () => {
  for (const missing of whats) {
    fails(chunkRecord({ approvals: approvals(3).filter(({ what }) => what !== missing) }), 'approvals')
  }
})

test('no record holds a merge approval: the merge on GitHub is the approval', () => {
  const merge = approval('merge', { at: '2026-01-02T03:00:00Z' })
  for (const record of [planRecord, chunkRecord]) {
    fails(record({ approvals: [...approvals(3), merge] }), 'approvals[3].what')
  }
})

test('approvals must be a list of objects with a known what', () => {
  for (const bad of [null, {}, 'alignment', 1]) fails(planRecord({ approvals: bad }), 'approvals')
  for (const bad of [null, 'plan', [], 1]) fails(planRecord({ approvals: [...approvals(2), bad] }), 'approvals[2]')
  fails(planRecord({ approvals: [null, ...approvals(2)] }), 'approvals[0]')
  fails(planRecord({ approvals: new Array(2) }), 'approvals[0]', 'approvals[1]')
  for (const what of ['mock', 'Plan', '__proto__', 'toString', null]) {
    fails(planRecord({ approvals: [...approvals(2), approval('chunks', { what })] }), 'approvals[2].what')
  }
})

test('a repeated approval fails', () => {
  fails(planRecord({ approvals: [...approvals(3), approval('plan')] }), 'approvals[3].what')
})

test('only an answer given in the app counts, written exactly', () => {
  for (const answeredBy of [
    't3 workflow signal',
    't3 code desktop',
    'T3 CODE DESKTOP',
    ' T3 Code Desktop',
    'T3 Code Desktop ',
    'T3  Code Desktop',
    'T3 Code Desktop\n',
    'T3 Code\u00a0Desktop',
    '',
    null,
    ['T3 Code Desktop'],
  ]) {
    fails(planRecord({ approvals: [...approvals(2), approval('chunks', { answeredBy })] }), 'approvals[2].answeredBy')
  }
})

const lastAt = (at) => planRecord({ approvals: [...approvals(2), approval('chunks', { at })] })

test('a time must be a real ISO time in UTC', () => {
  for (const at of ['2026-01-02T02:00:00.123Z', '2028-02-29T00:00:00Z', '2026-01-02T02:00:00.123456789Z']) {
    passes(lastAt(at))
  }
  for (const at of [
    '',
    'yesterday',
    '2026-01-03',
    '2026-01-03 02:00:00Z',
    '2026-01-03T02:00:00',
    '2026-01-03T02:00:00+01:00',
    '2026-01-03T02:00Z',
    ' 2026-01-03T02:00:00Z',
    '+010000-01-01T00:00:00Z',
    '2026-01-03T02:00:00Z\n',
    '2026-02-29T00:00:00Z',
    '2026-02-31T00:00:00Z',
    '2026-13-01T00:00:00Z',
    '2026-01-02T02:00:00.1234567890Z',
    '2026-01-03T24:00:00Z',
    '2026-01-03T23:60:00Z',
    1767398400000,
    ['2026-01-03T02:00:00Z'],
    null,
  ]) {
    fails(lastAt(at), 'approvals[2].at')
  }
})

test('a later stage approval may not be dated before an earlier one', () => {
  for (const [index, what] of whats.entries()) {
    if (index === 0) continue
    const early = approvals(3).map((entry) =>
      entry.what === what ? { ...entry, at: '2026-01-01T00:00:00Z' } : entry,
    )
    fails(chunkRecord({ approvals: early }), `approvals[${index}].at`)
    fails(chunkRecord({ approvals: [...early].reverse() }), `approvals[${2 - index}].at`)
  }
  passes(planRecord({ approvals: approvals(3).map((entry) => ({ ...entry, at: '2026-01-02T00:00:00Z' })) }))
  fails(
    planRecord({
      approvals: [approval('alignment', { at: '2026-01-02T00:00:00.002Z' }), approval('plan', { at: '2026-01-02T00:00:00.001Z' })],
      stage: 'tasks',
    }),
    'approvals[1].at',
  )
  const early = approval('chunks', { at: '2026-01-01T00:00:00Z' })
  fails(planRecord({ approvals: [approval('alignment'), early] }), 'approvals[1].at')
})

test('a record names every missing approval, whatever its stage says', () => {
  assert.equal(problemsOf(planRecord({ stage: 'nope', approvals: [] })).length, 3)
  for (const stage of ['build', 'nope', null]) {
    const problems = problemsOf(chunkRecord({ stage, approvals: [] }))
    for (const what of whats) assert.ok(problems.includes(`approvals: the ${what} approval is missing`), `${stage} ${what}`)
  }
})

test('every problem is returned, not only the first', () => {
  fails({ v: 2, work: 'x', kind: 'chunk', stage: 'nope', approvals: [approval('plan', { at: 'x' })] },
    'v', 'work', 'chunk', 'stage', 'approvals[0].at', 'run')
})

test('a very long approvals list is answered, not thrown on or stalled', () => {
  const script = `import { validateRecord } from ${JSON.stringify(new URL('./record.mjs', import.meta.url).href)}
const record = ${JSON.stringify(planRecord())}
record.approvals = Array.from({ length: 200000 }, () => record.approvals[1])
process.stdout.write(String(validateRecord(record, ${JSON.stringify(folder)}).ok))`
  const r = spawnSync(process.execPath, ['--input-type=module', '--eval', script], { encoding: 'utf8', timeout: 20000 })
  assert.deepEqual([r.error, r.stdout, r.stderr], [undefined, 'false', ''])
})

test('a chunk record names its pull request and a plan record names none', () => {
  fails(without(chunkRecord(), 'pr'), 'pr')
  for (const pr of [0, -1, 1.5, '8', null, 2 ** 60]) fails(chunkRecord({ pr }), 'pr')
  fails(planRecord({ pr: 8 }), 'pr')
})
