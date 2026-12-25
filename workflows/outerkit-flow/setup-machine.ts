import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { promisify } from 'node:util'
import { repository } from './machine.ts'
import { commandProblem, pnpmPinned, shownName } from './setup-plan.ts'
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

const names = async (args: string[]) => (await exec('git', args, { maxBuffer: BUFFER })).stdout.split('\0').filter(Boolean)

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
  const listed = (...args: string[]) => names(['-C', root, 'ls-tree', '-z', '--name-only', ...args])
  const top = await listed(ref)
  return {
    root: top,
    workflows: (await listed('-r', ref, '--', '.github/workflows')).filter((path) => /\.ya?ml$/u.test(path)),
    packageFile: top.includes('package.json') ? await git(root, 'show', `${ref}:package.json`) : null,
  }
}

export type Prepared = { folder: string; head: string; files: string[]; clashes: string[]; left: string[]; failed: string; refused: string }

const entryAt = async (path: string) => {
  try {
    return await lstat(path)
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as { code?: string }).code ?? '')) return null
    throw error
  }
}

const linked = (path: string) => `${path} in the repository is a symbolic link: setup writes nothing through it. Make it a real file or folder, then start again.`

export async function linkProblem(worktree: string, path: string): Promise<string> {
  const parts = path.split('/')
  for (let n = 1; n <= parts.length; n++) {
    const part = parts.slice(0, n).join('/')
    if ((await entryAt(join(worktree, part)))?.isSymbolicLink()) return linked(part)
  }
  return ''
}

const WRITTEN_BY_THE_WORKFLOW = ['.github', '.outerkit']

type Copied = { clashes: string[]; left: string[]; refused: string }

async function filesIn(from: string, path: string): Promise<string[]> {
  const inside = await readdir(join(from, path), { recursive: true, withFileTypes: true })
  return inside.filter((file) => !file.isDirectory()).map((file) => relative(from, join(file.parentPath, file.name)))
}

async function copyInto(from: string, to: string, skipped: ReadonlySet<string>, copied: Copied, at = ''): Promise<Copied> {
  for (const entry of await readdir(join(from, at), { withFileTypes: true })) {
    const path = at ? `${at}/${entry.name}` : entry.name
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    if (skipped.has(entry.isDirectory() ? `${path}/` : path)) copied.left.push(path)
    else if (WRITTEN_BY_THE_WORKFLOW.includes(path)) copied.left.push(...(entry.isDirectory() ? await filesIn(from, path) : [path]))
    else if (entry.isDirectory()) {
      if ((await entryAt(join(to, path)))?.isSymbolicLink()) copied.refused = linked(path)
      else await copyInto(from, to, skipped, copied, path)
    } else if (!entry.isFile()) throw new Error(`the commands made ${path}, which is not a plain file`)
    else if (await entryAt(join(to, path))) copied.clashes.push(path)
    else {
      await mkdir(dirname(join(to, path)), { recursive: true })
      await copyFile(join(from, path), join(to, path))
    }
  }
  return copied
}

const IGNORED = ['ls-files', '-z', '--others', '--ignored', '--exclude-standard']

async function ignoredByTheStarter(folder: string): Promise<Set<string>> {
  const bare = join(dirname(folder), 'ignore.git')
  await run('git', ['init', '-q', '--bare', bare])
  return new Set(await names(['-C', folder, `--git-dir=${bare}`, `--work-tree=${folder}`, ...IGNORED, '--directory']))
}

const PREFIX = 'outerkit-setup-'
const OWNER = '.owner'
const FIRST_COMMIT = 'Add the app as the approved commands wrote it'

export const tipOf = (root: string, branch: string) => git(root, 'rev-parse', `origin/${branch}`)

export const pushCommit = (root: string, commit: string, branch: string) => git(root, 'push', 'origin', `${commit}:refs/heads/${branch}`)

export async function requireTop(dir: string): Promise<void> {
  const top = await git(dir, 'rev-parse', '--show-toplevel')
  if ((await realpath(top)) !== (await realpath(dir))) throw new Error(`${dir} is not the top folder of its worktree, so nothing is changed there`)
}

