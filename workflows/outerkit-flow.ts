import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import {
  alignBrief, builderBrief, codeReviewBrief, designBrief, planBrief, planReviewBrief, prHandlerBrief, prRepairBrief, taskCreatorBrief, trackerBrief, uiReviewBrief,
} from './outerkit-flow/briefs.ts'
import type { Answer, BuilderResult, Decision, PrHandlerResult, PrRepairResult, Question, ReviewLine, ReviewResult, TrackerResult } from './outerkit-flow/briefs.ts'
import {
  CHECKS_APPEAR_MINUTES, CHECKS_RUN_MINUTES, MAX_ROUNDS, afterReview, altered, checksLine, checksState, consentQuestion, cutShort, findingsText, githubBlob, groupingProblem, insideFolder, otherVendors, providerChoices, receiverKey, resultText, section, withoutConsent,
} from './outerkit-flow/decide.ts'
import type { Checks, Grouping } from './outerkit-flow/decide.ts'
import type { Facts, Seen } from './outerkit-flow/machine.ts'
import {
  checkoutLatest, commitFile, createBranch, handOver, changedFiles, headOf, remoteHead, holds, mergeChunks, openPages, planMerged, pullRequestFacts, pullRequestSeen, pullRequestText, pushHead, readDefault, readIn, repository, syncWorktree, takenSlugs, threadError,
  threadWorktree, unsaved, writeMarker,
} from './outerkit-flow/machine.ts'
import { handoverBranch, mockupFolder, namer, planFolder, prBranch, slugOf, today, workBranch, workName } from './outerkit-flow/names.ts'
import { readChunks, trackerDiff, trackerItems } from './outerkit-flow/plan-folder.ts'
import { AGAIN, CHANGE, MERGED, STOP, TAKE_OVER, approval, askOf, handover, incomplete, mockupAsk, planMergeAsk, retryAsk, stopChoice, tooFew } from './outerkit-flow/questions.ts'
import type { Ask } from './outerkit-flow/questions.ts'
import { nextAttempt } from './outerkit-flow/retry.ts'
import type { Attempt } from './outerkit-flow/retry.ts'
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts'
import type { Role } from './outerkit-flow/roles.ts'
import { LINEAR, NONE, TRACKER_FILE, WITHOUT, issuesOf, keysOf, nameAsk, readSetting, settingFile, trackerAsk, trackerFailed } from './outerkit-flow/tracker.ts'
import type { Setting } from './outerkit-flow/tracker.ts'

const { workflow, step, agent, ask, within, title, stop, sleep, store, pullRequests } = T3

const POOL = 'outerkit-builders'
const sameModel = (one: Role, other: Role) => one.instance === other.instance && one.model === other.model
const named = (checks: readonly string[]) => (checks.length > 0 ? ` Failing: ${checks.join(', ')}` : '')
const ASK_TIMEOUT = '7 days'
const TIMEOUT = { open: '10 minutes', plan: '1 hour', design: '2 hours', build: '2 hours', review: '1 hour', handler: '30 minutes', tracker: '20 minutes', checks: '1 hour' }
const COMPLETE_BRIEF =
  'A decision question of your last result lacks two options with pros and cons. Change no file. Return your whole result again, with each decision question completed: at least two choices, each with `pros` and `cons`. Keep every question with its text unchanged; decide none yourself.'
const OPEN_BRIEF = 'This turn only opens the worktree of an outerkit step. Read nothing, change nothing and return `ready` true.'
const PAUSED = 'Paused: there is no answer about the tracker, and nothing goes on without one. Resume the run to be asked again: t3 workflow resume <run>'
const CHECKS_FAIL = (url: string) => `The checks of the pull request fail. Read them with \`gh pr checks ${url}\` and their logs, and fix the cause.`

const text = Schema.String
const flag = Schema.Boolean
const list = (of: unknown) => Schema.Array(of)
const record = (fields: Record<string, unknown>) => Schema.Struct(fields)

const choice = record({ value: text, description: text, pros: Schema.optional(list(text)), cons: Schema.optional(list(text)) })
const questions = list(record({ question: text, why: text, decision: Schema.optional(flag), choices: list(choice), recommended: text }))
const done = { done: flag, summary: text, questions }
const review = { findings: list(record({ where: text, problem: text, example: text, fix: text })), summary: text, questions }
const RETURNS = {
  ready: record({ ready: flag }),
  align: record({ ...done, ui: flag }),
  design: record({
    done: flag,
    questions,
    mockups: list(record({ name: text, idea: text, page: text, screenshots: list(text), pros: list(text), cons: list(text) })),
    recommended: Schema.NullOr(record({ name: text, reason: text })),
  }),
  plan: record(done),
  tasks: record({ ...done, pullRequests: list(record({ slug: text, title: text, steps: list(list(text)) })) }),
  build: record({ ...done, tests: list(text), installs: list(text) }),
  review: record(review),
  codeReview: record({ ...review, resultLine: Schema.NullOr(text), followed: list(text) }),
  handler: record({ ...done, url: text, number: Schema.Number, head: text }),
  repair: record({ ...done, rest: list(text), stuck: list(text) }),
  tracker: record({
    items: list(record({
      id: text,
      title: text,
      parent: Schema.NullOr(text),
      status: Schema.Literals(['todo', 'building', 'in review', 'done', 'stopped']),
      build: Schema.NullOr(text),
      review: Schema.NullOr(text),
      pr: Schema.NullOr(text),
      key: text,
    })),
    cannot: list(text),
    questions,
  }),
}

const FACTS = record({ open: flag, base: text, commit: text, draft: flag, labels: list(text) })
const SEEN = record({ open: flag, number: Schema.Number, conflicting: flag, head: text, base: text, commit: text, pushed: text, checks: Schema.Number, failing: list(text), latest: list(record({ name: text, key: text, run: text, running: flag, failed: flag, skipped: flag })) })

type Level = 'builder' | 'builderUp'
type Chunk = { name: string; title: string; text: string; builder: Level }
type Ref = { base: string; kind: string; seat: Role; role: Role; thread: { threadId: string }; worktree: string; branch: string }
type Built = { name: string; text: string; summary: string; tests: string[] }
type Work = { sha: string; summary: string; tests: string[]; level: Level; vendor: string }
type Status = 'todo' | 'building' | 'in review' | 'stopped'
type Tracking = { off: boolean; note: string | null; ref: Ref | null }
type Heard = { answers: Answer[]; decisions: Decision[] }
type Kept = { count: number; other: Role | null }
const KEPT = record({ count: Schema.Number, other: Schema.NullOr(record({ instance: text, model: text, vendor: text, level: text })) })
type Result = { checks: Checks; failing: string[]; latest?: Seen['latest']; note?: string }
type Mockup = { name: string; idea: string; page: string; screenshots: string[]; pros: string[]; cons: string[] }
type Report = { slug: string; url: string | null; state: string; checks: Checks | null; openFindings: number; crossReviewed: boolean; reviewed: boolean; tracker: string | null }

class Stopped extends Error {}

const oneLine = (value: string) => value.replace(/\s+/gu, ' ').trim()

