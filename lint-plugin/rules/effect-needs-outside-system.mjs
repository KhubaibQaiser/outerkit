import { EFFECTS, isHookFile, namesEffects, reactCalls, unwrap } from './effect-calls.mjs'

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])
const INERT_GLOBALS = new Set(['undefined', 'NaN', 'Infinity'])
const CONVERSIONS = new Set(['String', 'Number', 'Boolean'])
const NAMESPACE_CALLS = { Math: () => true, JSON: () => true, Object: (name) => ['keys', 'values', 'entries'].includes(name) }
const CALLBACK_METHODS = new Set(['map', 'filter', 'reduce', 'find', 'findIndex', 'some', 'every', 'flatMap', 'toSorted'])
const METHODS = new Set([
  ...CALLBACK_METHODS,
  ...['at', 'charAt', 'concat', 'endsWith', 'flat', 'includes', 'indexOf', 'join', 'padEnd', 'padStart', 'slice', 'split'],
  ...['startsWith', 'substring', 'toFixed', 'toLowerCase', 'toReversed', 'toString', 'toUpperCase', 'trim'],
])
const OUTSIDE_PROPERTIES = new Set([
  ...['current', 'matches', 'readyState'],
  ...['offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'clientWidth', 'clientHeight'],
  ...['scrollWidth', 'scrollHeight', 'scrollTop', 'scrollLeft', 'naturalWidth', 'naturalHeight'],
])

const propertyName = (node, key) => (node.computed ? key.value : (key.name ?? key.value))

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow an effect that reaches no outside system' },
    messages: {
      noOutsideSystem: 'This effect reaches no outside system, it only sets state. Compute the value while rendering, or set it in the event handler.',
    },
    schema: [],
  },
  create(context) {
    const { variableOf, definitionOf, calledName, isNamed } = reactCalls(context)
    const reportedLines = new Set()
    const found = []
    let followed
    let setsState

    const isGlobal = (identifier) => !definitionOf(identifier)

    const isReassigned = (identifier) => variableOf(identifier).references.some((reference) => reference.isWrite() && !reference.init)

    const localFunction = (identifier) => {
      const definition = definitionOf(identifier)
      if (!definition || isReassigned(identifier)) return undefined
      if (definition.type === 'FunctionName') return definition.node
      if (definition.type !== 'Variable' || definition.node.id !== definition.name || !definition.node.init) return undefined
      let value = unwrap(definition.node.init)
      if (value.type === 'CallExpression' && calledName(value.callee) === 'useCallback') value = value.arguments[0]
      return FUNCTIONS.has(value?.type) ? value : undefined
    }

    const isSetter = (identifier) => {
      const definition = definitionOf(identifier)
      if (definition?.type !== 'Variable' || isReassigned(identifier)) return false
      const { id, init } = definition.node
      if (id.type !== 'ArrayPattern' || id.elements[1] !== definition.name) return false
      return init?.type === 'CallExpression' && calledName(init.callee) === 'useState'
    }

    const isInert = (node) => {
      if (!node) return false
      if (node.type === 'Literal') return true
      if (node.type === 'TemplateLiteral') return node.expressions.length === 0
      if (node.type === 'UnaryExpression') return isInert(node.argument)
      if (node.type === 'ArrayExpression') return node.elements.every(isInert)
      if (node.type === 'ObjectExpression') return node.properties.every((property) => isInert(property.value))
      return false
    }

    const isReadable = (identifier) => {
      const variable = variableOf(identifier)
      const definition = variable?.defs[0]
      if (!definition) return INERT_GLOBALS.has(identifier.name)
      if (variable.scope.type !== 'module' && variable.scope.type !== 'global') return true
      return Boolean(localFunction(identifier)) || (definition.parent?.kind === 'const' && isInert(definition.node.init))
    }

    const isLocal = (identifier) => {
      let node = definitionOf(identifier)?.name
      while (node && !followed.has(node)) node = node.parent
      return Boolean(node)
    }

    const isValue = (node) => isPure(node, true)

    const isArgument = (node) => {
      const passed = node.type === 'Identifier' ? (localFunction(node) ?? node) : node
      return FUNCTIONS.has(passed.type) ? follow(passed, true) : isValue(passed)
    }

    const isCallback = (node) => {
      if (node?.type !== 'Identifier') return FUNCTIONS.has(node?.type) && follow(node, true)
      if (CONVERSIONS.has(node.name) && isGlobal(node)) return true
      const local = localFunction(node)
      return Boolean(local) && follow(local, true)
    }

    const isPureCall = (node, used) => {
      const callee = unwrap(node.callee)
      if (callee.type === 'Identifier') {
        if (isSetter(callee)) {
          setsState = true
          return node.arguments.every(isArgument)
        }
        const local = localFunction(callee)
        if (local) return node.arguments.every(isArgument) && follow(local, used)
        return CONVERSIONS.has(callee.name) && isGlobal(callee) && node.arguments.every(isValue)
      }
      if (callee.type !== 'MemberExpression' || callee.computed) return false
      const { object, property } = callee
      if (object.type === 'Identifier' && Object.hasOwn(NAMESPACE_CALLS, object.name) && isGlobal(object)) {
        return NAMESPACE_CALLS[object.name](property.name) && node.arguments.every(isValue)
      }
      if (!used || !METHODS.has(property.name) || !isValue(object)) return false
      if (!CALLBACK_METHODS.has(property.name)) return node.arguments.every(isValue)
      const [callback, ...rest] = node.arguments
      return isCallback(callback) && rest.every(isValue)
    }

    const isPure = (node, used) => {
      switch (node.type) {
        case 'Literal':
        case 'ArrowFunctionExpression':
        case 'FunctionExpression':
          return true
        case 'Identifier':
          return isReadable(node)
        case 'TemplateLiteral':
          return node.expressions.every(isValue)
        case 'ArrayExpression':
          return node.elements.every((element) => !element || isValue(element))
        case 'SpreadElement':
          return isValue(node.argument)
        case 'ObjectExpression':
          return node.properties.every((property) => {
            if (property.type === 'SpreadElement') return isValue(property.argument)
            return property.kind === 'init' && (!property.computed || isValue(property.key)) && isValue(property.value)
          })
        case 'MemberExpression':
          if (OUTSIDE_PROPERTIES.has(propertyName(node, node.property))) return false
          if (node.object.name === 'Math' && isGlobal(node.object)) return true
          return isValue(node.object) && (!node.computed || isValue(node.property))
        case 'UnaryExpression':
          return node.operator !== 'delete' && isPure(node.argument, used)
        case 'BinaryExpression':
          return isValue(node.left) && isValue(node.right)
        case 'LogicalExpression':
          return isValue(node.left) && isPure(node.right, used)
        case 'ConditionalExpression':
          return isValue(node.test) && isPure(node.consequent, used) && isPure(node.alternate, used)
        case 'AssignmentExpression':
          return node.left.type === 'Identifier' && isLocal(node.left) && isValue(node.right)
        case 'UpdateExpression':
          return node.argument.type === 'Identifier' && isLocal(node.argument)
        case 'CallExpression':
          return isPureCall(node, used)
        case 'ChainExpression':
          return isPure(node.expression, used)
        default:
          return unwrap(node) !== node && isPure(unwrap(node), used)
      }
    }

    const isPurePattern = (node) => {
      if (!node || node.type === 'Identifier') return true
      if (node.type === 'RestElement') return isPurePattern(node.argument)
      if (node.type === 'AssignmentPattern') return isValue(node.right) && isPurePattern(node.left)
      if (node.type === 'ArrayPattern') return node.elements.every(isPurePattern)
      return node.properties.every((property) => {
        if (property.type === 'RestElement') return isPurePattern(property.argument)
        return !OUTSIDE_PROPERTIES.has(propertyName(property, property.key)) && isPurePattern(property.value)
      })
    }

    const isPureStatement = (node, returns) => {
      switch (node.type) {
        case 'ExpressionStatement':
          return isPure(node.expression, false)
        case 'BlockStatement':
          return node.body.every((statement) => isPureStatement(statement, returns))
        case 'IfStatement':
          return isValue(node.test) && isPureStatement(node.consequent, returns) && (!node.alternate || isPureStatement(node.alternate, returns))
        case 'VariableDeclaration':
          return node.declarations.every(({ id, init }) => isPurePattern(id) && (!init || isValue(init)))
        case 'ReturnStatement':
          return !node.argument || returns(node.argument)
        case 'EmptyStatement':
        case 'FunctionDeclaration':
          return true
        default:
          return false
      }
    }

    const follow = (node, used) => {
      if (followed.has(node)) return true
      followed.add(node)
      if (node.async || node.generator || !node.body || !node.params.every(isPurePattern)) return false
      if (node.body.type !== 'BlockStatement') return isPure(node.body, used)
      return isPureStatement(node.body, (returned) => isPure(returned, used))
    }

    const isSetterStatement = (node) => {
      if (node.type === 'LogicalExpression') return node.operator === '&&' && isValue(node.left) && isSetterStatement(node.right)
      return node.type === 'CallExpression' && node.callee.type === 'Identifier' && isSetter(node.callee) && isPureCall(node, false)
    }

    const onlySetsState = (effect) => {
      if (effect.async || effect.generator) return false
      followed = new Set([effect])
      setsState = false
      const pure = effect.body.type === 'BlockStatement' ? isPureStatement(effect.body, () => false) : isSetterStatement(effect.body)
      return pure && setsState
    }

    const noteLine = (node, name) => {
      if (EFFECTS.has(name)) reportedLines.add(node.loc.start.line)
    }

    return {
      ImportSpecifier: (node) => noteLine(node, node.imported.name ?? node.imported.value),
      MemberExpression: (node) => noteLine(node, propertyName(node, node.property)),
      CallExpression(node) {
        if (!EFFECTS.has(calledName(node.callee))) return
        const [argument] = node.arguments
        if (!argument || (namesEffects(context.filename) && !isNamed(argument))) return
        found.push({ node, argument: unwrap(argument) })
      },
      'Program:exit'() {
        for (const { node, argument } of found) {
          if (!isHookFile(context.filename) && reportedLines.has(node.loc.start.line)) continue
          const effect = argument.type === 'Identifier' ? localFunction(argument) : argument
          if (FUNCTIONS.has(effect?.type) && onlySetsState(effect)) context.report({ node, messageId: 'noOutsideSystem' })
        }
      },
    }
  },
}
