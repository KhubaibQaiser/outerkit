import { EFFECTS, namesEffects, reactCalls } from './effect-calls.mjs'

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Require a named function for an effect in a use-*.ts hook' },
    messages: { unnamed: 'Name the effect after what it keeps in step with, as in useEffect(syncDocumentTitle, [title]).' },
    schema: [],
  },
  create(context) {
    if (!namesEffects(context.filename)) return {}
    const { calledName, isNamed } = reactCalls(context)

    return {
      CallExpression(node) {
        if (!EFFECTS.has(calledName(node.callee))) return
        const [effect] = node.arguments
        if (!isNamed(effect)) context.report({ node: effect ?? node, messageId: 'unnamed' })
      },
    }
  },
}
