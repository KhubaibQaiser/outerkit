import { relative, sep } from 'node:path'
import { existsSync } from 'node:fs'
import { decide } from '../plugins/khubaib/lib/lint-commit-hook.mjs'
import { workflowThread } from '../plugins/khubaib/lib/workflow-ask.mjs'
import { git } from '../plugins/khubaib/lib/quality-guard.mjs'
import { changesBetween, Fault, filesOf, mergeBase, notesAt, ownSteps } from './changes.mjs'
import { logRefusals, ownFileFailures, stageOf, stagePathFailures } from './check.mjs'
import { parseSteps, stepsFile, workflowBranch } from './steps.mjs'

const planBranch = /^work\/([a-z0-9-]+)$/u
const workFolder = /^docs\/plans\/(\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150})$/u

const fault = (message, repair, cause) => Object.assign(new Fault(message, { cause }), { repair })

const answer = (...args) => git(process.cwd(), args, { allowFail: true })?.trim() ?? null

function markedWork() {
  const thread = workflowThread(process.cwd())
  if (thread === null) return null
  const folder = relative(thread.root, thread.planFolder).split(sep).join('/')
  const work = workFolder.exec(folder)?.[1]
  if (work === undefined) throw fault(`the marker file ${thread.path} names no plan folder of a work: ${folder}`, 'Start that workflow step again, so that it writes the marker anew.')
  return { work, path: thread.path }
}

function agree(marker, branch, slug, slice) {
  if (marker === null) return
  const fits = slug ? marker.work.slice('yyyy-mm-dd-'.length) === slug : !slice || branch.startsWith(`feature/${marker.work}-`)
  if (fits) return
  throw fault(`the marker file ${marker.path} names the work ${marker.work}, but the branch is ${branch}.`, "Switch back to a branch of the marker's work, or commit this in another worktree.")
}

function mainBranch() {
  const main = answer('symbolic-ref', '-q', 'refs/remotes/origin/HEAD') ?? answer('rev-parse', '-q', '--verify', 'refs/remotes/origin/main')
  if (main === null) throw fault('git does not say what the default branch of origin is.', 'Run `git fetch origin` and `git remote set-head origin --auto`.')
  return main
}

const planFolders = (slug) =>
  answer('ls-files', '--', 'docs/plans')
    .split('\n')
    .map((path) => path.split('/')[2])
    .filter((name) => workFolder.test(`docs/plans/${name}`) && name.slice('yyyy-mm-dd-'.length) === slug)

function markedSteps(files, work) {
  const added = files.filter(({ path, base, head }) => base === null && head !== null && stepsFile.exec(path)?.[1] === work)
  if (added.length === 0) return null
  if (added.length > 1) throw fault(`the branch adds more than one steps file: ${added.map(({ path }) => path).join(', ')}.`, 'A pull request holds one: take the other pull request’s commits off this branch.')
  const [{ path, head }] = added
  try {
    return { work, chunks: parseSteps(head, stepsFile.exec(path)[2]), path }
  } catch (error) {
    throw fault(`${path} is not a steps file.`, 'Restore it from the pull request branch.', error)
  }
}

function pathProblems({ marker, branch, slug, slice }) {
  const main = mainBranch()
  const merging = existsSync(answer('rev-parse', '--git-path', 'MERGE_HEAD')) ? ['MERGE_HEAD'] : []
  const base = mergeBase(main, 'HEAD', ...merging)
  const files = filesOf(changesBetween(base, git(process.cwd(), ['write-tree']).trim()))
  if (files.length === 0) return []
  const own = slice ? ownSteps(files, branch) : marker && markedSteps(files, marker.work)
  const planned = slug && !marker ? planFolders(slug) : []
  const changed = planned.find((name) => files.some(({ path }) => path.startsWith(`docs/plans/${name}/`)))
  const work = own?.work ?? marker?.work ?? changed ?? planned.at(-1)
  const hasPlan = own || files.some(({ path }) => path.startsWith(`docs/plans/${work}/`)) || answer('ls-files', '--', `docs/plans/${work}`) !== ''
  if (!hasPlan) return []
  const pr = { work, chunks: own?.chunks ?? [], stepsFile: own?.path ?? null }
  const failures = [...ownFileFailures(pr, files), ...stagePathFailures(pr, files, own ? notesAt(main, work) : [])]
  if (failures.length === 0) return []
  logRefusals(failures, work)
  const held = pr.chunks.length === 0 ? 'the fixes of the review' : `the step ${pr.chunks.join(', ')}`
  const holds = own ? `This pull request holds ${held} (${pr.stepsFile}).` : `This is the ${stageOf(pr)} stage of ${work}, which holds no step yet.`
  return [...failures.map(({ rule, detail }) => `${rule}: ${detail}`), holds]
}

export function main() {
  const marker = markedWork()
  const branch = answer('symbolic-ref', '-q', '--short', 'HEAD')
  const slug = planBranch.exec(branch ?? '')?.[1]
  const slice = workflowBranch.test(branch ?? '')
  if (marker === null && !slice && (!slug || planFolders(slug).length === 0)) return 0
  agree(marker, branch, slug, slice)
  const problems = pathProblems({ marker, branch, slug, slice })
  if (problems.length > 0) {
    process.stderr.write(`${problems.join('\n')}\n`)
    return 1
  }
  const lint = decide({ raw: {}, toolName: 'Bash', toolInput: { command: 'git commit' }, cwd: process.cwd() })
  if (lint.kind !== 'deny') return 0
  process.stderr.write(`${lint.text}\n`)
  return 1
}
