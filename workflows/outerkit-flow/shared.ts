import type { Answer, Question, ReviewLine, ReviewResult } from './briefs.ts'
import { checksNow, checksState, consentQuestion, cutShort, failureOf, otherVendors, providerChoices, providerFailed, receiverKey, withoutConsent } from './decide.ts'
import type { Checks } from './decide.ts'
import { handOver, pullRequestSeen, threadError, threadWorktree, writeMarker } from './machine.ts'
import type { Seen } from './machine.ts'
import { handoverBranch, planFolder } from './names.ts'
import { AGAIN, MARK, STOP, askOf, incomplete, stopChoice } from './questions.ts'
import type { Ask, Choice } from './questions.ts'
import type { Role, Roles } from './roles.ts'

const ASK_TIMEOUT = '7 days'
const OPEN_TIMEOUT = '10 minutes'
const REVIEW_TIMEOUT = '1 hour'
const POOL = 'outerkit-builders'
const COMPLETE_BRIEF =
  'A decision question of your last result lacks two options with pros and cons. Change no file. Return your whole result again, with each decision question completed: at least two choices, each with `pros` and `cons`. Keep every question with its text unchanged; decide none yourself.'
const OPEN_BRIEF = 'This turn only opens the worktree of an outerkit step. Read nothing, change nothing and return `ready` true.'

const text = Schema.String
const flag = Schema.Boolean
const list = (of: unknown) => Schema.Array(of)
const record = (fields: Record<string, unknown>) => Schema.Struct(fields)
const choice = record({ value: text, description: text, pros: Schema.optional(list(text)), cons: Schema.optional(list(text)) })

export const questions = list(record({ question: text, why: text, decision: Schema.optional(flag), choices: list(choice), recommended: text }))
const review = { findings: list(record({ where: text, problem: text, example: text, fix: text })), summary: text, questions }
export const REVIEW_RETURNS = {
  review: record(review),
  codeReview: record({ ...review, resultLine: Schema.NullOr(text), followed: list(text) }),
}
const READY = record({ ready: flag })
export const SEEN = record({ open: flag, number: Schema.Number, conflicting: flag, head: text, base: text, commit: text, pushed: text, checks: Schema.Number, failing: list(text), latest: list(record({ name: text, key: text, run: text, running: flag, failed: flag, skipped: flag })) })

export class Stopped extends Error {}

export type Ref = { base: string; kind: string; seat: Role; role: Role; thread: { threadId: string }; worktree: string; branch: string; authors: readonly string[] }
type Kept = { count: number; other: Role | null }
const KEPT = record({ count: Schema.Number, other: Schema.NullOr(record({ instance: text, model: text, vendor: text, level: text })) })
type Name = (base: string) => string
type Links = { label: string; url: string }[]

const sameModel = (one: Role, other: Role) => one.instance === other.instance && one.model === other.model

export const attempt = (work: () => Promise<unknown>) => Effect.tryPromise({ try: work, catch: (error: unknown) => (error instanceof Error ? error.message : String(error)) })

export function basics(name: Name) {
  const { step, ask } = T3

  const io = (base: string, returns: unknown, work: () => Promise<unknown>) =>
    step(name(base), { returns, retry: { times: 2, schedule: Schedule.spaced('10 seconds') } }, attempt(work))

  function* shown(base: string, asked: Ask, links: Links = []) {
    const [heading, ...rest] = asked.title.split('\n')
    const body = [...rest, asked.body].filter(Boolean).join('\n\n')
    return yield* ask(name(base), { title: heading, choices: asked.choices, links, data: body ? { body } : undefined, timeout: ASK_TIMEOUT })
  }

  function* put(base: string, asked: Ask, links: Links = []) {
    const answer = yield* shown(base, asked, links)
    if (Option.isNone(answer)) throw new Stopped(`no answer to: ${asked.title}`)
    if (answer.value.choice === STOP && asked.choices.includes(stopChoice)) throw new Stopped('you chose to stop')
    return answer.value as { choice: string; reason?: string }
  }

  function* settle(base: string, open: readonly Question[]) {
    const answers: Answer[] = []
    for (const question of open) {
      const asked = askOf(question)
      const reply = yield* put(`question-${base}`, asked)
      answers.push({ question: question.question, answer: asked.answer(reply) })
    }
    return answers
  }

  return { io, shown, put, settle }
}