async function inOwnTree<T>(root: string, parent: string, at: string, work: (tree: string) => Promise<T>): Promise<T> {
  const tree = join(parent, '.tree')
  await rm(tree, { recursive: true, force: true })
  await git(root, 'worktree', 'add', '-q', '--force', '--detach', tree, at)
  try {
    await requireTop(tree)
    return await work(tree)
  } finally {
    await git(root, 'worktree', 'remove', '--force', tree)
  }
}

async function ownerOf(folder: string): Promise<string> {
  try {
    return await readFile(join(folder, OWNER), 'utf8')
  } catch (error) {
    // a folder without this note, or of another user, is not ours to remove
    if (['ENOENT', 'ENOTDIR', 'EACCES'].includes((error as { code?: string }).code ?? '')) return ''
    throw error
  }
}

async function removeLeftFolders(): Promise<void> {
  for (const name of await readdir(tmpdir())) {
    if (!name.startsWith(PREFIX)) continue
    const folder = join(tmpdir(), name)
    const owner = await ownerOf(folder)
    if (owner && !(await entryAt(owner))) await rm(folder, { recursive: true, force: true })
  }
}

export async function runApproved(commands: readonly string[], packageManager: string, name: string, owner: string, root: string, base: string): Promise<Prepared> {
  const app = basename(name).toLowerCase().replace(/[^a-z0-9._-]/gu, '-').replace(/^[._]+/u, '') || 'app'
  const parent = join(tmpdir(), `${PREFIX}${createHash('sha256').update(`${root}\0${owner}`).digest('hex').slice(0, 24)}`)
  const folder = join(parent, app)
  await removeLeftFolders()
  await removePrepared(folder)
  await mkdir(parent, { mode: 0o700 })
  await writeFile(join(parent, OWNER), owner)
  await mkdir(folder)
  const nothing: Prepared = { folder, head: base, files: [], clashes: [], left: [], failed: '', refused: '' }
  let kept = false
  try {
    const failed = await runIn(folder, commands, packageManager)
    if (failed) return { ...nothing, failed }
    const skipped = await ignoredByTheStarter(folder)
    return await inOwnTree(root, parent, base, async (tree) => {
      const { clashes, left, refused } = await copyInto(folder, tree, skipped, { clashes: [], left: [], refused: '' })
      if (refused) return { ...nothing, refused }
      await git(tree, 'add', '-A')
      if (await git(tree, 'status', '--porcelain')) await git(tree, 'commit', '-q', '-m', FIRST_COMMIT)
      const ignored = await names(['-C', tree, ...IGNORED])
      const files = await names(['-C', tree, 'diff', '-z', '--name-only', '--no-renames', base, 'HEAD'])
      kept = true
      return { ...nothing, head: await git(tree, 'rev-parse', 'HEAD'), files, clashes: clashes.sort(), left: [...left, ...ignored].sort() }
    })
  } finally {
    if (!kept) await removePrepared(folder)
  }
}

export async function commitApproved(root: string, folder: string, base: string, head: string, leftOut: readonly string[], packageManager: string): Promise<string> {
  if (leftOut.length === 0 && packageManager !== 'pnpm') return head
  await mkdir(dirname(folder), { recursive: true })
  return inOwnTree(root, dirname(folder), head, async (tree) => {
    if (leftOut.length > 0) {
      await git(tree, 'reset', '-q', '--soft', base)
      await run('git', ['--literal-pathspecs', '-C', tree, 'rm', '-q', '-f', '--', ...leftOut])
      await git(tree, 'commit', '-q', '-m', FIRST_COMMIT)
    }
    if (packageManager === 'pnpm') await pinPnpm(tree)
    return git(tree, 'rev-parse', 'HEAD')
  })
}

export const pnpmVersion = () => run('pnpm', ['--version'])

