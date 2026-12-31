import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { findLint } from '../plugins/khubaib/lib/project-lint.mjs'
import { parseCriteria } from '../workflows/outerkit-flow/check-lines.ts'
import { branchOf, parseSteps, stepsFile, workflowBranch } from './steps.mjs'

const workShape = '\\d{4}-\\d{2}-\\d{2}-[a-z0-9-]{1,150}'
const chunkShape = /^\d{2}-[a-z0-9-]+$/u
const taskFile = new RegExp(`^docs/plans/(${workShape})/tasks/(\\d{2}-[a-z0-9-]+)\\.md$`, 'u')
const statusFile = new RegExp(`^docs/plans/status/(${workShape})\\.md$`, 'u')
const commitId = /^[0-9a-f]{40}$/u
const npmLocks = ['package-lock.json', 'npm-shrinkwrap.json']
const otherLocks = ['yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb']
const needsInstall = ['dependencies', 'devDependencies', 'optionalDependencies', 'workspaces']
const defaultLimit = 600
const outputLimit = 64 * 1024
const closeGrace = 5000

class Fault extends Error {}

function timeLimit(args) {
  if (args.length === 0) return defaultLimit
  const seconds = Number(args[1])
  if (args.length !== 2 || args[0] !== '--time-limit' || !Number.isSafeInteger(seconds) || seconds < 1) {
    throw new Fault('usage: checks.mjs [--time-limit <seconds>]')
  }
  return seconds
}

const git = (...args) =>
  execFileSync('git', ['--literal-pathspecs', ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: 'pipe' })

const textAt = (commit, path) =>
  git('ls-tree', '--name-only', commit, '--', path) === '' ? null : git('cat-file', 'blob', `${commit}:${path}`)

function commitsOf(path) {
  const event = JSON.parse(readFileSync(path, 'utf8'))
  const { base, head } = event.pull_request ?? {}
  if (!commitId.test(base?.sha) || !commitId.test(head?.sha)) throw new Fault('the event names no head and base commit')
  const main = event.repository?.default_branch
  if (typeof main !== 'string' || base.ref !== main) throw new Fault('the pull request is not into the default branch')
  return { base: base.sha, head: head.sha, branch: head.ref }
}

function stepsAt(head, path) {
  const text = textAt(head, path)
  if (text === null) return null
  try {
    return parseSteps(text, stepsFile.exec(path)[2])
  } catch (error) {
    throw new Fault(`${path}: ${error.message}`, { cause: error })
  }
}

function rowsOf(text) {
  const rows = new Map()
  let chunk = null
  for (const line of (text ?? '').split(/\r?\n/u)) {
    if (line.startsWith('## ')) chunk = chunkShape.test(line.slice(3)) ? line.slice(3) : null
    if (chunk && /^(## |Status:)/u.test(line)) rows.set(chunk, `${rows.get(chunk) ?? ''}${line}\n`)
  }
  return rows
}

function chunksOf({ base, head, branch }) {
  const from = git('merge-base', base, head).trim()
  const paths = git('diff-tree', '-r', '-z', '--name-only', '--no-renames', from, head).split('\0')
  const chunks = new Map()
  const add = (work, chunk, listed = false) => {
    const key = `${work}/${chunk}`
    chunks.set(key, { work, chunk, listed: listed || chunks.get(key)?.listed === true })
  }
  const branches = new Set()
  for (const path of paths) {
    const named = stepsFile.exec(path)
    if (named) {
      const steps = stepsAt(head, path)
      if (steps !== null) branches.add(branchOf(named[1], named[2]))
      for (const step of steps ?? []) add(named[1], step, true)
    }
    const task = taskFile.exec(path)
    if (task) add(task[1], task[2])
    const status = statusFile.exec(path)
    if (!status) continue
    const before = rowsOf(textAt(from, path))
    const after = rowsOf(textAt(head, path))
    for (const chunk of new Set([...before.keys(), ...after.keys()])) {
      if (before.get(chunk) !== after.get(chunk)) add(status[1], chunk)
    }
  }
  if (workflowBranch.test(branch) && !branches.has(branch)) {
    throw new Fault(`this branch is a workflow's and the pull request holds no docs/plans/<work>/prs/<name>.json for it`)
  }
  return [...chunks.keys()].sort().map((key) => chunks.get(key))
}

function criteriaIn(text, file) {
  let criteria
  try {
    criteria = parseCriteria(text)
  } catch (error) {
    throw new Fault(`${file} ${error.message}`, { cause: error })
  }
  if (criteria.length === 0) throw new Fault(`${file} has no acceptance criteria`)
  return criteria
}

function criteriaOnBase(commits) {
  return chunksOf(commits).flatMap(({ work, chunk, listed }) => {
    const file = `docs/plans/${work}/tasks/${chunk}.md`
    const text = textAt(commits.base, file)
    if (text === null) {
      if (!listed && textAt(commits.base, `docs/plans/${work}/record.json`) === null) return []
      throw new Fault(`${file} is missing on the base, though its work is planned there`)
    }
    return criteriaIn(text, file).map((criterion, index) => ({ ...criterion, name: `${chunk} criterion ${index + 1}` }))
  })
}

function readManifest() {
  if (!existsSync('package.json')) return null
  try {
    return JSON.parse(readFileSync('package.json', 'utf8').replace(/^\uFEFF/u, ''))
  } catch (error) {
    throw new Fault(`package.json cannot be read: ${error.message}`, { cause: error })
  }
}

function installCommand(manifest) {
  if (npmLocks.some((lock) => existsSync(lock))) return { command: 'npm ci' }
  const needed = needsInstall.some((key) => Object.keys(manifest?.[key] ?? {}).length > 0)
  if (needed || otherLocks.some((lock) => existsSync(lock))) {
    return { refusal: 'this project cannot be installed: only npm with a lock file is supported (package-lock.json)' }
  }
  return {}
}

function killGroup(child) {
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch (error) {
    if (error.code === 'EPERM') say('  (a process of this command could not be stopped)')
    else if (error.code !== 'ESRCH') throw error
  }
}

function execute(command, seconds) {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', command], {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = Buffer.alloc(0)
    let cut = 0
    let timedOut = false
    let grace
    const keep = (data) => {
      output = Buffer.concat([output, data])
      const over = output.length - outputLimit
      if (over <= 0) return
      cut += over
      output = output.subarray(over)
    }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    const timer = setTimeout(() => {
      timedOut = true
      killGroup(child)
    }, seconds * 1000)
    child.on('error', reject)
    child.on('exit', () => {
      clearTimeout(timer)
      if (!timedOut) killGroup(child)
      grace = setTimeout(() => {
        child.stdout.destroy()
        child.stderr.destroy()
      }, closeGrace)
    })
    child.on('close', (status, signal) => {
      clearTimeout(grace)
      const ended = signal ? `signal ${signal}` : `exit code ${status}`
      const failed = status === 0 ? null : `failed (${ended})`
      resolve({ output: output.toString(), cut, failure: timedOut ? `timed out after ${seconds} s` : failed })
    })
  })
}

