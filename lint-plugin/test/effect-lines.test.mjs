import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import plugin from '../index.mjs'

const EFFECTS = ['useEffect', 'useLayoutEffect']
const NAME = '/^use(Layout)?Effect$/'
const imports = ['name', 'value'].map((key) => `ImportDeclaration[source.value='react'] > ImportSpecifier[imported.${key}=${NAME}]`)
const config = [
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { outerkit: plugin },
    rules: {
      'no-restricted-properties': ['error', ...EFFECTS.map((property) => ({ property }))],
      'no-restricted-syntax': ['error', ...imports],
      'outerkit/no-unnamed-effect': 'error',
      'outerkit/effect-needs-outside-system': 'error',
    },
  },
  { files: ['**/use-*.ts'], rules: { 'no-restricted-syntax': 'off', 'no-restricted-properties': 'off' } },
]
const reports = (code, filename) => new Linter().verify(code, config, { filename }).map(({ ruleId, line }) => `${line} ${ruleId}`)

const hook = (effect, imports = "import React, { useState } from 'react'") =>
  `${imports}\nexport function useCard(a) {\n  const [v, setV] = useState()\n  ${effect}\n}`

test('an unnamed bad effect in a hook file gets the naming message only, then this one once named', () => {
  assert.deepEqual(reports(hook('React.useEffect(() => { setV(a) }, [a])'), 'use-card.ts'), ['4 outerkit/no-unnamed-effect'])
  assert.deepEqual(reports(hook('React.useEffect(function copy() { setV(a) }, [a])'), 'use-card.ts'), ['4 outerkit/effect-needs-outside-system'])
})

test('outside hook files a line the core rules report gets no second message', () => {
  assert.deepEqual(reports(hook('React.useEffect(() => { setV(a) }, [a])'), 'card.tsx'), ['4 no-restricted-properties'])
  const sameLine = "import { useEffect, useState } from 'react'; const C = (a) => { const [v, setV] = useState(); useEffect(() => setV(a), [a]) }"
  assert.deepEqual(reports(sameLine, 'card.tsx'), ['1 no-restricted-syntax'])
})

test('a call on a line of its own gets this message beside the import line the core rules report', () => {
  const imports = "import { useEffect, useState } from 'react'"
  assert.deepEqual(reports(hook('useEffect(() => { setV(a) }, [a])', imports), 'card.tsx'), [
    '1 no-restricted-syntax',
    '4 outerkit/effect-needs-outside-system',
  ])
})

test('a computed or quoted effect name on the line is left to the core rules too', () => {
  const imports = "import React, { useState } from 'react'"
  assert.deepEqual(reports(hook("React['useEffect']; useEffect(() => { setV(a) }, [a])", imports), 'card.tsx'), ['4 no-restricted-properties'])
  const quoted = "import { useState } from 'react'; const C = (a) => { const [v, setV] = useState(); e(() => setV(a), [a]) }; import { \"useEffect\" as e } from 'react'"
  assert.deepEqual(reports(quoted, 'card.tsx'), ['1 no-restricted-syntax'])
})
