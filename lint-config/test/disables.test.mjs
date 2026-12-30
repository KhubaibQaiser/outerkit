import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { after, describe, it } from 'node:test'

import { install } from './project.mjs'

const project = await install()
after(project.remove)

const two = 'export function A() {}\nexport function B() {}\n'
const config = `import outerkit from 'eslint-config-outerkit'
export default [
  ...outerkit({ tailwind: false }),
  { files: ['**/*.ts'], languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } },
  { files: ['**/*.jsx', '**/use-*.ts'], rules: { 'no-debugger': 'error', 'no-undef': 'error' } },
]
`

const lint = (code, name = 'a.jsx') => {
  const folder = project.folderWith({ 'eslint.config.mjs': config, [name]: code })
  const { status, stdout, stderr } = spawnSync(process.execPath, [project.cli, '--max-warnings', '0', '--format', 'json', name], { cwd: folder, encoding: 'utf8' })
  assert.doesNotMatch(stderr, /Oops/)
  return { status, stdout, messages: JSON.parse(stdout)[0].messages }
}

const traps = [
  ['eslint-disable-line', 'debugger // eslint-disable-line\n', 'no-debugger'],
  ['eslint-disable-line as a block', 'debugger /* eslint-disable-line no-debugger */\n', 'no-debugger'],
  ['eslint-disable-next-line', '// eslint-disable-next-line\ndebugger\n', 'no-debugger'],
  ['eslint-disable-next-line with a rule and a reason', '// eslint-disable-next-line no-debugger -- needed\ndebugger\n', 'no-debugger'],
  ['a block disable and its end', '/* eslint-disable */\ndebugger\n/* eslint-enable */\n', 'no-debugger'],
  ['an inline rule set to off', `/* eslint outerkit/one-component-per-file: off */\n${two}`, 'outerkit/one-component-per-file'],
  ['an inline effect rule set to off', '/* eslint outerkit/no-unnamed-effect: off */\nimport { useEffect } from \'react\'\nuseEffect(() => {}, [])\n', 'outerkit/no-unnamed-effect', 'use-a.ts'],
  ['an inline rule set to 0', '/* eslint no-debugger: 0 */\ndebugger\n', 'no-debugger'],
  ['an inline rule lowered to a warning', '/* eslint no-debugger: warn */\ndebugger\n', 'no-debugger'],
  ['a JSX comment', 'export const A = () => (\n  <p>\n    {/* eslint-disable-next-line */}\n    {eval((() => { debugger })())}\n  </p>\n)\n', 'no-debugger'],
  ['a global comment', '/* global missing */\nmissing()\n', 'no-undef'],
]

describe('the shared config refuses every inline lint comment', () => {
  for (const [name, code, rule, file] of traps) {
    it(`still reports the violation under ${name} and fails the run`, () => {
      const { status, messages } = lint(code, file)
      assert.deepEqual(messages.filter((message) => message.ruleId === rule).map((message) => message.severity), [2])
      assert.ok(messages.some((message) => message.severity === 1), 'the comment itself is reported')
      assert.equal(status, 1)
    })
  }

  it('fails the run for a comment with nothing to report under it', () => {
    const clean = lint('export const a = 1\n')
    assert.equal(clean.status, 0, clean.stdout)
    const commented = lint('/* eslint-disable */\nexport const a = 1\n')
    assert.equal(commented.status, 1, commented.stdout)
    assert.match(commented.stdout, /noInlineConfig/)
  })
})
