import { AGAIN } from './questions.ts'
import type { Ask, Reply } from './questions.ts'

export const TRACKER_FILE = '.outerkit/tracker.json'
export const WITHOUT = 'Go on without the tracker'
const ISSUE_KEY = /^#?[A-Za-z0-9][A-Za-z0-9_-]*$/u
const NONE = 'None'
const LINEAR = 'Linear'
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

export const trackerAsk = (repository: string, note: string): Ask => ({
  title: `Which tracker does ${repository} use? Asked once per repository.${note}`,
  choices: [
    { value: NONE, description: 'No tracker' },
    { value: LINEAR, description: 'Type: team / project', requireReason: true },
    { value: OTHER_TOOL, description: 'Type: tool / space / project or board', requireReason: true },
  ],
})

export function typedSetting({ choice, reason }: Reply): Setting | null | undefined {
  if (choice === NONE) return null
  const typed = (reason ?? '').split('/').map((part) => part.trim())
  const parts = choice === LINEAR ? [LINEAR, ...typed] : typed
  if (parts.length !== 3 || !parts.every(filled)) return undefined
  const [tracker, space, container] = parts as [string, string, string]
  return { tracker, space, container }
}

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
