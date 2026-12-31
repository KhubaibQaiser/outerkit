import type { Answer, Question, ReviewLine, ReviewResult } from './briefs.ts'
import { checksNow, checksState, consentQuestion, cutShort, failureOf, otherVendors, providerChoices, providerFailed, receiverKey, withoutConsent } from './decide.ts'
import type { Checks } from './decide.ts'
import { handOver, pullRequestSeen, removeMarkers, threadError, threadWorktree, writeMarker } from './machine.ts'
import type { Seen } from './machine.ts'
import { handoverBranch, planFolder } from './names.ts'
import { MARK, STOP, askOf, incomplete, retryAsk, stopChoice } from './questions.ts'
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
type Used = { role: Role; by: string | null }
export type Sent = { to: Role } | { to: null; by: string | null; result: any }
const ROLE = record({ instance: text, model: text, vendor: text, level: text })
const USED = record({ role: ROLE, by: Schema.NullOr(text) })
const INSTEAD = record({ to: Schema.NullOr(ROLE), by: text })
const choicesOf = (run: string) => `outerkit-flow/instead/${run}/`
const modelKey = (role: Role) => `${role.instance}/${role.model}`
const insteadOf = (run: string, failed: Role) => T3.store.entry(`${choicesOf(run)}${modelKey(failed)}`, INSTEAD)
export const APP = 'T3 Code Desktop'
export const HERE = 'A provider you continue on is used for this pull request only.'
export const forTheRun = (failed: Role) =>
  `A provider you continue on takes the place of ${failed.model} (${failed.instance}) in every later step of this run, reviews included, and a review by the author's own company is marked "not cross-reviewed".`

export const forget = (_payload: unknown, { id }: { id: string }) =>
  T3.store.transaction(Effect.gen(function* () {
    for (const { key } of yield* T3.store.entries(choicesOf(id), INSTEAD)) yield* T3.store.entry(key, INSTEAD).delete
  }))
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
    return answer.value as { choice: string; reason?: string; answeredBy?: string; answeredAt?: string }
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
  run: string
  root: string
  work: string
  roles: Roles
  consented: boolean
  keep?: (ref: Ref) => Generator<unknown, boolean, any>
}

