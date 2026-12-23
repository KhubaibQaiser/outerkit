import { basename, extname } from 'node:path'
import { componentIds, isCheckedFile } from './one-component-per-file.mjs'

const PLATFORM = /\.(native|ios|android)$/
const NEXT_FILES = new Set([
  'page',
  'layout',
  'loading',
  'error',
  'not-found',
  'forbidden',
  'unauthorized',
  'global-error',
  'template',
  'default',
  'opengraph-image',
  'twitter-image',
  'icon',
  'apple-icon',
  'sitemap',
  'robots',
  'manifest',
])

const kebabCase = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Name a component file after its component, in kebab-case' },
    messages: { name: 'Name this file {{expected}}, after its component {{name}}.' },
    schema: [],
  },
  create(context) {
    const file = basename(context.filename)
    if (!isCheckedFile(file) || file.startsWith('use-')) return {}
    const extension = extname(file)
    const stem = file.slice(0, -extension.length)
    const platform = PLATFORM.exec(stem)?.[0] ?? ''
    const base = stem.slice(0, stem.length - platform.length)
    if (NEXT_FILES.has(base)) return {}
    return {
      Program(program) {
        const ids = componentIds(program)
        if (ids.length === 0 || ids.some((id) => kebabCase(id.name) === base)) return
        const [id] = ids
        const expected = `${kebabCase(id.name)}${platform}${extension}`
        context.report({ node: id, messageId: 'name', data: { name: id.name, expected } })
      },
    }
  },
}
