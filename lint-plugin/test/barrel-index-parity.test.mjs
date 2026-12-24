import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { analyze, newViolations } from '../../plugins/khubaib/skills/react-practices/scripts/react-practices.mjs'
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

for (const { name, files, message, guard: guardMessage = /package\.json is not valid JSON/ } of broken) {
  test(`${guardMessage ? 'guard and lint rule both fail' : 'only the lint rule fails'} on ${name}`, (t) => {
    const root = repoWith(t, files)
    if (guardMessage) assert.throws(() => guard(root, 'index.ts', files['index.ts']), guardMessage)
    else assert.equal(guard(root, 'index.ts', files['index.ts']), true)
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

test('only the lint rule fails on a package.json that is a link to itself', (t) => {
  const root = repoWith(t, { 'index.ts': '' })
  symlinkSync('package.json', join(root, 'package.json'))
  const code = "export * from './x';\n"
  assert.equal(guard(root, 'index.ts', code), true)
  assert.throws(() => lint(root, 'index.ts', code), /cannot read .*package\.json .*ELOOP/)
})

test('a new re-export in an existing barrel passes the guard and fails the lint rule', (t) => {
  const root = repoWith(t, {})
  const before = "export * from './a';\n"
  const after = `${before}export * from './b';\n`
  const file = join(root, 'index.ts')
  assert.deepEqual(newViolations(file, before, after, file).filter((violation) => violation.rule === 'barrel-index'), [])
  assert.equal(lint(root, 'index.ts', after), true)
})

test('a file with no package.json and no git folder above it is judged, and the search ends', () => {
  const script = `
    import { Linter } from 'eslint'
    import plugin from './index.mjs'
    const config = { files: ['**/*.js'], plugins: { outerkit: plugin }, rules: { '${RULE}': 'error' } }
    const found = new Linter({ cwd: '/' }).verify("export * from './x'", config, { filename: '/outerkit-none/index.js' })
    process.stdout.write(String(found.length))
  `
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
    timeout: 20000,
  })
  assert.equal(run.stdout, '1', run.stderr || String(run.error))
})

test('the file on disk is judged, not the name a processor gives a block', (t) => {
  const root = repoWith(t, {})
  const processor = { preprocess: (text) => [{ text, filename: '0.ts' }], postprocess: (messages) => messages.flat() }
  const found = new Linter({ cwd: root }).verify("export * from './x';\n", [config, { files: ['**/*.ts'], processor }], {
    filename: join(root, 'index.ts'),
    filterCodeBlock: () => true,
  })
  assert.deepEqual(found.map((message) => message.ruleId), [RULE])
})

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
