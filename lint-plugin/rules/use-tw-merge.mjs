import { basename } from 'node:path'
import { bindingsOf, nameOf } from './use-tw-merge-bindings.mjs'

const SKIPPED_FILE = /\.(test|spec|config)\.[^.]+$|\.d\.[^.]*ts$/
const CLASS_PROP = /^(class|className)$|ClassName$/
const TYPE_ONLY = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ChainExpression'])
const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'])
const TRIMS = new Set(['trim', 'trimStart', 'trimEnd'])
const CONCATENATION = 'string concatenation'
const TEMPLATE = 'a template string'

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
    const { sourceCode } = context
    const { isHelper, isJoiner, writesOf } = bindingsOf(sourceCode, new Set(context.options[0].helpers))
    const reported = new Set()

    const report = (node, how) => {
      if (reported.has(node)) return
      reported.add(node)
      context.report({ node, messageId: 'join', data: { how } })
    }

    const returnsOf = (body) => {
      if (body.type !== 'BlockStatement') return [body]
      const returned = []
      const walk = (node) => {
        if (FUNCTIONS.has(node.type)) return
        if (node.type === 'ReturnStatement') returned.push(node.argument)
        else for (const key of sourceCode.visitorKeys[node.type]) for (const child of [node[key]].flat()) if (child) walk(child)
      }
      walk(body)
      return returned
    }

    const checkCall = (node, merged, seen) => {
      const { callee } = node
      const method = callee.type === 'MemberExpression' ? nameOf(callee) : undefined
      if (method === 'join') report(node, 'join()')
      else if (method === 'concat') report(node, 'concat()')
      else if (TRIMS.has(method)) check(callee.object, merged, seen)
      else if (isJoiner(callee)) {
        if (merged) for (const argument of node.arguments) check(argument, merged, seen)
        else report(node, `${nameOf(callee)}()`)
      }
    }

    const checkIdentifier = (node, merged, seen) => {
      for (const write of writesOf(node)) {
        if (seen.has(write)) continue
        seen.add(write)
        check(write.type === 'VariableDeclarator' ? write.init : write, merged, seen)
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
        case 'AssignmentExpression':
          if (node.operator === '+=') report(node, CONCATENATION)
          else check(node.right, merged, seen)
          return
        case 'AssignmentPattern':
          return check(node.right, merged, seen)
        case 'SequenceExpression':
          return check(node.expressions.at(-1), merged, seen)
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
      if (node.type === 'AssignmentExpression' || node.type === 'AssignmentPattern') return checkSpread(node.right, seen)
      if (node.type === 'VariableDeclarator') return checkSpread(node.init, seen)
      if (node.type === 'Identifier') {
        for (const write of writesOf(node)) checkSpread(write, seen)
        return
      }
      if (node.type !== 'ObjectExpression') return
      for (const property of node.properties) {
        if (property.type === 'SpreadElement') checkSpread(property.argument, seen)
        else if (!property.computed && CLASS_PROP.test(nameOf(property.key))) check(property.value, false)
      }
    }

    return {
      JSXAttribute(node) {
        if (!CLASS_PROP.test(node.name.name) || node.value?.type !== 'JSXExpressionContainer') return
        check(node.value.expression, false)
      },
      JSXSpreadAttribute(node) {
        checkSpread(node.argument)
      },
      CallExpression(node) {
        if (!isHelper(node.callee)) return
        for (const argument of node.arguments) check(argument, true)
      },
    }
  },
}
