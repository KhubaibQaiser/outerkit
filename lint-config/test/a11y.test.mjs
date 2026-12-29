import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, describe, it } from 'node:test'

import { a11yCases } from './cases.mjs'
import { install } from './project.mjs'

const project = await install({ 'eslint-config-next': '16.5.3', next: '16.5.3' })
after(project.remove)

const { outerkit, ruleIds, require } = project
const next = require('eslint-config-next')
const jsxA11y = next.find((entry) => entry.plugins?.['jsx-a11y']).plugins['jsx-a11y']

const isA11y = (id) => id.startsWith('jsx-a11y')
const a11yIds = async (config, code, path = 'a.tsx') => (await ruleIds(config, path, code)).filter(isA11y).sort()

const native = `export function A(props) {
  return <>
    <View role="summary" />
    <View role="slider" accessibilityRole="adjustable" aria-label="Weight" />
    <TextInput autoFocus aria-label="Name" />
    <Modal autoFocus />
    <Pressable role="button" onPress={props.go} onHoverIn={props.go} />
    <Text role="link" onPress={props.go} />
    <View onClick={props.go} onMouseOver={props.go} />
    <Image source={props.source} />
    <View aria-live="polite" aria-busy aria-modal aria-checked="mixed" aria-hidden />
  </>
}
`

describe('React Native and Expo', () => {
  const expo = outerkit({ tailwind: false, framework: 'expo' })

  it('reports nothing on native components', async () => {
    assert.deepEqual(await a11yIds(expo, native), [])
  })

  it('still checks DOM elements in a web file', async () => {
    const code = 'export function A() { return <><img src="a.png" /><input autoFocus /><div role="datepicker" /></> }\n'
    assert.deepEqual(await a11yIds(expo, code, 'a.web.tsx'), ['jsx-a11y-x/alt-text', 'jsx-a11y-x/aria-role', 'jsx-a11y-x/no-autofocus'])
  })

  it('reports autoFocus on a custom component outside expo', async () => {
    const code = 'export function A() { return <TextField autoFocus /> }\n'
    assert.deepEqual(await a11yIds(outerkit({ tailwind: false }), code), ['jsx-a11y-x/no-autofocus'])
  })
})

describe('aria-selected, which React Native allows with any role', () => {
  const code = 'export function A() { return <Pressable role="button" aria-selected /> }\n'
  const reported = ['jsx-a11y-x/role-supports-aria-props']

  for (const [framework, path, expected] of [
    ['expo', 'a.tsx', []],
    ['expo', 'a.native.tsx', []],
    ['expo', 'a.web.tsx', reported],
    [undefined, 'a.tsx', reported],
    [undefined, 'a.native.tsx', reported],
    [undefined, 'a.web.tsx', reported],
  ]) {
    it(`${expected.length ? 'is reported' : 'passes'} in ${path} ${framework ? 'under expo' : 'without a framework'}`, async () => {
      assert.deepEqual(await a11yIds(outerkit({ tailwind: false, framework }), code, path), expected)
    })
  }

  it('is left to the project outside the chosen folders', async () => {
    const own = { files: ['**/*.tsx'], languageOptions: { parser: project.tseslint.parser }, plugins: { 'jsx-a11y-x': require('eslint-plugin-jsx-a11y-x').default }, rules: { 'jsx-a11y-x/role-supports-aria-props': 'error' } }
    const config = [own, ...outerkit({ tailwind: false, framework: 'expo', files: ['inside/**'] })]
    assert.deepEqual(await a11yIds(config, code, 'outside/a.tsx'), reported)
    assert.deepEqual(await a11yIds(config, code, 'inside/a.tsx'), [])
  })
})

describe('what the package declares and keeps', () => {
  it('keeps the options of the recommended set', async () => {
    const code = 'export function A() { return <div role="tabpanel" tabIndex={0} /> }\n'
    assert.deepEqual(await a11yIds(outerkit({ tailwind: false }), code), [])
  })

  it('asks the project for eslint-plugin-jsx-a11y-x', () => {
    const { peerDependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    assert.equal(peerDependencies['eslint-plugin-jsx-a11y-x'], '^0.2.1')
  })
})

const flawed = `export function A(props) {
  return <>
    <img src="a.png" />
    <div aria-labeledby="a" />
    <div aria-hidden="yes" />
    <meta aria-hidden="false" />
    <div role="checkbox" tabIndex={0} />
    <a href="/a" aria-checked="true">Docs</a>
    <label>Unit</label>
  </>
}
`
const once = ['alt-text', 'aria-props', 'aria-proptypes', 'aria-unsupported-elements', 'label-has-associated-control', 'role-has-required-aria-props', 'role-supports-aria-props']
  .map((rule) => `jsx-a11y-x/${rule}`)
  .sort()

describe('beside eslint-config-next', () => {
  const config = [...next, ...outerkit({ tailwind: false, framework: 'next' })]

  it('reports each problem once', async () => {
    assert.deepEqual(await a11yIds(config, flawed), once)
  })

  it('keeps the check of next/image', async () => {
    const code = "import Image from 'next/image'\nexport function A() { return <Image src=\"/a.png\" width={1} height={1} /> }\n"
    assert.deepEqual(await a11yIds(config, code), ['jsx-a11y-x/alt-text'])
  })

  it('leaves the folders outerkit does not cover to next', async () => {
    const limited = [...next, ...outerkit({ tailwind: false, framework: 'next', files: ['inside/**'] })]
    assert.deepEqual(await a11yIds(limited, 'export function A() { return <img src="a.png" /> }\n'), ['jsx-a11y/alt-text'])
  })
})

describe('beside eslint-plugin-jsx-a11y', () => {
  it('reports each problem once with its recommended set', async () => {
    const config = [jsxA11y.flatConfigs.recommended, ...outerkit({ tailwind: false })]
    assert.deepEqual(await a11yIds(config, flawed), once)
  })

  it('turns off the old rule for every rule it switches on', () => {
    const levels = Object.fromEntries(outerkit({ tailwind: false }).flatMap((entry) => Object.entries(entry.rules ?? {})))
    for (const [id] of a11yCases) assert.equal(levels[id.replace('jsx-a11y-x/', 'jsx-a11y/')], 'off', id)
  })
})