async function pinPnpm(worktree: string): Promise<void> {
  if (!(await entryAt(join(worktree, 'package.json')))) return
  const packageFile = await readFile(join(worktree, 'package.json'), 'utf8')
  if (pnpmPinned(packageFile)) return
  const { stdout } = await exec('pnpm', ['--version'], { cwd: worktree })
  const manifest = { ...(JSON.parse(packageFile) as object), packageManager: `pnpm@${stdout.trim()}` }
  await writeFile(join(worktree, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  await git(worktree, 'commit', '-q', '-m', 'Pin the pnpm version that ran the commands', '--', 'package.json')
}

async function runIn(folder: string, commands: readonly string[], packageManager: string): Promise<string> {
  for (const command of commands) {
    const problem = commandProblem(command, packageManager)
    if (problem) throw new Error(`\`${command}\`: ${problem}`)
    const [program, ...args] = command.trim().split(/ +/u) as [string, ...string[]]
    const running = exec(program, args, { cwd: folder, env: { ...process.env, CI: '1' }, maxBuffer: BUFFER, timeout: COMMAND_TIMEOUT })
    running.child.stdin?.end()
    try {
      await running
    } catch (error) {
      const { message, stdout = '', stderr = '' } = error as Error & { stdout?: string; stderr?: string }
      return `\`${command}\` failed. ${message.split('\n')[0]}\n${`${stdout}\n${stderr}`.trim().slice(-4000)}`
    }
  }
  return ''
}

export const removePrepared = (folder: string) => rm(dirname(folder), { recursive: true, force: true })

export async function publishers(specs: readonly string[]): Promise<{ lines: string[]; problem: string }> {
  const lines: string[] = []
  const person = (value: string | { name: string }) => (typeof value === 'string' ? value.replace(/ *<.*$/u, '') : value.name)
  for (const spec of specs) {
    const at = spec.lastIndexOf('@')
    const [name, version] = [spec.slice(0, at), spec.slice(at + 1)]
    let found: string
    try {
      found = await run('npm', ['view', spec, 'maintainers', '_npmUser', '--json'])
    } catch (error) {
      if (typeof (error as { code?: unknown }).code !== 'number') throw error
      return { lines, problem: `npm does not show ${spec}: ${(error as Error).message.slice(-500)}` }
    }
    if (!found) return { lines, problem: `npm does not show ${spec}` }
    const { maintainers = [], _npmUser } = JSON.parse(found) as { maintainers?: (string | { name: string })[]; _npmUser?: string | { name: string } }
    lines.push(`- ${name} ${version}: published by ${_npmUser ? person(_npmUser) : 'an unnamed account'}; maintainers ${maintainers.map(person).join(', ')}. https://www.npmjs.com/package/${name}/v/${version}`)
  }
  return { lines, problem: '' }
}

export const commitsSince = async (worktree: string, start: string) => Number(await git(worktree, 'rev-list', '--count', `${start}..HEAD`))

export async function unpushable(worktree: string, start: string, leftOutSince: string, leftOut: readonly string[], uncommitted = false): Promise<string | null> {
  const touchedSince = (from: string) => names(['-C', worktree, 'log', '-z', '-m', '--format=', '--name-only', '--no-renames', `${from}..HEAD`])
  const unsaved = uncommitted ? await names(['-C', worktree, 'diff', '-z', '--name-only', '--no-renames', 'HEAD']) : []
  const back = [...(await touchedSince(leftOutSince)), ...unsaved].find((path) => leftOut.includes(path))
  if (back) return `A commit holds ${shownName(back)}, which the person left out of the setup. Take it out of every commit of yours, not only of the last one.`
  const touched = [...(await touchedSince(start)), ...unsaved]
  const own = touched.find((path) => /^(\.github|\.outerkit)\//u.test(path))
  if (own) return `A commit changes ${own}. The workflow writes .github/ and .outerkit/: take that change out of your commits.`
  const packages = touched.find((path) => /(^|\/)node_modules\//u.test(path))
  return packages ? `A commit holds installed packages (${packages}). Take node_modules out of your commits and cover it in .gitignore.` : null
}

export async function buildProblem(worktree: string, start: string, scripts: readonly string[], packageManager: string, pushed = start, leftOut: readonly string[] = []): Promise<string | null> {
  if ((await commitsSince(worktree, start)) === 0) return 'Nothing is committed.'
  const refused = await unpushable(worktree, start, pushed, leftOut)
  if (refused) return refused
  const packageFile = await readFile(join(worktree, 'package.json'), 'utf8')
  if (packageManager === 'pnpm' && !pnpmPinned(packageFile)) return '`package.json` has to name the pnpm version in `packageManager`, which the checks read.'
  const declared = (JSON.parse(packageFile) as { scripts?: Record<string, string> }).scripts ?? {}
  const missing = scripts.filter((script) => !(script in declared))
  return missing.length > 0 ? `package.json lacks the script(s) ${missing.join(', ')}, which the checks run.` : null
}

export const tracked = (worktree: string, path: string) => succeeds('git', ['-C', worktree, 'ls-files', '--error-unmatch', '--', path])
