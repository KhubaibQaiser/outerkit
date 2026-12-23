import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import plugin from '../index.mjs'

const NAME = '/^use(Layout)?Effect$/'
const selectors = [
  `ImportDeclaration[source.value='react'] > ImportSpecifier[imported.name=${NAME}]`,
  `MemberExpression[property.name=${NAME}]`,
  `MemberExpression[property.value=${NAME}]`,
  `VariableDeclarator[init.name='React'] > ObjectPattern > Property[key.name=${NAME}]`,
  `VariableDeclarator[init.callee.name='require'][init.arguments.0.value='react'] > ObjectPattern > Property[key.name=${NAME}]`,
]
const config = [
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { outerkit: plugin },
    rules: {
      'no-restricted-syntax': ['error', ...selectors],
      'outerkit/no-unnamed-effect': 'error',
      'outerkit/effect-needs-outside-system': 'error',
    },
  },
  { files: ['**/use-*.ts'], rules: { 'no-restricted-syntax': 'off' } },
]
const reports = (code, filename) => new Linter().verify(code, config, { filename }).map(({ ruleId, line }) => `${line} ${ruleId}`)

const hook = (effect, imports = "import React, { useState } from 'react'") =>
  `${imports}\nexport function useCard(a) {\n  const [v, setV] = useState()\n  ${effect}\n}`

test('an unnamed bad effect in a hook file gets the naming message only, then this one once named', () => {
  assert.deepEqual(reports(hook('React.useEffect(() => { setV(a) }, [a])'), 'use-card.ts'), ['4 outerkit/no-unnamed-effect'])
  assert.deepEqual(reports(hook('React.useEffect(function copy() { setV(a) }, [a])'), 'use-card.ts'), ['4 outerkit/effect-needs-outside-system'])
})

test('outside hook files a line the selectors report gets no second message', () => {
  assert.deepEqual(reports(hook('React.useEffect(() => { setV(a) }, [a])'), 'card.tsx'), ['4 no-restricted-syntax'])
  const sameLine = "import { useEffect, useState } from 'react'; const C = (a) => { const [v, setV] = useState(); useEffect(() => setV(a), [a]) }"
  assert.deepEqual(reports(sameLine, 'card.tsx'), ['1 no-restricted-syntax'])
})

test('a call on a line of its own gets this message beside the import line the selectors report', () => {
  const imports = "import { useEffect, useState } from 'react'"
  assert.deepEqual(reports(hook('useEffect(() => { setV(a) }, [a])', imports), 'card.tsx'), [
    '1 no-restricted-syntax',
    '4 outerkit/effect-needs-outside-system',
  ])
})
