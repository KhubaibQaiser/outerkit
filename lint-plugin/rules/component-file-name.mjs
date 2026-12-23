import { basename, extname, sep } from 'node:path'
import { componentIds, isCheckedFile, isComponentName, isStoryFile, unwrap } from './one-component-per-file.mjs'

const PLATFORM = /\.(native|ios|android|web)$/
const ROUTE_FOLDERS = new Set(['app', 'pages'])
const TYPE_DECLARATIONS = new Set(['TSTypeAliasDeclaration', 'TSInterfaceDeclaration'])

const kebabCase = (name) =>
  name
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([0-9])([A-Z][a-z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()

const namesFile = (base, name) => base.replaceAll('-', '') === name.toLowerCase()

const isRoute = (filename) => filename.split(sep).some((folder) => ROUTE_FOLDERS.has(folder))

const declaredNames = (node) => {
  if (node.id) return [node.id.name]
  return node.declarations?.map((declarator) => declarator.id.name) ?? []
}

const typeOnlyNames = (program) => {
  const types = new Set()
  const values = new Set()
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      for (const { importKind, local } of statement.specifiers) {
        if (statement.importKind === 'type' || importKind === 'type') types.add(local.name)
      }
      continue
    }
    const node = statement.declaration ?? statement
    for (const name of declaredNames(node)) (TYPE_DECLARATIONS.has(node.type) ? types : values).add(name)
  }
  return new Set([...types].filter((name) => !values.has(name)))
}

const defaultExport = (declaration) => {
  const node = unwrap(declaration)
  const name = node.type === 'Identifier' ? node.name : node.id?.name
  return { name, local: name, isDefault: true }
}

const specifierExport = ({ local, exported }, source) => {
  const isDefault = exported.name === 'default'
  return { name: isDefault ? local.name : exported.name, local: source ? undefined : local.name, isDefault }
}

const specifierExports = ({ specifiers, source }, typeOnly) =>
  specifiers
    .filter(({ exportKind, local }) => exportKind !== 'type' && (source !== null || !typeOnly.has(local.name)))
    .map((specifier) => specifierExport(specifier, source))

const exportsOf = (statement, typeOnly) => {
  if (statement.exportKind === 'type') return []
  if (statement.type === 'ExportAllDeclaration') return [{ name: statement.exported?.name, isDefault: false }]
  if (statement.type === 'ExportDefaultDeclaration') {
    return [defaultExport(statement.declaration)].filter(({ local }) => !typeOnly.has(local))
  }
  if (statement.type !== 'ExportNamedDeclaration') return []
  if (!statement.declaration) return specifierExports(statement, typeOnly)
  return declaredNames(statement.declaration).map((name) => ({ name, local: name, isDefault: false }))
}

const exportedComponents = (program, exported) => {
  const ids = new Map(componentIds(program).map((id) => [id.name, id]))
  const components = []
  for (const { name, local, isDefault } of exported) {
    if (ids.has(local) && isComponentName(name)) components.push({ name, id: ids.get(local) })
    else if (isDefault || name === undefined || isComponentName(name)) return []
  }
  return components
}

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Name a component file after the component it exports, in kebab-case' },
    messages: { name: 'Name this file {{expected}}, after its component {{name}}.' },
    schema: [],
  },
  create(context) {
    const file = basename(context.filename)
    if (!isCheckedFile(file) || isStoryFile(file) || file.startsWith('use-')) return {}
    const extension = extname(file)
    const stem = file.slice(0, -extension.length)
    const platform = PLATFORM.exec(stem)?.[0] ?? ''
    const base = stem.slice(0, stem.length - platform.length)
    return {
      Program(program) {
        const typeOnly = typeOnlyNames(program)
        const exported = program.body.flatMap((statement) => exportsOf(statement, typeOnly))
        if (exported.some((entry) => entry.isDefault) && isRoute(context.filename)) return
        const components = exportedComponents(program, exported)
        if (components.length === 0 || components.some(({ name }) => namesFile(base, name))) return
        const [{ name, id }] = components
        const expected = `${kebabCase(name)}${platform}${extension}`
        context.report({ node: id, messageId: 'name', data: { name, expected } })
      },
    }
  },
}
