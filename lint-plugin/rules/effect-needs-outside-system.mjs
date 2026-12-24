import { EFFECTS, isHookFile, namesEffects, reactCalls, unwrap } from './effect-calls.mjs'

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'])
const INERT_GLOBALS = new Set(['undefined', 'NaN', 'Infinity'])
const STATE_HOOKS = new Set(['useState', 'useReducer'])
const CONVERSIONS = new Set(['String', 'Number', 'Boolean'])
const NAMESPACE_CALLS = {
  Math: (name) => name !== 'random',
  JSON: (name) => ['parse', 'stringify'].includes(name),
  Object: (name) => ['keys', 'values', 'entries'].includes(name),
}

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

    const hookOf = (definition, position) => {
      if (definition?.type !== 'Variable') return undefined
      const { id, init } = definition.node
      if (id.type !== 'ArrayPattern' || id.elements[position] !== definition.name || init?.type !== 'CallExpression') return undefined
      return calledName(init.callee)
    }

    const isSetter = (identifier) => hookOf(definitionOf(identifier), 1) === 'useState' && !isReassigned(identifier)

    const isFixedPrimitive = (node) => {
      if (node?.type === 'UnaryExpression') return isFixedPrimitive(node.argument)
      return node?.type === 'Literal' || (node?.type === 'TemplateLiteral' && node.expressions.length === 0)
    }

    const isFixed = (node) => {
      if (!node) return false
      if (isFixedPrimitive(node)) return true
      if (node.type === 'ArrayExpression') return node.elements.every(isFixed)
      if (node.type === 'ObjectExpression') return node.properties.every((property) => isFixed(property.value))
      return false
    }

    const bindsWholeOrProperty = (name, owner) => {
      let node = name
      if (node.parent.type === 'AssignmentPattern') {
        if (!isFixed(node.parent.right)) return false
        node = node.parent
      }
      if (node.parent.computed) return false
      if (node.parent.type === 'RestElement' || node.parent.type === 'Property') node = node.parent
      if (node.parent.type === 'ObjectPattern') node = node.parent
      if (node.parent.type === 'AssignmentPattern') {
        if (!isFixed(node.parent.right)) return false
        node = node.parent
      }
      return node.parent === owner
    }

    const isLocal = (identifier) => {
      let node = definitionOf(identifier)?.name
      while (node && !followed.has(node)) node = node.parent
      return Boolean(node)
    }

    const isProps = (node) => {
      if (node?.type !== 'Identifier' || node.name !== 'props' || isLocal(node)) return false
      const definition = definitionOf(node)
      return definition?.type === 'Parameter' && definition.name.parent === definition.node && !isReassigned(node)
    }

    const isFromProps = (name, { id, init }) => id.type === 'ObjectPattern' && isProps(init) && bindsWholeOrProperty(name, id.parent)

    const isSure = (identifier) => {
      if (isLocal(identifier)) return !localFunction(identifier)
      const definition = definitionOf(identifier)
      if (!definition) return INERT_GLOBALS.has(identifier.name)
      if (isReassigned(identifier)) return false
      if (definition.type === 'Parameter') return bindsWholeOrProperty(definition.name, definition.node)
      if (definition.type !== 'Variable') return false
      if (definition.node.id === definition.name) return definition.parent.kind === 'const' && isFixedPrimitive(definition.node.init)
      return STATE_HOOKS.has(hookOf(definition, 0)) || isFromProps(definition.name, definition.node)
    }

    const isArgument = (node) => {
      const passed = node.type === 'Identifier' ? (localFunction(node) ?? node) : node
      return FUNCTIONS.has(passed.type) ? follow(passed) : isPure(passed)
    }

    const isPureCall = (node) => {
      const callee = unwrap(node.callee)
      if (callee.type === 'Identifier') {
        if (isSetter(callee)) {
          setsState = true
          return node.arguments.every(isArgument)
        }
        if (!node.arguments.every(isPure)) return false
        const local = localFunction(callee)
        return local ? follow(local) : CONVERSIONS.has(callee.name) && !definitionOf(callee)
      }
      const { object, property } = callee
      if (callee.type !== 'MemberExpression' || callee.computed || !Object.hasOwn(NAMESPACE_CALLS, object.name) || definitionOf(object)) return false
      return NAMESPACE_CALLS[object.name](property.name) && node.arguments.every(isPure)
    }

    const isPure = (node) => {
      switch (node.type) {
        case 'Literal':
          return true
        case 'Identifier':
          return isSure(node)
        case 'TemplateLiteral':
          return node.expressions.every(isPure)
        case 'ArrayExpression':
          return node.elements.every((element) => !element || isPure(element))
        case 'SpreadElement':
          return isPure(node.argument)
        case 'ObjectExpression':
          return node.properties.every((property) => {
            if (property.type === 'SpreadElement') return isPure(property.argument)
            return property.kind === 'init' && (!property.computed || isPure(property.key)) && isPure(property.value)
          })
        case 'MemberExpression':
          if (node.computed) return false
          if (node.object.name === 'Math' && !definitionOf(node.object)) return NAMESPACE_CALLS.Math(node.property.name)
          return isProps(node.object)
        case 'UnaryExpression':
          return node.operator !== 'delete' && isPure(node.argument)
        case 'BinaryExpression':
        case 'LogicalExpression':
          return isPure(node.left) && isPure(node.right)
        case 'ConditionalExpression':
          return isPure(node.test) && isPure(node.consequent) && isPure(node.alternate)
        case 'AssignmentExpression':
          return node.left.type === 'Identifier' && isLocal(node.left) && isPure(node.right)
        case 'UpdateExpression':
          return node.argument.type === 'Identifier' && isLocal(node.argument)
        case 'CallExpression':
          return isPureCall(node)
        case 'ChainExpression':
          return isPure(node.expression)
        default:
          return unwrap(node) !== node && isPure(unwrap(node))
      }
    }

    const isPlainBinding = (node) => {
      if (node.type === 'AssignmentPattern') return isFixed(node.right) && node.left.type === 'Identifier'
      if (node.type === 'RestElement') return node.argument.type === 'Identifier'
      return node.type === 'Identifier'
    }

    const isPureDeclaration = ({ id, init }) => {
      if (id.type !== 'Identifier') {
        const isPlainProperty = (property) => !property.computed && isPlainBinding(property.type === 'RestElement' ? property : property.value)
        return id.type === 'ObjectPattern' && isProps(init) && id.properties.every(isPlainProperty)
      }
      return !init || FUNCTIONS.has(init.type) || isPure(init)
    }

    const isPureStatement = (node, returns) => {
      switch (node.type) {
        case 'ExpressionStatement':
          return isPure(node.expression)
        case 'BlockStatement':
          return node.body.every((statement) => isPureStatement(statement, returns))
        case 'IfStatement':
          return isPure(node.test) && isPureStatement(node.consequent, returns) && (!node.alternate || isPureStatement(node.alternate, returns))
        case 'VariableDeclaration':
          return node.declarations.every(isPureDeclaration)
        case 'ReturnStatement':
          return !node.argument || returns(node.argument)
        case 'EmptyStatement':
        case 'FunctionDeclaration':
          return true
        default:
          return false
      }
    }

    const follow = (node) => {
      if (followed.has(node)) return true
      followed.add(node)
      if (node.async || node.generator || !node.body || !node.params.every(isPlainBinding)) return false
      if (node.body.type !== 'BlockStatement') return isPure(node.body)
      return isPureStatement(node.body, isPure)
    }

    const isSetterStatement = (node) => {
      switch (node.type) {
        case 'LogicalExpression':
          return node.operator === '&&' && isPure(node.left) && isSetterStatement(node.right)
        case 'ConditionalExpression':
          return isPure(node.test) && isSetterStatement(node.consequent) && isSetterStatement(node.alternate)
        case 'UnaryExpression':
          return node.operator === 'void' && isSetterStatement(node.argument)
        default:
          return node.type === 'CallExpression' && node.callee.type === 'Identifier' && isSetter(node.callee) && isPureCall(node)
      }
    }

    const onlySetsState = (effect) => {
      if (effect.async || effect.generator || !effect.params.every(isPlainBinding)) return false
      followed = new Set([effect])
      setsState = false
      const pure = effect.body.type === 'BlockStatement' ? isPureStatement(effect.body, isSetterStatement) : isSetterStatement(effect.body)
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
