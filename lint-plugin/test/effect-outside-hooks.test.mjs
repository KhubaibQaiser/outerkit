import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import noUnnamedEffect from '../rules/no-unnamed-effect.mjs'

const EFFECTS = ['useEffect', 'useLayoutEffect']
const NAME = '/^use(Layout)?Effect$/'

const byImports = { 'no-restricted-imports': ['error', { paths: [{ name: 'react', importNames: EFFECTS }] }] }
const byProperties = { 'no-restricted-properties': ['error', ...EFFECTS.map((property) => ({ object: 'React', property }))] }
const fromReact = (declaration, kind) => `${declaration}[source.value='react'][${kind}!='type']`
const recommendedSelectors = [
  ...['name', 'value'].map(
    (key) => `${fromReact('ImportDeclaration', 'importKind')} > ImportSpecifier[importKind!='type'][imported.${key}=${NAME}]`,
  ),
  ...['name', 'value'].map(
    (key) => `${fromReact('ExportNamedDeclaration', 'exportKind')} > ExportSpecifier[exportKind!='type'][local.${key}=${NAME}]`,
  ),
  `${fromReact('ExportAllDeclaration', 'exportKind')}[exported=null]`,
]
const recommended = {
  'no-restricted-properties': ['error', ...EFFECTS.map((property) => ({ property }))],
  'no-restricted-syntax': ['error', ...recommendedSelectors],
}

const inHookFiles = {
  'no-restricted-properties': 'off',
  'no-restricted-syntax': [
    'error',
    ...recommendedSelectors.filter((selector) => selector.startsWith('Export')),
    `ExportNamedDeclaration[source=null][exportKind!='type'] > ExportSpecifier[exportKind!='type'][local.name=${NAME}]`,
    `ExportDefaultDeclaration > Identifier.declaration[name=${NAME}]`,
    `ExportDefaultDeclaration > MemberExpression.declaration[property.name=${NAME}]`,
    `ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > Identifier.init[name=${NAME}]`,
    `ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > MemberExpression.init[property.name=${NAME}]`,
    `ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > ObjectPattern > Property[key.name=${NAME}]`,
  ],
}

