import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import noUnnamedEffect from '../rules/no-unnamed-effect.mjs'

const EFFECTS = ['useEffect', 'useLayoutEffect']
const NAME = '/^use(Layout)?Effect$/'

const byImports = { 'no-restricted-imports': ['error', { paths: [{ name: 'react', importNames: EFFECTS }] }] }
const byProperties = { 'no-restricted-properties': ['error', ...EFFECTS.map((property) => ({ object: 'React', property }))] }
const bySyntax = {
  'no-restricted-syntax': [
    'error',
    `ImportDeclaration[source.value='react'] > ImportSpecifier[imported.name=${NAME}]`,
    `MemberExpression[property.name=${NAME}]`,
    `MemberExpression[property.value=${NAME}]`,
    `VariableDeclarator[init.name='React'] > ObjectPattern > Property[key.name=${NAME}]`,
    `VariableDeclarator[init.callee.name='require'][init.arguments.0.value='react'] > ObjectPattern > Property[key.name=${NAME}]`,
  ],
}

const forms = {
  named: "import { useEffect } from 'react'\nuseEffect(run)",
  layout: "import { useLayoutEffect } from 'react'\nuseLayoutEffect(run)",
  alias: "import { useEffect as e } from 'react'\ne(run)",
  defaultImport: "import React from 'react'\nReact.useEffect(run)",
  globalReact: 'React.useLayoutEffect(run)',
  namespace: "import * as R from 'react'\nR.useEffect(run)",
  requireMember: "require('react').useEffect(run)",
  requireDestructured: "const { useEffect } = require('react')\nuseEffect(run)",
  requireNamespace: "const R = require('react')\nR.useEffect(run)",
  destructured: 'const { useEffect } = React\nuseEffect(run)',
  computed: "React['useEffect'](run)",
  destructuredFromAlias: "const R = require('react')\nconst { useEffect } = R\nuseEffect(run)",
  dynamicImport: "const { useEffect } = await import('react')\nuseEffect(run)",
}

const parser = { languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } } }
const lint = (rules, code, filename = 'card.tsx') =>
  new Linter().verify(code, { files: ['**/*.{ts,tsx}'], ...parser, rules }, { filename })

const caughtBy = (rules) =>
  Object.keys(forms).filter((form) => {
    const messages = lint(rules, forms[form])
    for (const { ruleId, message } of messages) assert.ok(ruleId, message)
    return messages.length > 0
  })

test('no-restricted-syntax with these selectors catches every form asked for, and these only', () => {
  assert.deepEqual(caughtBy(bySyntax), [
    'named',
    'layout',
    'alias',
    'defaultImport',
    'globalReact',
    'namespace',
    'requireMember',
    'requireDestructured',
    'requireNamespace',
    'destructured',
    'computed',
  ])
})

test('no-restricted-imports misses member access and require', () => {
  assert.deepEqual(caughtBy(byImports), ['named', 'layout', 'alias', 'namespace'])
})

test('no-restricted-properties only sees an object named React', () => {
  assert.deepEqual(caughtBy(byProperties), ['defaultImport', 'globalReact', 'destructured', 'computed'])
})

test('no-restricted-imports also reports a namespace import that uses no effect', () => {
  assert.equal(lint(byImports, "import * as React from 'react'\nReact.useState(0)").length, 1)
  assert.equal(lint(bySyntax, "import * as React from 'react'\nReact.useState(0)").length, 0)
})

test('the selectors report a property of that name on any object', () => {
  assert.equal(lint(bySyntax, 'store.useEffect(run)').length, 1)
  assert.equal(lint(bySyntax, 'store.reuseEffect(run)').length, 0)
})

test('the selectors leave other hooks and other modules alone', () => {
  const code = "import { useEffect } from './fake'\nimport { useInsertionEffect, useState } from 'react'\nuseEffect(run)"
  assert.deepEqual(lint(bySyntax, code), [])
})

const together = [
  { files: ['**/*.{ts,tsx}'], ...parser, plugins: { outerkit: { rules: { 'no-unnamed-effect': noUnnamedEffect } } } },
  { files: ['**/*.{ts,tsx}'], rules: { ...bySyntax, 'outerkit/no-unnamed-effect': 'error' } },
  { files: ['**/use-*.ts'], rules: { 'no-restricted-syntax': 'off' } },
]

const reports = (code, filename) =>
  new Linter().verify(code, together, { filename }).map(({ ruleId, line }) => `${line} ${ruleId}`)

test('a line gets one message, from the rule that owns the file', () => {
  const code = "import React from 'react'\nReact.useEffect(() => {})\nReact.useLayoutEffect(function () {})"
  assert.deepEqual(reports(code, 'contact-card.tsx'), ['2 no-restricted-syntax', '3 no-restricted-syntax'])
  assert.deepEqual(reports(code, 'utils.ts'), ['2 no-restricted-syntax', '3 no-restricted-syntax'])
  assert.deepEqual(reports(code, 'use-contact-list.tsx'), ['2 no-restricted-syntax', '3 no-restricted-syntax'])
  assert.deepEqual(reports(code, 'use-contact-list.ts'), ['2 outerkit/no-unnamed-effect', '3 outerkit/no-unnamed-effect'])
})

test('a named effect passes in a hook file and still fails anywhere else', () => {
  const code = "import { useEffect } from 'react'\nuseEffect(function syncTitle() {})"
  assert.deepEqual(reports(code, 'use-title.ts'), [])
  assert.deepEqual(reports(code, 'title.tsx'), ['1 no-restricted-syntax'])
})
