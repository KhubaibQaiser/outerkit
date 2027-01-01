import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import {
  alignBrief, builderBrief, codeReviewBrief, designBrief, planBrief, planReviewBrief, prHandlerBrief, prRepairBrief, taskCreatorBrief, trackerBrief, uiReviewBrief,
} from './outerkit-flow/briefs.ts'
import type { Answer, BuilderResult, Decision, PrHandlerResult, PrRepairResult, Question, ReviewLine, ReviewResult, TrackerResult } from './outerkit-flow/briefs.ts'
import {
  CHECKS_APPEAR_MINUTES, CHECKS_RUN_MINUTES, MAX_ROUNDS, SKIPPED_RERUN_MINUTES, afterReview, altered, checksLine, checksNow, cutShort, findingsText, githubBlob, groupingProblem, insideFolder, resultText, section,
} from './outerkit-flow/decide.ts'
import type { Checks, Grouping } from './outerkit-flow/decide.ts'
import type { Facts, Seen } from './outerkit-flow/machine.ts'
import {
  checkoutLatest, createBranch, changedFiles, headOf, remoteHead, groupingText, holds, mergeChunks, openPages, planMerged, pullRequestFacts, pullRequestSeen, pullRequestText, pushHead, readDefault, readIn, repository, syncWorktree, takenSlugs,
  threadError, unsaved, leaveRecord, markChunks, markDone, rerunFailedGate, writePlanLists, writePlanRecord, writeSteps,
} from './outerkit-flow/machine.ts'
import { mockupFolder, namer, planFolder, prBranch, slugOf, today, workBranch, workName } from './outerkit-flow/names.ts'
import { readChunks, trackerDiff, trackerItems } from './outerkit-flow/plan-folder.ts'
import { CHANGE, MERGED, STOP, TAKE_OVER, approval, handover, mockupAsk, planMergeAsk, retryAsk, stopChoice, tooFew } from './outerkit-flow/questions.ts'
import type { Ask } from './outerkit-flow/questions.ts'
import { nextAttempt } from './outerkit-flow/retry.ts'
import type { Attempt } from './outerkit-flow/retry.ts'
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts'
import type { Role } from './outerkit-flow/roles.ts'
import { SETUP_COMMAND, isSetUp } from './outerkit-flow/setup-state.ts'
import { APP, HERE, REVIEW_RETURNS, SEEN, Stopped, forTheRun, forget, basics, checksReader, consent, lineKeeper, questions, seats } from './outerkit-flow/shared.ts'
import type { Ref, Sent } from './outerkit-flow/shared.ts'
import { TRACKER_FILE, WITHOUT, issuesOf, keysOf, readSetting, trackerFailed } from './outerkit-flow/tracker.ts'
import type { Setting } from './outerkit-flow/tracker.ts'

const { workflow, step, agent, within, title, stop, sleep, store } = T3

const named = (checks: readonly string[]) => (checks.length > 0 ? ` Failing: ${checks.join(', ')}` : '')
const TIMEOUT = { plan: '1 hour', design: '2 hours', build: '2 hours', handler: '30 minutes', tracker: '20 minutes', checks: '1 hour' }
const PAUSED = 'Paused: there is no answer about the tracker, and nothing goes on without one. Resume the run to be asked again: t3 workflow resume <run>'
const CHECKS_FAIL = (url: string) => `The checks of the pull request fail. Read them with \`gh pr checks ${url}\` and their logs, and fix the cause.`

const text = Schema.String
const flag = Schema.Boolean
const list = (of: unknown) => Schema.Array(of)
const record = (fields: Record<string, unknown>) => Schema.Struct(fields)

