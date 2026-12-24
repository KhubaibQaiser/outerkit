import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { findMultipleComponents } from '../../plugins/khubaib/skills/react-practices/scripts/react-practices.mjs'
import plugin from '../index.mjs'

const RULE = 'outerkit/one-component-per-file'
const config = {
  files: ['**/*.tsx'],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { outerkit: plugin },
  rules: { [RULE]: 'error' },
}

const file = (declaration) => `function First() {}\n${declaration}\n`
const guard = (code) => findMultipleComponents(code).includes('B')
const lint = (code) =>
  new Linter().verify(code, config, { filename: 'a.tsx' }).map(({ ruleId, message }) => {
    assert.equal(ruleId, RULE, message)
    return message
  }).length > 0

const prettierForward = `const B = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>((props, ref) => null)`

const agree = [
  ...['React.forwardRef', 'forwardRef'].flatMap((wrapper) => [
    [`const B = ${wrapper}<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((p, ref) => null)`, true],
    [prettierForward.replace('React.forwardRef', wrapper), true],
  ]),
  ...['React.memo', 'memo'].flatMap((wrapper) => [
    [`const B = ${wrapper}<React.FC<Props>>(First)`, true],
    [`const B = ${wrapper}<{ on: () => void }>(First)`, true],
  ]),
  ['const B = React_memo(First)', false],
  ['const B = observer(First)', false],
  ['const B = memoize(First)', false],
]

const differ = [
  ['const B = React\n  .memo(First)', false, true, 'The guard reads "React." only as one piece.'],
  ["import * as R from 'react'\nconst B = R.memo(First)", false, true, 'The guard does not follow the import.'],
  ['const B = memo < limit', true, false, 'The guard reads no further than the opening bracket.'],
]

for (const [declaration, expected] of agree) {
  test(`guard and lint rule agree on ${JSON.stringify(declaration)}`, () => {
    assert.deepEqual({ guard: guard(file(declaration)), lint: lint(file(declaration)) }, { guard: expected, lint: expected })
  })
}

for (const [declaration, guardVerdict, lintVerdict, why] of differ) {
  test(`guard and lint rule differ on ${JSON.stringify(declaration)}: ${why}`, () => {
    assert.deepEqual({ guard: guard(file(declaration)), lint: lint(file(declaration)) }, { guard: guardVerdict, lint: lintVerdict })
  })
}
