import { readFileSync } from 'node:fs'
import { append } from '../plugins/khubaib/lib/log.mjs'
import { allowanceProblem } from './allowance.mjs'
import { checkPaths, chunkStatus, rowStatus } from './paths.mjs'
import { validateRecord } from './record.mjs'
import { parseGrouping, reviewFixes, stepsFile } from './steps.mjs'

export const GATE_IMPORTS = [
  'plugins/khubaib/lib/host.mjs',
  'plugins/khubaib/lib/log.mjs',
  'plugins/khubaib/lib/state.mjs',
]

export const SETTINGS = '.outerkit/gate.json'
const gateWorkflow = '.github/workflows/gate.yml'
const modeFile = /^docs\/plans\/([^/]+)\/mode$/iu
const chunkName = /^\d{2}-[a-z0-9-]+$/u
const commitId = /^[0-9a-f]{40}$/u
const workId = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150}$/u
const jsonText = /"[^"\\]*(?:\\.[^"\\]*)*"/gu
const notFromApp = /^approvals\[\d+\]\.answeredBy: /u

class GateFault extends Error {}

function parseJson(text) {
  let members = -1
  const value = JSON.parse(text, function (key, member) {
    if (!Array.isArray(this)) members += 1
    return member
  })
  if (text.replace(jsonText, '').split(':').length - 1 !== members) throw new GateFault('a key is repeated')
  return value
}

const failure = (rule, detail) => ({ rule, detail })

function isYolo(text) {
  if (text === null) return false
  try {
    return JSON.parse(text)?.mode === 'yolo'
  } catch (error) {
    throw new GateFault('the mode file is not JSON', { cause: error })
  }
}

function recordFailures(text, planFolder, expected, label) {
  let record
  try {
    record = parseJson(text)
  } catch (error) {
    if (!(error instanceof SyntaxError) && !(error instanceof GateFault) && !(error instanceof RangeError)) throw error
    const reason = error instanceof GateFault ? error.message : 'it is not JSON that can be read'
    return [failure('record-invalid', `${label}: ${reason}`)]
  }
  const problems = validateRecord(record, planFolder).problems.map((problem) =>
    problem.replace(/has the unknown key .*$/su, 'has an unknown key'),
  )
  if (record?.kind !== expected.kind) problems.push(`kind: must be ${expected.kind} for this PR`)
  if (expected.chunks && !expected.chunks.includes(record?.chunk)) {
    problems.push(`chunk: must be ${expected.chunks.join(' or ')} for this PR`)
  }
  if (expected.number && record?.pr !== expected.number) problems.push(`pr: must be ${expected.number} for this PR`)
  return problems.map((problem) =>
    failure(notFromApp.test(problem) ? 'approval-not-from-app' : 'record-invalid', `${label}: ${problem}`),
  )
}

function stageFailures(pr, record, base, planFolder) {
  const isBuild = stageOf(pr) === 'build'
  const built = pr.chunks.length > 0 ? { kind: 'chunk', chunks: pr.chunks } : { kind: 'fixes' }
  const expected = isBuild ? { ...built, number: pr.number } : { kind: 'plan' }
  const own = recordFailures(record, planFolder, expected, 'record')
  if (isBuild) {
    if (base.record === null) return [...own, failure('record-invalid', 'base record: the base holds no plan record')]
    return [...own, ...recordFailures(base.record, planFolder, { kind: 'plan' }, 'base record')]
  }
  if (base.record === null) return own
  return [...own, failure('record-invalid', 'base record: this work already has a plan record on the base')]
}

function closedReason(chunk, { chunk: file, status }) {
  if (file === null) return 'the plan on the base has no such chunk'
  const lines = file.split('\n')
  if (lines.some((line) => line.startsWith('issue:')) && !lines.some((line) => line.startsWith('Status:'))) return null
  const states = [chunkStatus(file), status === null ? null : rowStatus(status, chunk)]
  if (states.includes('done')) return 'it is already done on the base'
  return states.includes(null) ? 'it has no readable status on the base' : null
}

function plannedProblem(pr, { grouping, mode, built }) {
  if (grouping === null) return 'the base holds no pull-requests.json for this work'
  let planned
  try {
    planned = parseGrouping(grouping)
  } catch (error) {
    throw new GateFault('base.grouping is not a list of pull requests', { cause: error })
  }
  const name = stepsFile.exec(pr.stepsFile)[2]
  if (!Object.hasOwn(planned, name)) return `the plan lists no pull request ${name}`
  if (JSON.stringify(planned[name]) !== JSON.stringify(pr.chunks)) return `the plan lists ${planned[name].join(', ') || 'no step'} for ${name}`
  if (pr.chunks.length > 0) return null
  if (!isYolo(mode)) return 'only a yolo work has a last pull request of fixes'
  const open = Object.keys(planned).filter((other) => other !== name && !built.includes(other))
  return open.length === 0 ? null : `${open.join(', ')} is not merged yet`
}

function listProblem(planFolder, files) {
  const tasks = `${planFolder}/tasks/`
  const chunks = files
    .filter(({ path, head }) => head !== null && path.startsWith(tasks) && path.endsWith('.md'))
    .map(({ path }) => path.slice(tasks.length, -'.md'.length))
  const list = files.find(({ path }) => path === `${planFolder}/pull-requests.json`)?.head ?? null
  if (list === null) return chunks.length === 0 ? null : 'the plan adds chunks and no pull-requests.json'
  let grouping
  try {
    grouping = parseGrouping(list)
  } catch {
    return 'pull-requests.json is not a list of pull requests that names each step once'
  }
  const mode = files.find(({ path }) => path === `${planFolder}/mode`)?.head ?? null
  if (grouping[reviewFixes]?.length === 0 && !isYolo(mode)) return `only a yolo plan lists ${reviewFixes} with no step`
  const listed = Object.values(grouping).flat()
  const same = JSON.stringify(listed.sort()) === JSON.stringify(chunks.sort())
  return same ? null : 'pull-requests.json does not hold exactly the chunks of the plan'
}

function isControlPath(path) {
  const form = path.normalize('NFKC').toLowerCase()
  return (
    form === 'gate' ||
    form.startsWith('gate/') ||
    [...GATE_IMPORTS, gateWorkflow].some((file) => file === form || file.startsWith(`${form}/`))
  )
}

function changesMode({ path, base }, pr) {
  const match = modeFile.exec(path.normalize('NFKC'))
  if (!match) return false
  const addedByItsPlanPr = base === null && pr.stepsFile === null && path === `docs/plans/${pr.work}/mode`
  return !addedByItsPlanPr
}

export function checkPr(input) {
  const failures = refusals(input)
  if (failures.length === 0) return { ok: true, failures }
  const problem = permissionProblem(input)
  if (problem === null) return { ok: true, failures, allowed: true }
  if (problem !== '') failures.push(failure('allowance-invalid', `the allowance does not count: ${problem}`))
  return { ok: false, failures }
}

function permissionProblem({ pr, allowance, approvedBy, account, author, ignoredBy }) {
  if (account === null) return `no account is set: add ${SETTINGS} with {"account":"<login>"} on the base branch`
  if (account.toLowerCase() !== author.toLowerCase()) {
    if (approvedBy !== null) return null
    return allowance === null && ignoredBy === null ? '' : 'another account opened this pull request, so it needs an approving review'
  }
  if (allowance !== null) return allowanceProblem(allowance, pr)
  return ignoredBy === null ? '' : `a comment by ${ignoredBy} does not count: only ${account} answers in the app`
}

export function ownFileFailures(pr, files) {
  const failures = []
  for (const entry of files) {
    const name = JSON.stringify(entry.path)
    if (isControlPath(entry.path)) failures.push(failure('control-path-touched', `${name} is part of the gate`))
    if (changesMode(entry, pr)) {
      failures.push(failure('mode-changed', `${name}: only the plan PR of a work may add its mode file`))
    }
  }
  return failures
}

export const stageOf = (pr) => (pr.stepsFile === null ? 'tasks' : 'build')

export function stagePathFailures(pr, files, notes) {
  const stage = stageOf(pr)
  const context = { chunks: pr.chunks, stepsFile: pr.stepsFile, notes }
  const { outside } = checkPaths(stage, `docs/plans/${pr.work}`, files, context)
  return outside.map((path) => failure('path-outside-stage', `${JSON.stringify(path)} is outside what the ${stage} stage may change`))
}

function refusals({ pr, files, record, base }) {
  const failures = []
  if (record === null) failures.push(failure('no-record-no-allowance', 'the PR has no stage record'))
  failures.push(...ownFileFailures(pr, files))
  for (const [index, chunk] of pr.chunks.entries()) {
    const closed = closedReason(chunk, { chunk: base.chunks[index], status: base.status })
    if (closed !== null) failures.push(failure('chunk-not-open', `${chunk}: ${closed}`))
  }
  const unplanned = pr.stepsFile === null ? null : plannedProblem(pr, base)
  if (unplanned !== null) failures.push(failure('steps-not-planned', unplanned))
  if (pr.work === null) {
    if (record !== null) failures.push(failure('record-invalid', 'record: the PR belongs to no work'))
    return failures
  }

  const planFolder = `docs/plans/${pr.work}`
  const stage = stageOf(pr)
  const unlisted = stage === 'tasks' ? listProblem(planFolder, files) : null
  if (unlisted !== null) failures.push(failure('steps-not-planned', unlisted))
  failures.push(...stagePathFailures(pr, files, base.notes))
  return record === null ? failures : failures.concat(stageFailures(pr, record, base, planFolder))
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value) => typeof value === 'string'
const isTextOrNull = (value) => value === null || isText(value)
const matching = (shape) => (value) => value === null || (isText(value) && shape.test(value))

function assertShape(value, rules, at) {
  if (!isObject(value)) throw new GateFault(`${at} must be an object`)
  const keys = Object.keys(rules)
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new GateFault(`${at} has an unknown key`)
  for (const key of keys) {
    if (!Object.hasOwn(value, key) || !rules[key](value[key])) {
      throw new GateFault(`${at}.${key} is missing or not what it must be`)
    }
  }
}

function assertInput(input) {
  assertShape(
    input,
    {
      complete: (value) => value === true,
      pr: isObject,
      files: (value) => Array.isArray(value) && value.length > 0,
      record: isTextOrNull,
      allowance: isTextOrNull,
      approvedBy: isTextOrNull,
      account: isTextOrNull,
      author: isText,
      ignoredBy: isTextOrNull,
      base: isObject,
    },
    'the PR file',
  )
  assertShape(
    input.pr,
    {
      number: (value) => Number.isSafeInteger(value) && value > 0,
      head: (value) => isText(value) && commitId.test(value),
      work: matching(workId),
      chunks: (value) =>
        Array.isArray(value) &&
        value.every((chunk) => isText(chunk) && chunkName.test(chunk)) &&
        new Set(value).size === value.length,
      stepsFile: matching(stepsFile),
    },
    'pr',
  )
  assertShape(
    input.base,
    {
      record: isTextOrNull,
      notes: (value) => Array.isArray(value) && value.every(isText),
      chunks: (value) => Array.isArray(value) && value.every(isTextOrNull),
      status: isTextOrNull,
      grouping: isTextOrNull,
      mode: isTextOrNull,
      built: (value) => Array.isArray(value) && value.every(isText),
    },
    'base',
  )
  const { chunks, stepsFile: listed, work } = input.pr
  const named = listed === null ? null : stepsFile.exec(listed)
  if (chunks.length > 0 && named?.[1] !== work) throw new GateFault('pr.chunks needs the steps file of pr.work')
  if (chunks.length === 0 && named !== null && (named[1] !== work || named[2] !== reviewFixes)) {
    throw new GateFault('pr.chunks and pr.stepsFile do not fit')
  }
  if (input.base.chunks.length !== chunks.length) throw new GateFault('base.chunks must hold one entry for each of pr.chunks')
}

function readInput(args) {
  const [command, flag, path, ...rest] = args
  if (command !== 'check' || flag !== '--pr' || path === undefined || rest.length > 0) {
    throw new GateFault('usage: gate.mjs check --pr <json file>')
  }
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    throw new GateFault(`the PR file could not be read (${error.code})`, { cause: error })
  }
  const input = parseJson(text)
  assertInput(input)
  return input
}

export function logRefusals(failures, work) {
  const rules = new Set(failures.map(({ rule }) => (work === null ? rule : `${rule}:${work}`)))
  const unwritten = [...rules].filter(
    (rule) => !append({ ts: new Date().toISOString(), hook: 'gate', decision: 'stage-refused', rule }),
  )
  if (unwritten.length > 0) process.stderr.write('gate: the decision log could not be written\n')
}

function logAllowance(work) {
  const rule = work === null ? 'allowance' : `allowance:${work}`
  if (!append({ ts: new Date().toISOString(), hook: 'gate', decision: 'allowance', rule })) {
    process.stderr.write('gate: the decision log could not be written\n')
  }
}

export function main(args) {
  try {
    const input = readInput(args)
    const { ok, failures, allowed } = checkPr(input)
    for (const { rule, detail } of failures) process.stdout.write(`${rule}: ${detail}\n`)
    if (!ok) logRefusals(failures, input.pr.work)
    if (allowed) {
      const by = input.approvedBy === null ? 'your allowance' : `the approving review of ${input.approvedBy}`
      process.stdout.write(`allowed by ${by} for this commit\n`)
      logAllowance(input.pr.work)
    }
    return ok ? 0 : 1
  } catch (error) {
    const reason = error instanceof GateFault ? error.message : `a check threw ${error.name}`
    process.stderr.write(`gate fault: ${reason}\n`)
    return 2
  }
}
