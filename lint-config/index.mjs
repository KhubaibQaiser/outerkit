import { existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

import eslintReact from '@eslint-react/eslint-plugin'
import { importX } from 'eslint-plugin-import-x'
import jsxA11y from 'eslint-plugin-jsx-a11y-x'
import outerkitPlugin from 'eslint-plugin-outerkit'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

import { imports } from './imports.mjs'

const require = createRequire(import.meta.url)

const OPTIONS = ['files', 'tailwind', 'framework', 'root', 'chain']
const FILE_PATTERN = /[*?{]|\.[cm]?[jt]sx?$/

const SOURCE = '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'
const TYPESCRIPT = '**/*.{ts,tsx,mts,cts}'
const JAVASCRIPT_WITH_JSX = '**/*.{js,jsx}'

const TOOL_DEFAULT_EXPORTS = [
  '**/*.d.{ts,mts,cts}',
  '**/*.stories.{js,jsx,ts,tsx}',
  '**/{next,tailwind,postcss,eslint,vite,vitest,playwright}.config.{js,mjs,cjs,ts,mts,cts}',
]

const NEXT_DEFAULT_EXPORTS = [
  '**/app/**/{page,layout,loading,error,not-found,forbidden,unauthorized,global-error,template,default}.{js,jsx,ts,tsx}',
  '**/app/**/{opengraph-image,twitter-image,icon,apple-icon}{,[0-9]}.{js,jsx,ts,tsx}',
  '**/app/**/{sitemap,robots,manifest}.{js,ts}',
  '**/{middleware,proxy}.{js,ts}',
  '**/pages/**/*.{js,jsx,ts,tsx}',
]

function frameworkDefaultExports(framework, root) {
  if (framework === 'next') return NEXT_DEFAULT_EXPORTS
  if (framework !== 'expo') return []

  const srcApp = statSync(join(root ?? process.cwd(), 'src/app'), { throwIfNoEntry: false })
  const routes = srcApp?.isDirectory() ? 'src/app' : 'app'
  return [`${routes}/**/*.{js,jsx,ts,tsx}`]
}

const WEB_FILES = ['**/*.web.*']

const HOOK_RULES_LEFT_OFF = ['react-hooks/refs', 'react-hooks/set-state-in-effect']

const ARBITRARY_CLASS = String.raw`\[[^\[\]]*\](?!.*:)`

const hookRules = () =>
  Object.fromEntries(
    Object.keys(reactHooks.configs.flat.recommended.rules)
      .filter((rule) => !HOOK_RULES_LEFT_OFF.includes(rule))
      .map((rule) => [rule, 'error']),
  )

function accessibilityRules(framework) {
  const on = Object.fromEntries(Object.entries(jsxA11y.configs.recommended.rules).filter(([, level]) => [level].flat()[0] !== 'off'))
  const replaced = Object.fromEntries(Object.keys(on).map((rule) => [rule.replace('jsx-a11y-x/', 'jsx-a11y/'), 'off']))
  return {
    ...replaced,
    ...on,
    'jsx-a11y-x/aria-role': ['error', { ignoreNonDOM: true }],
    ...(framework === 'expo' && { 'jsx-a11y-x/no-autofocus': ['error', { ignoreNonDOM: true }] }),
    ...(framework === 'next' && { 'jsx-a11y-x/alt-text': ['error', { img: ['Image'] }] }),
  }
}

const isFilePattern = (pattern) => typeof pattern === 'string' && !pattern.startsWith('!') && FILE_PATTERN.test(pattern)

function check(options) {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('outerkit: the options must be an object, as in outerkit({ tailwind: false })')
  }
  const unknown = Object.keys(options).find((key) => !OPTIONS.includes(key))
  if (unknown !== undefined) throw new TypeError(`outerkit: unknown option "${unknown}". The options are ${OPTIONS.join(', ')}`)
  const { files, tailwind, framework } = options
  if (typeof tailwind !== 'boolean') {
    throw new TypeError('outerkit: set tailwind: true or tailwind: false, to say whether this project uses Tailwind CSS')
  }
  if (framework !== undefined && framework !== 'next' && framework !== 'expo') {
    throw new TypeError(`outerkit: framework must be 'next', 'expo', or left out. Received ${JSON.stringify(framework)}`)
  }
  if (files !== undefined && !(Array.isArray(files) && files.length > 0 && files.every(isFilePattern))) {
    throw new TypeError("outerkit: files is a list of file patterns such as ['apps/web/**'], with no negation")
  }
}

const installedFrom = (folder, name) =>
  existsSync(join(folder, 'node_modules', name, 'package.json')) || (dirname(folder) !== folder && installedFrom(dirname(folder), name))

const tailwindInstalled = {
  create({ cwd, settings }) {
    const chosen = settings['eslint-plugin-better-tailwindcss'] ?? settings['better-tailwindcss']
    const folder = resolve(cwd, chosen?.cwd ?? '.')
    if (!installedFrom(folder, 'tailwindcss')) {
      throw new Error(
        `outerkit: tailwind: true, but tailwindcss is not installed in ${folder} or above it, so no Tailwind class would be checked. Install it, set settings['better-tailwindcss'].cwd to the folder that has it, or use tailwind: false`,
      )
    }
    return {}
  },
}

export default function outerkit(options = {}) {
  check(options)
  const { files, tailwind, framework, root, chain } = options
  const within = (pattern) => (files ? files.map((chosen) => [chosen, pattern]) : [pattern])
  const importChecks = root !== undefined || chain !== undefined ? imports({ root, chain }) : []

  const config = [
    { name: 'outerkit/no-inline-config', ...(files && { files }), linterOptions: { noInlineConfig: true } },
    { name: 'outerkit/typescript', files: within(TYPESCRIPT), languageOptions: { parser: tseslint.parser } },
    { name: 'outerkit/jsx', files: within(JAVASCRIPT_WITH_JSX), languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
    {
      name: 'outerkit/rules',
      files: within(SOURCE),
      plugins: {
        outerkit: outerkitPlugin,
        '@typescript-eslint': tseslint.plugin,
        'react-hooks': reactHooks,
        '@eslint-react': eslintReact,
        'import-x': importX,
      },
      rules: {
        'outerkit/effect-in-hook-file': 'error',
        'outerkit/effect-needs-outside-system': 'error',
        'outerkit/no-barrel-index': 'error',
        'outerkit/no-unnamed-effect': 'error',
        'outerkit/one-component-per-file': 'error',
        '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true }],
        ...hookRules(),
        '@eslint-react/no-forward-ref': 'error',
      },
    },
    { name: 'outerkit/accessibility', files: within(SOURCE), plugins: { 'jsx-a11y-x': jsxA11y }, rules: accessibilityRules(framework) },
    ...(framework === 'expo' ? [{ name: 'outerkit/accessibility-native', files: within(SOURCE), ignores: WEB_FILES, rules: { 'jsx-a11y-x/role-supports-aria-props': 'off' } }] : []),
    { name: 'outerkit/type-information', files: within(TYPESCRIPT), rules: { '@typescript-eslint/no-unsafe-type-assertion': 'error' } },
    {
      name: 'outerkit/named-exports',
      files: within(SOURCE),
      ignores: [...TOOL_DEFAULT_EXPORTS, ...frameworkDefaultExports(framework, root)],
      rules: { 'import-x/no-default-export': 'error' },
    },
    ...importChecks.map((entry) => ({ ...entry, files: within(SOURCE) })),
  ]

  if (tailwind) {
    config.push({
      name: 'outerkit/tailwind',
      files: within(SOURCE),
      plugins: {
        'better-tailwindcss': require('eslint-plugin-better-tailwindcss'),
        'outerkit-config': { rules: { 'tailwind-installed': tailwindInstalled } },
      },
      rules: {
        'outerkit-config/tailwind-installed': 'error',
        'outerkit/use-tw-merge': 'error',
        'better-tailwindcss/no-restricted-classes': ['error', { restrict: [ARBITRARY_CLASS] }],
      },
    })
  }

  return config
}
