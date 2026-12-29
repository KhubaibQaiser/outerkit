import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'

import { agree } from '../../lint-plugin/test/tailwind-parity.cases.mjs'
import { cases, compilerOptionRules, leftOff, tailwindCases } from './cases.mjs'
import { install, tailwindPackages } from './project.mjs'

const project = await install(tailwindPackages)
const bare = await install()
after(() => {
  project.remove()
  bare.remove()
})

const { outerkit, ruleIds, lint, tseslint } = project
const all = outerkit({ tailwind: true })

const switchedOn = (config) => config.flatMap((entry) => Object.entries(entry.rules ?? {})).filter(([, level]) => level !== 'off')

const configured = (config) => [...new Set(switchedOn(config).map(([rule]) => rule))].sort()

const unknownRules = (config) => {
  const plugins = Object.assign({}, ...config.map((entry) => entry.plugins ?? {}))
  return configured(config).filter((id) => {
    const slash = id.lastIndexOf('/')
    return !plugins[id.slice(0, slash)]?.rules[id.slice(slash + 1)]
  })
}

const idsIn = (found, path) => {
  assert.deepEqual(found[path].filter((message) => message.fatal), [], path)
  return found[path].map((message) => message.ruleId)
}

describe('the rules the config switches on', () => {
  const each = [...cases, ...tailwindCases]
  let found
  before(async () => {
    const files = each.flatMap(([, path, bad, good], index) => [
      [`${index}-bad/${path}`, bad],
      [`${index}-good/${path}`, good],
    ])
    found = await lint(all, Object.fromEntries(files))
  })

  it('has a case for every one, apart from the two that only judge compiler options', () => {
    const covered = [...cases, ...tailwindCases].map(([rule]) => rule)
    assert.deepEqual(configured(all), [...new Set([...covered, ...compilerOptionRules, 'outerkit-config/tailwind-installed'])].sort())
  })

  it('names only rules that exist', () => {
    assert.deepEqual(unknownRules(all), [])
    assert.deepEqual(unknownRules([...all, { rules: { 'outerkit/no-such-rule': 'error' } }]), ['outerkit/no-such-rule'])
  })

  it('are all errors', () => {
    const levels = switchedOn(all).map(([, level]) => [level].flat()[0])
    assert.deepEqual([...new Set(levels)], ['error'])
  })

  each.forEach(([rule, path, bad], index) => {
    it(`reports ${rule} in ${path}: ${bad.trim().split('\n').at(-1)}`, () => {
      assert.ok(idsIn(found, `${index}-bad/${path}`).includes(rule))
    })

    it(`passes clean code under ${rule} in ${path}`, () => {
      assert.ok(!idsIn(found, `${index}-good/${path}`).includes(rule))
    })
  })

  for (const [rule, path, code] of leftOff) {
    it(`leaves ${rule} to the project`, async () => {
      assert.ok(!configured(all).includes(rule))
      assert.ok(!(await ruleIds(all, path, code)).includes(rule))
    })
  }

  it('checks test files for the four extra kinds', async () => {
    const code = `import { forwardRef, useState } from 'react'
declare const text: string
// @ts-ignore
export const a = text as 'x'
export const A = forwardRef(function A(props, ref) { if (ref) { useState(1) } return <p /> })
`
    const found = await ruleIds(all, 'a.test.tsx', code)
    for (const rule of ['@typescript-eslint/no-unsafe-type-assertion', '@typescript-eslint/ban-ts-comment', 'react-hooks/rules-of-hooks', '@eslint-react/no-forward-ref']) {
      assert.ok(found.includes(rule), rule)
    }
  })
})

describe('the options', () => {
  const refused = [
    ['no options', undefined, /tailwind/],
    ['no tailwind', {}, /tailwind: true or tailwind: false/],
    ['a tailwind string', { tailwind: 'false' }, /tailwind: true or tailwind: false/],
    ['an unknown option', { tailwind: false, tailwnd: true }, /unknown option "tailwnd"/],
    ['a wrong framework', { tailwind: false, framework: 'remix' }, /framework/],
    ['options that are not an object', 'next', /options/],
    ['files that are not a list', { tailwind: false, files: 'src/**/*.ts' }, /files/],
    ['an empty list of files', { tailwind: false, files: [] }, /files/],
    ['a file entry that is not a string', { tailwind: false, files: [['src/**']] }, /files/],
    ['a folder name without a pattern', { tailwind: false, files: ['src'] }, /files/],
    ['a negated pattern', { tailwind: false, files: ['!src/**'] }, /files/],
  ]
  for (const [name, options, message] of refused) {
    it(`throws for ${name}`, () => {
      assert.throws(() => outerkit(options), message)
    })
  }
})

