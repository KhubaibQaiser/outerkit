const stepName = /^\d{2}-[a-z0-9-]+$/u

export const stepsFile = /^docs\/plans\/(\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150})\/prs\/([a-z0-9-]+)\.json$/u
export const workflowBranch = /^feature\/\d{4}-\d{2}-\d{2}-/u
export const branchOf = (work, name) => `feature/${work}-${name}`

export function parseSteps(text) {
  const value = JSON.parse(text)
  const steps = value?.steps
  const valid =
    Array.isArray(steps) &&
    Object.keys(value).length === 1 &&
    steps.length > 0 &&
    steps.every((step) => typeof step === 'string' && stepName.test(step)) &&
    new Set(steps).size === steps.length
  if (!valid) throw new Error('it must be { "steps": ["01-name", ...] }, each step once')
  return steps
}
