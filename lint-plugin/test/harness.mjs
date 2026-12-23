import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'
import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
})

const casesFile = (casesDir, name) => join(casesDir, `${name}.mjs`)
const loadCases = (file) => import(pathToFileURL(file).href)

export async function findGaps(rules, casesDir) {
  const gaps = []
  for (const [name, rule] of Object.entries(rules)) {
    if (!rule.meta?.docs?.description) gaps.push(`${name}: no meta.docs.description`)
    if (!rule.meta?.messages) gaps.push(`${name}: no meta.messages`)
    const file = casesFile(casesDir, name)
    if (!existsSync(file)) {
      gaps.push(`${name}: no cases file`)
      continue
    }
    const cases = await loadCases(file)
    for (const kind of ['valid', 'invalid']) {
      if (!cases[kind]?.length) gaps.push(`${name}: no ${kind} case`)
    }
  }
  const files = existsSync(casesDir) ? readdirSync(casesDir) : []
  for (const file of files.filter((file) => file.endsWith('.mjs'))) {
    const name = file.slice(0, -'.mjs'.length)
    if (!Object.hasOwn(rules, name)) gaps.push(`${name}: cases file with no rule`)
  }
  return gaps
}

export async function runRules(rules, casesDir) {
  for (const [name, rule] of Object.entries(rules)) {
    const file = casesFile(casesDir, name)
    if (!existsSync(file)) continue
    const { valid, invalid } = await loadCases(file)
    tester.run(name, rule, { valid, invalid })
  }
}