const bySelectorsAlone = {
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
  namespaceDestructured: "import * as R from 'react'\nconst { useEffect } = R\nuseEffect(run)",
  parameterDestructured: "import('react').then(({ useEffect }) => useEffect(run))",
  quotedImport: "import { \"useEffect\" as e } from 'react'\ne(run)",
  reexport: "export { useEffect } from 'react'",
  renamedReexport: "export { useLayoutEffect as run } from 'react'",
  quotedReexport: 'export { "useEffect" as run } from \'react\'',
  reexportAll: "export * from 'react'",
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

const without = (...names) => Object.keys(forms).filter((form) => !names.includes(form))

test('the recommended setup reports every form once', () => {
  assert.deepEqual(caughtBy(recommended), Object.keys(forms))
  for (const [form, code] of Object.entries(forms)) assert.equal(lint(recommended, code).length, 1, form)
})

test('the recommended setup reports the same forms in a JavaScript file', () => {
  for (const [form, code] of Object.entries(forms)) {
    const messages = new Linter().verify(code, { files: ['**/*.mjs'], rules: recommended }, { filename: 'card.mjs' })
    assert.equal(messages.length, 1, form)
  }
})

const harmless = [
  "import type { useEffect } from 'react'\nexport type Effect = typeof useEffect",
  "import { type useLayoutEffect, useState } from 'react'\nexport type Effect = typeof useLayoutEffect\nuseState(0)",
  "export type { useEffect } from 'react'",
  "export { type useEffect } from 'react'",
  "export type * from 'react'",
  "export * as R from 'react'",
  "export * from './react'",
  "export { useEffect } from './fake'",
  "import { useEffect } from './fake'\nuseEffect(run)",
  "import * as React from 'react'\nReact.useState(0)",
  "import React from 'react'\nReact.useEffectEvent(run)",
  "import { useEffectEvent, useInsertionEffect } from 'react'\nexport { useState } from 'react'",
  "import { reuseEffect } from 'react'\nexport { misuseEffect } from 'react'",
  'store.reuseEffect(run)\nstore.useEffects(run)\nstore.useLayoutEffectOnce(run)',
]

test('the recommended setup leaves types, other hooks and other modules alone', () => {
  for (const code of harmless) assert.deepEqual(lint(recommended, code), [], code)
})

test('the recommended setup reports an effect name taken from any object', () => {
  assert.equal(lint(recommended, 'store.useEffect(run)').length, 1)
  assert.equal(lint(recommended, 'const { useEffect } = store').length, 1)
})

test('an effect reached through export * as R is reported where it is used', () => {
  assert.equal(lint(recommended, "import { R } from './react'\nR.useEffect(run)").length, 1)
  assert.equal(lint(recommended, "import { R } from './react'\nconst { useEffect } = R").length, 1)
})

test('five syntax selectors alone miss rebound, imported and re-exported forms', () => {
  assert.deepEqual(
    caughtBy(bySelectorsAlone),
    without('destructuredFromAlias', 'dynamicImport', 'namespaceDestructured', 'parameterDestructured', 'quotedImport', 'reexport', 'renamedReexport', 'quotedReexport', 'reexportAll'),
  )
  const code = "const { useEffect } = require('preact/hooks')\nconst { useLayoutEffect } = load('react')\nReact.useEffectEvent(run)\nimport { useEffect as fake } from './fake'\nconst { useState } = React\nconst { useMemo } = require('react')"
  assert.deepEqual(lint(bySelectorsAlone, code), [])
})

test('no-restricted-imports misses member access and require', () => {
  assert.deepEqual(caughtBy(byImports), ['named', 'layout', 'alias', 'namespace', 'namespaceDestructured', 'quotedImport', 'reexport', 'renamedReexport', 'quotedReexport', 'reexportAll'])
})

test('no-restricted-properties limited to React only sees an object named React', () => {
  assert.deepEqual(caughtBy(byProperties), ['defaultImport', 'globalReact', 'destructured', 'computed'])
})

test('no-restricted-imports also reports a namespace import that uses no effect', () => {
  assert.equal(lint(byImports, "import * as React from 'react'\nReact.useState(0)").length, 1)
})

const together = [
  { files: ['**/*.{ts,tsx}'], ...parser, plugins: { outerkit: { rules: { 'no-unnamed-effect': noUnnamedEffect } } } },
  { files: ['**/*.{ts,tsx}'], rules: { ...recommended, 'outerkit/no-unnamed-effect': 'error' } },
  { files: ['**/use-*.ts'], rules: inHookFiles },
]

const reports = (code, filename) =>
  new Linter().verify(code, together, { filename }).map(({ ruleId, line }) => `${line} ${ruleId}`)

test('a line gets one message, from the rule that owns the file', () => {
  const code = "import React from 'react'\nReact.useEffect(() => {})\nReact.useLayoutEffect(function () {})"
  assert.deepEqual(reports(code, 'contact-card.tsx'), ['2 no-restricted-properties', '3 no-restricted-properties'])
  assert.deepEqual(reports(code, 'utils.ts'), ['2 no-restricted-properties', '3 no-restricted-properties'])
  assert.deepEqual(reports(code, 'use-contact-list.tsx'), ['2 no-restricted-properties', '3 no-restricted-properties'])
  assert.deepEqual(reports(code, 'use-contact-list.ts'), ['2 outerkit/no-unnamed-effect', '3 outerkit/no-unnamed-effect'])
})

test('a named effect passes in a hook file and still fails anywhere else', () => {
  const code = "import { useEffect } from 'react'\nuseEffect(function syncTitle() {})"
  assert.deepEqual(reports(code, 'use-title.ts'), [])
  assert.deepEqual(reports(code, 'title.tsx'), ['1 no-restricted-syntax'])
})

const imported = "import React, { useEffect, useLayoutEffect } from 'react'\n"
const handedOn = [
  "export { useEffect } from 'react'",
  "export { useLayoutEffect as run } from 'react'",
  "export * from 'react'",
  `${imported}export { useEffect }`,
  `${imported}export { useLayoutEffect as useMount }`,
  `${imported}export default useEffect`,
  `${imported}export default React.useLayoutEffect`,
  `${imported}export const useMount = useEffect`,
  `${imported}export const useMount = React.useEffect`,
  `${imported}export const { useEffect: useMount } = React`,
]

test('a hook file cannot hand the effect hooks on', () => {
  for (const code of handedOn) assert.deepEqual(reports(code, 'use-mount.ts').map((line) => line.split(' ')[1]), ['no-restricted-syntax'], code)
})

const hookFiles = [
  `${imported}export function useTitle(title) { useEffect(function syncTitle() { document.title = title }, [title]) }`,
  `${imported}export const useTitle = () => { useLayoutEffect(function measure() {}) }`,
  `${imported}export default function useTitle() { React.useEffect(function syncTitle() {}) }`,
  `${imported}const useTitle = () => {}\nexport { useTitle }\nexport default useTitle`,
  "import type { useEffect } from 'react'\nexport type { useEffect }",
  "import { type useEffect } from 'react'\nexport { type useEffect }",
  "export { useEffect } from './fake'",
  'export default Math.max',
  'export const now = Date.now',
  'export const useEffect = Date.now',
  "import { useState } from 'react'\nexport const [useMount, value] = [useState, store.useEffects]\nexport const { useState: useValue } = React",
]

test('a normal hook file passes', () => {
  for (const code of hookFiles) assert.deepEqual(reports(code, 'use-title.ts'), [], code)
})

test('what a hook file can still hand on', () => {
  const missed = [
    "import { useEffect as run } from 'react'\nexport { run }",
    "import { useEffect } from 'react'\nconst useMount = useEffect\nexport { useMount }",
    "import { useEffect } from 'react'\nexport const hooks = { useEffect }",
    "import { useEffect } from 'react'\nexport default useEffect as typeof useEffect",
    "export * as R from 'react'",
    `${imported}export const useMount = onServer ? useEffect : useLayoutEffect`,
    `${imported}export const useMount = custom || useEffect`,
    `${imported}export const useMount = React['useEffect']`,
    `${imported}export const useMount = useEffect.bind(null)`,
    `${imported}export const [useMount] = [useEffect]`,
    `${imported}export function getEffect() { return useEffect }`,
    `${imported}export let useMount\nuseMount = useEffect`,
  ]
  for (const code of missed) assert.deepEqual(reports(code, 'use-mount.ts'), [], code)
})