workflow(
  'outerkit-flow',
  { version: 1, payload: record({ project: text, request: text }) },
  Effect.fn(function* (input: { project: string; request: string }) {
    const name = namer()
    const io = (base: string, returns: unknown, work: () => Promise<unknown>) =>
      step(
        name(base),
        { returns, retry: { times: 2, schedule: Schedule.spaced('10 seconds') } },
        Effect.tryPromise({ try: work, catch: (error: unknown) => (error instanceof Error ? error.message : String(error)) }),
      )

    function* shown(base: string, asked: Ask, links: { label: string; url: string }[] = []) {
      const [title, ...rest] = asked.title.split('\n')
      const body = [...rest, asked.body].filter(Boolean).join('\n\n')
      return yield* ask(name(base), { title, choices: asked.choices, links, data: body ? { body } : undefined, timeout: ASK_TIMEOUT })
    }

    function* put(base: string, asked: Ask, links: { label: string; url: string }[] = []) {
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

    if (!isAbsolute(input.project)) {
      return yield* stop('`project` takes the folder of the repository, as a full path. A T3 Code project id is not accepted.')
    }

    let unapproved = ''
    const request = oneLine(input.request)
    const short = request.length > 60 ? `${request.slice(0, 60)}…` : request

    function* flow() {
      yield* title(`${short}: starting`)
      const repo = yield* io('repository', record({ root: text, remote: text, defaultBranch: text }), () => repository(input.project))
      const rolesText = yield* io('roles', text, async () => readFileSync(new URL('./outerkit-flow/roles.json', import.meta.url), 'utf8'))
      const configured = readRoles(rolesText)
      const work: string = yield* io('work', text, async () => workName(today(), slugOf(input.request), await takenSlugs(repo.root)))
      const folder = planFolder(work)
      const planBranch = workBranch(work)

      const limits: string[] = []
      const untracked: string[] = []
      const kept = new Map<Role, Kept>()
      const keptFor = (label: string, seat: Role) =>
        step(name(label), { returns: Schema.NullOr(KEPT) }, Effect.gen(function* () {
          return kept.get(seat) ?? null
        })) as Generator<unknown, Kept | null, any>

      function* repairedFiles(from: string, to: string): Generator<unknown, string, any> {
        const files: string[] = yield* io('repair-files', list(text), () => changedFiles(repo.root, from, to, folder))
        return files.length > 0 ? `\nA repair you did not approve is still on the plan pull request: ${files.join(', ')}, ${planUrl}` : ''
      }

      function* patient(base: string, asked: Ask): Generator<unknown, { choice: string; reason?: string }, any> {
        for (;;) {
          const answer = yield* shown(base, asked)
          if (!Option.isNone(answer)) {
            if (answer.value.choice === STOP && asked.choices.includes(stopChoice)) throw new Stopped('you chose to stop')
            return answer.value
          }
          const waiting = name(`paused-${base}`)
          const paused = store.entry(`outerkit-flow/paused/${work}/${waiting}`, flag)
          yield* step(
            waiting,
            { returns: Schema.Void },
            Effect.gen(function* () {
              if (!Option.isNone(yield* paused.get)) return
              yield* paused.set(true)
              return yield* Effect.fail(PAUSED)
            }),
          )
        }
      }

      let consented = false
      const others = otherVendors(configured)
      if (others.length > 0) {
        const consent = record({ yes: flag, to: list(text) })
        const entry = store.entry(`outerkit-flow/consent-to/${repo.remote}`, consent)
        const known = yield* step(name('consent-read'), { returns: Schema.NullOr(consent) }, Effect.map(entry.get, Option.getOrNull))
        const to = others.map(receiverKey)
        if (known === null || !to.every((receiver) => known.to.includes(receiver))) {
          const reply = yield* put('consent', { title: consentQuestion(others, repo.remote), choices: [{ value: 'Yes' }, { value: 'No' }] })
          consented = reply.choice === 'Yes'
          yield* step(name('consent-save'), { returns: Schema.Void }, Effect.asVoid(entry.set({ yes: consented, to })))
        } else consented = known.yes
      }
      const allowed = consented ? { file: configured, missing: [] } : withoutConsent(configured)
      if (allowed.missing.length > 0) {
        throw new Stopped(`No consent for the code of ${repo.remote} to go to another company, and roles.json has no role of Claude Code that could do the work of: ${allowed.missing.join(', ')}. Change roles.json.`)
      }
      const roles = allowed.file
      const reviewsFor = (writers: Level[]) => ({ chosen: reviewPlan(roles, consented, writers), inside: reviewPlan(roles, false, writers) })
      const roleOf = (review: { role: keyof typeof roles.roles }) => roles.roles[review.role] as Role

      function* trouble(base: string, seat: Role, role: Role, reason: string, threadId: string | null, seen: number): Generator<unknown, Role, any> {
        if (!cutShort(reason)) {
          yield* put(`failed-${base}`, retryAsk(`${work}, ${base} failed: ${reason}`))
          return role
        }
        const error: string = threadId ? yield* io(`error-${base}`, text, () => threadError(threadId)) : reason
        const chosen: { other: Role | null } | { stopped: string } = yield* within(
          `outerkit-limit-${work}-${role.instance}`,
          { limit: 1 },
          Effect.gen(function* () {
            const last: Kept | null = yield* keptFor(`kept-limit-${base}`, seat)
            if (last && ((last.other && !sameModel(last.other, role)) || last.count > seen)) return { other: last.other }
            const providers = providerChoices(roles, role, consented)
            const labels = providers.map((other) => `Continue on ${other.model} (${other.instance})`)
            const wait = 'Wait, then try again'
            limits.push(`${role.instance} (${role.model}): ${error}`)
            const holder = Object.entries(roles.roles).find(([, each]) => each === seat)?.[0]
            let reply: { choice: string }
            try {
              reply = yield* put(`limit-${role.instance}-${base}`, {
                title: `${work}: the ${holder} on ${role.model} (${role.instance}) was cut short: ${error}`,
                body: 'A provider you continue on keeps this role until the run ends.',
                choices: [
                  { value: wait, description: 'Answer when the provider works again' },
                  ...providers.map((other, at) => ({
                    value: labels[at] as string,
                    ...(other.instance === 'claudeAgent' ? {} : { description: 'Work there runs without the Claude Code guard hooks, so guardrails may be missing' }),
                  })),
                  stopChoice,
                ],
              })
            } catch (error) {
              if (!(error instanceof Stopped)) throw error
              return { stopped: error.message }
            }
            const other = providers[labels.indexOf(reply.choice)] ?? last?.other ?? null
            const count = (last?.count ?? 0) + 1
            if (count > (kept.get(seat)?.count ?? 0)) kept.set(seat, { count, other })
            return { other }
          }),
        )
        if ('stopped' in chosen) throw new Stopped(chosen.stopped)
        return chosen.other ?? role
      }

      function* open(base: string, kind: string, seat: Role, from: string, branch = from, again?: (reason: string) => Generator<unknown, boolean, any>): Generator<unknown, Ref | null, any> {
        const last: Kept | null = yield* keptFor(`kept-open-${base}`, seat)
        const seen = last?.count ?? 0
        const role = last?.other ?? seat
        const opened = yield* agent.try(name(`open-${base}`), {
          project: repo.root,
          model: { instanceId: role.instance, model: role.model },
          workspace: { type: 'worktree', baseRef: `origin/${from}`, startFromOrigin: true },
          title: `${work}: ${base}`,
          brief: OPEN_BRIEF,
          returns: RETURNS.ready,
          timeout: TIMEOUT.open,
        })
        if (opened.outcome !== 'done') {
          if (again) return (yield* again(opened.reason)) ? yield* open(base, kind, seat, from, branch, again) : null
          yield* trouble(base, seat, role, opened.reason, opened.thread?.threadId ?? null, seen)
          return yield* open(base, kind, seat, from, branch)
        }
        const worktree: string = yield* io(`worktree-${base}`, text, () => threadWorktree(opened.thread.threadId))
        yield* io(`marker-${base}`, Schema.Void, () => writeMarker(worktree, { planFolder: folder, role: kind, checkout: repo.root }))
        return { base, kind, seat, role, thread: opened.thread, worktree, branch }
      }

      function* openSure(base: string, kind: string, role: Role, from: string, branch = from): Generator<unknown, Ref, any> {
        return (yield* open(base, kind, role, from, branch)) as Ref
      }

      function* turn(ref: Ref, brief: string, returns: unknown, timeout: string, options: { counted?: boolean; pooled?: boolean } = {}): Generator<unknown, { ref: Ref; value: any }, any> {
        const { thread } = ref
        function* send(prompt: string) {
          const attempt = agent.try(name(ref.base), { thread, brief: prompt, returns, timeout })
          const started = Effect.gen(function* () {
            seen = (yield* keptFor(`kept-turn-${ref.base}`, ref.seat))?.count ?? 0
            return yield* attempt
          })
          return yield* options.pooled ? within(POOL, { limit: roles.agentsAtOnce }, started) : started
        }
        let seen = 0
        const result = yield* send(brief)
        if (result.outcome === 'done') {
          if (!result.value.questions?.some(incomplete)) return { ref, value: result.value }
          const again = yield* send(COMPLETE_BRIEF)
          const kept = again.outcome === 'done' && result.value.questions.every(({ question }: Question) => again.value.questions.some((q: Question) => q.question === question))
          return { ref, value: kept ? again.value : result.value }
        }
        if (options.counted && !cutShort(result.reason)) return { ref, value: null }
        const next = yield* trouble(ref.base, ref.seat, ref.role, result.reason, ref.thread.threadId, seen)
        if (sameModel(next, ref.role)) return yield* turn(ref, brief, returns, timeout, options)
        const handed = handoverBranch(`${ref.branch}--${ref.base}`, Number(name(`handed-${ref.base}`).split('-').at(-1)))
        const left: string[] = yield* io(`hand-${ref.base}`, list(text), () => handOver(ref.worktree, handed, folder))
        untracked.push(...left.map((path) => `${ref.worktree}/${path}`))
        const moved = yield* openSure(ref.base, ref.kind, ref.seat, handed, ref.branch)
        return yield* turn(moved, brief, returns, timeout, options)
      }

      function* review(base: string, role: Role, fallback: Role, from: string, authors: string[], brief: (answers: Answer[]) => string, returns = RETURNS.review) {
        const answers: Answer[] = []
        let reviewer = role
        let ref: Ref | null = null
        for (;;) {
          ref ??= yield* openSure(base, 'codeReviewer', reviewer, from)
          const result: { ref: Ref; value: any } = yield* turn(ref as Ref, brief(answers), returns, TIMEOUT.review, { counted: true })
          ref = result.ref
          const value = result.value as ReviewResult | null
          if (!value) {
            ref = null
            if (!authors.includes(reviewer.vendor) && reviewer !== fallback) reviewer = fallback
            else yield* put(`failed-${base}`, retryAsk(`${work}, ${base}: the reviewer did not finish`))
            continue
          }
          if (value.questions.length === 0) return { ...value, crossReviewed: !authors.includes(result.ref.role.vendor), by: `${result.ref.role.model} from ${result.ref.role.vendor}` }
          answers.push(...(yield* settle(base, value.questions)))
        }
      }

      function* handlerTurn(ref: Ref, brief: (shared: ReturnType<typeof common>, decisions: Decision[]) => string, heard: Heard, branch: string) {
        for (;;) {
          const result: { ref: Ref; value: any } = yield* turn(ref, brief(common([...answers, ...heard.answers]), heard.decisions), RETURNS.handler, TIMEOUT.handler)
          ref = result.ref
          const value = result.value as PrHandlerResult
          if (value.questions.length > 0) {
            heard.answers.push(...(yield* settle(ref.base, value.questions)))
            continue
          }
          let problem = value.summary
          if (value.done && /^https:\/\/\S+$/u.test(value.url)) {
            const seen: Seen = yield* io(`pr-seen-${ref.base}`, SEEN, () => pullRequestSeen(repo.root, value.url, branch))
            problem = wrongWith(value, seen, branch)
            if (!problem) return { ref, url: value.url }
          }
          yield* put(`failed-${ref.base}`, retryAsk(`${work}, ${ref.base}: ${problem}`))
        }
      }

      const wrongWith = (value: PrHandlerResult, seen: Seen, branch: string) =>
        [
          value.number && value.number !== seen.number ? `the pull request is #${seen.number}, not #${value.number}` : '',
          seen.head !== branch || (value.head && value.head !== branch) ? `its branch is ${seen.head} (reported ${value.head}), not ${branch}` : '',
          seen.base !== repo.defaultBranch ? `it goes into ${seen.base}, not ${repo.defaultBranch}` : '',
          seen.open && seen.pushed && seen.commit !== seen.pushed ? `it does not show the last commit of ${branch}` : '',
        ].filter(Boolean).join('; ')

      function* waitChecks(base: string, url: string, branch: string): Generator<unknown, Result, any> {
        const look = () => io(`listed-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))
        for (let minute = 0; ; minute++) {
          const seen: Seen = yield* look()
          if (!seen.open) return { checks: 'closed', failing: [] }
          if (seen.conflicting) return { checks: 'conflicting', failing: [] }
          if (seen.commit === seen.pushed && seen.checks > 0) break
          if (minute === CHECKS_APPEAR_MINUTES) return { checks: 'missing', failing: [] }
          yield* sleep(name(`appear-${base}`), '1 minute')
        }
        const standing = yield* pullRequests.wait(name(`checks-${base}`), { project: repo.root, url }, { until: 'checks', timeout: TIMEOUT.checks })
        const checks = checksState(Option.getOrNull(standing))
        if (checks !== 'failing') return { checks, failing: [] }
        const { failing, latest } = yield* look()
        return { checks, failing, latest }
      }

      function* waitRerun(base: string, url: string, branch: string, keys: string[], before: Seen['latest']): Generator<unknown, Result & { unran: string[] }, any> {
        const old = new Set(before.map((each) => each.run))
        for (let minute = 0; ; minute++) {
          const seen: Seen = yield* io(`rerun-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))
          if (!seen.open) return { checks: 'closed', failing: [], unran: [] }
          if (seen.conflicting) return { checks: 'conflicting', failing: [], unran: [] }
          const stale = seen.latest.filter((each) => keys.includes(each.key) && !each.running && old.has(each.run))
          const running = seen.latest.some((each) => each.running)
          const { failing, latest } = seen
          if (!running && (stale.length === 0 || minute >= CHECKS_APPEAR_MINUTES)) {
            return { checks: failing.length > 0 ? 'failing' : 'passing', failing, latest, unran: [...new Set(stale.map((each) => each.name))] }
          }
          if (minute === CHECKS_RUN_MINUTES) return { checks: 'pending', failing: [], unran: [] }
          yield* sleep(name(`rerun-wait-${base}`), '1 minute')
        }
      }

      const factsOf = (base: string, url: string) => io(`facts-${base}`, FACTS, () => pullRequestFacts(url))

      const redSince = (seen: Seen, judged: Set<string>, known: readonly string[]) =>
        [...new Set(seen.latest.filter((each) => each.failed && (!judged.has(each.run) || known.includes(each.name))).map((each) => each.name))]

      function* waitReady(base: string, url: string, branch: string, before: Seen, drafts: Set<string>, state: Result, expected: boolean): Generator<unknown, Result & { unrun: string[] }, any> {
        const judged = new Set(before.latest.map((each) => each.run))
        for (let minute = 1; ; minute++) {
          yield* sleep(name(`ready-wait-${base}`), '1 minute')
          const seen: Seen = yield* io(`ready-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))
          const unrun = seen.latest.filter((each) => each.skipped && drafts.has(each.run)).map((each) => each.name)
          const rest = { latest: seen.latest, unrun }
          if (!seen.open) return { ...rest, checks: 'closed', failing: [] }
          if (seen.conflicting) return { ...rest, checks: 'conflicting', failing: [] }
          const due = seen.checks === 0 || (expected && unrun.length > 0)
          const running = seen.latest.some((each) => each.running)
          if (!running && (!due || minute >= CHECKS_APPEAR_MINUTES)) {
            const failing = redSince(seen, judged, state.failing)
            if (seen.checks === 0) return { ...rest, checks: 'missing', failing: [] }
            const red = failing.length > 0 || (state.checks === 'failing' && state.failing.length === 0)
            return { ...rest, checks: red ? 'failing' : 'passing', failing }
          }
          if (minute === CHECKS_RUN_MINUTES) return { ...rest, checks: 'pending', failing: [] }
        }
      }

      function* standing(base: string, url: string, branch: string, known: Result): Generator<unknown, Result, any> {
        if (known.checks === 'closed' || known.checks === 'uncounted') return known
        const seen: Seen = yield* io(`standing-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))
        if (!seen.open) return { ...known, checks: 'closed', failing: [] }
        if (seen.conflicting) return { ...known, checks: 'conflicting', failing: [] }
        const failing = redSince(seen, new Set((known.latest ?? seen.latest).map((each) => each.run)), known.failing)
        if (failing.length > 0) return { ...known, checks: 'failing', failing }
        return seen.latest.some((each) => each.running) ? { ...known, checks: 'pending', failing: [] } : known
      }

      type Watch = { left: number; altered: string[] }
      const uncounted = (watch: Watch): Result => ({ checks: 'uncounted', failing: [], note: `changed while the PR handler worked, which it may not change: ${watch.altered.join(', ')}` })
      const failedRuns = (state: Result) => (state.latest ?? []).filter((each) => each.failed).map((each) => each.key)

      function* publish(at: { base: string; url: string; branch: string; watch: Watch; write: (seen: Result) => Generator<unknown, void, any>; repair: (from: Result) => Generator<unknown, Result, any> }, checked: Result): Generator<unknown, Result, any> {
        const { base, url, branch, watch } = at
        const facts: Facts = yield* factsOf(base, url)
        if (!facts.open) return { checks: 'closed', failing: [] }
        const draft: Seen | null = facts.draft ? yield* io(`draft-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch)) : null
        const drafts = new Set(draft?.latest.filter((each) => each.skipped).map((each) => each.run))
        let state = checked
        let before: Seen | null = draft
        for (let writes = 0, restated = false; ; writes++) {
          const held: Facts = yield* factsOf(base, url)
          if (!held.open) return { checks: 'closed', failing: [] }
          before ??= (yield* io(`before-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))) as Seen
          yield* at.write(state)
          watch.altered.push(...altered(held, yield* factsOf(base, url), true).filter((each) => !watch.altered.includes(each)))
          const after: Result & { unrun: string[] } = yield* waitReady(base, url, branch, before as Seen, drafts, state, writes === 0)
          before = null
          if (after.checks === 'closed') return after
          const fresh = after.checks === 'failing' && (state.checks !== 'failing' || failedRuns(after).some((each) => !failedRuns(state).includes(each)))
          if (!watch.altered.length && fresh && watch.left > 0) {
            state = yield* at.repair(after)
            if (state.checks === 'closed') return state
          } else {
            const now = watch.altered.length ? uncounted(watch) : after
            if (!restated && checksLine(now.checks, now.failing) !== checksLine(state.checks, state.failing)) {
              restated = true
              state = now
            } else {
              const unrun = after.unrun.length > 0 ? `skipped on the draft and not run since, after ${CHECKS_APPEAR_MINUTES} minutes: ${after.unrun.join(', ')}` : ''
              return { ...now, note: [...new Set([now.note, after.checks === 'failing' ? state.note : '', unrun])].filter(Boolean).join(', ') || undefined }
            }
          }
        }
      }

      function* repairChecks(at: { base: string; url: string; branch: string; watch: Watch; known: () => Generator<unknown, string, any>; heard: Heard; handler: () => Ref; moved: (ref: Ref) => void; code: (rest: string[]) => Generator<unknown, boolean, any>; line?: () => Generator<unknown, ReviewLine | null, any>; from?: Result }): Generator<unknown, Result, any> {
        const { base, url, branch, watch } = at
        let state = at.from ?? (yield* waitChecks(base, url, branch))
        while (state.checks === 'failing' && watch.left > 0) {
          watch.left--
          const { failing } = state
          if (failing.length === 0) {
            if (!(yield* at.code(failing))) return state
            state = yield* waitChecks(base, url, branch)
            continue
          }
          const before: Facts = yield* factsOf(base, url)
          if (!before.open) return { checks: 'closed', failing: [] }
          const textOf = () => io(`text-${base}`, text, () => pullRequestText(url))
          const written = yield* textOf()
          const line = at.line ? yield* at.line() : null
          const known: string = yield* at.known()
          let reply: PrRepairResult
          for (;;) {
            const result = yield* turn(at.handler(), prRepairBrief({ ...common([...answers, ...at.heard.answers]), branch, pr: url, failing, known, line }), RETURNS.repair, TIMEOUT.handler)
            at.moved(result.ref)
            reply = result.value as PrRepairResult
            if (reply.questions.length === 0) break
            at.heard.answers.push(...(yield* settle(result.ref.base, reply.questions)))
          }
          watch.altered.push(...altered(before, yield* factsOf(base, url), false))
          if (watch.altered.length) return uncounted(watch)
          const rest = failing.filter((each) => reply.rest.includes(each))
          const worded = failing.filter((each) => !rest.includes(each) && !reply.stuck.includes(each))
          const changed = (yield* textOf()) !== written
          let unran: string[] = []
          if (changed) {
            const keys = (state.latest ?? []).filter((each) => each.failed && worded.includes(each.name)).map((each) => each.key)
            const rerun: Result & { unran: string[] } = yield* waitRerun(base, url, branch, keys, state.latest ?? [])
            if (rerun.checks === 'closed') return rerun
            unran = rerun.unran
            state = rerun
          }
          const note = unran.length > 0 ? `the text was changed, but ${unran.join(', ')} did not run again for it` : undefined
          const code = [...new Set([...rest, ...(changed ? unran : worded)])]
          if (code.length > 0) {
            if (!(yield* at.code(code))) return { ...state, note }
            state = yield* waitChecks(base, url, branch)
            if (state.failing.some((each) => unran.includes(each))) state = { ...state, note }
          } else if (!changed) {
            return { ...state, note: `the PR handler left the text as it was: ${reply.summary}` }
          }
        }
        return state
      }

      const filesOf = (found: readonly Chunk[]) => JSON.stringify(found.map(({ name, text }) => [name, text]))

      const answers: Answer[] = []
      const common = (given: readonly Answer[] = answers) => ({ work, statusFile: null, statusBoard: null, answers: [...given] })
      const read = (ref: Ref, path: string) => io(`read-${ref.base}`, text, () => readIn(ref.worktree, path))

      function* planTurn(ref: Ref, brief: (lost: Answer[]) => string, returns: unknown, timeout: string, expected: (value: any, worktree: string) => string[]) {
        const lost: Answer[] = []
        for (;;) {
          yield* io(`sync-${ref.base}`, Schema.Void, () => syncWorktree((ref as Ref).worktree, ref.branch))
          const result = yield* turn(ref, brief(lost), returns, timeout)
          ref = result.ref
          const sha: string = yield* io(`push-${ref.base}`, text, () => pushHead(result.ref.worktree, result.ref.branch))
          const { value } = result
          if (!value.done || value.questions.length > 0) return { ref, value, sha }
          const missing: string[] = yield* io(`unsaved-${ref.base}`, list(text), () => unsaved(result.ref.worktree, folder, expected(value, result.ref.worktree)))
          if (missing.length === 0) return { ref, value, sha }
          lost.push({ question: 'These files of the step are not in your commit. Write them if they are missing and commit them.', answer: missing.join(', ') })
          if (lost.length > MAX_ROUNDS) yield* put(`failed-${ref.base}`, retryAsk(`${work}, ${ref.base}: not committed: ${missing.join(', ')}`))
        }
      }

      function* agreed<V extends { done: boolean; questions: Question[]; summary?: string }>(ref: Ref, brief: (lost: Answer[]) => string, returns: unknown, timeout: string, files: string[]) {
        for (;;) {
          const result = yield* planTurn(ref, brief, returns, timeout, () => files)
          ref = result.ref
          const value = result.value as V
          if (value.questions.length > 0) answers.push(...(yield* settle(ref.base, value.questions)))
          else if (value.done) return { ref, value, sha: result.sha }
          else yield* put(`failed-${ref.base}`, retryAsk(`${work}, ${ref.base} is not done: ${value.summary ?? ''}`))
        }
      }

      const link = (label: string, sha: string, path: string) => {
        const url = githubBlob(repo.remote, sha, path)
        return url ? [{ label, url }] : []
      }

      function* readTasks(worktree: string): Generator<unknown, { chunks: Chunk[]; problem: string | null }, any> {
        const found: { chunks: Chunk[]; problem: string | null } = yield* io(
          'chunks',
          record({ chunks: list(record({ name: text, title: text, text, builder: Schema.Literals(['builder', 'builderUp']) })), problem: Schema.NullOr(text) }),
          async () => {
            try {
              const all = readChunks(join(worktree, folder))
              return {
                chunks: await Promise.all(all.map(async ({ name, title, builder }) => ({ name, title, builder, text: await readIn(worktree, `${folder}/tasks/${name}.md`) }))),
                problem: null,
              }
            } catch (error) {
              return { chunks: [], problem: (error as Error).message }
            }
          },
        )
        return found
      }

      yield* title(`${short}: interview`)
      let planner = yield* openSure('planner', 'planner', roles.roles.planner, repo.defaultBranch, planBranch)
      let setting: Setting | null | undefined
      const saved: string | null = yield* io('tracker-read', Schema.NullOr(text), () => readDefault(repo.root, repo.defaultBranch, TRACKER_FILE))
      if (saved !== null) setting = readSetting(saved)
      else {
        function* typed(base: string, question: string) {
          for (;;) {
            const value = (yield* patient(base, nameAsk(repo.remote, question))).reason?.trim()
            if (value) return value
          }
        }
        const { choice } = yield* patient('tracker-choice', trackerAsk(repo.remote))
        if (choice === NONE) setting = null
        else {
          const linear = choice === LINEAR
          const tracker = linear ? LINEAR : yield* typed('tracker-tool', 'Which tool is it?')
          const space = yield* typed('tracker-space', linear ? 'Which team?' : 'Which space?')
          setting = { tracker, space, container: yield* typed('tracker-container', linear ? 'Which project?' : 'Which project or board?') }
        }
        const content = settingFile(setting)
        const worktree = planner.worktree
        yield* io('tracker-save', Schema.Void, () => commitFile(worktree, TRACKER_FILE, content, 'Record the tracker of this repository'))
      }
      let alignment = ''
      let ui = false
      for (;;) {
        const aligned = yield* agreed<{ done: boolean; ui: boolean; summary: string; questions: Question[] }>(
          planner, (lost) => alignBrief({ ...common([...answers, ...lost]), request: input.request }), RETURNS.align, TIMEOUT.plan, [`${folder}/alignment.md`],
        )
        planner = aligned.ref
        ui = aligned.value.ui
        alignment = yield* read(planner, `${folder}/alignment.md`)
        const reply = yield* put(
          'alignment',
          approval(`${short}: approve what we agreed?\n${aligned.value.summary}`),
          link('alignment.md', aligned.sha, `${folder}/alignment.md`),
        )
        if (reply.choice !== CHANGE) break
        answers.push({ question: 'What is wrong with the alignment note?', answer: reply.reason ?? '' })
      }

      let mockup: string | undefined
      if (ui) {
        yield* title(`${short}: design`)
        let designer = yield* openSure('designer', 'designer', roles.roles.designer, planBranch)
        let remarks: string | undefined
        for (;;) {
          const local = (path: string, worktree: string) => insideFolder(path, mockupFolder(work), worktree)
          const designed = yield* planTurn(
            designer,
            (lost) => designBrief({ ...common([...answers, ...lost]), alignmentText: alignment, mockupFolder: mockupFolder(work), remarks }),
            RETURNS.design,
            TIMEOUT.design,
            (made, worktree) => made.mockups.flatMap((m: Mockup) => [m.page, ...m.screenshots].map((path) => local(path, worktree))).filter(Boolean),
          )
          designer = designed.ref
          const value = designed.value
          if (value.questions.length > 0) {
            answers.push(...(yield* settle('designer', value.questions)))
            continue
          }
          const mockups: Mockup[] = value.mockups.flatMap((m: Mockup) => {
            const page = local(m.page, designer.worktree)
            const screenshots = m.screenshots.flatMap((path) => local(path, designer.worktree) ?? [])
            return page && !/\s/u.test(page) && screenshots.length === m.screenshots.length ? [{ ...m, page, screenshots }] : []
          })
          if (!value.done || mockups.length !== value.mockups.length || tooFew(mockups, remarks === undefined ? 2 : 1)) {
            yield* put('failed-designer', retryAsk(`${work}: the designer made no usable mockup. The first time it makes two, after your remarks one, each with its own name and with pros and cons. Every page and screenshot lies in ${mockupFolder(work)}, and a page path holds no space.`))
            continue
          }
          yield* io('open-pages', Schema.Void, () => openPages(designer.worktree, mockups.map((m) => m.page)))
          const asked = mockupAsk<Mockup>(mockups, value.recommended)
          const links = mockups.flatMap((m) => m.screenshots.flatMap((path) => link(`${m.name}: ${path.split('/').at(-1)}`, designed.sha, path)))
          const reply = yield* put('mockup', { title: `${short}: which design? The pages are open in your browser.`, body: asked.body, choices: asked.choices }, links)
          if (reply.choice === CHANGE) {
            remarks = reply.reason
            continue
          }
          const chosen = asked.pick(reply.choice)
          mockup = chosen.page
          break
        }
      }

      yield* title(`${short}: plan`)
      let taskCreator: Ref | null = null
      let handler: Ref | null = null
      let findings: string | undefined
      const planAuthors = new Set<string>()
      let chunks: Chunk[] = []
      let grouping: Grouping[] = []
      let planUrl = ''
      const planAltered: string[] = []
      for (;;) {
        let planText = ''
        let planOpen: ReviewResult['findings'] = []
        let planCrossReviewed = false
        let planReview = ''
        for (let fixes = 0; ; fixes++) {
          const writer: string = (planner as Ref).role.vendor
          const planned = yield* agreed(
            planner, (lost) => planBrief({ ...common([...answers, ...lost]), alignmentText: alignment, mockup, findings }), RETURNS.plan, TIMEOUT.plan, [`${folder}/plan.md`],
          )
          planner = planned.ref
          planAuthors.add(writer).add(planner.role.vendor)
          planText = yield* read(planner, `${folder}/plan.md`)
          const reviewed = yield* review(
            'plan-reviewer', roleOf(reviewsFor(['builder']).chosen.plan), roleOf(reviewsFor(['builder']).inside.plan), planBranch, [...planAuthors],
            (own) => planReviewBrief({ ...common([...answers, ...own]), alignmentText: alignment, planText, mockup }),
          )
          planOpen = reviewed.findings
          planReview = reviewed.summary
          planCrossReviewed = reviewed.crossReviewed
          if (afterReview(fixes, planOpen.length) !== 'fix') break
          findings = findingsText(planOpen)
        }

        function* cutChunks(refused: Answer[]): Generator<unknown, string, any> {
          for (;;) {
            const tasked = yield* agreed<{ done: boolean; summary: string; questions: Question[]; pullRequests: Grouping[] }>(
              taskCreator as Ref, (lost) => taskCreatorBrief({ ...common([...answers, ...refused, ...lost]), planText, tracker: false }), RETURNS.tasks, TIMEOUT.plan, [],
            )
            taskCreator = tasked.ref
            const found = yield* readTasks(tasked.ref.worktree)
            const problem = found.problem ?? groupingProblem(tasked.value.pullRequests, found.chunks.map((c) => c.name))
            if (!problem) {
              chunks = found.chunks
              grouping = tasked.value.pullRequests
              return tasked.sha
            }
            refused.push({ question: 'The chunk files or the pull requests you returned were refused. Fix them.', answer: problem })
            if (refused.length > MAX_ROUNDS) yield* put('failed-tasks', retryAsk(`${work}: the chunk files are still refused: ${problem}`))
          }
        }

        taskCreator ??= yield* openSure('task-creator', 'taskCreator', roles.roles.taskCreator, planBranch)
        yield* cutChunks([])

        handler ??= yield* openSure('plan-pr', 'prHandler', roles.roles.prHandler, planBranch)
        yield* io('sync-plan-pr', Schema.Void, () => syncWorktree((handler as Ref).worktree, planBranch))
        const heard: Heard = { answers: [], decisions: [] }
        const opened = yield* handlerTurn(handler, (shared) => prHandlerBrief({ ...shared, branch: planBranch, title: `Plan: ${short}` }), heard, planBranch)
        handler = opened.ref
        planUrl = opened.url
        let sha: string = yield* io('plan-head', text, () => headOf((taskCreator as Ref).worktree))
        const before = sha
        const agreedGrouping = grouping
        const stillOpen = () => io('plan-open', flag, async () => (await pullRequestSeen(repo.root, planUrl, planBranch)).open)
        let cut = before

        const cuts = [{ plan: planText, files: filesOf(chunks) }]
        const watch: Watch = { left: MAX_ROUNDS, altered: planAltered }

        function* recutPlan(why: string, take = syncWorktree): Generator<unknown, void, any> {
          sha = yield* cutChunks([{ question: why, answer: 'Yes' }])
          cuts.push({ plan: planText, files: filesOf(chunks) })
          yield* io('sync-recut', Schema.Void, () => take((planner as Ref).worktree, planBranch))
        }

        function* repairPlan(from?: Result): Generator<unknown, Result, any> {
          let state: Result = yield* repairChecks({
            from,
            watch,
            base: 'plan',
            url: planUrl as string,
            branch: planBranch,
            known: function* () {
              return resultText({ summary: planReview, open: planOpen, checks: 'passing', failing: [], crossReviewed: planCrossReviewed })
            },
            heard,
            handler: () => handler as Ref,
            moved: (ref) => (handler = ref),
            code: function* (rest) {
              const wrong = `${CHECKS_FAIL(planUrl as string)}${named(rest)}`
              for (;;) {
                const repaired: { ref: Ref; value: any; sha: string } = yield* planTurn(
                  planner as Ref, (lost) => planBrief({ ...common([...answers, ...lost]), alignmentText: alignment, mockup, findings: wrong, chunkFiles: true }), RETURNS.plan, TIMEOUT.plan, () => [],
                )
                planner = repaired.ref
                sha = repaired.sha
                if (sha !== before) unapproved = yield* repairedFiles(before, sha)
                if (repaired.value.questions.length === 0) return true
                answers.push(...(yield* settle('repair', repaired.value.questions)))
              }
            },
          })
          if (state.checks !== 'closed' && sha !== cut && (yield* stillOpen()) && (yield* io('repair-touched', list(text), () => changedFiles(repo.root, cut, sha, folder))).includes(`${folder}/plan.md`)) {
            planText = yield* read(planner as Ref, `${folder}/plan.md`)
            yield* recutPlan('plan.md changed to repair a check on its pull request. Bring the chunk files and the pull requests in line with it.')
            unapproved = yield* repairedFiles(before, sha)
            state = { ...(yield* waitChecks('plan', planUrl as string, planBranch)), note: state.note }
          }
          cut = sha
          return state
        }

        function* writePlanResult({ checks, failing, note }: Result) {
          const touched: string[] = sha === before ? [] : yield* io('repair-shown', list(text), () => changedFiles(repo.root, before, sha, folder))
          const repairNote = touched.length > 0 ? `After the review, ${touched.join(', ')} changed to repair the checks. No review saw that change.` : ''
          const result = [resultText({ summary: [planReview, repairNote].filter(Boolean).join('\n'), open: planOpen, checks, failing, crossReviewed: planCrossReviewed }), note].filter(Boolean).join('\n\n')
          handler = (
            yield* handlerTurn(handler as Ref, (shared) => prHandlerBrief({ ...shared, branch: planBranch, pr: planUrl as string, review: { result, crossReviewed: planCrossReviewed, line: null, pullRequests: grouping.map((pr) => pr.title) } }), heard, planBranch)
          ).ref
        }

        let state: Result = yield* repairPlan()
        if (state.checks !== 'closed' && (yield* stillOpen())) {
          state = yield* publish({ base: 'plan', url: planUrl, branch: planBranch, watch, write: writePlanResult, repair: repairPlan }, state)
        }
        const open = state.checks !== 'closed' && (yield* stillOpen())
        const changed: string[] = sha === before ? [] : yield* io('repair-changed', list(text), () => changedFiles(repo.root, before, sha, folder))
        const gone = !open && changed.length > 0
        const missing = gone && !(yield* io('repair-merged', flag, () => planMerged(repo.root, repo.defaultBranch, planBranch, sha, folder)))
        if (!open) unapproved = ''
        answers.push(...heard.answers)
        if (gone) {
          yield* io('merged-plan', Schema.Void, () => checkoutLatest((planner as Ref).worktree, repo.defaultBranch))
          const found = yield* readTasks((planner as Ref).worktree)
          planText = yield* read(planner as Ref, `${folder}/plan.md`)
          const files = filesOf(found.chunks)
          const cutFor = cuts.findLast((each) => each.files === files) ?? cuts.at(-1)
          const fits = [agreedGrouping, grouping].find((each) => !groupingProblem(each, found.chunks.map((c) => c.name)))
          if (found.problem) throw new Stopped(`${work}: the plan pull request is closed and ${repo.defaultBranch} does not hold a plan that can be built: ${found.problem}`)
          if (cutFor?.plan !== planText) {
            let why = `The plan was merged as below, and the chunk files were not cut again for it. Cut them again for this plan.md:\n${planText}`
            for (;;) {
              yield* recutPlan(why, checkoutLatest)
              const links = chunks.flatMap((chunk) => link(`${chunk.name}.md`, sha, `${folder}/tasks/${chunk.name}.md`))
              const verdict = yield* put('recut', approval(`${short}: the merged plan changed after its chunk files were cut. Approve the new ones?\n${grouping.length} pull request(s): ${grouping.map((pr) => pr.title).join('; ')}`), links)
              if (verdict.choice !== CHANGE) break
              why = `The person wants this changed: ${verdict.reason ?? ''}`
            }
          } else {
            if (!fits) throw new Stopped(`${work}: the plan pull request is closed and ${repo.defaultBranch} does not hold a plan that can be built: its chunk files do not match the pull requests`)
            chunks = found.chunks
            grouping = fits
          }
        } else if (open && changed.length > 0) {
          const found = yield* readTasks(planner.worktree)
          const problem = found.problem ?? groupingProblem(grouping, found.chunks.map((c) => c.name))
          if (problem) {
            yield* put('failed-repair', retryAsk(`${work}: the repair left the chunk files refused: ${problem}`))
            findings = `The repair of the checks left the chunk files refused: ${problem}`
            continue
          }
          chunks = found.chunks
          planText = yield* read(planner, `${folder}/plan.md`)
          const links = changed.flatMap((path) => link(path, sha, path))
          const verdict = yield* put('repair', approval(`${short}: approve the repair of the plan?\nChanged to repair the checks, and seen by no review: ${changed.join(', ')}`), links)
          if (verdict.choice === CHANGE) {
            findings = `The person wants this changed: ${verdict.reason ?? ''}`
            continue
          }
          unapproved = ''
        }

        const facts = [
          `${short}: the plan is ready. Merge its pull request on GitHub, then answer.`,
          `${grouping.length} pull request(s) will follow: ${grouping.map((pr) => pr.title).join('; ')}`,
          section(planText, 'Pull requests'),
          planOpen.length > 0 ? `${planOpen.length} review finding(s) are still open, see the pull request.` : '',
          planCrossReviewed ? '' : 'The plan was not cross-reviewed.',
          state.note ?? '',
          missing ? `The repair made after that (${changed.join(', ')}) is not in what you merged; building uses what you merged.` : '',
        ].filter(Boolean).join('\n')

        let note = ''
        let reply: { choice: string; reason?: string }
        for (;;) {
          const now: Result = yield* standing('plan', planUrl, planBranch, state)
          const checked = now.checks === 'passing' || now.checks === 'closed' ? '' : `\nOn its pull request, ${checksLine(now.checks, now.failing)}.`
          reply = yield* put('plan', planMergeAsk(`${facts}${checked}${note}`), [{ label: 'Plan pull request', url: planUrl }])
          if (reply.choice !== MERGED) break
          const merged: boolean = gone || (yield* io('plan-merged', flag, () => planMerged(repo.root, repo.defaultBranch, planBranch, sha, folder)))
          if (merged) break
          note = `\n${repo.defaultBranch} does not hold this plan yet: it is not merged.`
        }
        if (reply.choice === MERGED) {
          unapproved = ''
          break
        }
        findings = `The person wants this changed: ${reply.reason ?? ''}`
      }

      const chunkOf = (chunk: string) => chunks.find((c) => c.name === chunk) as Chunk
      const trackedBy = setting as Setting | null

      function* goOn(tracked: Tracking, label: string, problem: string) {
        const asked = trackerFailed(`${work}: the tracker step ${label} failed: ${problem}`)
        const answer = yield* patient(`tracker-failed-${label}`, asked)
        if (answer.choice !== WITHOUT) return true
        tracked.off = true
        tracked.note = `tracker not updated from ${label} on: you chose to go on without it`
        return false
      }

      function* track(tracked: Tracking, slug: string, stage: string, names: string[], status: Status, url: string | null): Generator<unknown, Record<string, string>, any> {
        if (!trackedBy || tracked.off) return {}
        tracked.ref ??= yield* open(`tracker-${slug}`, 'tracker', roles.roles.tracker, repo.defaultBranch, repo.defaultBranch, (reason) => goOn(tracked, `${slug}-open`, reason))
        if (!tracked.ref) return {}
        const label = `${slug}-${stage}`
        const states = Object.fromEntries(
          names.map((chunk) => {
            const level: Level = roles.roles.builderUp ? chunkOf(chunk).builder : 'builder'
            return [chunk, { status, pr: url, reviewer: reviewsFor([level]).chosen.code.role }]
          }),
        )
        const items = trackerItems(names.map(chunkOf), { work, title: short, status: 'building', chunks: states }, roles)
        const thread = tracked.ref.thread
        for (;;) {
          const result = yield* within(
            `outerkit-tracker-${work}`,
            { limit: 1 },
            agent.try(name(`track-${label}`), { thread, brief: trackerBrief({ ...common(), setting: trackedBy, items }), returns: RETURNS.tracker, timeout: TIMEOUT.tracker }),
          )
          let problem: string
          if (result.outcome !== 'done') problem = result.reason
          else {
            const value = result.value as TrackerResult
            const read = value.items.filter(({ id }) => items.some((item) => item.id === id))
            const keys = keysOf(work, names, read)
            const wrong = [
              ...value.cannot,
              ...value.questions.map(({ question }) => question),
              ...trackerDiff(items, read).map((difference) => `${difference.id} is ${difference.problem}`),
              ...(issuesOf(keys, names) ? [] : ['a chunk has no usable key']),
            ]
            if (wrong.length === 0) return keys
            problem = wrong.join('; ')
          }
          if (!(yield* goOn(tracked, label, problem))) return {}
        }
      }

      function* beside<U, T>(update: () => Generator<unknown, U, any>, main: () => Generator<unknown, T, any>): Generator<unknown, [U, T], any> {
        const [updated, ended]: [U, { value: T } | { stopped: string }] = yield* Effect.all(
          [
            Effect.gen(update),
            Effect.gen(function* () {
              try {
                return { value: yield* main() }
              } catch (error) {
                if (!(error instanceof Stopped)) throw error
                return { stopped: error.message }
              }
            }),
          ],
          { concurrency: 'unbounded' },
        )
        if ('stopped' in ended) throw new Stopped(ended.stopped)
        return [updated, ended.value]
      }

      yield* title(`${short}: building ${grouping.length} pull request(s)`)

      function* builderWork(job: { base: string; from: string; chunk: Chunk; heard: Heard; findings?: string; target?: string; soft?: boolean }): Generator<unknown, Work | { failed: string }, any> {
        const own: Answer[] = []
        let history: Attempt[] = []
        let ref: Ref | null = null
        let level: Level | null = null
        let start = ''
        let last = 'It gave no summary.'
        for (;;) {
          const next = nextAttempt(history, roles.roles, job.chunk.builder) as Level | 'ask'
          if (next === 'ask') {
            if (job.soft) return { failed: last }
            const reply = yield* put(
              `stuck-${job.base}`,
              retryAsk(`${work}: chunk ${job.chunk.name} "${job.chunk.title}" is not done after ${history.length} tries. The builder last said: ${last} Try again?`),
            )
            if (reply.choice === AGAIN) history = []
            continue
          }
          if (!ref || level !== next) {
            ref = yield* openSure(job.base, 'builder', roles.roles[next] as Role, job.from, job.target ?? job.from)
            level = next
            const worktree: string = ref.worktree
            start = yield* io(`start-${job.base}`, text, () => headOf(worktree))
          }
          const brief = builderBrief({ ...common([...answers, ...own]), defaultBranch: repo.defaultBranch, chunk: job.chunk.name, chunkText: job.chunk.text, mockup, findings: job.findings, branch: job.target })
          const result = yield* turn(ref, brief, RETURNS.build, TIMEOUT.build, { counted: true, pooled: true })
          ref = result.ref
          const value = result.value as BuilderResult | null
          if (value && value.questions.length > 0) {
            const replies = yield* settle(job.base, value.questions)
            own.push(...replies)
            job.heard.answers.push(...replies)
            job.heard.decisions.push(...value.questions.map(({ question, choices }, at) => ({ question, options: choices.map((c) => c.value), chosen: (replies[at] as Answer).answer })))
            continue
          }
          if (value && value.installs.length > 0) {
            const installed = 'Installed'
            yield* put(`install-${job.base}`, {
              title: `${work}: install ${value.installs.join(', ')} in ${ref.worktree}, then answer`,
              choices: [{ value: installed }, stopChoice],
            })
            own.push({ question: `Are ${value.installs.join(', ')} installed?`, answer: 'Yes, in your worktree' })
            continue
          }
          if (value) last = value.summary || last
          if (value?.done) {
            const worktree: string = ref.worktree
            const head: string = yield* io(`head-${job.base}`, text, () => headOf(worktree))
            const target = job.target
            const landed: boolean = head !== start && (!target || (yield* io(`landed-${job.base}`, flag, () => holds(repo.root, target, head))))
            if (landed) return { sha: head, summary: value.summary || 'No summary was given.', tests: value.tests, level: level as Level, vendor: ref.role.vendor }
          }
          history.push({ outcome: 'failed' })
        }
      }

      function* buildPr(pr: Grouping, report: Report, tracked: Tracking) {
        const branch = prBranch(work, pr.slug)
        const heading = oneLine(pr.title)
        const built: Built[] = []
        const levels = new Set<Level>()
        const vendors = new Set<string>()
        const names = pr.steps.flat()
        const heard: Heard = { answers: [], decisions: [] }
        let unfixed = ''
        const together: Chunk = { ...chunkOf(names[0] as string), text: names.map((n) => chunkOf(n).text).join('\n\n') }

        function* fix(label: string, what: string) {
          const fixed = yield* builderWork({ base: `fix-${pr.slug}-${label}`, from: branch, target: branch, chunk: together, findings: what, heard, soft: true })
          if ('failed' in fixed) {
            unfixed = `the builder could not fix it: ${fixed.failed}`
            return false
          }
          unfixed = ''
          levels.add(fixed.level)
          vendors.add(fixed.vendor)
          return true
        }

        function* buildSteps() {
          yield* io(`branch-${pr.slug}`, text, () => createBranch(repo.root, branch, repo.defaultBranch))
          for (const chunksOfStep of pr.steps) {
            const asked: Heard[] = chunksOfStep.map(() => ({ answers: [], decisions: [] }))
            const results: ((Work & { name: string }) | { stopped: string })[] = yield* Effect.all(
              chunksOfStep.map((chunkName, at) =>
                Effect.gen(function* () {
                  try {
                    return { name: chunkName, ...((yield* builderWork({ base: `build-${pr.slug}-${chunkName}`, from: branch, chunk: chunkOf(chunkName), heard: asked[at] as Heard })) as Work) }
                  } catch (error) {
                    if (!(error instanceof Stopped)) throw error
                    return { stopped: `${chunkName}: ${error.message}` }
                  }
                }),
              ),
              { concurrency: 'unbounded' },
            )
            heard.answers.push(...asked.flatMap((each) => each.answers))
            heard.decisions.push(...asked.flatMap((each) => each.decisions))
            const commits: { chunk: string; sha: string }[] = []
            for (const result of results) {
              if ('stopped' in result) throw new Stopped(result.stopped)
              commits.push({ chunk: result.name, sha: result.sha })
              levels.add(result.level)
              vendors.add(result.vendor)
              built.push({ name: result.name, text: chunkOf(result.name).text, summary: result.summary, tests: result.tests })
            }
            const merged: { conflicts: { chunk: string; sha: string }[] } = yield* within(
              `outerkit-merge-${repo.remote}`,
              { limit: 1 },
              io(`merge-${pr.slug}`, record({ conflicts: list(record({ chunk: text, sha: text })) }), () => mergeChunks(repo.root, branch, commits)),
            )
            for (const conflict of merged.conflicts) {
              for (;;) {
                yield* fix('conflict', `Merge commit ${conflict.sha} (the chunk ${conflict.chunk}) into your branch and solve the conflicts, keeping the intent of both sides.`)
                const held: boolean = yield* io(`held-${pr.slug}`, flag, () => holds(repo.root, branch, conflict.sha))
                if (held) break
                yield* put(`failed-conflict-${pr.slug}`, retryAsk(`${work}: ${conflict.chunk} is still not merged into ${branch}`))
              }
            }
          }
        }

        const [keys] = yield* beside(() => track(tracked, pr.slug, 'building', names, 'building', null), buildSteps)

        const chunksForReview = built.map(({ name, text }) => ({ name, text }))
        const issues = tracked.off ? undefined : issuesOf(keys, built.map((chunk) => chunk.name))
        let prRef = yield* openSure(`pr-${pr.slug}`, 'prHandler', roles.roles.prHandler, branch)
        const opened = yield* handlerTurn(
          prRef, (shared, decisions) => prHandlerBrief({ ...shared, decisions, branch, title: heading, chunks: built, ...(issues ? { issues } : {}) }), heard, branch,
        )
        prRef = opened.ref
        const url = opened.url
        report.url = url

        let openFindings: ReviewResult['findings'] = []
        let summary = ''
        let crossReviewed = false
        let given: { commit: string; line: ReviewLine } | null = null
        let unfollowed = false
        let lineNote = ''
        let written = ''
        const head = (label: string) => io(`${label}-${pr.slug}`, text, () => remoteHead(repo.root, branch))
        let reviewed = ''

        function* moved(): Generator<unknown, boolean, any> {
          const now: string = yield* head('moved')
          return now !== '' && now !== reviewed
        }

        function* currentLine(): Generator<unknown, ReviewLine | null, any> {
          lineNote = unfollowed ? 'the review line is not written: the reviewer followed no instructions of the repository' : ''
          if (!given) return null
          if ((yield* head('line-head')) !== given.commit) {
            lineNote = 'the review line is not written: the code changed after the review'
            return null
          }
          written = given.line.text
          return given.line
        }

        function* reviewOnce() {
            const since = reviewed ? { reviewedBefore: reviewed } : {}
            const { chosen, inside } = reviewsFor([...levels])
            const commit: string = yield* head('reviewed')
            const screen = ui
              ? yield* review(
                  `ui-${pr.slug}`, roleOf(chosen.ui), roleOf(inside.ui), branch, [...vendors],
                  (own) => uiReviewBrief({ ...common([...answers, ...heard.answers, ...own]), defaultBranch: repo.defaultBranch, pr: url, chunks: chunksForReview, mockup, ...since }),
                )
              : null
            const code = yield* review(
              `code-${pr.slug}`, roleOf(chosen.code), roleOf(inside.code), branch, [...vendors],
              (own) => codeReviewBrief({ ...common([...answers, ...heard.answers, ...own]), defaultBranch: repo.defaultBranch, pr: url, chunks: chunksForReview, ...(screen?.findings.length ? { screenFindings: findingsText(screen.findings) } : {}), ...since }),
              RETURNS.codeReview,
            )
            const asked = code.resultLine?.trim()
            unfollowed = Boolean(asked) && code.followed.length === 0
            given = asked && !unfollowed ? { commit, line: { text: code.resultLine, by: code.by, followed: code.followed } } : null
            openFindings = [...code.findings, ...(screen?.findings ?? [])]
            summary = [code.summary, screen?.summary].filter(Boolean).join('\n')
            crossReviewed = code.crossReviewed && (screen?.crossReviewed ?? true)
            reviewed = commit
        }

        function* reviewRounds() {
          for (let fixes = 0; ; fixes++) {
            yield* reviewOnce()
            if (afterReview(fixes, openFindings.length) !== 'fix') break
            if (!(yield* fix('review', findingsText(openFindings)))) break
          }
        }

        let watch: Watch = { left: MAX_ROUNDS, altered: [] }

        function* writeResult({ checks, failing, note }: Result) {
          const line = yield* currentLine()
          const earlierLine = !line && written ? written : undefined
          const result = [resultText({ summary, open: openFindings, checks, failing, crossReviewed, commit: reviewed, unreviewed: yield* moved() }), note, unfixed].filter(Boolean).join('\n\n')
          prRef = (
            yield* handlerTurn(prRef, (shared, decisions) => prHandlerBrief({ ...shared, decisions, branch, pr: url, review: { result, crossReviewed, line, earlierLine } }), heard, branch)
          ).ref
        }

        function* greenChecks(from?: Result): Generator<unknown, Result, any> {
          return yield* repairChecks({
            from,
            watch,
            line: currentLine,
            base: pr.slug,
            url,
            branch,
            known: function* () {
              return resultText({ summary, open: openFindings, checks: 'passing', failing: [], crossReviewed, commit: reviewed, unreviewed: yield* moved() })
            },
            heard,
            handler: () => prRef as Ref,
            moved: (ref) => (prRef = ref),
            code: (rest) => fix('checks', `${CHECKS_FAIL(url)}${named(rest)}`),
          })
        }

        function* checked(from?: Result): Generator<unknown, Result, any> {
          let state: Result = yield* greenChecks(from)
          while (state.checks !== 'closed' && (yield* moved())) {
            yield* reviewOnce()
            if (openFindings.length === 0 || watch.left === 0 || !(yield* factsOf(pr.slug, url)).open) break
            watch.left--
            if (yield* fix('review', findingsText(openFindings))) state = yield* greenChecks()
          }
          return state
        }

        function* reviewAndCheck() {
          yield* reviewRounds()
          return yield* published(yield* checked())
        }

        function* published(seen: Result): Generator<unknown, Result, any> {
          if (seen.checks === 'closed') return seen
          return yield* publish({ base: pr.slug, url, branch, watch, write: writeResult, repair: checked }, seen)
        }

        let [, { checks, failing, note }] = yield* beside(() => track(tracked, pr.slug, 'review', names, 'in review', url), reviewAndCheck)
        function* judged() {
          const stale: boolean = yield* moved()
          Object.assign(report, { checks, openFindings: openFindings.length, crossReviewed: crossReviewed && !stale, reviewed: !stale })
        }

        yield* judged()

        while (checks !== 'closed') {
          ;({ checks, failing, note } = yield* standing(pr.slug, url, branch, { checks, failing, note }))
          Object.assign(report, { checks })
          if (checks === 'closed') break
          if (yield* moved()) {
            ;({ checks, failing, note } = yield* published(yield* checked()))
            yield* judged()
            if (checks === 'closed') break
          }
          const stale: boolean = yield* moved()
          const left: string[] = yield* step(name(`untracked-${pr.slug}`), { returns: list(text) }, Effect.gen(function* () {
            return [...untracked].sort()
          }))
          const state = [
            checksLine(checks, failing),
            note,
            unfixed,
            lineNote,
            stale ? 'the last change of the code is not reviewed' : openFindings.length > 0 ? `${openFindings.length} finding(s) open` : 'no open finding',
            left.length > 0 ? `not committed, still in their worktrees: ${left.join(' ')}` : '',
            stale ? '' : crossReviewed ? 'cross-reviewed' : 'not cross-reviewed',
            tracked.note,
          ].filter(Boolean).join(', ')
          const answer = yield* shown(`handover-${pr.slug}`, handover(`"${heading}": ${state}`), [{ label: heading, url }])
          if (Option.isNone(answer) || answer.value.choice === TAKE_OVER) {
            yield* judged()
            break
          }
          const reply = answer.value as { reason?: string }
          yield* fix('change', `The person wants this changed: ${reply.reason ?? ''}`)
          watch = { left: MAX_ROUNDS, altered: watch.altered }
          ;({ checks, failing, note } = yield* published(yield* checked()))
          yield* judged()
        }
        report.state = checks === 'closed' ? 'merged or closed by you' : 'yours to merge'
      }

      const reports: Report[] = yield* Effect.all(
        grouping.map((pr) =>
          Effect.gen(function* () {
            const report: Report = { slug: pr.slug, url: null, state: 'building', checks: null, openFindings: 0, crossReviewed: false, reviewed: false, tracker: null }
            const tracked: Tracking = { off: false, note: null, ref: null }
            try {
              yield* buildPr(pr, report, tracked)
            } catch (error) {
              if (!(error instanceof Stopped)) throw error
              report.state = `stopped: ${error.message}`
              yield* track(tracked, pr.slug, 'stopped', pr.steps.flat(), 'stopped', report.url)
            }
            report.tracker = tracked.note
            return report
          }),
        ),
        { concurrency: 'unbounded' },
      )
      yield* title(`${short}: done`)
      return { work, planPullRequest: planUrl, pullRequests: reports, limits: [...limits].sort(), untracked: [...untracked].sort() }
    }

    try {
      return yield* flow()
    } catch (error) {
      if (!(error instanceof Stopped)) throw error
      return yield* stop(`${error.message}${unapproved}`)
    }
  }),
)
