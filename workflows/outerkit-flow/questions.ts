import type { Question } from './briefs.ts'

export const OTHER = 'Something else'
export const APPROVE = 'Approve'
export const CHANGE = 'Change something'
export const STOP = 'Stop'
export const MERGED = 'I merged it, start building'
export const TAKE_OVER = "I'll take it from here"
export const AGAIN = 'Try again'
const MARK = ' (recommended)'

export type Choice = { value: string; description?: string; requireReason?: boolean }
export type Reply = { choice: string; reason?: string }
export type Ask = { title: string; body?: string; choices: Choice[] }

const typed = (value: string, description: string): Choice => ({ value, description, requireReason: true })
const stop: Choice = { value: STOP, description: 'End this part of the work here' }

const listed = (items: readonly string[] | undefined) => (items ?? []).filter((item) => item.trim() !== '')

export const incomplete = ({ decision, choices }: Question) =>
  decision === true && (choices.length < 2 || choices.some(({ pros, cons }) => listed(pros).length === 0 || listed(cons).length === 0))

export function askOf(asked: Question): Ask & { answer: (reply: Reply) => string } {
  const { question, why, choices, recommended } = asked
  const unique = choices.filter(({ value }, at) => value !== OTHER && choices.findIndex((c) => c.value === value) === at)
  const first = unique.filter(({ value }) => value === recommended)
  const ordered = [...first, ...unique.filter(({ value }) => value !== recommended)]
  const shown = new Map(ordered.map((c) => [c.value === recommended ? `${c.value}${MARK}` : c.value, c]))
  const options = [...shown].map(([value, { description, pros, cons }]) =>
    [`**${value}**: ${description}`, '', ...listed(pros).map((item) => `- For: ${item}`), ...listed(cons).map((item) => `- Against: ${item}`)].join('\n').trim(),
  )
  return {
    title: incomplete(asked) ? `${question} (incomplete: it lacks two options with pros and cons)` : question,
    body: [`Why it matters: ${why}`, ...options].join('\n\n'),
    choices: [...[...shown].map(([value, c]) => ({ value, description: c.description })), typed(OTHER, 'Type your answer')],
    answer: ({ choice, reason }) => {
      const value = shown.get(choice)?.value
      const words = reason?.trim()
      if (value === undefined) return words || choice
      return words ? `${value}: ${words}` : value
    },
  }
}

export const approval = (title: string): Ask => ({
  title,
  choices: [{ value: APPROVE }, typed(CHANGE, 'Type what is wrong'), stop],
})

export const planMergeAsk = (title: string): Ask => ({
  title,
  choices: [{ value: MERGED, description: 'You merged the plan pull request on GitHub' }, typed(CHANGE, 'Type what is wrong'), stop],
})

export function mockupAsk<M extends { name: string; idea: string }>(
  mockups: readonly M[],
  recommended: { name: string; reason: string } | null,
): { body: string; choices: Choice[]; pick: (choice: string) => M } {
  const best = mockups.filter(({ name }) => name === recommended?.name)
  const ordered = [...best, ...mockups.filter(({ name }) => name !== recommended?.name)]
  const shown = new Map(ordered.map((m) => [m.name === recommended?.name ? `${m.name}${MARK}` : m.name, m]))
  const described = [...shown].map(([value, m]) => ({ value, description: m.name === recommended?.name ? `${m.idea} Recommended because: ${recommended.reason}` : m.idea }))
  return {
    body: described.map(({ value, description }) => `**${value}**: ${description}`).join('\n\n'),
    choices: [
      ...described,
      typed(CHANGE, 'Type what to change'),
      stop,
    ],
    pick: (choice) => {
      const mockup = shown.get(choice)
      if (!mockup) throw new Error(`no mockup is called ${JSON.stringify(choice)}`)
      return mockup
    },
  }
}

export const handover = (title: string): Ask => ({
  title,
  choices: [{ value: TAKE_OVER, description: 'You review and merge it on GitHub' }, typed(CHANGE, 'Type what to change')],
})

export const retryAsk = (title: string): Ask => ({ title, choices: [{ value: AGAIN }, stop] })
