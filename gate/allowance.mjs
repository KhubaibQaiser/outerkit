import { appAnswer, timeOf } from './record.mjs'

const keys = ['answeredBy', 'at', 'head', 'kind', 'pr', 'run', 'v']

export function allowanceProblem(text, { number, head }) {
  let value
  try {
    value = JSON.parse(text)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return 'it is not JSON'
  }
  if (Object.keys(value ?? {}).sort().join() !== keys.join()) return `it must hold exactly ${keys.join(', ')}`
  if (value.v !== 1 || value.kind !== 'allowance') return 'it is not a version 1 allowance'
  if (value.pr !== number) return 'it is for another pull request'
  if (value.head !== head) return 'it is for another commit'
  if (value.answeredBy !== appAnswer) return `answeredBy must be exactly "${appAnswer}"`
  return timeOf(value.at) !== null && typeof value.run === 'string' && value.run !== '' ? null : 'it lacks the time or the run of the answer'
}
