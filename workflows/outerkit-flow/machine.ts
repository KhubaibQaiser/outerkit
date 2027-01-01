import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { markChunk, newStatusFile, setChunkStatus, setStatusRow } from './plan-folder.ts'

const exec = promisify(execFile)

async function run(command: string, args: string[]): Promise<string> {
  const { stdout } = await exec(command, args, { maxBuffer: 16 * 1024 * 1024 })
  return stdout.trim()
}

const git = (dir: string, ...args: string[]) => run('git', ['-C', dir, ...args])

export type Repository = { root: string; remote: string; defaultBranch: string }
export type Commit = { chunk: string; sha: string }

export async function repository(project: string): Promise<Repository> {
  const root = await git(project, 'rev-parse', '--show-toplevel')
  const remote = (await git(root, 'remote', 'get-url', 'origin')).replace(/^([a-z][a-z0-9+.-]*:\/\/)?[^/]*@/iu, '$1')
  const head = await git(root, 'ls-remote', '--symref', 'origin', 'HEAD')
  const defaultBranch = /^ref: refs\/heads\/(\S+)\s+HEAD$/mu.exec(head)?.[1]
  if (!defaultBranch) throw new Error(`${remote}: origin names no default branch`)
  return { root, remote, defaultBranch }
}

const remoteHeads = async (dir: string, pattern: string) =>
  (await git(dir, 'ls-remote', '--heads', 'origin', pattern)).split('\n').filter(Boolean).map((line) => line.split('refs/heads/')[1])

export const takenSlugs = async (root: string) => (await remoteHeads(root, 'refs/heads/work/*')).map((branch) => branch.slice('work/'.length))

export const headOf = (dir: string) => git(dir, 'rev-parse', 'HEAD')
export const remoteHead = async (root: string, branch: string) => (await git(root, 'ls-remote', '--heads', 'origin', `refs/heads/${branch}`)).split('\t')[0]

export const changedFiles = async (dir: string, from: string, to: string, folder: string) =>
  (await git(dir, 'diff', '--name-only', from, to, '--', folder)).split('\n').filter(Boolean)

export async function pushHead(worktree: string, branch: string): Promise<string> {
  await git(worktree, 'push', 'origin', `HEAD:refs/heads/${branch}`)
  return headOf(worktree)
}

async function fetched(dir: string, branch: string): Promise<string> {
  const sha = (await git(dir, 'ls-remote', 'origin', `refs/heads/${branch}`)).split('\t')[0]
  if (!sha) throw new Error(`origin has no branch ${branch}`)
  await git(dir, 'fetch', '--refmap=', '--no-write-fetch-head', 'origin', `refs/heads/${branch}`)
  return sha
}

export async function createBranch(root: string, branch: string, from: string): Promise<string> {
  const sha = await fetched(root, from)
  await git(root, 'push', 'origin', `${sha}:refs/heads/${branch}`)
  return sha
}

export async function syncWorktree(worktree: string, branch: string): Promise<void> {
  if (!(await remoteHeads(worktree, `refs/heads/${branch}`)).includes(branch)) return
  await git(worktree, 'merge', '--ff-only', await fetched(worktree, branch))
}

export async function checkoutLatest(worktree: string, branch: string): Promise<void> {
  await git(worktree, 'checkout', '--detach', await fetched(worktree, branch))
}

export async function holds(root: string, branch: string, sha: string): Promise<boolean> {
  const head = await fetched(root, branch)
  return Number(await git(root, 'rev-list', '--count', `${head}..${sha}`)) === 0
}

async function inBranch<T>(root: string, branch: string, use: (worktree: string) => Promise<T>): Promise<T> {
  const parent = await mkdtemp(join(tmpdir(), 'outerkit-merge-'))
  const worktree = join(parent, basename(parent))
  try {
    await git(root, 'worktree', 'add', '--detach', worktree, await fetched(root, branch))
    return await use(worktree)
  } finally {
    await rm(parent, { recursive: true, force: true })
    await git(root, 'worktree', 'prune')
  }
}

export async function writeSteps(root: string, branch: string, work: string, slug: string, steps: readonly string[]): Promise<void> {
  await inBranch(root, branch, async (worktree) => {
    await commitFile(worktree, `docs/plans/${work}/prs/${slug}.json`, `${JSON.stringify({ steps })}\n`, 'chore: list the steps of this pull request')
    await pushHead(worktree, branch)
  })
}

