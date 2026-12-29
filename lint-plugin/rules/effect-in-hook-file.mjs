import { EFFECTS, isHookFile, reactCalls } from './effect-calls.mjs'

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Require React effects to be written in a use-*.ts hook file' },
    messages: { hookFile: 'Move this React effect into a use-*.ts hook file.' },
    schema: [],
  },
  create(context) {
    if (isHookFile(context.filename)) return {}
    const { calledName } = reactCalls(context)

    return {
      CallExpression(node) {
        if (EFFECTS.has(calledName(node.callee))) context.report({ node, messageId: 'hookFile' })
      },
    }
  },
}
