import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../../', import.meta.url))

const probePlugin = `const probe = {
  meta: { docs: { description: 'd' }, messages: { m: 'm' } },
  create: (context) => ({
    JSXIdentifier: (node) => {
      if (node.name === 'Foo') context.report({ node, messageId: 'm' })
    },
  }),
}

export default { meta: { name: 'eslint-plugin-outerkit' }, rules: { probe } }
`

const passing = `export const valid = ['const a: number = <Bar />']
export const invalid = [{ code: 'const a: number = <Foo />', errors: [{ messageId: 'm' }] }]
`

const failing = `export const valid = ['const a: number = <Foo />']
export const invalid = [{ code: 'const a: number = <Foo />', errors: [{ messageId: 'm' }] }]
`

function runRegistryWith(t, cases) {
  const root = mkdtempSync(join(tmpdir(), 'outerkit-harness-'))
  t.after(() => rmSync(root, { recursive: true }))
  const plugin = join(root, 'lint-plugin')
  mkdirSync(join(plugin, 'test', 'cases'), { recursive: true })
  cpSync(join(repo, 'lint-config'), join(root, 'lint-config'), { recursive: true })
  for (const file of ['harness.mjs', 'registry.test.mjs']) {
    cpSync(join(repo, 'lint-plugin', 'test', file), join(plugin, 'test', file))
  }
  symlinkSync(join(repo, 'lint-plugin', 'node_modules'), join(plugin, 'node_modules'))
  writeFileSync(join(plugin, 'index.mjs'), probePlugin)
  writeFileSync(join(plugin, 'test', 'cases', 'probe.mjs'), cases)
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  return spawnSync(process.execPath, ['--test', 'test/registry.test.mjs'], { cwd: plugin, env, encoding: 'utf8' })
}

test('the registry passes a rule whose TSX cases are right', (t) => {
  const run = runRegistryWith(t, passing)
  assert.equal(run.status, 0, run.stdout + run.stderr)
})

test('the registry fails a rule whose TSX case is wrong', (t) => {
  const run = runRegistryWith(t, failing)
  assert.equal(run.status, 1, run.stdout + run.stderr)
  assert.match(run.stdout, /Should have no errors but had 1/)
})
