import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { analyze } from '../../plugins/khubaib/skills/react-practices/scripts/react-practices.mjs'
import plugin from '../index.mjs'
import { agree, broken, differ } from './barrel-index-parity.cases.mjs'

const RULE = 'outerkit/no-barrel-index'
const config = {
  files: ['**/*.{ts,tsx,js,jsx}'],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { outerkit: plugin },
  rules: { [RULE]: 'error' },
}

const repoWith = (t, files) => {
  const root = mkdtempSync(join(tmpdir(), 'outerkit-barrel-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const [name, text] of Object.entries({ '.git/HEAD': '', ...files })) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return root
}

const lint = (root, name, code) => {
  const messages = new Linter({ cwd: root }).verify(code, config, { filename: join(root, name) })
  for (const { ruleId, message } of messages) assert.equal(ruleId, RULE, message)
  return messages.length > 0
}

const guard = (root, name, code) =>
  analyze(code, join(root, name), join(root, name)).some((violation) => violation.rule === 'barrel-index')

for (const { name, files, verdicts } of agree) {
  test(`guard and lint rule agree: ${name}`, (t) => {
    const root = repoWith(t, files)
    for (const [file, reported] of Object.entries(verdicts)) {
      const verdict = { guard: guard(root, file, files[file]), lint: lint(root, file, files[file]) }
      assert.deepEqual(verdict, { guard: reported, lint: reported }, file)
    }
  })
}

for (const { name, files, message } of broken) {
  test(`guard and lint rule both fail on ${name}`, (t) => {
    const root = repoWith(t, files)
    assert.throws(() => guard(root, 'index.ts', files['index.ts']), /package\.json is not valid JSON/)
    assert.throws(() => lint(root, 'index.ts', files['index.ts']), message)
  })
}

for (const { name, code, why, ...expected } of differ) {
  test(`guard and lint rule differ on ${name}: ${why}`, (t) => {
    const root = repoWith(t, {})
    const verdict = { guard: guard(root, 'index.ts', code), lint: lint(root, 'index.ts', code) }
    assert.deepEqual(verdict, { guard: expected.guard, lint: expected.lint })
    assert.notEqual(verdict.guard, verdict.lint)
  })
}

test('a change to package.json is seen by the next lint in the same process', (t) => {
  const root = repoWith(t, { 'package.json': '{}', 'index.ts': '' })
  const code = "export * from './x';\n"
  const linter = () => lint(root, 'index.ts', code)
  assert.equal(linter(), true)
  writeFileSync(join(root, 'package.json'), '{ "main": "./index.ts" }')
  assert.equal(linter(), false)
  writeFileSync(join(root, 'package.json'), '{}')
  assert.equal(linter(), true)
})

test('a relative file name is read from the folder ESLint runs in', (t) => {
  const root = repoWith(t, { 'package.json': '{ "main": "./src/index.ts" }' })
  assert.deepEqual(new Linter({ cwd: root }).verify("export * from './x';\n", config, { filename: 'src/index.ts' }), [])
})

test('a folder of the path that is a file holds no package.json', (t) => {
  const root = repoWith(t, { p: '' })
  const code = "export * from './x';\n"
  assert.deepEqual({ guard: guard(root, 'p/index.ts', code), lint: lint(root, 'p/index.ts', code) }, { guard: true, lint: true })
})

test('a file that is not a barrel never reads package.json', (t) => {
  const root = repoWith(t, { 'package.json': '{' })
  assert.equal(lint(root, 'index.ts', 'export const a = 1;\n'), false)
  assert.equal(lint(root, 'card.ts', "export * from './x';\n"), false)
})
