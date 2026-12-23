import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Linter } from 'eslint'
import betterTailwindcss from 'eslint-plugin-better-tailwindcss'
import tseslint from 'typescript-eslint'
import { findArbitraryClasses } from '../../plugins/khubaib/skills/react-practices/scripts/react-practices.mjs'
import { agree, differ } from './tailwind-parity.cases.mjs'

const RULE = 'better-tailwindcss/no-restricted-classes'
const restrict = [String.raw`\[([^\[\]]*?)\](?!:)`]

const linter = new Linter({ cwd: fileURLToPath(new URL('../', import.meta.url)) })
const config = {
  files: ['**/*.tsx'],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { 'better-tailwindcss': betterTailwindcss },
  rules: { [RULE]: ['error', { restrict }] },
}

const lintClasses = (code) =>
  linter.verify(code, config, { filename: 'a.tsx' }).map(({ ruleId, message }) => {
    assert.equal(ruleId, RULE, message)
    return /^Restricted class: "(.*)"\./.exec(message)[1]
  })

for (const { code, flagged } of agree) {
  test(`guard and lint rule agree on ${JSON.stringify(code)}`, () => {
    assert.deepEqual({ guard: findArbitraryClasses(code), lint: lintClasses(code) }, { guard: flagged, lint: flagged })
  })
}

for (const { code, guard, lint, why } of differ) {
  test(`guard and lint rule differ on ${JSON.stringify(code)}: ${why}`, () => {
    assert.notDeepEqual(guard, lint)
    assert.deepEqual({ guard: findArbitraryClasses(code), lint: lintClasses(code) }, { guard, lint })
  })
}
