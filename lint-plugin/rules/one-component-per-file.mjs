import { basename } from 'node:path'

const CHECKED_FILE = /\.(tsx|jsx|js)$/
const SKIPPED_FILE = /\.(test|spec|config)\.[^.]+$/
const STORY_FILE = /\.stories\.[^.]+$/
const HOOK_NAME = /^use[A-Z]/
const PLAIN_STATE_HOOKS = new Set(['useState', 'useId', 'useContext', 'useRef'])
const EFFECT_HOOKS = new Set(['useEffect', 'useLayoutEffect'])
const SMALL_COMPONENT_LINES = 40
const SMALL_COMPONENT_HOOKS = 2
const COMPONENT_NAME = /^[A-Z](?:[A-Za-z0-9]*[a-z][A-Za-z0-9]*)?$/
const FUNCTION_VALUES = new Set(['ArrowFunctionExpression', 'FunctionExpression'])
const WRAPPERS = new Set(['memo', 'forwardRef'])
const TYPE_ONLY = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'])

const isCheckedFile = (filename) => {
  const name = basename(filename)
  return CHECKED_FILE.test(name) && !SKIPPED_FILE.test(name)
}

const declaredIds = (sourceCode) => (statement) => {
  const node = statement.type.startsWith('Export') ? statement.declaration : statement
  if (node?.type === 'FunctionDeclaration') return node.id && !node.generator ? [node.id] : []
  if (node?.kind !== 'const') return []
  return node.declarations.filter((declarator) => isComponentValue(sourceCode, declarator.init)).map((declarator) => declarator.id)
}

const importOf = (sourceCode, identifier) => {
  let scope = sourceCode.getScope(identifier)
  while (scope && !scope.set.has(identifier.name)) scope = scope.upper
  const definition = scope?.set.get(identifier.name).defs[0]
  if (definition?.type !== 'ImportBinding') return undefined
  const { imported } = definition.node
  return { source: definition.parent.source?.value, imported: imported?.name ?? imported?.value }
}

const isReactObject = (sourceCode, object) => object.name === 'React' || importOf(sourceCode, object)?.source === 'react'

const wrapperName = (sourceCode, callee) => {
  if (callee.type === 'MemberExpression') {
    return isReactObject(sourceCode, callee.object) && !callee.computed ? callee.property.name : undefined
  }
  const from = importOf(sourceCode, callee)
  return from?.source === 'react' ? from.imported : callee.name
}

const isComponentValue = (sourceCode, node) => {
  if (!node) return false
  if (TYPE_ONLY.has(node.type)) return isComponentValue(sourceCode, node.expression)
  if (node.type === 'CallExpression') return WRAPPERS.has(wrapperName(sourceCode, node.callee))
  return FUNCTION_VALUES.has(node.type)
}

const componentIds = (sourceCode, program) =>
  program.body.flatMap(declaredIds(sourceCode)).filter((id) => COMPONENT_NAME.test(id.name))

const isHookModule = (source) => Boolean(source?.split('/').at(-1).startsWith('use-'))

const calledName = (sourceCode, callee) => {
  if (callee.type === 'MemberExpression') {
    const { object, property, computed } = callee
    return isReactObject(sourceCode, object) && !computed ? property.name : undefined
  }
  const from = importOf(sourceCode, callee)
  if (isHookModule(from?.source)) return undefined
  return from?.imported && from.imported !== 'default' ? from.imported : callee.name
}

const isLogicHook = (name) => HOOK_NAME.test(name) && !PLAIN_STATE_HOOKS.has(name)

const isSmall = (sourceCode, hooks) =>
  hooks.length <= SMALL_COMPONENT_HOOKS && sourceCode.lines.filter((line) => line.trim() !== '').length <= SMALL_COMPONENT_LINES

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Allow one React component per file, holding UI only' },
    messages: {
      extra: 'One React component per file: move {{name}} into its own file.',
      hook: 'A component file holds UI only: move {{name}} into a use-*.ts hook.',
    },
    schema: [],
  },
  create(context) {
    if (!isCheckedFile(context.filename)) return {}
    const { sourceCode } = context
    const hooks = []
    return {
      CallExpression(node) {
        const name = calledName(sourceCode, node.callee)
        if (isLogicHook(name)) hooks.push({ node: node.callee, name })
      },
      'Program:exit'(program) {
        const components = componentIds(sourceCode, program)
        if (components.length === 0) return
        if (!STORY_FILE.test(context.filename)) {
          for (const id of components.slice(1)) context.report({ node: id, messageId: 'extra', data: { name: id.name } })
        }
        if (isSmall(sourceCode, hooks)) return
        for (const { node, name } of hooks) {
          if (!EFFECT_HOOKS.has(name)) context.report({ node, messageId: 'hook', data: { name } })
        }
      },
    }
  },
}
