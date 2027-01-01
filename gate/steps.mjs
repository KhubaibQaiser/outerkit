const stepName = /^\d{2}-[a-z0-9-]+$/u
export const reviewFixes = 'review-fixes'

export const stepsFile = /^docs\/plans\/(\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150})\/prs\/([a-z0-9-]+)\.json$/u
export const workflowBranch = /^feature\/\d{4}-\d{2}-\d{2}-/u
export const branchOf = (work, name) => `feature/${work}-${name}`

const areSteps = (steps) =>
  Array.isArray(steps) &&
  steps.length > 0 &&
  steps.every((step) => typeof step === 'string' && stepName.test(step)) &&
  new Set(steps).size === steps.length

const isFixes = (name, steps) => name === reviewFixes && Array.isArray(steps) && steps.length === 0

export function parseSteps(text, name) {
  const value = JSON.parse(text)
  const steps = value?.steps
  if (!(areSteps(steps) || isFixes(name, steps)) || Object.keys(value).length !== 1) throw new Error('it must be { "steps": ["01-name", ...] }, each step once')
  return steps
}

export function parseGrouping(text) {
  const value = JSON.parse(text)
  const isList = typeof value === 'object' && value !== null && !Array.isArray(value)
  const names = isList ? Object.keys(value) : []
  const shaped = names.length > 0 && names.every((name) => /^[a-z0-9-]+$/u.test(name) && (areSteps(value[name]) || isFixes(name, value[name])))
  if (!shaped || !areSteps(names.flatMap((name) => value[name]))) {
    throw new Error('it must be { "<pull request>": ["01-name", ...] }, each step once')
  }
  return value
}
