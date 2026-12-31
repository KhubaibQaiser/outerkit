import { readFileSync, writeFileSync } from 'node:fs'
import { SETTINGS } from './check.mjs'
import { changesBetween, Fault, filesOf, git, listTree, mergeBase, notesAt, ownSteps, textAt } from './changes.mjs'
import { stepsFile } from './steps.mjs'

const workShape = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150}$/u
const commitId = /^[0-9a-f]{40}$/u
const workOfPath = /^docs\/plans\/(?:status\/([^/]+)\.md$|([^/]+)\/)/u
const marker = '<!-- outerkit-record -->'
const allowanceMarker = '<!-- outerkit-allowance -->'
const trusted = ['OWNER', 'MEMBER', 'COLLABORATOR']
const permissions = ['admin', 'write', 'read', 'none']
const writeAccess = ['admin', 'write']
const pageSize = 100
const pageLimit = 100

function readEvent(path) {
  const event = JSON.parse(readFileSync(path, 'utf8'))
  const pr = event.pull_request
  if (!Number.isSafeInteger(pr?.number) || pr.number < 1) throw new Fault('the event names no pull request')
  if (!commitId.test(pr.head?.sha) || !commitId.test(pr.base?.sha)) throw new Fault('the event names no head and base commit')
  const main = event.repository?.default_branch
  if (typeof main !== 'string' || pr.base.ref !== main) throw new Fault('the pull request is not into the default branch')
  if (typeof pr.head.ref !== 'string') throw new Fault('the event names no head branch')
  const author = pr.user?.login
  const owner = event.repository.owner
  if (typeof author !== 'string' || typeof owner?.login !== 'string') throw new Fault('the event names no author and repository owner')
  const person = owner.type === 'User' ? owner.login : null
  return { number: pr.number, head: pr.head.sha, base: pr.base.sha, branch: pr.head.ref, author, person }
}

