import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import '../plugins/khubaib/lib/test-temp.mjs'
import { checkPr } from './check.mjs'
import { parseGrouping, parseSteps } from './steps.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name) => JSON.parse(readFileSync(join(here, 'fixtures', `${name}.json`), 'utf8'))

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const yolo = '{"mode": "yolo"}\n'
const list = JSON.stringify({ login: ['01-login-form'], 'review-fixes': [] })
const file = (path, base = 'a\n', head = 'b\n') => ({ path, mode: '100644', base, head })
const own = file(`${folder}/prs/review-fixes.json`, null, '{"steps":[]}\n')

const record = () => {
  const { chunk, ...rest } = JSON.parse(fixture('chunk-pass').record)
  return { ...rest, kind: 'fixes' }
}

const fixes = ({ files = [], base = {}, change = {}, held = record() } = {}) => {
  const pr = fixture('chunk-pass')
  return {
    ...pr,
    pr: { ...pr.pr, chunks: [], stepsFile: own.path },
    files: [own, file('src/login.ts'), ...files],
    record: JSON.stringify({ ...held, ...change }),
    base: { ...pr.base, chunks: [], status: null, grouping: list, mode: yolo, built: ['login'], ...base },
  }
}

const rulesOf = (pr) => [...new Set(checkPr(pr).failures.map(({ rule }) => rule))].sort()
const detailsOf = (pr) => checkPr(pr).failures.map(({ detail }) => detail).join('\n')

test('in yolo the last pull request of fixes passes once every other one is merged', () => {
  assert.deepEqual(checkPr(fixes()), { ok: true, failures: [] })
})

test('it passes in no other mode', () => {
  for (const mode of [null, '{"mode": "standard"}', '{"mode": "critical"}', '{"mode": "poc"}', '{}']) {
    assert.deepEqual(rulesOf(fixes({ base: { mode } })), ['steps-not-planned'], String(mode))
  }
  assert.throws(() => checkPr(fixes({ base: { mode: 'yolo' } })), /mode file/u)
})

test('it waits for every pull request of the list', () => {
  const pr = fixes({ base: { built: [] } })
  assert.deepEqual(rulesOf(pr), ['steps-not-planned'])
  assert.match(detailsOf(pr), /login is not merged/u)
})

test('the list has to name it', () => {
  const pr = fixes({ base: { grouping: '{"login":["01-login-form"]}' } })
  assert.match(detailsOf(pr), /lists no pull request review-fixes/u)
})

test('it may change only what a step may change', () => {
  for (const path of [`${folder}/tasks/01-login-form.md`, `${folder}/plan.md`, `${folder}/pull-requests.json`, `docs/plans/status/${work}.md`, 'docs/plans/STATUS.md', 'package.json', `${folder}/prs/login.json`, '.outerkit/config.json']) {
    assert.deepEqual(rulesOf(fixes({ files: [file(path, '{}', '{"a":1}')] })), ['path-outside-stage'], path)
  }
  assert.ok(rulesOf(fixes({ files: [file(`${folder}/mode`, null, yolo)] })).includes('mode-changed'))
})

test('its steps file is added once', () => {
  const again = { ...fixes(), files: [file(own.path, '{"steps":[]}\n', '{"steps":[]} \n'), file('src/login.ts')] }
  assert.deepEqual(rulesOf(again), ['path-outside-stage'])
})

test('its record is of its own kind, for its own number, with every approval', () => {
  assert.deepEqual(rulesOf(fixes({ held: JSON.parse(fixture('chunk-pass').record) })), ['record-invalid'])
  assert.deepEqual(rulesOf(fixes({ change: { chunk: '01-login-form' } })), ['record-invalid'])
  assert.deepEqual(rulesOf(fixes({ change: { pr: 9 } })), ['record-invalid'])
  assert.deepEqual(rulesOf(fixes({ change: { approvals: record().approvals.slice(0, 2) } })), ['record-invalid'])
  const chunk = fixture('chunk-pass')
  assert.ok(rulesOf({ ...chunk, record: JSON.stringify(record()) }).includes('record-invalid'))
})

test('a plan lists it only in yolo', () => {
  const plan = fixture('plan-pass')
  const listed = (mode) => ({
    ...plan,
    files: [
      ...plan.files.filter(({ path }) => !path.endsWith('pull-requests.json') && !path.endsWith('/mode')),
      file(`${folder}/pull-requests.json`, null, JSON.stringify({ all: chunksIn(plan), 'review-fixes': [] })),
      file(`${folder}/mode`, null, mode),
    ],
  })
  const chunksIn = ({ files }) => files.filter(({ path }) => path.startsWith(`${folder}/tasks/`)).map(({ path }) => path.slice(`${folder}/tasks/`.length, -3))
  assert.deepEqual(checkPr(listed(yolo)), { ok: true, failures: [] })
  assert.deepEqual(rulesOf(listed('{"mode": "standard"}\n')), ['steps-not-planned'])
})

test('only the entry for the fixes may hold no step', () => {
  assert.deepEqual(parseSteps('{"steps":[]}', 'review-fixes'), [])
  assert.throws(() => parseSteps('{"steps":[]}', 'login'))
  assert.throws(() => parseGrouping('{"login":["01-a"],"other":[]}'))
  assert.throws(() => parseGrouping('{"review-fixes":[]}'))
})
