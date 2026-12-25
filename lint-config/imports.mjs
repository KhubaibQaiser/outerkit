import { readdirSync } from 'node:fs'
import { basename, join, sep } from 'node:path'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'
import { createNodeResolver, importX } from 'eslint-plugin-import-x'

const CHAIN = ['app', 'features', 'components', 'hooks', 'lib', 'utils']
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
const NOT_JUDGED_FOR_DIRECTION = ['**/{tests,test,__tests__,e2e,scripts}/**', '**/*.{test,spec}.*']
const FOLDERS_ABOVE_A_LAYER = 4
const READ_AS_GLOB = /[*?[\]{}\\]|[@+!]\(/

function literal(folder) {
  if (READ_AS_GLOB.test(folder.replaceAll(sep, '/'))) {
    throw new Error(`eslint-config-outerkit: cannot check import direction in ${folder}: rename the folder, its name holds characters that are read as a pattern`)
  }
  return folder
}

function readable(config) {
  if (!createNodeResolver({ tsconfig: { configFile: config, references: 'auto' } }).resolve(`./${basename(config)}`, config).found) {
    throw new Error(`eslint-config-outerkit: cannot read ${config}: it is not valid, or extends a file that does not resolve`)
  }
  return config
}

function subfolders(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
}

function featureFolders(folder, chain, depth = 0) {
  return subfolders(folder).flatMap((name) => {
    const path = join(folder, name)
    if (name === 'features') return subfolders(path).map((feature) => join(path, feature))
    return chain.includes(name) || depth === FOLDERS_ABOVE_A_LAYER ? [] : featureFolders(path, chain, depth + 1)
  })
}

function projectConfigs(folder) {
  const here = readdirSync(folder).filter((name) => name === 'tsconfig.json' || name === 'jsconfig.json')
  return [...here.map((name) => join(folder, name)), ...subfolders(folder).flatMap((name) => projectConfigs(join(folder, name)))]
}

function downhill(chain) {
  const folder = `!(${['node_modules', ...chain].join('|')})/`
  const inside = (layer) => Array.from({ length: FOLDERS_ABOVE_A_LAYER + 1 }, (_, depth) => `${folder.repeat(depth)}${layer}/**`)
  return chain.slice(1).map((layer, index) => ({
    target: inside(layer),
    from: chain.slice(0, index + 1).flatMap(inside),
    message: `${layer} imports only from layers below it: ${chain.join(' -> ')}.`,
  }))
}

function apart(chain) {
  const features = chain.includes('features') ? featureFolders(process.cwd(), chain).map(literal) : []
  if (features.length < 2) return []
  return features.map((target) => ({
    target,
    from: features.filter((other) => other !== target),
    message: 'A feature does not import another feature. Move what both need to a layer below.',
  }))
}

export function imports(chain = CHAIN) {
  const project = projectConfigs(literal(process.cwd())).map(readable)
  return [
    {
      plugins: { 'import-x': importX },
      settings: {
        'import-x/extensions': EXTENSIONS,
        'import-x/resolver-next': [createTypeScriptImportResolver({ project, noWarnOnMultipleProjects: true })],
      },
      rules: {
        'import-x/no-cycle': ['error', { includeTypes: true, commonjs: true }],
        'import-x/no-self-import': 'error',
      },
    },
    {
      ignores: NOT_JUDGED_FOR_DIRECTION,
      rules: { 'import-x/no-restricted-paths': ['error', { zones: [...downhill(chain), ...apart(chain)] }] },
    },
  ]
}