describe('chosen folders', () => {
  const code = '// eslint-disable-next-line\ndebugger\nexport default 1\n'
  const own = { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser }, rules: { 'no-debugger': 'error' } }

  for (const [name, files] of [
    ['a folder pattern', ['inside/**']],
    ['a file pattern', ['inside/**/*.ts']],
  ]) {
    it(`leaves every other folder alone, disable comments included, with ${name}`, async () => {
      const found = await lint([own, ...outerkit({ tailwind: false, files })], { 'inside/a.ts': code, 'outside/a.ts': code })
      const ids = (path) => found[path].filter((message) => message.severity === 2).map((message) => message.ruleId)
      assert.deepEqual(ids('inside/a.ts').sort(), ['import-x/no-default-export', 'no-debugger'])
      assert.deepEqual(found['outside/a.ts'], [])
    })
  }

  for (const framework of ['next', 'expo']) {
    it(`limits every entry under ${framework}`, () => {
      for (const entry of outerkit({ tailwind: true, framework, files: ['src/**'] })) {
        assert.ok(entry.files.every((pattern) => [pattern].flat()[0] === 'src/**'), entry.name)
      }
    })
  }
})

describe('named exports', () => {
  const code = 'export default function thing() {}\n'
  const rule = 'import-x/no-default-export'
  const nextFiles = [
    ...['page', 'layout', 'loading', 'error', 'not-found', 'forbidden', 'unauthorized', 'global-error', 'template', 'default'].map((name) => `app/a/${name}.tsx`),
    ...['opengraph-image', 'twitter-image', 'icon', 'apple-icon', 'sitemap', 'robots', 'manifest'].map((name) => `src/app/${name}.ts`),
    'app/icon1.tsx',
    'middleware.ts',
    'src/proxy.ts',
    'pages/about.tsx',
  ]
  const toolFiles = [...['next', 'tailwind', 'postcss', 'eslint', 'vite', 'vitest', 'playwright'].map((name) => `${name}.config.ts`), 'a.stories.tsx', 'a.d.ts']
  const reportedInNext = ['app/a/thing.tsx', 'a/page.tsx', 'src/loading.tsx']

  let next
  let plain
  before(async () => {
    const files = Object.fromEntries([...nextFiles, ...toolFiles, ...reportedInNext].map((path) => [path, code]))
    files['a.d.ts'] = 'declare const a: string\nexport default a\n'
    next = await lint(outerkit({ tailwind: false, framework: 'next' }), files)
    plain = await lint(outerkit({ tailwind: false }), files)
  })

  for (const path of nextFiles) {
    it(`accepts the default export Next requires in ${path}`, () => {
      assert.ok(!idsIn(next, path).includes(rule))
      assert.ok(idsIn(plain, path).includes(rule))
    })
  }

  for (const path of toolFiles) {
    it(`accepts a default export in ${path}`, () => {
      assert.ok(!idsIn(plain, path).includes(rule))
    })
  }

  for (const path of reportedInNext) {
    it(`still reports ${path} in a Next project`, () => {
      assert.ok(idsIn(next, path).includes(rule))
    })
  }
})

describe('Expo default exports', () => {
  const code = 'export default function Screen() {}\n'
  const rule = 'import-x/no-default-export'
  const nonRoutes = ['src/features/screen.tsx', 'src/features/app/index.tsx', 'packages/app/src/thing.ts', 'pages/index.tsx', 'middleware.ts']

  for (const routes of ['app', 'src/app']) {
    it(`allows default exports only in the active ${routes} directory`, async () => {
      const routeFiles = [`${routes}/(tabs)/index.tsx`, `${routes}/_layout.tsx`, `${routes}/[id].ts`, `${routes}/index.web.jsx`]
      const outside = routes === 'src/app' ? [...nonRoutes, 'app/unused.tsx'] : nonRoutes
      const files = Object.fromEntries([...routeFiles, ...outside].map((path) => [path, code]))
      const root = project.folderWith(files)
      const eslint = new project.ESLint({
        cwd: root,
        overrideConfigFile: true,
        overrideConfig: [{ languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: root } } }, ...outerkit({ tailwind: false, framework: 'expo', root })],
      })
      const found = Object.fromEntries((await eslint.lintFiles(Object.keys(files))).map(({ filePath, messages }) => [filePath.slice(root.length + 1), messages]))
      for (const path of routeFiles) assert.ok(!idsIn(found, path).includes(rule), path)
      for (const path of outside) assert.ok(idsIn(found, path).includes(rule), path)
    })
  }
})