export async function markDone(root: string, branch: string, work: string, chunks: readonly string[]): Promise<void> {
  await inBranch(root, branch, async (worktree) => {
    const status = `docs/plans/status/${work}.md`
    for (const chunk of chunks) {
      const file = `docs/plans/${work}/tasks/${chunk}.md`
      const text = await readIn(worktree, file)
      if (!/^Status:/mu.test(text)) continue
      await commitFile(worktree, status, setStatusRow(await readIn(worktree, status), chunk, 'done'), `chore: set ${chunk} to done in the status file`)
      await commitFile(worktree, file, setChunkStatus(text, 'done'), `chore: set ${chunk} to done`)
    }
    await pushHead(worktree, branch)
  })
}

export const groupingText = (pullRequests: readonly { slug: string; steps: readonly string[][] }[]) =>
  `${JSON.stringify(Object.fromEntries(pullRequests.map(({ slug, steps }) => [slug, steps.flat()])))}\n`

const addStatusFile = (worktree: string, work: string, names: readonly string[]) =>
  commitFile(worktree, `docs/plans/status/${work}.md`, newStatusFile(names.map((name) => ({ name }))), 'chore: add the status file of this plan')

export async function writePlanLists(worktree: string, branch: string, work: string, pullRequests: readonly { slug: string; steps: readonly string[][] }[], filed = true): Promise<string> {
  await commitFile(worktree, `docs/plans/${work}/pull-requests.json`, groupingText(pullRequests), 'chore: list the pull requests of this plan')
  if (filed) await addStatusFile(worktree, work, pullRequests.flatMap(({ steps }) => steps.flat()).sort())
  return pushHead(worktree, branch)
}

export async function markChunks(root: string, branch: string, work: string, names: readonly string[], keys: readonly string[] | null): Promise<{ sha: string; texts: string[] }> {
  return inBranch(root, branch, async (worktree) => {
    const texts: string[] = []
    for (const [at, name] of names.entries()) {
      const file = `docs/plans/${work}/tasks/${name}.md`
      const text = markChunk(await readIn(worktree, file), keys?.[at] ?? null)
      await commitFile(worktree, file, text, keys ? `chore: name the task of ${name}` : `chore: give ${name} a status`)
      texts.push(text)
    }
    if (!keys) await addStatusFile(worktree, work, names)
    return { sha: await pushHead(worktree, branch), texts }
  })
}

export function mergeChunks(root: string, branch: string, commits: readonly Commit[]): Promise<{ conflicts: Commit[] }> {
  return inBranch(root, branch, async (worktree) => {
    const conflicts: Commit[] = []
    for (const commit of commits) {
      try {
        await git(worktree, 'merge', '--no-ff', '--no-edit', commit.sha)
      } catch (error) {
        if (!(await git(worktree, 'diff', '--name-only', '--diff-filter=U'))) throw error
        await git(worktree, 'merge', '--abort')
        conflicts.push(commit)
      }
    }
    await pushHead(worktree, branch)
    return { conflicts }
  })
}

export async function handOver(worktree: string, branch: string, folder: string): Promise<string[]> {
  await git(worktree, 'add', '-u')
  if (await git(worktree, 'ls-files', '--others', '--modified', '--exclude-standard', '--', folder)) await git(worktree, 'add', '--', folder)
  if (await git(worktree, 'diff', '--cached', '--name-only')) await git(worktree, 'commit', '-m', 'Unfinished work, handed to another agent')
  await pushHead(worktree, branch)
  return (await git(worktree, 'ls-files', '--others', '--exclude-standard')).split('\n').filter(Boolean)
}

export async function unsaved(worktree: string, folder: string, expected: readonly string[]): Promise<string[]> {
  const changed = (await git(worktree, 'status', '--porcelain', '--no-renames', '--untracked-files=all', '--', folder)).split('\n').filter(Boolean)
  const missing = await Promise.all(expected.map(async (path) => ((await git(worktree, 'ls-tree', 'HEAD', '--', path)) ? [] : [path])))
  return [...new Set([...changed.map((line) => line.replace(/^\s*\S+\s+/u, '')), ...missing.flat()])].sort()
}

