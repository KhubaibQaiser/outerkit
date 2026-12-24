import { basename } from 'node:path'

const HOOK_FILE = /^use-.*\.ts$/
const SKIPPED_FILE = /\.(test|spec|config)\.ts$/
const EFFECTS = new Set(['useEffect', 'useLayoutEffect'])
const WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ChainExpression'])

const unwrap = (node) => (WRAPPERS.has(node.type) ? unwrap(node.expression) : node)

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Require a named function for an effect in a use-*.ts hook' },
    messages: { unnamed: 'Name the effect after what it keeps in step with, as in useEffect(syncDocumentTitle, [title]).' },
    schema: [],
  },
  create(context) {
    const file = basename(context.filename)
    if (!HOOK_FILE.test(file) || SKIPPED_FILE.test(file)) return {}

    const definitionOf = (identifier) => {
      let scope = context.sourceCode.getScope(identifier)
      while (scope && !scope.set.has(identifier.name)) scope = scope.upper
      return scope?.set.get(identifier.name).defs[0]
    }

    const isFromReact = (definition) => definition.type === 'ImportBinding' && definition.parent.source?.value === 'react'

    const isReact = (wrapped) => {
      const object = unwrap(wrapped)
      const definition = definitionOf(object)
      return definition ? isFromReact(definition) : object.name === 'React'
    }

    const calledName = (wrapped) => {
      const callee = unwrap(wrapped)
      if (callee.type === 'MemberExpression') {
        return !callee.computed && isReact(callee.object) ? callee.property.name : undefined
      }
      const definition = definitionOf(callee)
      if (!definition) return callee.name
      if (!isFromReact(definition)) return undefined
      return definition.node.imported?.name ?? definition.node.imported?.value
    }

    const isNamed = (node) => {
      if (!node) return false
      if (WRAPPERS.has(node.type)) return isNamed(unwrap(node))
      if (node.type === 'FunctionExpression') return Boolean(node.id)
      const definition = definitionOf(node)
      return Boolean(definition) && definition.type !== 'Parameter'
    }

    return {
      CallExpression(node) {
        if (!EFFECTS.has(calledName(node.callee))) return
        const [effect] = node.arguments
        if (!isNamed(effect)) context.report({ node: effect ?? node, messageId: 'unnamed' })
      },
    }
  },
}
