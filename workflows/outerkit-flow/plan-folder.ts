import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { basename, join } from 'node:path'
import { parseCriteria } from './check-lines.ts'

type Status = 'todo' | 'building' | 'in review' | 'done' | 'stopped'
type Builder = 'builder' | 'builderUp'
type Chunk = { name: string; title: string; criteria: string[]; commands: string[]; status: Status | null; builder: Builder; issue: string | null }
type State = {
  work: string
  title: string
  status: Status
  chunks: Record<string, { status: Status; pr: string | null; reviewer: string }>
}
type Roles = { roles: Record<string, { model: string }> }
type Item = {
  id: string
  title: string
  parent: string | null
  status: Status
  build: string | null
  review: string | null
  pr: string | null
}

export const STATUSES: Status[] = ['todo', 'building', 'in review', 'done', 'stopped']
export const CHUNK_NAME = /^\d{2}-[a-z0-9-]+$/u
export const WORK_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,150}$/u
export const MODE_NAMES = ['critical', 'standard', 'poc', 'yolo']
const statusLine = new RegExp(`^Status: (${STATUSES.join('|')})(\r?)$`, 'u')
const builderLine = /^Builder: (builder|builderUp)$/u
const issueLine = /^issue: (#?[A-Za-z0-9][A-Za-z0-9_-]*)$/u
const criteriaHeading = '## Acceptance criteria'
const listItem = /^(?:[-*+]|\d+\.)(?: (.*))?$/u
const emptyItem = /^(\[[ xX]\])?\s*$/u
const itemFields = ['title', 'parent', 'status', 'build', 'review', 'pr'] as const

function assertStatus(status: unknown): asserts status is Status {
  if (!STATUSES.includes(status as Status)) throw new Error(`unknown status: ${JSON.stringify(status)}`)
}

function assertWork(work: string) {
  if (!WORK_NAME.test(work)) throw new Error(`${work}: a work is named yyyy-mm-dd-slug`)
}

function oneLine(lines: string[], start: string, shape: RegExp): string {
  const found = lines.filter((line) => line.startsWith(start))
  const match = found.length === 1 ? shape.exec(found[0]) : null
  if (!match) throw new Error(`needs exactly one "${start}" line with a valid value`)
  return match[1]
}

function noLine(lines: string[], start: string) {
  if (lines.some((line) => line.startsWith(start))) throw new Error(`may not hold a "${start}" line`)
}

function criteriaOf(lines: string[]): string[] {
  const start = lines.indexOf(criteriaHeading)
  if (start < 0 || lines.lastIndexOf(criteriaHeading) !== start) throw new Error(`needs exactly one "${criteriaHeading}"`)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^##? /u.test(line))
  const items: string[][] = []
  for (const line of end < 0 ? rest : rest.slice(0, end)) {
    const item = listItem.exec(line)
    if (item) {
      const text = (item[1] ?? '').trim()
      if (emptyItem.test(text)) throw new Error('has an empty criterion')
      items.push([text])
    } else if (items.length > 0 && /^(\s|$)/u.test(line)) {
      items[items.length - 1].push(line)
    } else if (line.trim() !== '') {
      throw new Error(`has a line under "${criteriaHeading}" that is not part of a list item; indent what belongs to an item, a "check:" line included`)
    }
  }
  if (items.length === 0) throw new Error('has no acceptance criteria')
  return items.map((item) => item.join('\n').trimEnd())
}

type Tracker = boolean | 'unkeyed'

function parseChunk(name: string, text: string, tracker: Tracker): Chunk {
  const lines = text.split(/\r?\n/u)
  const title = /^# (.*\S)/u.exec(lines[0])?.[1].trim()
  if (!title) throw new Error('must start with a "# " title')
  noLine(lines, tracker ? 'Status:' : 'issue:')
  const status = tracker ? null : (oneLine(lines, 'Status:', statusLine) as Status)
  const keyless = tracker === 'unkeyed' && !lines.some((line) => line.startsWith('issue:'))
  const issue = tracker && !keyless ? oneLine(lines, 'issue:', issueLine) : null
  const builder = oneLine(lines, 'Builder:', builderLine) as Builder
  const criteria = criteriaOf(lines)
  const commands = parseCriteria(text).flatMap((criterion) => criterion.commands)
  return { name, title, criteria, commands, status, builder, issue }
}

function assertKind(path: string, isKind: (stats: Stats) => boolean, kind: string) {
  const stats = lstatSync(path)
  if (stats.isSymbolicLink()) throw new Error(`${path}: is a link`)
  if (!isKind(stats)) throw new Error(`${path}: is not ${kind}`)
}

function assertNumbers(names: string[], folder: string) {
  names.forEach((name, index) => {
    const expected = String(index + 1).padStart(2, '0')
    if (!name.startsWith(`${expected}-`)) {
      throw new Error(`${folder}: chunk numbers run from 01 with no gap or double; ${name} stands where ${expected} belongs`)
    }
  })
}

export function readChunks(folder: string, { tracker = false }: { tracker?: Tracker } = {}): Chunk[] {
  if (typeof tracker !== 'boolean' && tracker !== 'unkeyed') throw new Error('tracker must be true, false or unkeyed')
  assertWork(basename(folder))
  const tasks = join(folder, 'tasks')
  for (const path of [folder, tasks]) assertKind(path, (stats) => stats.isDirectory(), 'a folder')
  const files = readdirSync(tasks)
    .filter((file) => !file.startsWith('.') || file.endsWith('.md'))
    .sort()
  const names = files.map((file) => {
    const name = file.slice(0, -'.md'.length)
    if (!file.endsWith('.md') || !CHUNK_NAME.test(name)) throw new Error(`${join(tasks, file)}: is not named NN-slug.md`)
    return name
  })
  if (names.length === 0) throw new Error(`${tasks}: holds no chunk`)
  assertNumbers(names, tasks)
  return names.map((name) => {
    const path = join(tasks, `${name}.md`)
    assertKind(path, (stats) => stats.isFile(), 'a file')
    const text = readFileSync(path, 'utf8')
    try {
      return parseChunk(name, text, tracker)
    } catch (error) {
      throw new Error(`${path}: ${(error as Error).message}`, { cause: error })
    }
  })
}

export function setChunkStatus(text: string, status: string): string {
  assertStatus(status)
  const lines = text.split('\n')
  const own = lines.flatMap((line, index) => (line.startsWith('Status:') ? [index] : []))
  const match = own.length === 1 ? statusLine.exec(lines[own[0]]) : null
  if (!match) throw new Error('the chunk file needs exactly one "Status:" line with a known value')
  lines[own[0]] = `Status: ${status}${match[2]}`
  return lines.join('\n')
}

export function markChunk(text: string, key: string | null): string {
  const eol = text.includes('\r\n') ? '\r' : ''
  const lines = text.split('\n').filter((line) => !/^(?:issue|Status):/u.test(line))
  const at = lines.findIndex((line) => line.startsWith('Builder:'))
  if (at < 0) throw new Error('the chunk file has no "Builder:" line')
  lines.splice(at, 0, `${key === null ? 'Status: todo' : `issue: ${key}`}${eol}`)
  return lines.join('\n')
}

export function newStatusFile(chunks: { name: string }[]): string {
  const names = chunks.map(({ name }) => name)
  if (names.length === 0 || new Set(names).size !== names.length || !names.every((name) => CHUNK_NAME.test(name))) {
    throw new Error(`a status file needs chunk names, each once: ${JSON.stringify(names)}`)
  }
  return names.map((name) => `## ${name}\nStatus: todo\n`).join('\n')
}

export function setStatusRow(text: string, chunk: string, status: string): string {
  assertStatus(status)
  const lines = text.split('\n')
  const under = lines.flatMap((line, index) => (line.replace(/\r$/u, '') === `## ${chunk}` ? [index + 1] : []))
  if (under.length !== 1) throw new Error(`the status file needs exactly one heading for ${chunk}, found ${under.length}`)
  const match = statusLine.exec(lines[under[0]] ?? '')
  if (!match) throw new Error(`the heading of ${chunk} needs a "Status:" line with a known value under it`)
  lines[under[0]] = `Status: ${status}${match[2]}`
  return lines.join('\n')
}

export function modeFile(mode: string): string {
  if (!MODE_NAMES.includes(mode)) throw new Error(`unknown mode: ${JSON.stringify(mode)}`)
  return `{"mode": "${mode}"}\n`
}

function modelOf(roles: Roles, role: string): string {
  const model = roles.roles[role]?.model
  if (!model) throw new Error(`the roles file has no model for ${role}`)
  return model
}

const builderOf = (roles: Roles, builder: Builder) =>
  builder === 'builderUp' && !Object.hasOwn(roles.roles, builder) ? 'builder' : builder

export function trackerItems(chunks: Pick<Chunk, 'name' | 'title' | 'builder'>[], state: State, roles: Roles): Item[] {
  const { work, title, status } = state
  assertWork(work)
  assertStatus(status)
  if (!title) throw new Error('the work has no title')
  const names = chunks.map(({ name }) => name)
  const unknown = Object.keys(state.chunks).filter((name) => !names.includes(name))
  if (unknown.length > 0) throw new Error(`the state holds chunks that were not read: ${unknown.join(', ')}`)
  const parent = `${work}/overview`
  const overview = { id: parent, title, parent: null, status, build: null, review: null, pr: null }
  return [
    overview,
    ...chunks.map((chunk) => {
      const run = state.chunks[chunk.name]
      if (!run || run.pr === undefined) throw new Error(`the state is incomplete for ${chunk.name}`)
      assertStatus(run.status)
      return {
        id: `${work}/${chunk.name.slice(0, 2)}`,
        title: chunk.title,
        parent,
        status: run.status,
        build: modelOf(roles, builderOf(roles, chunk.builder)),
        review: modelOf(roles, run.reviewer),
        pr: run.pr,
      }
    }),
  ]
}

const clean = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/ +/gu, ' ') : value)

