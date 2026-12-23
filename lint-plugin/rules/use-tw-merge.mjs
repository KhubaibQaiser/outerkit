import { basename } from 'node:path'

const SKIPPED_FILE = /\.(test|spec|config)\.[^.]+$|\.d\.[^.]*ts$/
const MERGE_HELPERS = ['twMerge', 'cn']
const CLASS_ATTRIBUTES = new Set(['className', 'class'])
const TYPE_ONLY = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ChainExpression'])
const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression'])
const JOINER_MODULES = new Set(['clsx', 'clsx/lite', 'classnames', 'classnames/bind', 'classnames/dedupe'])
const TRIMS = new Set(['trim', 'trimStart', 'trimEnd'])
const CONCATENATION = 'string concatenation'
const TEMPLATE = 'a template string'

const nameOf = (node) => {
  if (node.type === 'Identifier') return node.name
  if (node.type === 'Literal') return node.value
  return node.property && !node.computed ? node.property.name : undefined
}

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Join classes only through twMerge, cn or a listed helper' },
    messages: { join: 'Join classes with twMerge or cn, not with {{how}}.' },
    defaultOptions: [{ helpers: [] }],
    schema: [
      {
        type: 'object',
        properties: { helpers: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    if (SKIPPED_FILE.test(basename(context.filename))) return {}
    const helpers = new Set([...MERGE_HELPERS, ...context.options[0].helpers])
    const reported = new Set()

    const report = (node, how) => {
      if (reported.has(node)) return
      reported.add(node)
      context.report({ node, messageId: 'join', data: { how } })
    }

    const variableOf = (identifier) => {
      let scope = context.sourceCode.getScope(identifier)
      while (scope && !scope.set.has(identifier.name)) scope = scope.upper
      return scope?.set.get(identifier.name)
    }

    const writesOf = (identifier) => {
      const variable = variableOf(identifier)
      const definition = variable?.defs[0]
      if (definition?.type !== 'Variable' || definition.node.id !== definition.name) return []
      return variable.references.filter((reference) => reference.writeExpr)
    }

    const isJoiner = (callee) => {
      if (callee.type !== 'Identifier' || helpers.has(callee.name)) return false
      const definition = variableOf(callee)?.defs[0]
      if (definition?.type !== 'ImportBinding') return false
      const source = definition.parent.source.value
      return JOINER_MODULES.has(source) || (source === 'tailwind-merge' && definition.node.imported?.name === 'twJoin')
    }

    const returnsOf = (body) => {
      if (body.type !== 'BlockStatement') return [body]
      return body.body.filter((statement) => statement.type === 'ReturnStatement' && statement.argument).map((statement) => statement.argument)
    }

    const checkCall = (node, merged, seen) => {
      const { callee } = node
      const method = callee.type === 'MemberExpression' ? nameOf(callee) : undefined
      if (method === 'join') report(node, 'join()')
      else if (method === 'concat') report(node, 'concat()')
      else if (TRIMS.has(method)) check(callee.object, merged, seen)
      else if (isJoiner(callee)) {
        if (merged) for (const argument of node.arguments) check(argument, merged, seen)
        else report(node, `${callee.name}()`)
      }
    }

    const checkIdentifier = (node, merged, seen) => {
      for (const { identifier, writeExpr } of writesOf(node)) {
        if (seen.has(writeExpr)) continue
        seen.add(writeExpr)
        if (identifier.parent.type === 'AssignmentExpression' && identifier.parent.operator === '+=') {
          report(identifier.parent, CONCATENATION)
        } else {
          check(writeExpr, merged, seen)
        }
      }
    }

    const check = (node, merged, seen = new Set()) => {
      if (!node) return
      if (TYPE_ONLY.has(node.type)) return check(node.expression, merged, seen)
      if (FUNCTIONS.has(node.type)) {
        for (const returned of returnsOf(node.body)) check(returned, merged, seen)
        return
      }
      switch (node.type) {
        case 'BinaryExpression':
          if (node.operator === '+') report(node, CONCATENATION)
          return
        case 'TemplateLiteral':
          if (node.expressions.length > 0) report(node, TEMPLATE)
          return
        case 'TaggedTemplateExpression':
          return check(node.quasi, merged, seen)
        case 'ConditionalExpression':
          check(node.consequent, merged, seen)
          return check(node.alternate, merged, seen)
        case 'LogicalExpression':
          if (node.operator !== '&&') check(node.left, merged, seen)
          return check(node.right, merged, seen)
        case 'ArrayExpression':
          for (const element of node.elements) check(element, merged, seen)
          return
        case 'ObjectExpression':
          for (const property of node.properties) {
            if (property.type === 'SpreadElement') check(property.argument, merged, seen)
            else if (property.computed) check(property.key, merged, seen)
          }
          return
        case 'SpreadElement':
          return check(node.argument, merged, seen)
        case 'CallExpression':
          return checkCall(node, merged, seen)
        case 'Identifier':
          return checkIdentifier(node, merged, seen)
      }
    }

    const checkSpread = (node, seen = new Set()) => {
      if (!node || seen.has(node)) return
      seen.add(node)
      if (TYPE_ONLY.has(node.type)) return checkSpread(node.expression, seen)
      if (node.type === 'LogicalExpression') return checkSpread(node.right, seen)
      if (node.type === 'ConditionalExpression') {
        checkSpread(node.consequent, seen)
        return checkSpread(node.alternate, seen)
      }
      if (node.type === 'Identifier') {
        for (const { writeExpr } of writesOf(node)) checkSpread(writeExpr, seen)
        return
      }
      if (node.type !== 'ObjectExpression') return
      for (const property of node.properties) {
        if (property.type === 'SpreadElement') checkSpread(property.argument, seen)
        else if (!property.computed && CLASS_ATTRIBUTES.has(nameOf(property.key))) check(property.value, false)
      }
    }

    return {
      JSXAttribute(node) {
        if (!CLASS_ATTRIBUTES.has(node.name.name) || node.value?.type !== 'JSXExpressionContainer') return
        check(node.value.expression, false)
      },
      JSXSpreadAttribute(node) {
        checkSpread(node.argument)
      },
      CallExpression(node) {
        if (!helpers.has(nameOf(node.callee))) return
        for (const argument of node.arguments) check(argument, true)
      },
    }
  },
}
