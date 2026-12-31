import { spawnSync } from 'node:child_process'
import { branchOf, parseSteps, stepsFile, workflowBranch } from './steps.mjs'

const rawChange = /^:(\d{6}) (\d{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) [AMDT]$/u
const noFile = '000000'
const submodule = '160000'
const workOfPath = /^docs\/plans\/(?:status\/([^/]+)\.md$|([^/]+)\/)/u
export const workShape = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150}$/u

export class Fault extends Error {}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function decode(bytes) {
  try {
    return utf8.decode(bytes)
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    return null
  }
}

export function git(args, input) {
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

export function mergeBase(...commits) {
  const found = git(['merge-base', '--all', ...commits]).toString().trim().split('\n')
  if (found.length !== 1) throw new Fault('the branches have more than one merge base: update the branch')
  return found[0]
}

export function changesBetween(from, to) {
  const fields = nulFields(git(['diff-tree', '-r', '-z', '--no-renames', '--ignore-submodules=none', from, to]))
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

export function filesOf(changes) {
  const blobs = changes.flatMap(({ base, head }) => [base, head]).filter((side) => side && side.mode !== submodule)
  const texts = readBlobs([...new Set(blobs.map(({ id }) => id))])
  const textOf = (side) => {
    if (side === null) return null
    return side.mode === submodule ? `Subproject commit ${side.id}` : texts.get(side.id)
  }
  return changes.map(({ path, mode, base, head }) => ({ path, mode, base: textOf(base), head: textOf(head) }))
}

export function listTree(commit, path) {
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

export function textAt(commit, path) {
  const found = listTree(commit, path).filter(({ type }) => type === 'blob')
  return textsAt(commit, found)[0] ?? null
}

export function notesAt(commit, work) {
  const folder = `docs/plans/${work}/decisions/`
  const notes = listTree(commit, folder).filter(
    ({ type, name }) => type === 'blob' && /^\d{2}-[^/]+\.md$/u.test(name.slice(folder.length)),
  )
  return textsAt(commit, notes)
}

export function ownSteps(files, branch) {
  const own = files.find(({ path, head }) => {
    const named = stepsFile.exec(path)
    return head !== null && named !== null && branchOf(named[1], named[2]) === branch
  })
  if (own === undefined) {
    if (!workflowBranch.test(branch)) return null
    throw new Fault('the pull request holds no docs/plans/<work>/prs/<name>.json for its branch')
  }
  try {
    const [, work, name] = stepsFile.exec(own.path)
    return { work, chunks: parseSteps(own.head, name), path: own.path }
  } catch (error) {
    throw new Fault(`${own.path} is not a steps file`, { cause: error })
  }
}

export function worksIn(files) {
  const named = files.flatMap(({ path }) => workOfPath.exec(path)?.slice(1).filter(Boolean) ?? [])
  return [...new Set(named)].sort().filter((name) => workShape.test(name))
}

export const pickWork = (inFiles, named) => (inFiles.includes(named) ? named : (inFiles[0] ?? named ?? null))