const comparable = (item: Item, field: (typeof itemFields)[number]) => {
  const value = clean(item[field])
  return field === 'status' && typeof value === 'string' ? value.toLowerCase() : value
}

export function trackerDiff(items: Item[], readBack: unknown) {
  if (!Array.isArray(readBack)) throw new Error('what was read back is not a list')
  const found = (readBack as Item[])
    .filter((item) => typeof item?.id === 'string')
    .map((item) => ({ ...item, id: item.id.trim() }))
  const expected = items.flatMap((item) => {
    const matches = found.filter(({ id }) => id === item.id)
    if (matches.length === 0) return [{ id: item.id, problem: 'missing' }]
    if (matches.length > 1) return [{ id: item.id, problem: 'doubled' }]
    const fields = itemFields.filter((field) => comparable(matches[0], field) !== comparable(item, field))
    return fields.length > 0 ? [{ id: item.id, problem: 'different', fields }] : []
  })
  const known = new Set(items.map(({ id }) => id))
  const work = items[0].id.slice(0, items[0].id.indexOf('/') + 1)
  const unknown = [...new Set(found.map(({ id }) => id))].filter((id) => id.startsWith(work) && !known.has(id))
  return [...expected, ...unknown.map((id) => ({ id, problem: 'unknown' }))]
}
