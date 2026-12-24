import { AGAIN, STOP } from './questions.ts'
import type { Ask } from './questions.ts'

export const TRACKER_FILE = '.outerkit/tracker.json'
export const WITHOUT = 'Go on without the tracker'
const ISSUE_KEY = /^#?[A-Za-z0-9][A-Za-z0-9_-]*$/u
export const NONE = 'None'
export const LINEAR = 'Linear'
const OTHER_TOOL = 'Another tool'

export type Setting = { tracker: string; space: string; container: string }

const filled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new Error(`${TRACKER_FILE}: not valid JSON`, { cause })
  }
}

export function readSetting(text: string): Setting | null {
  const value = parse(text)
  const fields = typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const names = Object.keys(fields).sort().join()
  if (fields.tracker === 'none' && names === 'tracker') return null
  const { tracker, space, container } = fields
  if (names !== 'container,space,tracker' || !filled(tracker) || !filled(space) || !filled(container)) {
    throw new Error(`${TRACKER_FILE}: needs "tracker", "space" and "container", or "tracker": "none"`)
  }
  return { tracker, space, container }
}

export const settingFile = (setting: Setting | null) => `${JSON.stringify(setting ?? { tracker: 'none' }, null, 2)}\n`

export const trackerAsk = (repository: string): Ask => ({
  title: `Which tracker does ${repository} use? Asked once per repository.`,
  choices: [{ value: NONE, description: 'No tracker' }, { value: LINEAR }, { value: OTHER_TOOL }, { value: STOP }],
})

export const nameAsk = (repository: string, question: string): Ask => ({
  title: `${repository}: ${question}`,
  choices: [{ value: 'Type it', requireReason: true }, { value: STOP }],
})

export const trackerFailed = (title: string): Ask => ({
  title,
  choices: [{ value: AGAIN }, { value: WITHOUT, description: 'Building goes on; the tracker is left as it is' }],
})

export function keysOf(work: string, chunks: readonly string[], read: readonly { id: string; key: string }[]): Record<string, string> {
  return Object.fromEntries(
    chunks.flatMap((name) => {
      const key = read.find(({ id }) => id === `${work}/${name.slice(0, 2)}`)?.key
      return key ? [[name, key]] : []
    }),
  )
}

export function issuesOf(keys: Record<string, string>, chunks: readonly string[]): string[] | undefined {
  const found = chunks.map((name) => keys[name])
  return found.every((key) => filled(key) && ISSUE_KEY.test(key)) ? (found as string[]) : undefined
}
