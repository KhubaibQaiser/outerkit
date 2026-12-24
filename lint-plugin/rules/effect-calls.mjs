import { basename } from 'node:path'

const HOOK_FILE = /^use-.*\.ts$/
const SKIPPED_FILE = /\.(test|spec|config)\.ts$/
const WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ChainExpression'])

export const EFFECTS = new Set(['useEffect', 'useLayoutEffect'])

export const isHookFile = (filename) => HOOK_FILE.test(basename(filename))

export const namesEffects = (filename) => isHookFile(filename) && !SKIPPED_FILE.test(basename(filename))

export const unwrap = (node) => (WRAPPERS.has(node.type) ? unwrap(node.expression) : node)

export function reactCalls(context) {
  const variableOf = (identifier) => {
    let scope = context.sourceCode.getScope(identifier)
    while (scope && !scope.set.has(identifier.name)) scope = scope.upper
    return scope?.set.get(identifier.name)
  }

  const definitionOf = (identifier) => variableOf(identifier)?.defs[0]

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

  return { variableOf, definitionOf, calledName, isNamed }
}
