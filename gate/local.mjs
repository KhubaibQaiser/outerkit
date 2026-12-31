import { relative, sep } from 'node:path'
import { existsSync } from 'node:fs'
import { decide } from '../plugins/khubaib/lib/lint-commit-hook.mjs'
import { workflowThread } from '../plugins/khubaib/lib/workflow-ask.mjs'
import { git } from '../plugins/khubaib/lib/quality-guard.mjs'
import { changesBetween, Fault, filesOf, mergeBase, notesAt, ownSteps, pickWork, worksIn, workShape } from './changes.mjs'
import { logRefusals, ownFileFailures, stageOf, stagePathFailures } from './check.mjs'
import { branchOf, stepsFile, workflowBranch } from './steps.mjs'

const planBranch = /^work\/([a-z0-9-]+)$/u

const fault = (message, repair, cause) => Object.assign(new Fault(message, { cause }), { repair })

function repaired(repair, run) {
  try {
    return run()
  } catch (error) {
    if (error.repair) throw error
    throw fault(error.message, repair, error)
  }
}

const answer = (...args) => git(process.cwd(), args, { allowFail: true })?.trim() ?? null

const staleMarker = (path) => `This worktree is marked as part of a workflow by ${path}. If no workflow runs in it any more, delete that file.`

function markedWork() {
  const thread = repaired('Repair or delete the marker file named above, or start the workflow step again so that it writes a new one.', () => workflowThread(process.cwd()))
  if (thread === null) return null
  const work = relative(thread.root, thread.planFolder).split(sep).join('/').replace(/^docs\/plans\//u, '')
  if (!workShape.test(work)) throw fault(`the marker file ${thread.path} names no plan folder of a work`, `${staleMarker(thread.path)} Else start the workflow step again.`)
  return { work, path: thread.path }
}

function agree(marker, branch, slug, slice) {
  if (marker === null) return
  const fits = slug ? marker.work.slice('yyyy-mm-dd-'.length) === slug : !slice || branch.startsWith(`feature/${marker.work}-`)
  if (fits) return
  throw fault(`the marker file ${marker.path} names the work ${marker.work}, but the branch is ${branch}.`, `Switch to a branch of that work. ${staleMarker(marker.path)}`)
}

function mainBranch() {
  const main = answer('symbolic-ref', '-q', 'refs/remotes/origin/HEAD') ?? answer('rev-parse', '-q', '--verify', 'refs/remotes/origin/main')
  if (main === null) throw fault('git does not say what the default branch of origin is.', 'Run `git fetch origin` and `git remote set-head origin --auto`.')
  return main
}

const planFolders = (slug) =>
  [...new Set(answer('ls-files', '--', 'docs/plans').split('\n').map((path) => path.split('/')[2]))].filter(
    (name) => workShape.test(name ?? '') && name.slice('yyyy-mm-dd-'.length) === slug,
  )

function markedSteps(files, work) {
  const added = files.filter(({ path, base, head }) => base === null && head !== null && stepsFile.exec(path)?.[1] === work)
  if (added.length === 0) return null
  if (added.length > 1) {
    throw fault(`the branch adds more than one steps file: ${added.map(({ path }) => path).join(', ')}.`, 'A pull request holds one: take the other one out of this branch.')
  }
  return repaired(`Restore ${added[0].path} as the workflow wrote it, then stage it.`, () => ownSteps(files, branchOf(work, stepsFile.exec(added[0].path)[2])))
}

function ownStepsOf({ marker, branch, slice }, files) {
  if (!slice) return marker && markedSteps(files, marker.work)
  const repair = `Stage the branch's own steps file as the workflow wrote it. A branch made by hand takes a name that does not start with feature/ and a date.`
  return repaired(repair, () => ownSteps(files, branch))
}

function pathProblems({ marker, branch, slug, slice }) {
  const main = mainBranch()
  const merging = existsSync(answer('rev-parse', '--git-path', 'MERGE_HEAD')) ? ['MERGE_HEAD'] : []
  const base = repaired('Run `git fetch origin`, then merge the default branch into this one.', () => mergeBase(main, 'HEAD', ...merging))
  const files = filesOf(changesBetween(base, git(process.cwd(), ['write-tree']).trim()))
  if (files.length === 0) return []
  const own = ownStepsOf({ marker, branch, slice }, files)
  const planned = slug && !marker ? planFolders(slug) : []
  const inFiles = worksIn(files)
  const work = own?.work ?? pickWork(inFiles, marker?.work ?? planned.find((name) => inFiles.includes(name)) ?? planned.at(-1))
  const hasPlan = own || inFiles.includes(work) || answer('ls-files', '--', `docs/plans/${work}`) !== ''
  if (!hasPlan) return []
  const pr = { work, chunks: own?.chunks ?? [], stepsFile: own?.path ?? null }
  const failures = repaired(`Repair the file named above: a decision note in docs/plans/${work}/decisions/ on the default branch, or a file in this commit.`, () => [
    ...ownFileFailures(pr, files),
    ...stagePathFailures(pr, files, own ? notesAt(main, work) : []),
  ])
  if (failures.length === 0) return []
  logRefusals(failures, work)
  const held = pr.chunks.length === 0 ? 'the fixes of the review' : `the step ${pr.chunks.join(', ')}`
  const holds = own ? `This pull request holds ${held} (${pr.stepsFile}).` : `This is the ${stageOf(pr)} stage of ${work}, which holds no step yet.`
  return [...failures.map(({ rule, detail }) => `${rule}: ${detail}`), holds]
}

function refuse(lines, marker) {
  process.stderr.write(`${[...lines, ...(marker ? [staleMarker(marker.path)] : [])].join('\n')}\n`)
  return 1
}

export function main() {
  const marker = markedWork()
  const branch = answer('symbolic-ref', '-q', '--short', 'HEAD')
  const slug = planBranch.exec(branch ?? '')?.[1]
  const slice = workflowBranch.test(branch ?? '')
  if (marker === null && !slice && (!slug || planFolders(slug).length === 0)) return 0
  agree(marker, branch, slug, slice)
  const problems = pathProblems({ marker, branch, slug, slice })
  if (problems.length > 0) return refuse(problems, marker)
  const lint = repaired("Repair what the message names (the project's dependencies, its package.json or a settings file), then commit again.", () =>
    decide({ raw: {}, toolName: 'Bash', toolInput: { command: 'git commit' }, cwd: process.cwd() }),
  )
  return lint.kind === 'deny' ? refuse([lint.text], marker) : 0
}
