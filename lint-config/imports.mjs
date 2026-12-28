import { readdirSync } from 'node:fs'
import { basename, isAbsolute, join, sep } from 'node:path'
import { createTypeScriptImportResolver, defaultExtensions } from 'eslint-import-resolver-typescript'
import { createNodeResolver, importX } from 'eslint-plugin-import-x'
import ts from 'typescript'

const CHAIN = ['app', 'features', 'components', 'hooks', 'lib', 'utils']
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
const PLATFORM_EXTENSIONS = ['.native', '.web', '.ios', '.android'].flatMap((platform) => ['.ts', '.tsx', '.js', '.jsx'].map((extension) => platform + extension))
const NOT_JUDGED_FOR_DIRECTION = ['**/{tests,test,__tests__,e2e,scripts}/**', '**/*.{test,spec}.*']
const CUCUMBER_FOLDERS = ['step_definitions', 'support']
const NO_INPUT_CODES = [18002, 18003]
const READ_AS_GLOB = /[*?[\]{}\\]|[@+!]\(|\(.*\|.*\)/

function fail(problem) {
  throw new Error(`eslint-config-outerkit: ${problem}`)
}

function literal(folder) {
  if (READ_AS_GLOB.test(folder.replaceAll(sep, '/'))) {
    fail(`cannot check import direction in ${folder}: rename the folder, its name holds characters that are read as a pattern`)
  }
  return folder
}

function diagnosticsOf(config, seen = new Set()) {
  if (seen.has(config)) return []
  seen.add(config)
  const unrecoverable = []
  const parsed = ts.getParsedCommandLineOfConfigFile(config, {}, { ...ts.sys, readDirectory: () => [], onUnRecoverableConfigFileDiagnostic: (diagnostic) => unrecoverable.push(diagnostic) })
  if (!parsed) return unrecoverable
  const referenced = (parsed.projectReferences ?? []).flatMap((reference) => diagnosticsOf(ts.resolveProjectReferencePath(reference), seen))
  return [...ts.getConfigFileParsingDiagnostics(parsed).filter((diagnostic) => !NO_INPUT_CODES.includes(diagnostic.code)), ...referenced]
}

function readable(config, root) {
  if (!createNodeResolver({ tsconfig: { configFile: config, references: 'auto' } }).resolve(`./${basename(config)}`, config).found) {
    const host = { getCurrentDirectory: () => root, getCanonicalFileName: (file) => file, getNewLine: () => '\n' }
    const mistakes = ts.formatDiagnostics(diagnosticsOf(config), host) || 'TypeScript reports no mistake in it: check the shape of its paths and references.'
    fail(`cannot read ${config}. Fix the file, or remove it if nothing uses it:\n${mistakes}`)
  }
  return config
}

function validChain(chain) {
  const names = Array.isArray(chain) && chain.every((name) => typeof name === 'string' && name !== '' && !/[/\\]/.test(name))
  if (!names || chain.length < 2 || new Set(chain).size !== chain.length) {
    fail(`chain must list two or more different folder names, highest layer first, such as ['app', 'lib']. A name is one folder, without a slash. It was ${JSON.stringify(chain)}`)
  }
  return chain
}

function scan(root, chain) {
  const layers = new Map(chain.map((name) => [name, []]))
  const present = new Set()
  const features = []
  const configs = []

  function visit(folder, { inLayer, inFeatures }) {
    const entries = readdirSync(folder, { withFileTypes: true })
    configs.push(...entries.filter((entry) => entry.name === 'tsconfig.json' || entry.name === 'jsconfig.json').map((entry) => join(folder, entry.name)))
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const { name } = entry
      const path = join(folder, name)
      const isLayer = chain.includes(name)
      if (isLayer) present.add(name)
      if (isLayer && !inLayer) layers.get(name).push(path)
      const packageNamedAfterLayer = isLayer && readdirSync(path).includes('package.json')
      const isFeatures = name === 'features' && isLayer && !inFeatures && !packageNamedAfterLayer
      if (isFeatures) features.push(...featuresOf(path))
      visit(path, { inLayer: inLayer || isLayer, inFeatures: inFeatures || isFeatures || packageNamedAfterLayer })
    }
  }

  visit(root, { inLayer: false, inFeatures: false })
  return { layers, present, features, configs }
}

function featuresOf(folder) {
  const names = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.')).map((entry) => entry.name)
  const cucumber = names.includes('step_definitions') ? CUCUMBER_FOLDERS : []
  return names.filter((name) => !cucumber.includes(name)).map((name) => join(folder, name))
}

function downhill(chain, layers) {
  return chain.slice(1).map((layer, index) => ({
    target: layers.get(layer),
    from: chain.slice(0, index + 1).flatMap((upper) => layers.get(upper)),
    message: `${layer} imports only from layers below it: ${chain.join(' -> ')}.`,
  }))
}

function apart(features) {
  return features.map((target) => ({
    target,
    from: features.filter((other) => other !== target),
    message: 'A feature does not import another feature. Move what both need to a layer below.',
  }))
}

export function imports({ root, chain } = {}) {
  if (typeof root !== 'string' || !isAbsolute(root)) fail('pass root: import.meta.dirname, the folder of the config file')
  const layering = chain === undefined ? CHAIN : validChain(chain)
  const { layers, present, features, configs } = scan(literal(root), layering)
  const missing = layering.filter((name) => !present.has(name))
  if (chain === undefined ? present.size === 0 : missing.length > 0) {
    fail(`no folder is named ${missing.join(', ')} under ${root}, so their import direction cannot be checked. State the chain this project has`)
  }
  layers.forEach((folders) => folders.forEach(literal))
  features.forEach(literal)
  const zones = [...downhill(layering, layers), ...apart(features)].filter((zone) => zone.target.length > 0 && zone.from.length > 0)
  return [
    {
      plugins: { 'import-x': importX },
      settings: {
        'import-x/extensions': EXTENSIONS,
        'import-x/resolver-next': [
          createTypeScriptImportResolver({ project: configs.map((config) => readable(config, root)), extensions: [...defaultExtensions, ...PLATFORM_EXTENSIONS], noWarnOnMultipleProjects: true }),
        ],
      },
      rules: {
        'import-x/no-cycle': ['error', { includeTypes: true, commonjs: true }],
        'import-x/no-self-import': 'error',
      },
    },
    {
      ignores: NOT_JUDGED_FOR_DIRECTION,
      rules: zones.length > 0 ? { 'import-x/no-restricted-paths': ['error', { zones }] } : {},
    },
  ]
}
