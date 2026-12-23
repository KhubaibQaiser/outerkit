import { basename, dirname, extname, relative, sep } from 'node:path'
import { componentIds, isCheckedFile, isComponentName, isStoryFile, unwrap } from './one-component-per-file.mjs'

const PLATFORM = /\.(native|ios|android|web)$/
const ROUTE_FOLDERS = new Set(['app', 'pages'])
const CLASSES = new Set(['ClassDeclaration', 'ClassExpression'])
const WRAPPABLE = new Set(['Identifier', 'ArrowFunctionExpression', 'FunctionExpression'])

const kebabCase = (name) =>
  name
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([0-9])([A-Z][a-z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()

const namesFile = (base, name) => base.replaceAll('-', '') === name.toLowerCase()

const isRoute = (cwd, filename) => {
  const path = relative(cwd, filename)
  return !path.startsWith(`..${sep}`) && dirname(path).split(sep).some((folder) => ROUTE_FOLDERS.has(folder))
}

const isOpaque = (value) => {
  const node = unwrap(value)
  if (CLASSES.has(node?.type) || node?.type === 'TaggedTemplateExpression') return true
  return node?.type === 'CallExpression' && node.arguments.some((argument) => WRAPPABLE.has(argument.type))
}

const declarations = (node) => {
  if (node?.id) return [[node.id.name, node]]
  return node?.declarations?.map((declarator) => [declarator.id.name, declarator.init]) ?? []
}

const localValues = (program) =>
  new Map(program.body.flatMap((statement) => declarations(statement.declaration ?? statement)))

const defaultExport = (declaration) => {
  const node = unwrap(declaration)
  const name = node.type === 'Identifier' ? node.name : node.id?.name
  return { name, local: name, isDefault: true }
}

const specifierExport = ({ local, exported }) =>
  exported.name === 'default'
    ? { name: local.name, local: local.name, isDefault: true }
    : { name: exported.name, local: local.name, isDefault: false }

const exportsOf = (statement) => {
  if (statement.type === 'ExportDefaultDeclaration') return [defaultExport(statement.declaration)]
  if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') return []
  if (!statement.declaration) return statement.specifiers.map(specifierExport)
  return declarations(statement.declaration).map(([name]) => ({ name, local: name, isDefault: false }))
}

const exportedComponents = (program, exported) => {
  const ids = new Map(componentIds(program).map((id) => [id.name, id]))
  const values = localValues(program)
  const components = []
  for (const { name, local, isDefault } of exported) {
    if (ids.has(local) && isComponentName(name)) components.push({ name, id: ids.get(local) })
    else if (isDefault || (isComponentName(name) && isOpaque(values.get(local)))) return []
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
        const exported = program.body.flatMap(exportsOf)
        if (exported.some((entry) => entry.isDefault) && isRoute(context.cwd, context.filename)) return
        const components = exportedComponents(program, exported)
        if (components.length === 0 || components.some(({ name }) => namesFile(base, name))) return
        const [{ name, id }] = components
        const expected = `${kebabCase(name)}${platform}${extension}`
        context.report({ node: id, messageId: 'name', data: { name, expected } })
      },
    }
  },
}
