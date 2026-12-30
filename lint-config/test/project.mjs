import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const versions = {
  eslint: process.env.OUTERKIT_ESLINT ?? '10.17.0',
  typescript: process.env.OUTERKIT_TYPESCRIPT ?? '6.0.3',
  'typescript-eslint': process.env.OUTERKIT_TYPESCRIPT_ESLINT ?? '8.77.0',
  '@eslint-react/eslint-plugin': '5.30.10',
  'eslint-plugin-import-x': '4.20.4',
  'eslint-plugin-jsx-a11y-x': '0.2.1',
  'eslint-plugin-react-hooks': '7.1.1',
}

export const tailwindPackages = { 'eslint-plugin-better-tailwindcss': '4.12.0', tailwindcss: '4.3.5' }

const npm = (cwd, ...args) => {
  const { status, stdout, stderr } = spawnSync('npm', args, { cwd, encoding: 'utf8' })
  assert.equal(status, 0, `npm ${args.join(' ')}\n${stderr}`)
  return stdout
}

const pack = (name, destination) => {
  const source = fileURLToPath(new URL(`../../${name}`, import.meta.url))
  const [{ filename }] = JSON.parse(npm(source, 'pack', '--json', '--pack-destination', destination))
  return `file:./${filename}`
}

export async function install(extra = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'outerkit-project-')))
  const devDependencies = {
    ...versions,
    ...extra,
    'eslint-plugin-outerkit': pack('lint-plugin', root),
    'eslint-config-outerkit': pack('lint-config', root),
  }
  writeFileSync(join(root, 'package.json'), JSON.stringify({ private: true, type: 'module', devDependencies }))
  npm(root, 'install', '--no-audit', '--no-fund', '--ignore-scripts', '--prefer-offline')

  const require = createRequire(join(root, 'package.json'))
  const load = async (name) => (await import(pathToFileURL(require.resolve(name)).href)).default
  const { ESLint } = require('eslint')
  const tseslint = require('typescript-eslint')
  const outerkit = await load(join(root, 'node_modules/eslint-config-outerkit/index.mjs'))
  const cli = join(dirname(require.resolve('eslint/package.json')), 'bin', 'eslint.js')

  const folderWith = (files) => {
    const folder = mkdtempSync(join(root, 'case-'))
    const tsconfig = { compilerOptions: { strict: true, jsx: 'preserve', allowJs: true, noEmit: true }, include: ['**/*'] }
    for (const [path, code] of Object.entries({ 'tsconfig.json': JSON.stringify(tsconfig), ...files })) {
      mkdirSync(dirname(join(folder, path)), { recursive: true })
      writeFileSync(join(folder, path), code)
    }
    return folder
  }

  const typed = (folder) => ({ languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: folder } } })

  const lint = async (config, files) => {
    const folder = folderWith(files)
    const eslint = new ESLint({ cwd: folder, overrideConfigFile: true, overrideConfig: [typed(folder), ...config] })
    const results = await eslint.lintFiles(Object.keys(files).filter((path) => !path.endsWith('.json')))
    return Object.fromEntries(results.map(({ filePath, messages }) => [filePath.slice(folder.length + 1), messages]))
  }

  const ruleIds = async (config, path, code) => {
    const messages = (await lint(config, { [path]: code }))[path]
    const broken = messages.filter((message) => message.fatal)
    assert.deepEqual(broken, [], `${path} must parse: ${code}`)
    return messages.map((message) => message.ruleId)
  }

  return { root, outerkit, ESLint, tseslint, cli, require, folderWith, lint, ruleIds, remove: () => rmSync(root, { recursive: true, force: true }) }
}