export function seats({ name, run, root, work, roles, consented, keep }: Seating) {
  const { step, agent, within } = T3
  const { io, put, settle } = basics(name)
  const folder = planFolder(work)
  const limits: string[] = []
  const untracked: string[] = []
  const switches: string[] = []
  const marked = new Map<string, string>()
  const unremoved: string[] = []

  function* unmark(label: string, which: (base: string, worktree: string) => boolean) {
    const gone = [...marked].filter(([worktree, base]) => which(base, worktree)).map(([worktree]) => worktree)
    if (gone.length === 0) return
    unremoved.push(...((yield* io(`unmark-${label}`, list(Schema.String), () => removeMarkers(gone, folder))) as string[]))
    for (const worktree of gone) marked.delete(worktree)
  }

  const markerNote = () => (unremoved.length > 0 ? `The marker file could not be removed: ${unremoved.join('; ')}` : '')

  const used = (label: string, wanted: Role) =>
    step(name(label), { returns: USED }, Effect.gen(function* () {
      let role = wanted
      for (;;) {
        const found = yield* insteadOf(run, role).get
        if (Option.isNone(found)) return { role, by: null }
        if (!found.value.to) return { role, by: found.value.by }
        role = found.value.to
      }
    })) as Generator<unknown, Used, any>

  const on = (instance: string | undefined, seat: Role) =>
    (instance && instance !== seat.instance && providerChoices(roles, seat, consented).find((role) => role.instance === instance)) || seat

  type Offering = { authors?: readonly string[]; reviewer?: Role; here?: boolean }

  function* offers(label: string, seat: Role, role: Role, { authors = [], reviewer, here = false }: Offering = {}) {
    const replaced: string[] = yield* step(name(`replaced-${label}`), { returns: list(text) }, Effect.gen(function* () {
      const entries = yield* T3.store.entries(choicesOf(run), INSTEAD)
      return entries.filter(({ value }) => value.to).map(({ key }) => key.slice(choicesOf(run).length))
    }))
    const avoid: readonly string[] = reviewer ? [((yield* used(`reviewer-${label}`, reviewer)) as Used).role.vendor] : authors
    const providers = providerChoices(roles, { ...role, level: seat.level }, consented, avoid)
      .map((other) => (other.instance === seat.instance ? seat : other))
      .filter((other) => !here || !replaced.includes(modelKey(other)))
    const labels = providers.map((other, at) => {
      const same = other.level === seat.level
      return `Continue on ${other.model} (${other.instance})${same ? ', same level' : ''}${at === 0 && same && !avoid.includes(other.vendor) ? MARK : ''}`
    })
    const described = (other: Role) => [
      avoid.includes(other.vendor) ? `Same company as the ${reviewer ? 'reviewer' : 'author'}, so the result is not cross-reviewed.` : '',
      replaced.includes(modelKey(other)) ? 'You replaced this model earlier in the run; picking it brings it back.' : '',
      other.instance === 'claudeAgent' ? '' : 'Work there runs without the Claude Code guard hooks, so guardrails may be missing.',
    ].filter(Boolean).join(' ')
    const moves: Choice[] = providers.map((other, at) => ({ value: labels[at] as string, ...(described(other) ? { description: described(other) } : {}) }))
    const recommended = labels.some((label) => label.endsWith(MARK))
    return {
      into(ask: Ask, reach: string): Ask {
        if (moves.length === 0) return ask
        const choices = recommended ? [...moves, ...ask.choices] : [...ask.choices.slice(0, -1), ...moves, ...ask.choices.slice(-1)]
        return { ...ask, body: [ask.body, reach].filter(Boolean).join(' '), choices }
      },
      picked: (value: string): Role | null => providers[labels.indexOf(value)] ?? null,
    }
  }

  const listed = (where: string, from: Role, to: Role) => switches.push(`${where}: ${from.model} (${from.instance}) to ${to.model} (${to.instance})`)

  function* stuck(base: string, where: string, ref: Ref, title: string): Generator<unknown, { instance: string; ref: Ref } | null, any> {
    const offered = yield* offers(base, ref.seat, ref.role, { reviewer: roles.roles.codeReviewer as Role, here: true })
    const reply = yield* put(base, offered.into(retryAsk(title), HERE))
    const other = offered.picked(reply.choice)
    if (!other) return null
    listed(where, ref.role, other)
    return { instance: other.instance, ref: yield* moved(ref, other) }
  }

  function* failedOn(base: string, role: Role, seen: string | null, question: () => Generator<unknown, Role | null | false, any>): Generator<unknown, Role | null, any> {
    const chosen: { role: Role | null } | { stopped: string } = yield* within(
      `outerkit-limit-${run}-${role.instance}/${role.model}`,
      { limit: 1 },
      Effect.gen(function* () {
        const now: Used = yield* used(`known-${base}`, role)
        if (!sameModel(now.role, role) || now.by !== seen) return { role: now.role }
        let other: Role | null | false
        try {
          other = yield* question()
        } catch (error) {
          if (!(error instanceof Stopped)) throw error
          return { stopped: error.message }
        }
        if (other === false) return { role: null }
        const answered = name(`answer-${base}`)
        yield* step(answered, { returns: Schema.Void }, T3.store.transaction(Effect.gen(function* () {
          const entry = insteadOf(run, role)
          if ((Option.getOrNull(yield* entry.get)?.by ?? null) !== seen) return
          yield* entry.set({ to: other, by: answered })
          const prior = other ? Option.getOrNull(yield* insteadOf(run, other).get) : null
          if (other && prior) yield* insteadOf(run, other).set({ to: null, by: prior.by })
        })))
        if (other) switches.push(`${role.model} (${role.instance}) to ${other.model} (${other.instance})`)
        return { role: other ?? role }
      }),
    )
    if ('stopped' in chosen) throw new Stopped(chosen.stopped)
    return chosen.role
  }

  function* trouble(base: string, seat: Role, role: Role, authors: readonly string[], reason: string, threadId: string | null, seen: string | null): Generator<unknown, Role, any> {
    const error: string = threadId && cutShort(reason) ? yield* io(`error-${base}`, text, () => threadError(threadId)) : reason
    return (yield* failedOn(base, role, seen, function* () {
      const offered = yield* offers(`limit-${base}`, seat, role, { authors })
      if (cutShort(reason)) limits.push(`${role.instance} (${role.model}): ${error}`)
      const holder = Object.entries(roles.roles).find(([, each]) => each === seat)?.[0]
      const reply: { choice: string } = yield* put(`limit-${role.instance}-${base}`, offered.into({
        title: `${work}, step ${base}: the ${holder} on ${role.model} (${role.instance}) ${failureOf(reason)}. ${error}`,
        body: 'T3 Code does not tell a workflow whether this is a usage limit, an outage or another error.',
        choices: [{ value: 'Wait, then try again', description: 'Answer when the provider works again' }, stopChoice],
      }, forTheRun(role)))
      return offered.picked(reply.choice)
    })) as Role
  }

  function* open(base: string, kind: string, seat: Role, from: string, branch = from, again?: (reason: string, role: Role, seen: string | null, threadId: string | null) => Generator<unknown, boolean, any>, authors: readonly string[] = [], wanted = seat): Generator<unknown, Ref | null, any> {
    const { role, by }: Used = yield* used(`use-${base}`, wanted)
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
      if (again) return (yield* again(opened.reason, role, by, opened.thread?.threadId ?? null)) ? yield* open(base, kind, seat, from, branch, again, authors, wanted) : null
      yield* trouble(base, seat, role, authors, opened.reason, opened.thread?.threadId ?? null, by)
      return yield* open(base, kind, seat, from, branch, undefined, authors, wanted)
    }
    const worktree: string = yield* io(`worktree-${base}`, text, () => threadWorktree(opened.thread.threadId))
    yield* io(`marker-${base}`, Schema.Void, () => writeMarker(worktree, { planFolder: folder, role: kind, checkout: root }))
    marked.set(worktree, base)
    return { base, kind, seat, role, thread: opened.thread, worktree, branch, authors }
  }

  function* openSure(base: string, kind: string, role: Role, from: string, branch = from, authors: readonly string[] = [], wanted = role): Generator<unknown, Ref, any> {
    return (yield* open(base, kind, role, from, branch, undefined, authors, wanted)) as Ref
  }

  function* moved(ref: Ref, role: Role): Generator<unknown, Ref, any> {
    let from = ref.branch
    if (!keep || (yield* keep(ref))) {
      from = handoverBranch(`${ref.branch}--${ref.base}`, Number(name(`handed-${ref.base}`).split('-').at(-1)))
      const left: string[] = yield* io(`hand-${ref.base}`, list(text), () => handOver(ref.worktree, from, folder))
      untracked.push(...left.map((path) => `${ref.worktree}/${path}`))
    }
    const next: Ref = yield* openSure(ref.base, ref.kind, ref.seat, from, ref.branch, ref.authors, role)
    yield* unmark(`moved-${ref.base}`, (_, worktree) => worktree === ref.worktree && worktree !== next.worktree)
    return next
  }

  function* onThread(ref: Ref, send: () => unknown): Generator<unknown, Sent, any> {
    const now: Used = yield* used(`seen-${ref.base}`, ref.role)
    if (!sameModel(now.role, ref.role)) return { to: now.role }
    return { to: null, by: now.by, result: yield* send() }
  }

  function* turn(ref: Ref, brief: string, returns: unknown, timeout: string, options: { counted?: boolean; pooled?: boolean; wrote?: Set<string> } = {}): Generator<unknown, { ref: Ref; value: any }, any> {
    const { thread } = ref
    function* send(prompt: string) {
      const started = Effect.gen(() => onThread(ref, () => agent.try(name(ref.base), { thread, brief: prompt, returns, timeout })))
      const sent: Sent = yield* options.pooled ? within(POOL, { limit: roles.agentsAtOnce }, started) : started
      if (!sent.to) options.wrote?.add(ref.role.vendor)
      return sent
    }
    const sent = yield* send(brief)
    if (sent.to) return yield* turn(yield* moved(ref, sent.to), brief, returns, timeout, options)
    const { result } = sent
    if (result.outcome === 'done') {
      if (!result.value.questions?.some(incomplete)) return { ref, value: result.value }
      const resent = yield* send(COMPLETE_BRIEF)
      if (resent.to) return yield* turn(yield* moved(ref, resent.to), brief, returns, timeout, options)
      const again = resent.result
      const whole = again.outcome === 'done' && result.value.questions.every(({ question }: Question) => again.value.questions.some((q: Question) => q.question === question))
      return { ref, value: whole ? again.value : result.value }
    }
    if (options.counted && !providerFailed(result.reason)) return { ref, value: null }
    yield* trouble(ref.base, ref.seat, ref.role, ref.authors, result.reason, ref.thread.threadId, sent.by)
    return yield* turn(ref, brief, returns, timeout, options)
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

  return { open, openSure, turn, review: reviewed, offers, listed, stuck, on, moved, used, failedOn, onThread, limits, switches, untracked, unmark, markerNote }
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