export function checksReader(name: Name, root: string, timeout: string, appearMinutes: number) {
  const { sleep, pullRequests } = T3
  const { io } = basics(name)

  const look = (base: string, url: string, branch: string) => io(base, SEEN, () => pullRequestSeen(root, url, branch))

  function* now(base: string, url: string, branch: string): Generator<unknown, ReturnType<typeof checksNow>, any> {
    return checksNow((yield* look(base, url, branch)) as Seen)
  }

  function* wait(base: string, url: string, branch: string, ran: (seen: Seen) => boolean): Generator<unknown, { checks: Checks; failing: string[]; latest?: Seen['latest'] }, any> {
    for (let minute = 0; ; minute++) {
      const seen: Seen = yield* look(`listed-${base}`, url, branch)
      if (!seen.open) return { checks: 'closed', failing: [] }
      if (seen.conflicting) return { checks: 'conflicting', failing: [] }
      if (seen.commit === seen.pushed && ran(seen)) break
      if (minute === appearMinutes) return { checks: 'missing', failing: [] }
      yield* sleep(name(`appear-${base}`), '1 minute')
    }
    const standing = yield* pullRequests.wait(name(`checks-${base}`), { project: root, url }, { until: 'checks', timeout })
    const checks = checksState(Option.getOrNull(standing))
    if (checks !== 'failing') return { checks, failing: [] }
    const { failing, latest }: Seen = yield* look(`listed-${base}`, url, branch)
    return { checks, failing, latest }
  }

  return { look, now, wait }
}

export function* consent(name: Name, remote: string, configured: Roles): Generator<unknown, { roles: Roles; consented: boolean }, any> {
  const { step, store } = T3
  const { put } = basics(name)
  let consented = false
  const others = otherVendors(configured)
  if (others.length > 0) {
    const stored = record({ yes: flag, to: list(text) })
    const entry = store.entry(`outerkit-flow/consent-to/${remote}`, stored)
    const known = yield* step(name('consent-read'), { returns: Schema.NullOr(stored) }, Effect.map(entry.get, Option.getOrNull))
    const to = others.map(receiverKey)
    if (known === null || !to.every((receiver) => known.to.includes(receiver))) {
      const reply = yield* put('consent', { title: consentQuestion(others, remote), choices: [{ value: 'Yes' }, { value: 'No' }] })
      consented = reply.choice === 'Yes'
      yield* step(name('consent-save'), { returns: Schema.Void }, Effect.asVoid(entry.set({ yes: consented, to })))
    } else consented = known.yes
  }
  const allowed = consented ? { file: configured, missing: [] } : withoutConsent(configured)
  if (allowed.missing.length > 0) {
    throw new Stopped(`No consent for the code of ${remote} to go to another company, and roles.json has no role of Claude Code that could do the work of: ${allowed.missing.join(', ')}. Change roles.json.`)
  }
  return { roles: allowed.file, consented }
}

type Seating = {
  name: Name
  root: string
  work: string
  roles: Roles
  consented: boolean
  keep?: (ref: Ref) => Generator<unknown, boolean, any>
}