export async function planMerged(root: string, defaultBranch: string, branch: string, pushed: string, folder: string): Promise<boolean> {
  const head = (await remoteHeads(root, `refs/heads/${branch}`)).includes(branch) ? await fetched(root, branch) : pushed
  const main = await fetched(root, defaultBranch)
  return (await git(root, 'ls-tree', main, folder)) === (await git(root, 'ls-tree', head, folder))
}

const FAILED = ['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE']

export type Seen = {
  open: boolean
  number: number
  conflicting: boolean
  head: string
  base: string
  commit: string
  pushed: string
  checks: number
  failing: string[]
  latest: { name: string; key: string; run: string; running: boolean; failed: boolean; skipped: boolean }[]
}

async function latestRuns(url: string) {
  const checks = JSON.parse(await run('gh', ['pr', 'checks', url, '--json', 'name,workflow,event,state,bucket,startedAt,link'])) as { name: string; workflow: string; event: string; state: string; bucket: string; startedAt: string; link: string }[]
  return checks.map((each) => ({
    name: each.name,
    key: `${each.workflow} / ${each.event} / ${each.name}`,
    run: `${each.startedAt} ${each.link}`,
    running: each.bucket === 'pending' && !FAILED.includes(each.state),
    failed: FAILED.includes(each.state),
    skipped: each.bucket === 'skipping',
  }))
}

export type Facts = { open: boolean; base: string; commit: string; draft: boolean; labels: string[] }

export async function pullRequestFacts(url: string): Promise<Facts> {
  const seen = JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'state,baseRefName,headRefOid,isDraft,labels'])) as {
    state: string
    baseRefName: string
    headRefOid: string
    isDraft: boolean
    labels: { name: string }[]
  }
  return { open: seen.state === 'OPEN', base: seen.baseRefName, commit: seen.headRefOid, draft: seen.isDraft, labels: seen.labels.map((each) => each.name).sort() }
}

export const pullRequestText = (url: string) => run('gh', ['pr', 'view', url, '--json', 'title,body,labels'])

export async function pullRequestSeen(root: string, url: string, branch: string): Promise<Seen> {
  const pushed = await remoteHead(root, branch)
  const seen = JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'state,number,mergeable,headRefName,baseRefName,headRefOid,statusCheckRollup'])) as {
    state: string
    number: number
    mergeable: string
    headRefName: string
    baseRefName: string
    headRefOid: string
    statusCheckRollup: object[]
  }
  const latest = seen.statusCheckRollup.length > 0 ? await latestRuns(url) : []
  return {
    open: seen.state === 'OPEN',
    number: seen.number,
    conflicting: seen.mergeable === 'CONFLICTING',
    head: seen.headRefName,
    base: seen.baseRefName,
    commit: seen.headRefOid,
    pushed,
    checks: seen.statusCheckRollup.length,
    failing: [...new Set(latest.filter((each) => each.failed).map((each) => each.name))],
    latest,
  }
}

export async function removeMarkers(worktrees: readonly string[], planFolder: string): Promise<string[]> {
  const failed: string[] = []
  for (const worktree of worktrees.filter((each) => existsSync(each))) {
    try {
      const path = resolve(worktree, await git(worktree, 'rev-parse', '--git-path', 'outerkit-work.json'))
      if (!existsSync(path)) continue
      const marker = JSON.parse(await readFile(path, 'utf8')) as { planFolder?: unknown }
      if (marker.planFolder === planFolder) await rm(path)
    } catch (error) {
      failed.push(`${worktree}: ${String(error)}`)
    }
  }
  return failed
}

export async function writeMarker(worktree: string, marker: { planFolder: string; role: string; checkout: string }): Promise<void> {
  const path = await git(worktree, 'rev-parse', '--git-path', 'outerkit-work.json')
  await writeFile(resolve(worktree, path), `${JSON.stringify(marker, null, 2)}\n`)
}

export async function readIn(worktree: string, path: string): Promise<string> {
  const [root, file] = await Promise.all([realpath(worktree), realpath(join(worktree, path))])
  if (!file.startsWith(`${root}${sep}`)) throw new Error(`${path} is outside the worktree`)
  return readFile(file, 'utf8')
}

export async function readDefault(root: string, defaultBranch: string, path: string): Promise<string | null> {
  const main = await fetched(root, defaultBranch)
  if (!(await git(root, 'ls-tree', main, path))) return null
  return git(root, 'show', `${main}:${path}`)
}

