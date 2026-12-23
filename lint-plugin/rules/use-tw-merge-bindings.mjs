const MERGE_HELPERS = new Set(['twMerge', 'cn'])
const JOINER_MODULES = new Set(['clsx', 'clsx/lite', 'classnames', 'classnames/bind', 'classnames/dedupe'])

export const nameOf = (node) => {
  if (node.type === 'Identifier') return node.name
  if (node.type === 'Literal') return node.value
  return node.property && !node.computed ? node.property.name : undefined
}

export const bindingsOf = (sourceCode, listed) => {
  const variableOf = (identifier) => {
    let scope = sourceCode.getScope(identifier)
    while (scope && !scope.set.has(identifier.name)) scope = scope.upper
    return scope?.set.get(identifier.name)
  }

  const importOf = (identifier) => {
    const definition = variableOf(identifier)?.defs[0]
    if (definition?.type !== 'ImportBinding') return undefined
    const { node, parent } = definition
    return {
      source: parent.source?.value,
      name: node.imported && nameOf(node.imported),
      namespace: node.type === 'ImportNamespaceSpecifier',
    }
  }

  const isJoinerImport = (source, name) => JOINER_MODULES.has(source) || (source === 'tailwind-merge' && name === 'twJoin')

  const isJoiner = (callee) => {
    if (listed.has(nameOf(callee))) return false
    if (callee.type === 'MemberExpression') {
      const from = importOf(callee.object)
      return Boolean(from?.namespace) && isJoinerImport(from.source, nameOf(callee))
    }
    const from = importOf(callee)
    if (from) return isJoinerImport(from.source, from.name)
    const init = variableOf(callee)?.defs[0]?.node.init
    return init?.type === 'CallExpression' && nameOf(init.callee) === 'bind' && isJoiner(init.callee.object)
  }

  const isHelper = (callee) => {
    const names = [nameOf(callee), importOf(callee)?.name]
    if (names.some((name) => listed.has(name))) return true
    return !isJoiner(callee) && names.some((name) => MERGE_HELPERS.has(name))
  }

  const writesOf = (identifier) =>
    (variableOf(identifier)?.references ?? [])
      .map((reference) => reference.identifier)
      .filter(
        (target) =>
          (target.parent.type === 'VariableDeclarator' && target.parent.id === target) ||
          (target.parent.type === 'AssignmentExpression' && target.parent.left === target),
      )
      .map((target) => target.parent)

  return { isHelper, isJoiner, writesOf }
}
