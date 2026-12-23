import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import config from '../../lint-config/index.mjs'
import plugin from '../index.mjs'
import { findGaps, runRules } from './harness.mjs'

const casesDir = fileURLToPath(new URL('./cases/', import.meta.url))
const documented = { meta: { docs: { description: 'd' }, messages: { m: 'm' } } }

const tempDir = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'outerkit-cases-'))
  t.after(() => rmSync(dir, { recursive: true }))
  return dir
}

test('the plugin is named eslint-plugin-outerkit', () => {
  assert.equal(plugin.meta.name, 'eslint-plugin-outerkit')
})

test('the shared config is a flat config array', () => {
  assert.ok(Array.isArray(config))
})

test('every rule has a description, messages and both kinds of case', async () => {
  assert.deepEqual(await findGaps(plugin.rules, casesDir), [])
})

test('a rule with no cases file, description or messages is reported', async (t) => {
  assert.deepEqual(await findGaps({ absent: {} }, tempDir(t)), [
    'absent: no meta.docs.description',
    'absent: no meta.messages',
    'absent: no cases file',
  ])
})

test('a cases file with an empty or missing list is reported', async (t) => {
  const dir = tempDir(t)
  writeFileSync(join(dir, 'probe.mjs'), 'export const valid = []\n')
  assert.deepEqual(await findGaps({ probe: documented }, dir), ['probe: no valid case', 'probe: no invalid case'])
})

test('a cases file with no rule of its name is reported', async (t) => {
  const dir = tempDir(t)
  writeFileSync(join(dir, 'typo.mjs'), 'export const valid = []\n')
  assert.deepEqual(await findGaps({}, dir), ['typo: cases file with no rule'])
})

test('a missing cases folder with no rules is not a gap', async (t) => {
  assert.deepEqual(await findGaps({}, join(tempDir(t), 'cases')), [])
})

await runRules(plugin.rules, casesDir)