export async function commitFile(worktree: string, path: string, content: string, message: string): Promise<void> {
  await mkdir(dirname(join(worktree, path)), { recursive: true })
  await writeFile(join(worktree, path), content)
  await git(worktree, 'add', '--', path)
  if (await git(worktree, 'status', '--porcelain', '--', path)) await git(worktree, 'commit', '-m', message, '--', path)
}

export async function openPages(worktree: string, pages: readonly string[]): Promise<void> {
  for (const page of pages) await run('open', [join(worktree, page)])
}

const thread = async (id: string) =>
  JSON.parse(await run('t3', ['thread', 'show', id, '--json'])) as { thread: { worktreePath: string | null }; error: string | null }

export async function threadWorktree(id: string): Promise<string> {
  const path = (await thread(id)).thread.worktreePath
  if (!path) throw new Error(`thread ${id} has no worktree`)
  return path
}

export const threadError = async (id: string) => (await thread(id)).error ?? 'T3 Code shows no error text for this turn'

export type Target = { url: string; repository: string; number: number; title: string; head: string; open: boolean; failedRun: string | null }

export async function allowTarget(url: string): Promise<Target> {
  const repository = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/\d+$/u.exec(url)?.[1]
  if (!repository) return { url, repository: '', number: 0, title: '', head: '', open: false, failedRun: null }
  const seen = JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'number,url,title,headRefOid,state,statusCheckRollup'])) as {
    number: number
    url: string
    title: string
    headRefOid: string
    state: string
    statusCheckRollup: object[]
  }
  const checks = (seen.statusCheckRollup.length > 0 ? JSON.parse(await run('gh', ['pr', 'checks', url, '--json', 'name,event,bucket,link'])) : []) as { name: string; event: string; bucket: string; link: string }[]
  const gate = checks.findLast((each) => each.event === 'pull_request_target' && each.bucket === 'fail' && /(^|\/ )outerkit-gate$/u.test(each.name))
  const failedRun = /\/actions\/runs\/(\d+)\//u.exec(gate?.link ?? '')?.[1] ?? null
  return { url: seen.url, repository, number: seen.number, title: seen.title, head: seen.headRefOid, open: seen.state === 'OPEN', failedRun }
}

export async function leaveAllowance(target: Target, answer: { answeredBy: string; at: string; run: string }): Promise<void> {
  const record = { v: 1, kind: 'allowance', pr: target.number, head: target.head, ...answer }
  await run('gh', ['pr', 'comment', target.url, '--body', `<!-- outerkit-allowance -->\n${JSON.stringify(record)}`])
}

export async function rerunGate(repository: string, failedRun: string): Promise<void> {
  await run('gh', ['run', 'rerun', failedRun, '--failed', '--repo', repository])
}

export async function writePlanRecord(worktree: string, branch: string, work: string, record: object): Promise<string> {
  await syncWorktree(worktree, branch)
  await commitFile(worktree, `docs/plans/${work}/record.json`, `${JSON.stringify(record)}\n`, 'chore: record the approvals of this plan')
  return pushHead(worktree, branch)
}

export async function leaveRecord(url: string, record: object): Promise<void> {
  const marker = '<!-- outerkit-record -->'
  const seen = JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'number,comments'])) as { number: number; comments: { body: string; viewerDidAuthor: boolean }[] }
  const written = `${marker}\n${JSON.stringify({ ...record, pr: seen.number })}`
  const own = seen.comments.find(({ body, viewerDidAuthor }) => viewerDidAuthor && body.startsWith(marker))
  if (!own) await run('gh', ['pr', 'comment', url, '--body', written])
  else if (own.body.replaceAll('\r', '').trimEnd() !== written) throw new Error(`the approval record on ${url} differs from the one this run writes`)
}

export async function rerunFailedGate(url: string): Promise<void> {
  const { repository, failedRun } = await allowTarget(url)
  if (failedRun) await rerunGate(repository, failedRun)
}

export async function refusedLines(repository: string, failedRun: string): Promise<string[]> {
  const log = await run('gh', ['run', 'view', failedRun, '--repo', repository, '--log-failed'])
  return log.split('\n').flatMap((each) => {
    const [job, , stamped] = each.split('\t')
    const line = stamped?.slice(stamped.indexOf(' ') + 1)
    return job?.endsWith('outerkit-gate') && line && /^[a-z]+(-[a-z]+)+: /u.test(line) ? [line] : []
  })
}
