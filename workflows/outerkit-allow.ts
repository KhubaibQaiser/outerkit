import { allowTarget, leaveAllowance, rerunGate } from './outerkit-flow/machine.ts'
import { namer } from './outerkit-flow/names.ts'
import { Stopped, basics } from './outerkit-flow/shared.ts'

const { workflow, title, stop } = T3

const ALLOW = 'Allow'
const APP = 'T3 Code Desktop'

const text = Schema.String
const record = (fields: Record<string, unknown>) => Schema.Struct(fields)
const TARGET = record({ url: text, repository: text, number: Schema.Number, title: text, head: text, open: Schema.Boolean, failedRun: Schema.NullOr(text) })

workflow(
  'outerkit-allow',
  { version: 1, payload: record({ request: text }) },
  Effect.fn(function* (input: { request: string }, run: { id: string }) {
    const name = namer()
    const { io, put } = basics(name)
    try {
      const target = yield* io('read', TARGET, () => allowTarget(input.request.trim()))
      if (!target.open) throw new Stopped(`${input.request} is not the URL of an open pull request`)
      yield* title(`Allow ${target.repository}#${target.number}`)
      const answer = yield* put(
        'allow',
        {
          title: `Allow #${target.number} "${target.title}" to pass the merge check at commit ${target.head.slice(0, 7)}?`,
          body: 'The check still lists what it would refuse, and lets this commit through. A later commit needs a new answer.',
          choices: [{ value: ALLOW }, { value: "Don't allow" }],
        },
        [{ label: 'Pull request', url: target.url }],
      )
      if (answer.choice !== ALLOW) throw new Stopped('you did not allow it')
      const { answeredBy, answeredAt } = answer
      if (answeredBy !== APP) throw new Stopped('only an answer in the app is your allowance')
      yield* io('record', Schema.Void, () => leaveAllowance(target, { answeredBy, at: answeredAt as string, run: run.id }))
      if (target.failedRun === null) return { next: `The allowance is on ${target.url}, which has no failed outerkit-gate check to run again.` }
      yield* io('rerun', Schema.Void, () => rerunGate(target.repository, target.failedRun as string))
      return { next: `The merge check of ${target.url} is running again.` }
    } catch (error) {
      if (!(error instanceof Stopped)) throw error
      return yield* stop(error.message)
    }
  }),
)
