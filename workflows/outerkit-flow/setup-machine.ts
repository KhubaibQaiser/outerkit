import { execFile } from 'node:child_process'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { repository } from './machine.ts'
import { commandProblem } from './setup-plan.ts'
import { TRACKER_FILE } from './tracker.ts'

const exec = promisify(execFile)
const BUFFER = 16 * 1024 * 1024
const COMMAND_TIMEOUT = 15 * 60 * 1000
export const SETUP_BRANCH = 'setup/outerkit'
export const CHECKS_PATH = '.github/workflows/ci.yml'

async function run(command: string, args: string[]): Promise<string> {
  const { stdout } = await exec(command, args, { maxBuffer: BUFFER })
  return stdout.trim()
}

const git = (dir: string, ...args: string[]) => run('git', ['-C', dir, ...args])

const succeeds = async (command: string, args: string[]) => {
  try {
    await run(command, args)
    return true
  } catch (error) {
    if (typeof (error as { code?: unknown }).code === 'number') return false
    throw error
  }
}

export type Start = { problem: string; root: string; remote: string; name: string; defaultBranch: string }

export async function startCheck(project: string): Promise<Start> {
  const found: Start = { problem: '', root: '', remote: '', name: '', defaultBranch: '' }
  const no = (problem: string) => ({ ...found, problem })
  if (!(await succeeds('git', ['-C', project, 'rev-parse', '--show-toplevel']))) return no(`${project} is not a git repository.`)
  found.root = await git(project, 'rev-parse', '--show-toplevel')
  if ((await realpath(project)) !== (await realpath(found.root))) return no(`Start setup at the root of the repository, ${found.root}. A setup for one folder of it is not built yet.`)
  if (!(await succeeds('git', ['-C', found.root, 'config', '--get', 'remote.origin.url']))) return no('The repository has no origin. Create it on GitHub and clone it.')
  const url = await git(found.root, 'config', '--get', 'remote.origin.url')
  found.name = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/u.exec(url)?.[1] ?? ''
  if (!found.name) return no('origin is not on GitHub. Setup and the feature run work with GitHub only.')
  if (!(await git(found.root, 'ls-remote', '--heads', 'origin'))) return no('There is no commit yet. On GitHub: add a README, commit, then start setup again.')
  if (!(await succeeds('gh', ['auth', 'status']))) return no('The GitHub CLI is not signed in. Run `gh auth login`, then start setup again.')
  const { viewerPermission } = JSON.parse(await run('gh', ['repo', 'view', found.name, '--json', 'viewerPermission'])) as { viewerPermission: string }
  if (!['ADMIN', 'MAINTAIN', 'WRITE'].includes(viewerPermission)) return no(`You have no write access to ${found.name}, so no branch can be pushed.`)
  const { remote, defaultBranch } = await repository(found.root)
  return { ...found, remote, defaultBranch }
}

export async function openSetupPullRequest(name: string): Promise<string | null> {
  const open = JSON.parse(await run('gh', ['pr', 'list', '--repo', name, '--state', 'open', '--limit', '100', '--json', 'url,headRefName'])) as { url: string; headRefName: string }[]
  return open.find(({ headRefName }) => headRefName.startsWith(SETUP_BRANCH))?.url ?? null
}

export const ignoresOuterkit = (root: string) => succeeds('git', ['-C', root, 'check-ignore', '-q', TRACKER_FILE])

export async function freeBranch(root: string): Promise<string> {
  const taken = (await git(root, 'ls-remote', '--heads', 'origin', `refs/heads/${SETUP_BRANCH}*`)).split('\n').map((line) => line.split('refs/heads/')[1])
  let branch = SETUP_BRANCH
  for (let n = 2; taken.includes(branch); n++) branch = `${SETUP_BRANCH}-${n}`
  return branch
}

export type Files = { root: string[]; workflows: string[]; packageFile: string | null }