export function seats({ name, root, work, roles, consented, keep }: Seating) {
  const { step, agent, within } = T3
  const { io, put, settle } = basics(name)
  const folder = planFolder(work)
  const limits: string[] = []
  const untracked: string[] = []
  const kept = new Map<Role, Kept>()
  let answers = 0

  const keptFor = (label: string, seat: Role) =>
    step(name(label), { returns: Schema.NullOr(KEPT) }, Effect.gen(function* () {
      return kept.get(seat) ?? null
    })) as Generator<unknown, Kept | null, any>

  function offers(seat: Role, role: Role, authors: readonly string[] = []) {
    const providers = providerChoices(roles, { ...role, level: seat.level }, consented, authors).map((other) => (other.instance === seat.instance ? seat : other))
    const labels = providers.map((other, at) => {
      const same = other.level === seat.level
      return `Continue on ${other.model} (${other.instance})${same ? ', same level' : ''}${at === 0 && same && !authors.includes(other.vendor) ? MARK : ''}`
    })
    const described = (other: Role) => [
      authors.includes(other.vendor) ? 'Same company as the author, so the result is not cross-reviewed.' : '',
      other.instance === 'claudeAgent' ? '' : 'Work there runs without the Claude Code guard hooks, so guardrails may be missing.',
    ].filter(Boolean).join(' ')
    const switches: Choice[] = providers.map((other, at) => ({ value: labels[at] as string, ...(described(other) ? { description: described(other) } : {}) }))
    const recommended = labels.some((label) => label.endsWith(MARK))
    return {
      into(ask: Ask): Ask {
        if (switches.length === 0) return ask
        const choices = recommended ? [...switches, ...ask.choices] : [...ask.choices.slice(0, -1), ...switches, ...ask.choices.slice(-1)]
        return { ...ask, body: [ask.body, 'A provider you continue on keeps this role until the run ends.'].filter(Boolean).join(' '), choices }
      },
      picked: (value: string): Role | null => providers[labels.indexOf(value)] ?? null,
    }
  }

  function* remember(label: string, seats: Role[], picked: Role | null) {
    const entry = (yield* step(name(`keep-${label}`), { returns: KEPT }, Effect.gen(function* () {
      return { count: ++answers, other: picked ?? kept.get(seats[0] as Role)?.other ?? null }
    }))) as Kept
    answers = Math.max(answers, entry.count)
    for (const seat of seats) if (entry.count > (kept.get(seat)?.count ?? 0)) kept.set(seat, entry)
  }

  const allowed = (last: Kept | null, authors: readonly string[]) => (last?.other && !authors.includes(last.other.vendor) ? last.other : null)

  function* trouble(base: string, seat: Role, role: Role, authors: readonly string[], reason: string, threadId: string | null, seen: number): Generator<unknown, Role, any> {
    const error: string = threadId && cutShort(reason) ? yield* io(`error-${base}`, text, () => threadError(threadId)) : reason
    const chosen: { other: Role | null } | { stopped: string } = yield* within(
      `outerkit-limit-${work}-${role.instance}`,
      { limit: 1 },
      Effect.gen(function* () {
        const last: Kept | null = yield* keptFor(`kept-limit-${base}`, seat)
        const moves = last?.other && !sameModel(last.other, role)
        if (moves ? allowed(last, authors) : last && last.count > seen) return { other: allowed(last, authors) }
        const offered = offers(seat, role, authors)
        if (cutShort(reason)) limits.push(`${role.instance} (${role.model}): ${error}`)
        const holder = Object.entries(roles.roles).find(([, each]) => each === seat)?.[0]
        let reply: { choice: string }
        try {
          reply = yield* put(`limit-${role.instance}-${base}`, offered.into({
            title: `${work}, step ${base}: the ${holder} on ${role.model} (${role.instance}) ${failureOf(reason)}. ${error}`,
            body: 'T3 Code does not tell a workflow whether this is a usage limit, an outage or another error.',
            choices: [{ value: 'Wait, then try again', description: 'Answer when the provider works again' }, stopChoice],
          }))
        } catch (error) {
          if (!(error instanceof Stopped)) throw error
          return { stopped: error.message }
        }
        const other = offered.picked(reply.choice)
        yield* remember(base, [seat], other)
        return { other }
      }),
    )
    if ('stopped' in chosen) throw new Stopped(chosen.stopped)
    return chosen.other ?? role
  }

  function* open(base: string, kind: string, seat: Role, from: string, branch = from, again?: (reason: string, role: Role) => Generator<unknown, boolean, any>, authors: readonly string[] = [], chosen?: Role): Generator<unknown, Ref | null, any> {
    const last: Kept | null = yield* keptFor(`kept-open-${base}`, seat)
    const seen = last?.count ?? 0
    const role = chosen ?? allowed(last, authors) ?? seat
    const opened = yield* agent.try(name(`open-${base}`), {
      project: root,
      model: { instanceId: role.instance, model: role.model },
      workspace: { type: 'worktree', baseRef: `origin/${from}`, startFromOrigin: true },
      title: `${work}: ${base}`,
      brief: OPEN_BRIEF,
      returns: READY,
      timeout: OPEN_TIMEOUT,
    })
    if (opened.outcome !== 'done') {
      if (again) return (yield* again(opened.reason, role)) ? yield* open(base, kind, seat, from, branch, again) : null
      const next = yield* trouble(base, seat, role, authors, opened.reason, opened.thread?.threadId ?? null, seen)
      return yield* open(base, kind, seat, from, branch, undefined, authors, next)
    }
    const worktree: string = yield* io(`worktree-${base}`, text, () => threadWorktree(opened.thread.threadId))
    yield* io(`marker-${base}`, Schema.Void, () => writeMarker(worktree, { planFolder: folder, role: kind, checkout: root }))
    return { base, kind, seat, role, thread: opened.thread, worktree, branch, authors }
  }

  function* openSure(base: string, kind: string, role: Role, from: string, branch = from, authors: readonly string[] = [], chosen?: Role): Generator<unknown, Ref, any> {
    return (yield* open(base, kind, role, from, branch, undefined, authors, chosen)) as Ref
  }

  function* moved(ref: Ref, role: Role): Generator<unknown, Ref, any> {
    let from = ref.branch
    if (!keep || (yield* keep(ref))) {
      from = handoverBranch(`${ref.branch}--${ref.base}`, Number(name(`handed-${ref.base}`).split('-').at(-1)))
      const left: string[] = yield* io(`hand-${ref.base}`, list(text), () => handOver(ref.worktree, from, folder))
      untracked.push(...left.map((path) => `${ref.worktree}/${path}`))
    }
    return yield* openSure(ref.base, ref.kind, ref.seat, from, ref.branch, ref.authors, role)
  }

  function* stuck(base: string, ref: Ref, title: string): Generator<unknown, Ref | null, any> {
    const offered = offers(ref.seat, ref.role, ref.authors)
    const reply = yield* put(base, offered.into({ title, choices: [{ value: AGAIN }, stopChoice] }))
    const other = offered.picked(reply.choice)
    if (!other) return null
    yield* remember(base, [ref.seat], other)
    return yield* moved(ref, other)
  }

  function* turn(ref: Ref, brief: string, returns: unknown, timeout: string, options: { counted?: boolean; pooled?: boolean } = {}): Generator<unknown, { ref: Ref; value: any }, any> {
    const { thread } = ref
    function* send(prompt: string) {
      const sent = agent.try(name(ref.base), { thread, brief: prompt, returns, timeout })
      const started = Effect.gen(function* () {
        seen = (yield* keptFor(`kept-turn-${ref.base}`, ref.seat))?.count ?? 0
        return yield* sent
      })
      return yield* options.pooled ? within(POOL, { limit: roles.agentsAtOnce }, started) : started
    }
    let seen = 0
    const result = yield* send(brief)
    if (result.outcome === 'done') {
      if (!result.value.questions?.some(incomplete)) return { ref, value: result.value }
      const again = yield* send(COMPLETE_BRIEF)
      const whole = again.outcome === 'done' && result.value.questions.every(({ question }: Question) => again.value.questions.some((q: Question) => q.question === question))
      return { ref, value: whole ? again.value : result.value }
    }
    if (options.counted && !providerFailed(result.reason)) return { ref, value: null }
    const next = yield* trouble(ref.base, ref.seat, ref.role, ref.authors, result.reason, ref.thread.threadId, seen)
    return yield* turn(sameModel(next, ref.role) ? ref : yield* moved(ref, next), brief, returns, timeout, options)
  }

  function* reviewed(base: string, role: Role, from: string, authors: string[], brief: (answers: Answer[]) => string, returns: unknown = REVIEW_RETURNS.review) {
    const answers: Answer[] = []
    let ref: Ref | null = null
    for (;;) {
      ref ??= yield* openSure(base, 'codeReviewer', role, from, from, authors)
      const result: { ref: Ref; value: any } = yield* turn(ref as Ref, brief(answers), returns, REVIEW_TIMEOUT)
      ref = result.ref
      const value = result.value as ReviewResult
      if (value.questions.length === 0) return { ...value, crossReviewed: !authors.includes(result.ref.role.vendor), by: `${result.ref.role.model} from ${result.ref.role.vendor}` }
      answers.push(...(yield* settle(base, value.questions)))
    }
  }

  return { open, openSure, turn, review: reviewed, offers, remember, stuck, limits, untracked }
}

export function lineKeeper() {
  let given: { commit: string; line: ReviewLine } | null = null
  let unfollowed = false
  const state = {
    note: '',
    written: '',
    take(code: { resultLine?: string | null; followed: readonly string[]; by: string }, commit: string) {
      const asked = code.resultLine?.trim()
      unfollowed = Boolean(asked) && code.followed.length === 0
      given = asked && !unfollowed ? { commit, line: { text: code.resultLine as string, by: code.by, followed: code.followed } } : null
    },
    *current(head: () => Generator<unknown, string, any>): Generator<unknown, ReviewLine | null, any> {
      state.note = unfollowed ? 'the review line is not written: the reviewer followed no instructions of the repository' : ''
      if (!given) return null
      if ((yield* head()) !== given.commit) {
        state.note = 'the review line is not written: the code changed after the review'
        return null
      }
      state.written = given.line.text
      return given.line
    },
  }
  return state
}
