import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, describe, it } from 'node:test'

import outerkit from '../../lint-plugin/index.mjs'
import shared from '../index.mjs'

const require = createRequire(new URL('../../lint-plugin/package.json', import.meta.url))
const { ESLint } = require('eslint')
const cli = join(dirname(require.resolve('eslint/package.json')), 'bin', 'eslint.js')

const rules = { 'no-debugger': 'error', 'no-undef': 'error', 'outerkit/one-component-per-file': 'error', 'outerkit/no-unnamed-effect': 'error' }
const languageOptions = { parserOptions: { ecmaFeatures: { jsx: true } } }
const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: [...shared, { files: ['**/*.jsx', '**/use-*.ts'], plugins: { outerkit }, languageOptions, rules }] })

const folder = mkdtempSync(join(tmpdir(), 'disables-'))
after(() => rmSync(folder, { recursive: true, force: true }))
const url = (path) => new URL(path, import.meta.url).href
writeFileSync(
  join(folder, 'eslint.config.mjs'),
  `import outerkit from '${url('../../lint-plugin/index.mjs')}'
import shared from '${url('../index.mjs')}'
export default [...shared, { files: ['**/*.jsx', '**/use-*.ts'], plugins: { outerkit }, languageOptions: ${JSON.stringify(languageOptions)}, rules: ${JSON.stringify(rules)} }]
`,
)

const run = (code, name = 'a.jsx') =>
  spawnSync(process.execPath, [cli, '--max-warnings', '0', '--stdin', '--stdin-filename', name], { cwd: folder, input: code, encoding: 'utf8' })

const two = 'export function A() {}\nfunction B() {}\n'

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
  for (const [name, code, rule, file = 'a.jsx'] of traps) {
    it(`still reports the violation under ${name}`, async () => {
      const [result] = await eslint.lintText(code, { filePath: file })
      const found = result.messages.filter((message) => message.ruleId === rule)
      assert.deepEqual(found.map((message) => message.severity), [2])
      assert.ok(result.warningCount > 0, 'the comment itself is reported')
    })

    it(`fails the lint run under ${name}`, () => {
      assert.equal(run(code, file).status, 1)
    })
  }

  it('fails the run for a comment with nothing to report under it', () => {
    const clean = run('export const a = 1\n')
    assert.equal(clean.status, 0, clean.stdout + clean.stderr)
    const commented = run('/* eslint-disable */\nexport const a = 1\n')
    assert.equal(commented.status, 1, commented.stdout + commented.stderr)
    assert.match(commented.stdout, /noInlineConfig/)
  })
})
