import { basename } from 'node:path'

const CHECKED_FILE = /\.(tsx|jsx|js)$/
const SKIPPED_FILE = /\.(test|spec|config)\.[^.]+$/
const STORY_FILE = /\.stories\.[^.]+$/
const COMPONENT_NAME = /^[A-Z](?:[A-Za-z0-9]*[a-z][A-Za-z0-9]*)?$/
const FUNCTION_VALUES = new Set(['ArrowFunctionExpression', 'FunctionExpression'])
const WRAPPERS = new Set(['memo', 'forwardRef'])
const TYPE_ONLY = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'])

export const isCheckedFile = (filename) => {
  const name = basename(filename)
  return CHECKED_FILE.test(name) && !SKIPPED_FILE.test(name)
}

export const isStoryFile = (filename) => STORY_FILE.test(basename(filename))

export const isComponentName = (name) => COMPONENT_NAME.test(name)

export const unwrap = (node) => (TYPE_ONLY.has(node?.type) ? unwrap(node.expression) : node)

const isComponentValue = (value) => {
  const node = unwrap(value)
  if (!node) return false
  if (node.type === 'CallExpression') return WRAPPERS.has(node.callee.name)
  return FUNCTION_VALUES.has(node.type)
}

const declaredIds = (statement) => {
  const node = statement.type.startsWith('Export') ? statement.declaration : statement
  if (node?.type === 'FunctionDeclaration') return node.id && !node.generator ? [node.id] : []
  if (node?.type !== 'VariableDeclaration' || node.kind !== 'const') return []
  return node.declarations.filter((declarator) => isComponentValue(declarator.init)).map((declarator) => declarator.id)
}

export const componentIds = (program) =>
  program.body.flatMap(declaredIds).filter((id) => isComponentName(id.name))

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Allow one React component per file' },
    messages: { extra: 'One React component per file: move {{name}} into its own file.' },
    schema: [],
  },
  create(context) {
    if (!isCheckedFile(context.filename) || isStoryFile(context.filename)) return {}
    return {
      Program(program) {
        for (const id of componentIds(program).slice(1)) {
          context.report({ node: id, messageId: 'extra', data: { name: id.name } })
        }
      },
    }
  },
}
