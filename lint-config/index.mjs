import { existsSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { createNodeResolver, importX } from 'eslint-plugin-import-x'

const CHAIN = ['app', 'features', 'components', 'hooks', 'lib', 'utils']
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
const FOLDERS_ABOVE_A_LAYER = 5

function resolver(tsconfig) {
  const node = createNodeResolver({
    extensions: [...EXTENSIONS, '.json', '.node'],
    extensionAlias: { '.js': ['.ts', '.tsx', '.js', '.jsx'], '.jsx': ['.tsx', '.jsx'], '.mjs': ['.mts', '.mjs'], '.cjs': ['.cts', '.cjs'] },
    tsconfig: tsconfig && { configFile: tsconfig, references: 'auto' },
  })
  if (tsconfig && !node.resolve(`./${basename(tsconfig)}`, tsconfig).found) {
    throw new Error(`eslint-config-outerkit: cannot read ${tsconfig}: it is missing, is not valid, or extends a file that does not resolve`)
  }
  return node
}

export function aliases(tsconfig) {
  return { settings: { 'import-x/resolver-next': [resolver(resolve(tsconfig))] } }
}

export function layering(chain) {
  const folder = `!(${['node_modules', ...chain].join('|')})/`
  const inside = (layer) => Array.from({ length: FOLDERS_ABOVE_A_LAYER }, (_, depth) => `${folder.repeat(depth)}${layer}/**`)
  const zones = chain.slice(1).map((layer, index) => ({
    target: inside(layer),
    from: chain.slice(0, index + 1).flatMap(inside),
    message: `${layer} imports only from layers below it: ${chain.join(' -> ')}.`,
  }))
  return { rules: { 'import-x/no-restricted-paths': ['error', { zones }] } }
}

export default [
  {
    plugins: { 'import-x': importX },
    settings: {
      'import-x/extensions': EXTENSIONS,
      'import-x/resolver-next': [resolver(existsSync('tsconfig.json') ? resolve('tsconfig.json') : undefined)],
    },
    rules: {
      'import-x/no-cycle': ['error', { includeTypes: true }],
      'import-x/no-self-import': 'error',
    },
  },
  layering(CHAIN),
]