const done = { done: flag, summary: text, questions }
const RETURNS = {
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
type Level = 'builder' | 'builderUp'
type Chunk = { name: string; title: string; text: string; builder: Level }
type Built = { name: string; text: string; summary: string; tests: string[] }
type Work = { sha: string; summary: string; tests: string[]; level: Level }
type Status = 'todo' | 'building' | 'in review' | 'stopped'
type Tracking = { pr: string; off: boolean; note: string | null; ref: Ref | null; instance?: string }
type Heard = { answers: Answer[]; decisions: Decision[] }
type Result = { checks: Checks; failing: string[]; skipped?: string[]; latest?: Seen['latest']; note?: string }
type Mockup = { name: string; idea: string; page: string; screenshots: string[]; pros: string[]; cons: string[] }
type Choosing = { pr: string; instance?: string }
type Report = { slug: string; url: string | null; state: string; checks: Checks | null; openFindings: number; crossReviewed: boolean; reviewed: boolean; tracker: string | null }

const oneLine = (value: string) => value.replace(/\s+/gu, ' ').trim()

type Answered = { answeredBy?: string; answeredAt?: string }

const recorded = (what: string, by: Answered) => ({ what, answeredBy: by.answeredBy, at: by.answeredAt })

workflow(
  'outerkit-flow',
  { version: 5, payload: record({ project: text, request: text }), onEnd: forget },
  Effect.fn(function* (input: { project: string; request: string }, run: { id: string }) {
    const name = namer()
    const { io, shown, put, settle } = basics(name)

    if (!isAbsolute(input.project)) {
      return yield* stop('`project` takes the folder of the repository, as a full path. A T3 Code project id is not accepted.')
    }

    let unapproved = ''
    let unmerged: string[] = []
    let tracker = ''
    const request = oneLine(input.request)
    const short = request.length > 60 ? `${request.slice(0, 60)}…` : request

    let unmarkAll: () => Generator<unknown, void, any> = function* () {}
    let markerNote = () => ''

    function* flow() {
      yield* title(`${short}: starting`)
      const repo = yield* io('repository', record({ root: text, remote: text, defaultBranch: text }), () => repository(input.project))
      const rolesText = yield* io('roles', text, async () => readFileSync(new URL('./outerkit-flow/roles.json', import.meta.url), 'utf8'))
      const configured = readRoles(rolesText)
      const work: string = yield* io('work', text, async () => workName(today(), slugOf(input.request), await takenSlugs(repo.root)))
      const folder = planFolder(work)
      const planBranch = workBranch(work)

      if (!(yield* io('set-up', flag, () => isSetUp(repo.root, repo.defaultBranch)))) {
        const payload = JSON.stringify({ project: repo.root }).replaceAll("'", "'\\''")
        throw new Stopped(`This repository is not set up: ${repo.defaultBranch} holds no .outerkit/. Start the setup command, merge its pull request, then start this run again:\nt3 workflow start ${SETUP_COMMAND} --input '${payload}' --key setup-${work}`)
      }
      const saved: string | null = yield* io('tracker-read', Schema.NullOr(text), () => readDefault(repo.root, repo.defaultBranch, TRACKER_FILE))
      if (saved === null) {
        throw new Stopped(`${TRACKER_FILE} is missing on ${repo.defaultBranch}, so this run cannot know whether the repository uses a tracker. Commit that file there: { "tracker": "none" } for no tracker, or { "tracker": "Linear", "space": "<team>", "container": "<project>" } to use one. Then start this run again.`)
      }
      const setting = readSetting(saved)
      tracker = setting?.tracker ?? ''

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

      const { roles, consented } = yield* consent(name, repo.remote, configured)
      const reviewsFor = (writers: Level[]) => reviewPlan(roles, consented, writers)
      const roleOf = (review: { role: keyof typeof roles.roles }) => roles.roles[review.role] as Role

      const { open, openSure, turn, review, offers, listed, stuck, on, used, failedOn, onThread, limits, switches, untracked, unmark, markerNote: noted } = seats({ name, run: run.id, root: repo.root, work, roles, consented })
      unmarkAll = () => unmark('end', () => true)
      markerNote = noted
      const reader = checksReader(name, repo.root, TIMEOUT.checks, CHECKS_APPEAR_MINUTES)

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

      const waitChecks = (base: string, url: string, branch: string): Generator<unknown, Result, any> => reader.wait(base, url, branch, (seen) => seen.checks > 0)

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

      function* waitReady(base: string, url: string, branch: string, drafts: Set<string>, expected: boolean): Generator<unknown, Result, any> {
        for (let minute = 1; ; minute++) {
          yield* sleep(name(`ready-wait-${base}`), '1 minute')
          const seen: Seen = yield* io(`ready-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))
          const now: Result = { ...checksNow(seen), latest: seen.latest }
          if (now.checks === 'closed' || now.checks === 'conflicting' || minute === CHECKS_RUN_MINUTES) return now
          const awaited = expected && seen.latest.some((each) => each.skipped && drafts.has(each.run))
          const patience = now.checks === 'missing' ? CHECKS_APPEAR_MINUTES : awaited ? SKIPPED_RERUN_MINUTES : 0
          if (!seen.latest.some((each) => each.running) && minute >= patience) return now
        }
      }

      type Watch = { left: number; altered: string[] }
      const uncounted = (watch: Watch): Result => ({ checks: 'uncounted', failing: [], note: `changed while the PR handler worked, which it may not change: ${watch.altered.join(', ')}` })
      const failedRuns = (state: Result) => (state.latest ?? []).filter((each) => each.failed).map((each) => each.key)
      const lineOf = (now: Result) => checksLine(now.checks, now.failing, now.skipped)

      function* stated(base: string, url: string, branch: string, watch: Watch, note?: string): Generator<unknown, Result, any> {
        const seen: Seen = yield* io(`state-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch))
        const now = checksNow(seen)
        if (watch.altered.length > 0 && now.checks !== 'closed') return uncounted(watch)
        return { ...now, note: now.checks === 'passing' ? undefined : note }
      }

      function* publish(at: { base: string; url: string; branch: string; watch: Watch; write: (note?: string) => Generator<unknown, Result, any>; repair: (from: Result) => Generator<unknown, Result, any> }, checked: Result): Generator<unknown, Result, any> {
        const { base, url, branch, watch } = at
        const facts: Facts = yield* factsOf(base, url)
        if (!facts.open) return { checks: 'closed', failing: [] }
        const draft: Seen | null = facts.draft ? yield* io(`draft-${base}`, SEEN, () => pullRequestSeen(repo.root, url, branch)) : null
        const drafts = new Set(draft?.latest.filter((each) => each.skipped).map((each) => each.run))
        let state = checked
        for (let writes = 0, restated = false; ; writes++) {
          const held: Facts = yield* factsOf(base, url)
          if (!held.open) return { checks: 'closed', failing: [] }
          const written: Result = yield* at.write(state.note)
          watch.altered.push(...altered(held, yield* factsOf(base, url), true).filter((each) => !watch.altered.includes(each)))
          const after: Result = yield* waitReady(base, url, branch, drafts, writes === 0)
          if (after.checks === 'closed') return after
          const fresh = after.checks === 'failing' && failedRuns(after).some((each) => !failedRuns(state).includes(each))
          if (!watch.altered.length && fresh && watch.left > 0) {
            state = yield* at.repair(after)
            if (state.checks === 'closed') return state
            restated = false
          } else {
            const now = watch.altered.length ? uncounted(watch) : after
            const note = now.note ?? (now.checks === 'passing' ? undefined : state.note)
            if (restated || lineOf(now) === lineOf(written)) return { ...now, note }
            restated = true
            state = { ...now, note }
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
              const all = readChunks(join(worktree, folder), { tracker: keyed() ? 'unkeyed' : false })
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

      function* approved(base: string, asked: Ask, links: { label: string; url: string }[]) {
        let shownTitle = asked.title
        for (;;) {
          const reply = yield* put(base, { ...asked, title: shownTitle }, links)
          if (reply.choice === CHANGE || reply.answeredBy === APP) return reply
          shownTitle = `${asked.title}\nThat answer did not come from the T3 Code desktop app, so it was not taken. Answer in the app.`
        }
      }

      const chunkOf = (chunk: string) => chunks.find((c) => c.name === chunk) as Chunk
      const trackedBy = setting
      const planTracking: Tracking = { pr: 'plan', off: false, note: null, ref: null }
      const keyed = () => setting !== null && !planTracking.off
      const made = new Set<string>()
      let current: string[] = []
      const tasksLeft = () => {
        const left = [...made].filter((key) => !current.includes(key))
        return left.length > 0 ? `The tasks ${left.join(', ')} stay in ${(setting as Setting).tracker}.` : ''
      }

      function* markPlan(): Generator<unknown, string | null, any> {
        if (!keyed()) return null
        const names = chunks.map((chunk) => chunk.name)
        const keys = issuesOf(yield* track(planTracking, 'plan', 'todo', names, 'todo', null), names)
        current = keys ?? []
        for (const key of current) made.add(key)
        const marked: { sha: string; texts: string[] } = yield* io('mark-chunks', record({ sha: text, texts: list(text) }), () => markChunks(repo.root, planBranch, work, names, keys ?? null))
        chunks = chunks.map((chunk, at) => ({ ...chunk, text: marked.texts[at] }))
        yield* io('sync-marked', Schema.Void, () => syncWorktree((taskCreator as Ref).worktree, planBranch))
        unmerged = current
        return marked.sha
      }

      yield* title(`${short}: interview`)
      let planner = yield* openSure('planner', 'planner', roles.roles.planner, repo.defaultBranch, planBranch)
      let alignment = ''
      let alignedBy: Answered = {}
      let approvals: { what: string; answeredBy?: string; at?: string }[] = []
      let ui = false
      for (;;) {
        const aligned = yield* agreed<{ done: boolean; ui: boolean; summary: string; questions: Question[] }>(
          planner, (lost) => alignBrief({ ...common([...answers, ...lost]), request: input.request }), RETURNS.align, TIMEOUT.plan, [`${folder}/alignment.md`],
        )
        planner = aligned.ref
        ui = aligned.value.ui
        alignment = yield* read(planner, `${folder}/alignment.md`)
        const reply = yield* approved(
          'alignment',
          approval(`${short}: approve what we agreed?\n${aligned.value.summary}`),
          link('alignment.md', aligned.sha, `${folder}/alignment.md`),
        )
        alignedBy = reply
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
      let planCrossReviewed = false
      const planAltered: string[] = []
      for (;;) {
        let planText = ''
        let planOpen: ReviewResult['findings'] = []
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
            'plan-reviewer', roleOf(reviewsFor(['builder']).plan), planBranch, [...planAuthors],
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
              taskCreator as Ref, (lost) => taskCreatorBrief({ ...common([...answers, ...refused, ...lost]), planText, tracker: keyed() }), RETURNS.tasks, TIMEOUT.plan, [],
            )
            taskCreator = tasked.ref
            const found = yield* readTasks(tasked.ref.worktree)
            const problem = found.problem ?? groupingProblem(tasked.value.pullRequests, found.chunks.map((c) => c.name))
            if (!problem) {
              chunks = found.chunks
              grouping = tasked.value.pullRequests
              return yield* io('grouping', text, () => writePlanLists(tasked.ref.worktree, planBranch, work, grouping, !keyed()))
            }
            refused.push({ question: 'The chunk files or the pull requests you returned were refused. Fix them.', answer: problem })
            if (refused.length > MAX_ROUNDS) yield* put('failed-tasks', retryAsk(`${work}: the chunk files are still refused: ${problem}`))
          }
        }

        taskCreator ??= yield* openSure('task-creator', 'taskCreator', roles.roles.taskCreator, planBranch)
        const listed = yield* cutChunks([])

        const answer = yield* approved(
          'approve-plan',
          approval(`${short}: approve the plan and its ${chunks.length} step(s)?\nSteps: ${chunks.map((chunk) => chunk.name).join(', ')}\n${grouping.length} pull request(s): ${grouping.map((pr) => pr.title).join('; ')}${planOpen.length > 0 ? `\n${planOpen.length} review finding(s) are still open.` : ''}`),
          [...link('plan.md', listed, `${folder}/plan.md`), ...chunks.flatMap((chunk) => link(`${chunk.name}.md`, listed, `${folder}/tasks/${chunk.name}.md`))],
        )
        if (answer.choice === CHANGE) {
          findings = `The person wants this changed: ${answer.reason ?? ''}`
          continue
        }
        const writeRecord = () => io('plan-record', text, () => writePlanRecord((taskCreator as Ref).worktree, planBranch, work, { v: 1, work, kind: 'plan', stage: 'tasks', approvals, run: run.id }))
        const approve = (by: Answered) => (approvals = [recorded('alignment', alignedBy), recorded('plan', by), recorded('chunks', by)])
        approve(answer)
        yield* writeRecord()
        yield* markPlan()

        handler ??= yield* openSure('plan-pr', 'prHandler', roles.roles.prHandler, planBranch)
        yield* io('sync-plan-pr', Schema.Void, () => syncWorktree((handler as Ref).worktree, planBranch))
        const heard: Heard = { answers: [], decisions: [] }
        const opened = yield* handlerTurn(handler, (shared) => prHandlerBrief({ ...shared, branch: planBranch, title: `Plan: ${short}` }), heard, planBranch)
        handler = opened.ref
        planUrl = opened.url
        let sha: string = yield* io('plan-head', text, () => headOf((taskCreator as Ref).worktree))
        const before = sha
        const stillOpen = () => io('plan-open', flag, async () => (await pullRequestSeen(repo.root, planUrl, planBranch)).open)
        let cut = before

        const cuts = [{ plan: planText, files: filesOf(chunks), grouping }]
        const watch: Watch = { left: MAX_ROUNDS, altered: planAltered }

        function* recutPlan(why: string, take = syncWorktree, approved = true): Generator<unknown, void, any> {
          sha = yield* cutChunks([{ question: why, answer: 'Yes' }])
          if (approved) sha = (yield* markPlan()) ?? sha
          cuts.push({ plan: planText, files: filesOf(chunks), grouping })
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

        function* writePlanResult(note?: string): Generator<unknown, Result, any> {
          const touched: string[] = sha === before ? [] : yield* io('repair-shown', list(text), () => changedFiles(repo.root, before, sha, folder))
          const repairNote = touched.length > 0 ? `After the review, ${touched.join(', ')} changed to repair the checks. No review saw that change.` : ''
          const now: Result = yield* stated('plan', planUrl as string, planBranch, watch, note)
          const result = [resultText({ summary: [planReview, repairNote].filter(Boolean).join('\n'), open: planOpen, checks: now.checks, failing: now.failing, skipped: now.skipped, crossReviewed: planCrossReviewed }), now.note].filter(Boolean).join('\n\n')
          handler = (
            yield* handlerTurn(handler as Ref, (shared) => prHandlerBrief({ ...shared, branch: planBranch, pr: planUrl as string, review: { result, crossReviewed: planCrossReviewed, line: null, pullRequests: grouping.map((pr) => pr.title) } }), heard, planBranch)
          ).ref
          return now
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
          const cutFor = (cuts.findLast((each) => each.files === files && each.plan === planText) ?? cuts.findLast((each) => each.files === files) ?? cuts.at(-1)) as (typeof cuts)[number]
          const merged: string = yield* io('merged-grouping', text, () => readIn((planner as Ref).worktree, `${folder}/pull-requests.json`))
          const fits = cuts.findLast((each) => groupingText(each.grouping) === merged && !groupingProblem(each.grouping, found.chunks.map((c) => c.name)))?.grouping
          if (found.problem) throw new Stopped(`${work}: the plan pull request is closed and ${repo.defaultBranch} does not hold a plan that can be built: ${found.problem}`)
          if (cutFor.plan !== planText) {
            let why = `The plan was merged as below, and the chunk files were not cut again for it. Cut them again for this plan.md:\n${planText}`
            for (;;) {
              yield* recutPlan(why, checkoutLatest, false)
              const links = chunks.flatMap((chunk) => link(`${chunk.name}.md`, sha, `${folder}/tasks/${chunk.name}.md`))
              const verdict = yield* approved('recut', approval(`${short}: the merged plan changed after its chunk files were cut. Approve the new ones?\n${grouping.length} pull request(s): ${grouping.map((pr) => pr.title).join('; ')}`), links)
              if (verdict.choice !== CHANGE) {
                approve(verdict)
                break
              }
              why = `The person wants this changed: ${verdict.reason ?? ''}`
            }
            sha = (yield* markPlan()) ?? sha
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
          const verdict = yield* approved('repair', approval(`${short}: approve the repair of the plan?\nChanged to repair the checks, and seen by no review: ${changed.join(', ')}`), links)
          if (verdict.choice === CHANGE) {
            findings = `The person wants this changed: ${verdict.reason ?? ''}`
            continue
          }
          approve(verdict)
          if (yield* stillOpen()) {
            sha = yield* writeRecord()
            sha = (yield* markPlan()) ?? sha
          }
          unapproved = ''
        }

        const facts = [
          `${grouping.length} pull request(s) will follow: ${grouping.map((pr) => pr.title).join('; ')}`,
          section(planText, 'Pull requests'),
          planOpen.length > 0 ? `${planOpen.length} review finding(s) are still open, see the pull request.` : '',
          planCrossReviewed ? '' : 'The plan was not cross-reviewed.',
          tasksLeft(),
          planTracking.note ?? '',
          missing ? `The repair made after that (${changed.join(', ')}) is not in what you merged; building uses what you merged.` : '',
        ].filter(Boolean).join('\n')

        let note = ''
        let reply: { choice: string; reason?: string }
        for (;;) {
          const now: Result = yield* stated('plan', planUrl, planBranch, watch, state.note)
          const held: boolean = gone || (now.checks === 'closed' && (yield* io('plan-held', flag, () => planMerged(repo.root, repo.defaultBranch, planBranch, sha, folder))))
          const first = `${short}: the plan is ready${held ? ' and its pull request is merged. Answer to start building.' : '. Merge its pull request on GitHub, then answer.'}`
          const noted = now.note ? `\n${now.note}` : ''
          const checked = now.checks === 'passing' || now.checks === 'closed' ? '' : `\nOn its pull request, ${lineOf(now)}.`
          reply = yield* put('plan', planMergeAsk(`${first}\n${facts}${noted}${checked}${note}`), [{ label: 'Plan pull request', url: planUrl }])
          if (reply.choice !== MERGED) break
          const merged: boolean = gone || (yield* io('plan-merged', flag, () => planMerged(repo.root, repo.defaultBranch, planBranch, sha, folder)))
          if (merged) break
          note = `\n${repo.defaultBranch} does not hold this plan yet: it is not merged.`
        }
        if (reply.choice === MERGED) {
          unapproved = ''
          unmerged = []
          break
        }
        findings = `The person wants this changed: ${reply.reason ?? ''}`
      }

      function* goOn(tracked: Tracking, label: string, problem: string, role: Role, reason: string | null, seen: string | null, threadId: string | null): Generator<unknown, boolean, any> {
        const provider = reason !== null
        const cut = provider && cutShort(reason)
        const error: string = cut && threadId ? yield* io(`error-track-${label}`, text, () => threadError(threadId)) : problem
        const asked = trackerFailed(`${work}: the tracker step ${label} failed: ${cut ? `${problem}. ${error}` : problem}`)
        let without = false
        function* question() {
          const offered = yield* offers(label, roles.roles.tracker, role, { here: !provider })
          if (cut) limits.push(`${role.instance} (${role.model}): ${error}`)
          const answer: { choice: string } = yield* patient(`tracker-failed-${label}`, offered.into(asked, provider ? forTheRun(role) : HERE))
          without = answer.choice === WITHOUT
          return without ? false : offered.picked(answer.choice)
        }
        if (provider) {
          yield* failedOn(`tracker-${label}`, role, seen, question)
          tracked.ref = null
        } else {
          const other: Role | null | false = yield* question()
          if (other) {
            listed(tracked.pr, role, other)
            tracked.instance = other.instance
            tracked.ref = null
          }
        }
        if (!without) return true
        tracked.off = true
        tracked.note = `tracker not updated from ${label} on: you chose to go on without it`
        return false
      }

      function* track(tracked: Tracking, slug: string, stage: string, names: string[], status: Status, url: string | null): Generator<unknown, Record<string, string>, any> {
        if (!trackedBy || tracked.off) return {}
        const opened = () => open(`tracker-${slug}`, 'tracker', roles.roles.tracker, repo.defaultBranch, repo.defaultBranch, (reason, role, seen, threadId) => goOn(tracked, `${slug}-open`, reason, role, reason, seen, threadId), [], on(tracked.instance, roles.roles.tracker))
        tracked.ref ??= yield* opened()
        if (!tracked.ref) return {}
        const label = `${slug}-${stage}`
        const states = Object.fromEntries(
          names.map((chunk) => {
            const level: Level = roles.roles.builderUp ? chunkOf(chunk).builder : 'builder'
            return [chunk, { status, pr: url, reviewer: reviewsFor([level]).code.role }]
          }),
        )
        const items = trackerItems(names.map(chunkOf), { work, title: short, status: 'building', chunks: states }, roles)
        for (;;) {
          tracked.ref ??= yield* opened()
          if (!tracked.ref) return {}
          const { thread, role } = tracked.ref
          const current: Ref = tracked.ref
          const sent: Sent = yield* within(
            `outerkit-tracker-${work}`,
            { limit: 1 },
            Effect.gen(() => onThread(current, () => agent.try(name(`track-${label}`), { thread, brief: trackerBrief({ ...common(), setting: trackedBy, items }), returns: RETURNS.tracker, timeout: TIMEOUT.tracker }))),
          )
          if (sent.to) {
            tracked.ref = null
            continue
          }
          const { result, by } = sent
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
          if (!(yield* goOn(tracked, label, problem, role, result.outcome === 'failed' ? result.reason : null, by, thread.threadId))) return {}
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

      function* builderWork(job: { base: string; from: string; chunk: Chunk; heard: Heard; choice: Choosing; wrote: Set<string>; findings?: string; target?: string; soft?: boolean }): Generator<unknown, Work | { failed: string; ref: Ref }, any> {
        const own: Answer[] = []
        let history: Attempt[] = []
        let ref: Ref | null = null
        let level: Level | null = null
        let start = ''
        let line = job.chunk.builder
        let last = 'It gave no summary.'
        for (;;) {
          const next = nextAttempt(history, roles.roles, line) as Level | 'ask'
          if (next === 'ask') {
            if (job.soft) return { failed: last, ref: ref as Ref }
            const switched = yield* stuck(`stuck-${job.base}`, job.choice.pr, ref as Ref, `${work}: chunk ${job.chunk.name} "${job.chunk.title}" is not done after ${history.length} tries. The builder last said: ${last} Try again?`)
            if (switched) {
              job.choice.instance = switched.instance
              ref = switched.ref
              line = level as Level
            }
            history = []
            continue
          }
          if (!ref || level !== next) {
            const seat = roles.roles[next] as Role
            ref = yield* openSure(job.base, 'builder', seat, job.from, job.target ?? job.from, [], on(job.choice.instance, seat))
            level = next
            const worktree: string = ref.worktree
            start = yield* io(`start-${job.base}`, text, () => headOf(worktree))
          }
          const brief = builderBrief({ ...common([...answers, ...own]), defaultBranch: repo.defaultBranch, chunk: job.chunk.name, chunkText: job.chunk.text, mockup, findings: job.findings, branch: job.target })
          const result = yield* turn(ref, brief, RETURNS.build, TIMEOUT.build, { counted: true, pooled: true, wrote: job.wrote })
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
            own.push({ question: `Are ${value.installs.join(', ')} installed?`, answer: `Yes, in ${ref.worktree}` })
            continue
          }
          if (value) last = value.summary || last
          if (value?.done) {
            const worktree: string = ref.worktree
            const head: string = yield* io(`head-${job.base}`, text, () => headOf(worktree))
            const target = job.target
            const landed: boolean = head !== start && (!target || (yield* io(`landed-${job.base}`, flag, () => holds(repo.root, target, head))))
            if (landed) return { sha: head, summary: value.summary || 'No summary was given.', tests: value.tests, level: level as Level }
          }
          history.push({ outcome: 'failed' })
        }
      }

      function* buildPr(pr: Grouping, report: Report, tracked: Tracking, theirs: Set<string>) {
        const branch = prBranch(work, pr.slug)
        const heading = oneLine(pr.title)
        const built: Built[] = []
        const levels = new Set<Level>()
        const vendors = new Set<string>()
        const names = pr.steps.flat()
        const heard: Heard = { answers: [], decisions: [] }
        let unfixed = ''
        const choice: Choosing = { pr: pr.slug }
        const together: Chunk = { ...chunkOf(names[0] as string), text: names.map((n) => chunkOf(n).text).join('\n\n') }

        const seated = (base: string) => (theirs.add(base), base)

        function* fix(label: string, what: string) {
          const fixed = yield* builderWork({ base: seated(`fix-${pr.slug}-${label}`), from: branch, target: branch, chunk: together, findings: what, heard, choice, wrote: vendors, soft: true })
          if ('failed' in fixed) {
            unfixed = `the builder could not fix it: ${fixed.failed}`
            return false
          }
          unfixed = ''
          levels.add(fixed.level)
          return true
        }

        function* buildSteps() {
          yield* io(`branch-${pr.slug}`, text, () => createBranch(repo.root, branch, repo.defaultBranch))
          yield* within(
            `outerkit-merge-${repo.remote}`,
            { limit: 1 },
            io(`steps-${pr.slug}`, Schema.Void, () => writeSteps(repo.root, branch, work, pr.slug, names)),
          )
          for (const chunksOfStep of pr.steps) {
            const asked: Heard[] = chunksOfStep.map(() => ({ answers: [], decisions: [] }))
            const chosen: Choosing[] = chunksOfStep.map(() => ({ ...choice }))
            const results: ((Work & { name: string }) | { stopped: string })[] = yield* Effect.all(
              chunksOfStep.map((chunkName, at) =>
                Effect.gen(function* () {
                  try {
                    return { name: chunkName, ...((yield* builderWork({ base: seated(`build-${pr.slug}-${chunkName}`), from: branch, chunk: chunkOf(chunkName), heard: asked[at] as Heard, choice: chosen[at] as Choosing, wrote: vendors })) as Work) }
                  } catch (error) {
                    if (!(error instanceof Stopped)) throw error
                    return { stopped: `${chunkName}: ${error.message}` }
                  }
                }),
              ),
              { concurrency: 'unbounded' },
            )
            choice.instance = chosen.map((each) => each.instance).findLast((instance) => instance !== choice.instance) ?? choice.instance
            heard.answers.push(...asked.flatMap((each) => each.answers))
            heard.decisions.push(...asked.flatMap((each) => each.decisions))
            const commits: { chunk: string; sha: string }[] = []
            for (const result of results) {
              if ('stopped' in result) throw new Stopped(result.stopped)
              commits.push({ chunk: result.name, sha: result.sha })
              levels.add(result.level)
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
                const seat = roles.roles.builder as Role
                const current: { role: Role } = yield* used(`conflict-${pr.slug}`, on(choice.instance, seat))
                const offered = yield* offers(`conflict-${pr.slug}`, seat, current.role, { reviewer: roles.roles.codeReviewer as Role, here: true })
                const reply = yield* put(`failed-conflict-${pr.slug}`, offered.into(retryAsk(`${work}: ${conflict.chunk} is still not merged into ${branch}`), HERE))
                const other = offered.picked(reply.choice)
                if (other) {
                  listed(pr.slug, current.role, other)
                  choice.instance = other.instance
                }
              }
            }
          }
        }

        const [keys] = yield* beside(() => track(tracked, pr.slug, 'building', names, 'building', null), buildSteps)
        yield* within(
          `outerkit-merge-${repo.remote}`,
          { limit: 1 },
          io(`done-${pr.slug}`, Schema.Void, () => markDone(repo.root, branch, work, names)),
        )

        const chunksForReview = built.map(({ name, text }) => ({ name, text }))
        const issues = tracked.off ? undefined : issuesOf(keys, built.map((chunk) => chunk.name))
        let prRef = yield* openSure(seated(`pr-${pr.slug}`), 'prHandler', roles.roles.prHandler, branch)
        const opened = yield* handlerTurn(
          prRef, (shared, decisions) => prHandlerBrief({ ...shared, decisions, branch, title: heading, chunks: built, ...(issues ? { issues } : {}) }), heard, branch,
        )
        prRef = opened.ref
        const url = opened.url
        report.url = url
        yield* io(`record-${pr.slug}`, Schema.Void, () => leaveRecord(url, { v: 1, work, kind: 'chunk', stage: 'build', chunk: names[0], approvals, run: run.id }))

        let openFindings: ReviewResult['findings'] = []
        let summary = ''
        let crossReviewed = false
        const lines = lineKeeper()
        const head = (label: string) => io(`${label}-${pr.slug}`, text, () => remoteHead(repo.root, branch))
        let reviewed = ''

        function* moved(): Generator<unknown, boolean, any> {
          const now: string = yield* head('moved')
          return now !== '' && now !== reviewed
        }

        const currentLine = () => lines.current(() => head('line-head'))

        function* reviewOnce() {
            const since = reviewed ? { reviewedBefore: reviewed } : {}
            const chosen = reviewsFor([...levels])
            const commit: string = yield* head('reviewed')
            const screen = ui
              ? yield* review(
                  `ui-${pr.slug}`, roleOf(chosen.ui), branch, [...vendors],
                  (own) => uiReviewBrief({ ...common([...answers, ...heard.answers, ...own]), defaultBranch: repo.defaultBranch, pr: url, chunks: chunksForReview, mockup, ...since }),
                )
              : null
            const code = yield* review(
              `code-${pr.slug}`, roleOf(chosen.code), branch, [...vendors],
              (own) => codeReviewBrief({ ...common([...answers, ...heard.answers, ...own]), defaultBranch: repo.defaultBranch, pr: url, chunks: chunksForReview, ...(screen?.findings.length ? { screenFindings: findingsText(screen.findings) } : {}), ...since }),
              REVIEW_RETURNS.codeReview,
            )
            lines.take(code, commit)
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

        function* writeResult(note?: string): Generator<unknown, Result, any> {
          const line = yield* currentLine()
          const earlierLine = !line && lines.written ? lines.written : undefined
          const unreviewed: boolean = yield* moved()
          const now: Result = yield* stated(pr.slug, url, branch, watch, note)
          const result = [resultText({ summary, open: openFindings, checks: now.checks, failing: now.failing, skipped: now.skipped, crossReviewed, commit: reviewed, unreviewed }), now.note, unfixed].filter(Boolean).join('\n\n')
          prRef = (
            yield* handlerTurn(prRef, (shared, decisions) => prHandlerBrief({ ...shared, decisions, branch, pr: url, review: { result, crossReviewed, line, earlierLine } }), heard, branch)
          ).ref
          return now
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
          yield* io(`gate-${pr.slug}`, Schema.Void, () => rerunFailedGate(url))
          return yield* published(yield* checked())
        }

        function* published(seen: Result): Generator<unknown, Result, any> {
          if (seen.checks === 'closed') return seen
          return yield* publish({ base: pr.slug, url, branch, watch, write: writeResult, repair: checked }, seen)
        }

        let [, { checks, note }] = yield* beside(() => track(tracked, pr.slug, 'review', names, 'in review', url), reviewAndCheck)
        function* judged() {
          const stale: boolean = yield* moved()
          ;({ checks, note } = yield* stated(pr.slug, url, branch, watch, note))
          Object.assign(report, { checks, openFindings: openFindings.length, crossReviewed: crossReviewed && !stale, reviewed: !stale })
        }

        yield* judged()

        while (checks !== 'closed') {
          if (yield* moved()) {
            ;({ checks, note } = yield* published(yield* checked()))
            yield* judged()
            if (checks === 'closed') break
          }
          const stale: boolean = yield* moved()
          const left: string[] = yield* step(name(`untracked-${pr.slug}`), { returns: list(text) }, Effect.gen(function* () {
            return [...untracked].sort()
          }))
          const now: Result = yield* stated(pr.slug, url, branch, watch, note)
          checks = now.checks
          report.checks = checks
          if (checks === 'closed') break
          const state = [
            lineOf(now),
            now.note,
            unfixed,
            lines.note,
            stale ? 'the last change of the code is not reviewed' : openFindings.length > 0 ? `${openFindings.length} finding(s) open` : 'no open finding',
            left.length > 0 ? `not committed, still in their worktrees: ${left.join(' ')}` : '',
            stale ? '' : crossReviewed ? 'cross-reviewed' : 'not cross-reviewed',
            tracked.note,
          ].filter(Boolean).join(', ')
          const answer = yield* shown(`handover-${pr.slug}`, handover(`"${heading}": ${state}`), [{ label: heading, url }])
          if (Option.isNone(answer) || answer.value.choice === TAKE_OVER) {
            yield* judged()
            yield* unmark(`taken-${pr.slug}`, (base) => theirs.has(base))
            break
          }
          const reply = answer.value as { reason?: string }
          yield* fix('change', `The person wants this changed: ${reply.reason ?? ''}`)
          watch = { left: MAX_ROUNDS, altered: watch.altered }
          ;({ checks, note } = yield* published(yield* checked()))
          yield* judged()
        }
        report.state = checks === 'closed' ? 'merged or closed by you' : 'yours to merge'
      }

      const reports: Report[] = yield* Effect.all(
        grouping.map((pr) =>
          Effect.gen(function* () {
            const report: Report = { slug: pr.slug, url: null, state: 'building', checks: null, openFindings: 0, crossReviewed: false, reviewed: false, tracker: null }
            const tracked: Tracking = { pr: pr.slug, off: planTracking.off, note: planTracking.note, ref: null }
            const theirs = new Set<string>()
            try {
              yield* buildPr(pr, report, tracked, theirs)
            } catch (error) {
              if (!(error instanceof Stopped)) throw error
              Object.assign(report, { state: `stopped: ${error.message}`, checks: null, reviewed: false, crossReviewed: false })
              yield* track(tracked, pr.slug, 'stopped', pr.steps.flat(), 'stopped', report.url)
              yield* unmark(`stopped-${pr.slug}`, (base) => theirs.has(base))
            }
            report.tracker = tracked.note
            return report
          }),
        ),
        { concurrency: 'unbounded' },
      )
      yield* title(`${short}: done`)
      return { work, ...(tasksLeft() ? { tasks: tasksLeft() } : {}), planPullRequest: planUrl, planCrossReviewed, pullRequests: reports, limits: [...limits].sort(), switches: [...switches].sort(), untracked: [...untracked].sort() }
    }

    let stopping = false
    const beside = (message: string) => [message, markerNote()].filter(Boolean).join('\n')
    return yield* Effect.tapError(
      Effect.gen(function* () {
        try {
          const result = yield* flow()
          yield* unmarkAll()
          return markerNote() ? { ...result, unremoved: markerNote() } : result
        } catch (error) {
          yield* unmarkAll()
          if (error instanceof Stopped) {
            stopping = true
            const left = unmerged.length > 0 ? `\nThe tasks ${unmerged.join(', ')} stay in ${tracker}.` : ''
            return yield* stop(beside(`${error.message}${unapproved}${left}`))
          }
          if (!markerNote()) throw error
          throw new Error(beside(String(error)), { cause: error })
        }
      }),
      (failure) =>
        Effect.gen(function* () {
          yield* unmarkAll()
          if (!stopping && markerNote()) yield* stop(beside(String(failure)))
        }),
    )
  }),
)