async function apiJson(path, { GITHUB_API_URL: api, GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token }, what) {
  const response = await fetch(`${api}/repos/${repository}/${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
    },
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Fault(`GitHub answered ${response.status} for ${what}`)
  return response.json()
}

async function listed(path, env, what, isEntry) {
  const all = []
  for (let page = 1; page <= pageLimit; page += 1) {
    const entries = await apiJson(`${path}?per_page=${pageSize}&page=${page}`, env, `the ${what}`)
    if (!Array.isArray(entries) || !entries.every(isEntry)) {
      throw new Fault(`GitHub answered with something that is not a list of ${what}`)
    }
    all.push(...entries)
    if (entries.length < pageSize) return all
  }
  throw new Fault(`the pull request has too many ${what} to read`)
}

async function canWrite(login, env) {
  if (typeof login !== 'string' || login === '') throw new Fault('GitHub named no author for a marked comment')
  const answer = await apiJson(`collaborators/${encodeURIComponent(login)}/permission`, env, "an author's permission")
  if (!permissions.includes(answer?.permission)) throw new Fault('GitHub answered with no permission that can be read')
  return writeAccess.includes(answer.permission)
}

function writers(env) {
  const known = new Map()
  return async (login) => {
    if (!known.has(login)) known.set(login, await canWrite(login, env))
    return known.get(login)
  }
}

async function markedComments(number, env, writes) {
  const comments = await listed(`issues/${number}/comments`, env, 'comments', (entry) => typeof entry?.body === 'string')
  const marked = []
  for (const { body, author_association: association, user } of comments) {
    const [first, ...rest] = body.split(/\r?\n/u)
    if (![marker, allowanceMarker].includes(first) || !trusted.includes(association)) continue
    if (await writes(user?.login)) marked.push({ first, login: user.login, text: rest.join('\n') })
  }
  const records = marked.filter(({ first }) => first === marker)
  if (records.length > 1) throw new Fault('more than one marked comment holds a record')
  return { record: records[0]?.text ?? null, allowances: marked.filter(({ first }) => first === allowanceMarker) }
}

function accountAt(commit, person) {
  const text = textAt(commit, SETTINGS)
  if (text === null) return person
  let value
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new Fault(`${SETTINGS} on the base is not JSON`, { cause: error })
  }
  if (Object.keys(value ?? {}).join() !== 'account' || typeof value.account !== 'string' || value.account === '') {
    throw new Fault(`${SETTINGS} on the base must be {"account":"<login>"}`)
  }
  return value.account
}

async function approverOf({ number, head, author }, env, writes) {
  const reviews = await listed(`pulls/${number}/reviews`, env, 'reviews', (entry) => typeof entry?.state === 'string')
  const latest = new Map()
  for (const review of reviews) {
    if (review.state !== 'COMMENTED') latest.set(review.user?.login, review)
  }
  let approver = null
  for (const [login, { state, commit_id: commit, user }] of latest) {
    const approves = state === 'APPROVED' && commit === head && user?.type === 'User'
    if ((!approves && state !== 'CHANGES_REQUESTED') || login === author || !(await writes(login))) continue
    if (!approves) return null
    approver ??= login
  }
  return approver
}

function namedBy(record) {
  if (record === null) return {}
  let value
  try {
    value = JSON.parse(record)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return {}
  }
  return { work: typeof value?.work === 'string' && workShape.test(value.work) ? value.work : undefined }
}

const builtAt = (commit, work) =>
  listTree(commit, `docs/plans/${work}/prs/`).flatMap(({ name }) => stepsFile.exec(name)?.[2] ?? [])

const pick = (fromFiles, fromRecord) => (fromFiles.includes(fromRecord) ? fromRecord : (fromFiles[0] ?? fromRecord ?? null))

const unique = (values) => [...new Set(values)].sort()

function identify(files, comment, base, own) {
  const named = namedBy(comment)
  const paths = files.map(({ path }) => path)
  const works = unique(paths.flatMap((path) => workOfPath.exec(path)?.slice(1).filter(Boolean) ?? []))
  const work = own?.work ?? pick(works.filter((name) => workShape.test(name)), named.work)
  const none = { work: null, chunks: [], stepsFile: null, record: null, planRecord: null }
  if (work === null) return none

  const planRecord = textAt(base, `docs/plans/${work}/record.json`)
  if (own !== null) return { work, chunks: own.chunks, stepsFile: own.path, record: comment, planRecord }
  if (planRecord !== null) return { ...none, record: comment }
  const planned = files.find(({ path }) => path === `docs/plans/${work}/record.json`)
  return { ...none, work, record: planned?.head ?? null }
}

async function buildInput(env) {
  const event = readEvent(env.GITHUB_EVENT_PATH)
  const { number, head, base, branch } = event
  git(['fetch', '--quiet', '--no-tags', 'origin', head])
  const files = filesOf(changesBetween(mergeBase(base, head), head))
  if (files.length === 0) throw new Fault('the pull request changes no file')
  const own = ownSteps(files, branch)
  const writes = writers(env)
  const { record: comment, allowances } = await markedComments(number, env, writes)
  const account = accountAt(base, event.person)
  const same = (login) => login.toLowerCase() === account?.toLowerCase()
  const fromAccount = same(event.author)
  const allowance = fromAccount ? (allowances.findLast(({ login }) => same(login))?.text ?? null) : null
  const ignoredBy = allowance === null ? (allowances.at(-1)?.login ?? null) : null
  const approvedBy = account === null || fromAccount ? null : await approverOf(event, env, writes)
  const { work, chunks, stepsFile: listed, record, planRecord } = identify(files, comment, base, own)
  return {
    complete: true,
    pr: { number, head, work, chunks, stepsFile: listed },
    files,
    record,
    allowance,
    approvedBy,
    account,
    author: event.author,
    ignoredBy,
    base: {
      record: planRecord,
      notes: listed === null ? [] : notesAt(base, work),
      chunks: chunks.map((chunk) => textAt(base, `docs/plans/${work}/tasks/${chunk}.md`)),
      status: chunks.length === 0 ? null : textAt(base, `docs/plans/status/${work}.md`),
      grouping: listed === null ? null : textAt(base, `docs/plans/${work}/pull-requests.json`),
      mode: listed === null ? null : textAt(base, `docs/plans/${work}/mode`),
      built: listed === null ? [] : builtAt(base, work),
    },
  }
}

try {
  const [out] = process.argv.slice(2)
  writeFileSync(out, JSON.stringify(await buildInput(process.env)))
} catch (error) {
  const reason = error instanceof Fault ? error.message : `building the input threw ${error.name}`
  process.stderr.write(`gate fault: ${reason}\n`)
  process.exitCode = 2
}