export async function filesOn(root: string, defaultBranch: string): Promise<Files> {
  await git(root, 'fetch', '-q', 'origin', defaultBranch)
  const ref = `origin/${defaultBranch}`
  const listed = async (...args: string[]) => (await git(root, 'ls-tree', '--name-only', ...args)).split('\n').filter(Boolean)
  const top = await listed(ref)
  return {
    root: top,
    workflows: (await listed('-r', ref, '--', '.github/workflows')).filter((path) => /\.ya?ml$/u.test(path)),
    packageFile: top.includes('package.json') ? await git(root, 'show', `${ref}:package.json`) : null,
  }
}

export type Prepared = { folder: string; clashes: string[] }

const present = async (path: string) => {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return false
    throw error
  }
}

async function copyInto(from: string, to: string, at = ''): Promise<string[]> {
  const clashes: string[] = []
  for (const entry of await readdir(join(from, at), { withFileTypes: true })) {
    const path = at ? `${at}/${entry.name}` : entry.name
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    if (entry.isDirectory()) clashes.push(...(await copyInto(from, to, path)))
    else if (!entry.isFile()) throw new Error(`the commands made ${path}, which is not a plain file`)
    else if (await present(join(to, path))) clashes.push(path)
    else {
      await mkdir(dirname(join(to, path)), { recursive: true })
      await copyFile(join(from, path), join(to, path))
    }
  }
  return clashes.sort()
}

export async function runApproved(commands: readonly string[], packageManager: string, name: string, worktree: string, root: string): Promise<Prepared> {
  if ((await realpath(worktree)) === (await realpath(root))) throw new Error('the commands are never copied into your own checkout')
  const app = basename(name).toLowerCase().replace(/[^a-z0-9._-]/gu, '-').replace(/^[._]+/u, '') || 'app'
  const folder = join(await mkdtemp(join(tmpdir(), 'outerkit-setup-')), app)
  await mkdir(folder)
  let copied: Prepared | null = null
  try {
    copied = await runIn(folder, commands, packageManager, worktree)
    return copied
  } finally {
    if (!copied) await removePrepared(folder)
  }
}

async function runIn(folder: string, commands: readonly string[], packageManager: string, worktree: string): Promise<Prepared> {
  for (const command of commands) {
    const problem = commandProblem(command, packageManager)
    if (problem) throw new Error(`\`${command}\`: ${problem}`)
    const [program, ...args] = command.trim().split(/ +/u) as [string, ...string[]]
    const running = exec(program, args, { cwd: folder, env: { ...process.env, CI: '1' }, maxBuffer: BUFFER, timeout: COMMAND_TIMEOUT })
    running.child.stdin?.end()
    await running
  }
  await git(worktree, 'reset', '-q', '--hard', 'HEAD')
  await git(worktree, 'clean', '-qfd')
  return { folder, clashes: await copyInto(folder, worktree) }
}

export const removePrepared = (folder: string) => rm(dirname(folder), { recursive: true, force: true })

export const commitsSince = async (worktree: string, start: string) => Number(await git(worktree, 'rev-list', '--count', `${start}..HEAD`))

export async function buildProblem(worktree: string, start: string, scripts: readonly string[]): Promise<string | null> {
  if ((await commitsSince(worktree, start)) === 0) return 'Nothing is committed.'
  const touched = (await git(worktree, 'log', '--format=', '--name-only', `${start}..HEAD`)).split('\n').filter(Boolean)
  const own = touched.find((path) => /^(\.github|\.outerkit)\//u.test(path))
  if (own) return `A commit changes ${own}. The workflow writes .github/ and .outerkit/: take that change out of your commits.`
  const packages = touched.find((path) => /(^|\/)node_modules\//u.test(path))
  if (packages) return `A commit holds installed packages (${packages}). Take node_modules out of your commits and cover it in .gitignore.`
  const declared = (JSON.parse(await readFile(join(worktree, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }).scripts ?? {}
  const missing = scripts.filter((script) => !(script in declared))
  return missing.length > 0 ? `package.json lacks the script(s) ${missing.join(', ')}, which the checks run.` : null
}

export const fileInWorktree = (worktree: string, path: string) => present(join(worktree, path))
