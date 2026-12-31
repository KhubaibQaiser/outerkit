import '../plugins/khubaib/lib/test-temp.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkPr } from './check.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const plan = JSON.parse(readFileSync(join(here, 'fixtures', 'plan-pass.json'), 'utf8'))
const outside = { ...plan, record: null }
const record = { v: 1, kind: 'allowance', pr: plan.pr.number, head: plan.pr.head, answeredBy: 'T3 Code Desktop', at: '2026-01-02T03:04:05Z', run: 'run-1' }
const allowed = (changes, extra = {}) => checkPr({ ...outside, ...extra, allowance: JSON.stringify({ ...record, ...changes }) })

test('an allowance for this pull request and this commit lets it pass', () => {
  const result = allowed({})
  assert.equal(result.ok, true)
  assert.equal(result.allowed, true)
  assert.deepEqual(result.failures.map(({ rule }) => rule), ['no-record-no-allowance'])
  assert.equal(allowed({}, { files: [...plan.files, { path: 'gate/check.mjs', mode: '100644', base: 'a', head: 'b' }] }).ok, true)
})

test('the answer counts on the pull requests of its account, an approving review on the others', () => {
  const answer = JSON.stringify(record)
  const other = { ...outside, author: 'stranger' }
  assert.equal(checkPr({ ...outside, author: 'Owner', allowance: answer }).ok, true)
  assert.equal(checkPr({ ...other, approvedBy: 'owner' }).ok, true)
  for (const input of [{ ...other, allowance: answer }, { ...outside, approvedBy: 'someone' }]) {
    assert.equal(checkPr(input).ok, false)
  }
  for (const input of [{ ...outside, account: null, allowance: answer }, { ...other, account: null, approvedBy: 'owner' }]) {
    const result = checkPr(input)
    assert.equal(result.ok, false)
    assert.match(result.failures.at(-1).detail, /\.outerkit\/gate\.json/u)
  }
})

test('anything but an answer in the app for this commit allows nothing', () => {
  for (const [label, changes] of Object.entries({
    'another pull request': { pr: record.pr + 1 },
    'an older commit': { head: 'b'.repeat(40) },
    'an answer by command': { answeredBy: 't3 workflow signal' },
    'a store key': { answeredBy: 'outerkit-flow/allow/8' },
    'no time': { at: null },
    'no run': { run: '' },
    'another kind': { kind: 'plan' },
    'another version': { v: 2 },
    'an unknown key': { stageSkipped: true },
  })) {
    const result = allowed(changes)
    assert.equal(result.ok, false, label)
    assert.deepEqual(result.failures.map(({ rule }) => rule), ['no-record-no-allowance', 'allowance-invalid'], label)
  }
  for (const allowance of ['SECRET', '[]', '{"v":1}']) {
    const result = checkPr({ ...outside, allowance })
    assert.equal(result.ok, false, allowance)
    assert.doesNotMatch(JSON.stringify(result), /SECRET/u)
  }
})

test('a pull request that passes on its own needs and marks no allowance', () => {
  assert.deepEqual(checkPr({ ...plan, allowance: JSON.stringify({ ...record, head: 'b'.repeat(40) }) }), { ok: true, failures: [] })
})

test('an allowed pull request prints what was allowed and logs one line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'allow-'))
  const path = join(dir, 'pr.json')
  writeFileSync(path, JSON.stringify({ ...outside, allowance: JSON.stringify(record) }))
  const state = join(dir, 'state')
  const run = spawnSync(process.execPath, [join(here, 'gate.mjs'), 'check', '--pr', path], { encoding: 'utf8', env: { ...process.env, OUTERKIT_STATE_DIR: state } })
  assert.equal(run.status, 0, run.stderr)
  assert.match(run.stdout, /^no-record-no-allowance: [^\n]+\nallowed by your allowance for this commit\n$/u)
  const lines = readFileSync(join(state, 'events.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.deepEqual(lines.map(({ hook, decision, rule }) => `${decision} ${hook} ${rule}`), [`allowance gate allowance:${plan.pr.work}`])
})

test('a comment that does not count is named', () => {
  const result = checkPr({ ...outside, ignoredBy: 'teammate' })
  assert.equal(result.ok, false)
  assert.match(result.failures.at(-1).detail, /teammate.*only owner/u)
  assert.match(checkPr({ ...outside, author: 'stranger', ignoredBy: 'owner' }).failures.at(-1).detail, /approving review/u)
})