describe('Tailwind', () => {
  const code = 'export function A(props) { return <p className={"w-[3px] " + props.tone} /> }\n'

  it('reports nothing about classes with tailwind: false, without the Tailwind packages installed', async () => {
    assert.throws(() => bare.require.resolve('eslint-plugin-better-tailwindcss'), /Cannot find module/)
    assert.deepEqual(await bare.ruleIds(bare.outerkit({ tailwind: false }), 'a.jsx', code), [])
  })

  it('names the missing package with tailwind: true', () => {
    assert.throws(() => bare.outerkit({ tailwind: true }), /eslint-plugin-better-tailwindcss/)
  })

  it('reports both with tailwind: true', async () => {
    const found = await ruleIds(all, 'a.jsx', code)
    assert.deepEqual(found.sort(), ['better-tailwindcss/no-restricted-classes', 'outerkit/use-tw-merge'])
  })

  it('judges arbitrary classes as the React guard does', async () => {
    const files = Object.fromEntries(agree.map(({ code }, index) => [`${index}.tsx`, `${code}\n`]))
    const found = await lint(all, files)
    agree.forEach(({ code, flagged }, index) => {
      assert.deepEqual(found[`${index}.tsx`].filter((message) => message.fatal), [], code)
      const reported = found[`${index}.tsx`]
        .filter((message) => message.ruleId === 'better-tailwindcss/no-restricted-classes')
        .map((message) => /^Restricted class: "(.*)"\./.exec(message.message)[1])
      assert.deepEqual(reported, flagged, code)
    })
  })
})

describe('beside a project of its own', () => {
  const described = '// @ts-expect-error a description long enough for the strict preset\nexport const a: number = 1\n'
  const banComment = '@typescript-eslint/ban-ts-comment'

  it('keeps the outerkit options when the presets come first', async () => {
    const config = [...tseslint.configs.strictTypeChecked, ...outerkit({ tailwind: false })]
    assert.ok((await ruleIds(config, 'a.ts', described)).includes(banComment))
  })

  it('loses them to a preset that comes after', async () => {
    const config = [...outerkit({ tailwind: false }), ...tseslint.configs.strictTypeChecked]
    assert.ok(!(await ruleIds(config, 'a.ts', described)).includes(banComment))
  })

  it('replaces the options a project set before it, for the two rules the doc names', async () => {
    const own = {
      files: ['**/*.ts', '**/*.tsx'],
      languageOptions: { parser: tseslint.parser },
      plugins: { '@typescript-eslint': tseslint.plugin, 'better-tailwindcss': all.find((entry) => entry.plugins?.['better-tailwindcss']).plugins['better-tailwindcss'] },
      rules: {
        '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': false }],
        'better-tailwindcss/no-restricted-classes': ['error', { restrict: ['^mine$'] }],
      },
    }
    const code = `${described}export const A = () => <p className="mine" />\n`
    assert.deepEqual((await ruleIds([own, ...all], 'a.tsx', code)).sort(), [banComment])
    assert.deepEqual((await ruleIds([...all, own], 'a.tsx', code)).sort(), ['better-tailwindcss/no-restricted-classes'])
  })

  it('shares each plugin with typescript-eslint strictTypeChecked', async () => {
    const own = tseslint.configs.strictTypeChecked
    const found = await ruleIds([...own, ...outerkit({ tailwind: false })], 'a.ts', "declare const text: string\nexport const a = text as 'x'\nexport const b = a!\n")
    assert.ok(found.includes('@typescript-eslint/no-unsafe-type-assertion'))
    assert.ok(found.includes('@typescript-eslint/no-unnecessary-type-assertion'))
  })

  it('lets the project turn a rule off', async () => {
    const config = [...all, { rules: { 'import-x/no-default-export': 'off' } }]
    assert.deepEqual(await ruleIds(config, 'a.ts', 'export default 1\n'), [])
  })

  for (const path of ['a.js', 'a.mjs', 'a.cjs', 'a.jsx']) {
    it(`lints ${path} without type information`, async () => {
      const found = await lint([{ languageOptions: { parserOptions: { projectService: false } } }, ...all], { [path]: 'const a = 1\n' })
      assert.deepEqual(found[path], [])
    })
  }

  it('says what is missing when a TypeScript file has no type information', async () => {
    const config = [...all, { languageOptions: { parserOptions: { projectService: false } } }]
    await assert.rejects(ruleIds(config, 'a.ts', 'export const a = 1\n'), /requires type information/)
  })
})
