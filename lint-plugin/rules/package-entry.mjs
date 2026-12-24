import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const BUILD_FOLDERS = new Set(['dist', 'lib', 'build', 'out', 'esm', 'cjs'])
const BUILD_FORMATS = new Set(['esm', 'cjs', 'types'])

const stripExtension = (path) => path.replace(/(\.d)?\.[cm]?[jt]sx?$/, '')

const sourcePath = (packageDir, entry) => {
  const path = stripExtension(resolve(packageDir, entry))
  const [first, ...rest] = relative(packageDir, path).split(sep)
  if (!BUILD_FOLDERS.has(first)) return path
  return join(packageDir, 'src', ...(BUILD_FORMATS.has(rest[0]) ? rest.slice(1) : rest))
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const entryMatches = (packageDir, entry, filename) => {
  const target = stripExtension(filename)
  const path = sourcePath(packageDir, entry)
  if (!path.includes('*')) return path === target || join(path, 'index') === target
  const [head, ...tails] = path.split('*').map(escaped)
  const pattern = new RegExp(`^${head}(.+)${tails.join('(?:\\1)')}$`)
  return pattern.test(target) || pattern.test(join(target, '..'))
}

const strings = (value) => {
  if (typeof value === 'string') return [value]
  return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []
}

const readIfPresent = (path) => {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null
    throw new Error(`cannot read ${path} (${error.message})`, { cause: error })
  }
}

const parse = (text, path) => {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${path} is not valid JSON (${error.message})`, { cause: error })
  }
}

export const isPackageEntry = (filename) => {
  for (let dir = dirname(filename); ; dir = dirname(dir)) {
    const path = join(dir, 'package.json')
    const text = readIfPresent(path)
    if (text !== null) {
      const manifest = parse(text, path)
      if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error(`${path} does not hold an object`)
      const { main, module, types, typings, browser, exports } = manifest
      return [main, module, types, typings, browser, exports].flatMap(strings).some((entry) => entryMatches(dir, entry, filename))
    }
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return false
  }
}
