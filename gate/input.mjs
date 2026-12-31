import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { SETTINGS } from './check.mjs'
import { branchOf, parseSteps, stepsFile, workflowBranch } from './steps.mjs'

const workShape = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150}$/u
const commitId = /^[0-9a-f]{40}$/u
const workOfPath = /^docs\/plans\/(?:status\/([^/]+)\.md$|([^/]+)\/)/u
const rawChange = /^:(\d{6}) (\d{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) [AMDT]$/u
const marker = '<!-- outerkit-record -->'
const allowanceMarker = '<!-- outerkit-allowance -->'
const trusted = ['OWNER', 'MEMBER', 'COLLABORATOR']
const permissions = ['admin', 'write', 'read', 'none']
const writeAccess = ['admin', 'write']
const noFile = '000000'
const submodule = '160000'
const pageSize = 100
const pageLimit = 100

class Fault extends Error {}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function decode(bytes) {
  try {
    return utf8.decode(bytes)
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    return null
  }
}

function git(args, input) {
  const result = spawnSync('git', ['--literal-pathspecs', ...args], { input, maxBuffer: 256 * 1024 * 1024, timeout: 120000 })
  if (result.error) throw new Fault(`git ${args[0]} did not finish (${result.error.code})`, { cause: result.error })
  if (result.status !== 0) throw new Fault(`git ${args[0]} failed with status ${result.status}`)
  return result.stdout
}

function nulFields(bytes) {
  if (bytes.length === 0) return []
  const text = decode(bytes)
  if (text === null) throw new Fault('a path is not UTF-8')
  if (!text.endsWith('\0')) throw new Fault('git cut off a list of paths')
  return text.slice(0, -1).split('\0')
}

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

function mergeBase(base, head) {
  const found = git(['merge-base', '--all', base, head]).toString().trim().split('\n')
  if (found.length !== 1) throw new Fault('the branches have more than one merge base: update the branch')
  return found[0]
}

function changesBetween(from, to) {
  const fields = nulFields(git(['diff-tree', '-r', '-z', '--no-renames', '--ignore-submodules=none', from, to]))
  if (fields.length === 0) throw new Fault('the pull request changes no file')
  return Array.from({ length: fields.length / 2 }, (_, index) => {
    const change = rawChange.exec(fields[2 * index])
    const path = fields[2 * index + 1]
    if (!change || path === undefined) throw new Fault('git listed a change that cannot be read')
    const [, oldMode, newMode, oldId, newId] = change
    return {
      path,
      mode: newMode === noFile ? oldMode : newMode,
      base: oldMode === noFile ? null : { mode: oldMode, id: oldId },
      head: newMode === noFile ? null : { mode: newMode, id: newId },
    }
  })
}

function readBlobs(ids) {
  const texts = new Map()
  if (ids.length === 0) return texts
  const output = git(['cat-file', '--batch'], ids.map((id) => `${id}\n`).join(''))
  let at = 0
  for (const id of ids) {
    const end = output.indexOf('\n', at)
    const [found, type, size] = output.subarray(at, end).toString().split(' ')
    if (end < 0 || found !== id || type !== 'blob') throw new Fault('git could not read a file of the change')
    const bytes = output.subarray(end + 1, end + 1 + Number(size))
    if (bytes.length !== Number(size)) throw new Fault('git cut off a file')
    texts.set(id, decode(bytes) ?? `not UTF-8: ${id}`)
    at = end + 2 + bytes.length
  }
  return texts
}

function filesOf(changes) {
  const blobs = changes.flatMap(({ base, head }) => [base, head]).filter((side) => side && side.mode !== submodule)
  const texts = readBlobs([...new Set(blobs.map(({ id }) => id))])
  const textOf = (side) => {
    if (side === null) return null
    return side.mode === submodule ? `Subproject commit ${side.id}` : texts.get(side.id)
  }
  return changes.map(({ path, mode, base, head }) => ({ path, mode, base: textOf(base), head: textOf(head) }))
}

function listTree(commit, path) {
  return nulFields(git(['ls-tree', '-z', commit, '--', path])).map((line) => {
    const [meta, name] = line.split('\t')
    const [, type, id] = meta.split(' ')
    return { type, id, name }
  })
}

function textsAt(commit, paths) {
  const ids = paths.map(({ id }) => id)
  const texts = readBlobs([...new Set(ids)])
  return ids.map((id) => texts.get(id))
}

function textAt(commit, path) {
  const found = listTree(commit, path).filter(({ type }) => type === 'blob')
  return textsAt(commit, found)[0] ?? null
}

function notesAt(commit, work) {
  const folder = `docs/plans/${work}/decisions/`
  const notes = listTree(commit, folder).filter(
    ({ type, name }) => type === 'blob' && /^\d{2}-[^/]+\.md$/u.test(name.slice(folder.length)),
  )
  return textsAt(commit, notes)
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

function ownSteps(files, branch) {
  const own = files.find(({ path, head }) => {
    const named = stepsFile.exec(path)
    return head !== null && named !== null && branchOf(named[1], named[2]) === branch
  })
  if (own === undefined) {
    if (!workflowBranch.test(branch)) return null
    throw new Fault('the pull request holds no docs/plans/<work>/prs/<name>.json for its branch')
  }
  try {
    return { work: stepsFile.exec(own.path)[1], chunks: parseSteps(own.head), path: own.path }
  } catch (error) {
    throw new Fault(`${own.path} is not a steps file`, { cause: error })
  }
}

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
      notes: chunks.length === 0 ? [] : notesAt(base, work),
      chunks: chunks.map((chunk) => textAt(base, `docs/plans/${work}/tasks/${chunk}.md`)),
      status: chunks.length === 0 ? null : textAt(base, `docs/plans/status/${work}.md`),
      grouping: chunks.length === 0 ? null : textAt(base, `docs/plans/${work}/pull-requests.json`),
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
