import { posix } from 'node:path'
import { allowedPaths } from './paths.mjs'

const whats = ['alignment', 'plan', 'chunks', 'merge']
const kinds = ['plan', 'chunk']
const recordKeys = ['v', 'work', 'kind', 'stage', 'approvals', 'run']
const chunkKeys = ['pr', 'chunk']
const approvalKeys = ['what', 'answeredBy', 'at']
const appAnswer = 'T3 Code Desktop'
const chunkName = /^\d{2}-[a-z0-9-]+$/u
const runId = /^[!-~]+$/u
const utcTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/u

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

const matchesText = (shape, value) => typeof value === 'string' && shape.test(value)

function timeOf(value) {
  if (!matchesText(utcTime, value)) return null
  const time = Date.parse(value)
  if (Number.isNaN(time) || !new Date(time).toISOString().startsWith(value.slice(0, 19))) return null
  return time
}

function keyProblems(value, required, optional, at) {
  const prefix = at ? `${at}.` : ''
  const known = [...required, ...optional]
  return [
    ...required.filter((key) => !Object.hasOwn(value, key)).map((key) => `${prefix}${key}: is missing`),
    ...Object.keys(value)
      .filter((key) => !known.includes(key))
      .map((key) => `${at || 'record'}: has the unknown key ${JSON.stringify(key)}`),
  ]
}

function fieldProblems(value, rules, at) {
  const prefix = at ? `${at}.` : ''
  return Object.entries(rules)
    .filter(([key, [isValid]]) => Object.hasOwn(value, key) && !isValid(value[key]))
    .map(([key, [, expected]]) => `${prefix}${key}: must be ${expected}`)
}

function orderProblems(entries) {
  const dated = entries
    .map((entry, index) => ({
      index,
      order: whats.indexOf(entry?.what),
      time: timeOf(entry?.at),
    }))
    .filter(({ order, time }) => order >= 0 && time !== null)
  const latest = whats.map(() => -Infinity)
  for (const { order, time } of dated) latest[order] = Math.max(latest[order], time)
  return dated
    .filter(({ order, time }) => time < Math.max(...latest.slice(0, order)))
    .map(({ index }) => `approvals[${index}].at: is before the approval of an earlier stage`)
}

function approvalProblems(entries, kind) {
  const allowed = kind === 'plan' ? whats.filter((what) => what !== 'merge') : whats
  const rules = {
    what: [(what) => allowed.includes(what), `one of ${allowed.join(', ')}`],
    answeredBy: [(answeredBy) => answeredBy === appAnswer, `exactly "${appAnswer}"`],
    at: [(at) => timeOf(at) !== null, 'an ISO time in UTC, such as 2026-01-02T03:04:05Z'],
  }
  const seen = new Set()
  const each = Array.from(entries, (entry, index) => {
    const at = `approvals[${index}]`
    if (!isObject(entry)) return [`${at}: must be an object`]
    const repeated = seen.has(entry.what) && whats.includes(entry.what)
    seen.add(entry.what)
    return [
      ...keyProblems(entry, approvalKeys, [], at),
      ...fieldProblems(entry, rules, at),
      ...(repeated ? [`${at}.what: repeats an earlier approval`] : []),
    ]
  })
  return [...each.flat(), ...orderProblems(entries)]
}

function neededProblems({ kind, approvals }) {
  const needed = kind === 'chunk' ? whats : ['alignment', 'plan']
  return needed
    .filter((what) => !approvals.some((entry) => entry?.what === what))
    .map((what) => `approvals: the ${what} approval is missing`)
}

export function validateRecord(record, planFolder) {
  allowedPaths('build', planFolder)
  const work = posix.basename(planFolder)
  if (!isObject(record)) return { ok: false, problems: ['record: must be an object'] }

  const isChunk = record.kind === 'chunk'
  const rules = {
    v: [(v) => v === 1, '1'],
    work: [(value) => value === work, `"${work}", the plan folder of this PR`],
    kind: [(kind) => kinds.includes(kind), `one of ${kinds.join(', ')}`],
    stage: isChunk
      ? [(stage) => stage === 'build', 'build on a chunk record']
      : [(stage) => stage === 'tasks', 'tasks on a plan record'],
    approvals: [Array.isArray, 'a list'],
    run: [(run) => matchesText(runId, run), 'a workflow run id of plain visible characters'],
  }
  if (isChunk) {
    rules.pr = [(pr) => Number.isSafeInteger(pr) && pr > 0, 'the number of the pull request']
    rules.chunk = [(chunk) => matchesText(chunkName, chunk), 'a chunk name such as 01-login-form']
  }

  let problems = [
    ...keyProblems(record, isChunk ? [...recordKeys, ...chunkKeys] : recordKeys, isChunk ? [] : chunkKeys, ''),
    ...fieldProblems(record, rules, ''),
  ]
  if (!isChunk) {
    const held = chunkKeys.filter((key) => Object.hasOwn(record, key))
    problems.push(...held.map((key) => `${key}: only a chunk record holds one`))
  }
  if (Array.isArray(record.approvals)) {
    problems = problems.concat(approvalProblems(record.approvals, record.kind), neededProblems(record))
  }
  return { ok: problems.length === 0, problems }
}