const say = (line) => process.stdout.write(`${line}\n`)

async function runCommand(command, seconds) {
  say(`\n$ ${command}`)
  const { output, cut, failure } = await execute(command, seconds)
  if (cut > 0) say(`  (${cut} earlier bytes are left out)`)
  for (const line of output.replace(/(\r\n|\r|\n)$/u, '').split(/\r\n|\r|\n/u)) say(`  | ${line}`)
  return failure
}

const verdict = (failure) => (failure === null ? 'passed' : failure)

async function runProject(commits, seconds) {
  const criteria = criteriaOnBase(commits)
  const manifest = readManifest()
  const lint = findLint(process.cwd())
  const install = installCommand(manifest)
  if (install.refusal) {
    say(`failed: ${install.refusal}`)
    return false
  }
  if (install.command) {
    const failure = await runCommand(install.command, seconds)
    if (failure !== null) {
      say(`failed: the dependencies could not be installed (${install.command} ${failure})`)
      return false
    }
  }

  const summary = []
  let ok = true
  const project = [
    ['full test suite', manifest?.scripts?.test ? 'npm test' : null, 'test'],
    ['lint', lint?.command.join(' ') ?? null, 'lint'],
  ]
  for (const [label, command, script] of project) {
    if (command === null) {
      summary.push(`failed: ${label}: there is no ${script} script in package.json at the repository root`)
      ok = false
      continue
    }
    const failure = await runCommand(command, seconds)
    ok &&= failure === null
    summary.push(failure === null ? `passed: ${label} (${command})` : `failed: ${label} (${command}): ${failure}`)
  }

  for (const { name, text, commands } of criteria) {
    const results = []
    for (const command of commands) {
      const failure = await runCommand(command, seconds)
      ok &&= failure === null
      results.push(`  re-run, ${verdict(failure)}: ${command}`)
    }
    summary.push(`${name}: ${text}`, ...(results.length > 0 ? results : ['  not re-run']))
  }
  if (criteria.length === 0) summary.push('no chunk whose checks are on the base: no check: command to run')

  say('\nResult')
  for (const line of summary) say(line)
  return ok
}

try {
  const seconds = timeLimit(process.argv.slice(2))
  const commits = commitsOf(process.env.GITHUB_EVENT_PATH)
  process.exitCode = (await runProject(commits, seconds)) ? 0 : 1
} catch (error) {
  const reason = error instanceof Fault ? error.message : `${error.name}: ${error.message}`
  process.stderr.write(`checks fault: ${reason}\n`)
  process.exitCode = 2
}
