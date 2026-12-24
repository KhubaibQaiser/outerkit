import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  alignBrief, builderBrief, codeReviewBrief, designBrief, planBrief, planReviewBrief, prHandlerBrief, taskCreatorBrief, trackerBrief, uiReviewBrief,
} from './outerkit-flow/briefs.ts'
import type { Answer, BuilderResult, Question, ReviewResult, TrackerResult } from './outerkit-flow/briefs.ts'
import {
  CHECKS_APPEAR_MINUTES, MAX_ROUNDS, afterReview, checksLine, checksState, consentQuestion, cutShort, findingsText, githubBlob, groupingProblem, insideFolder, otherVendors, providerChoices, resultText, section,
} from './outerkit-flow/decide.ts'
import type { Checks, Grouping } from './outerkit-flow/decide.ts'
import {
  checksListed, commitFile, createBranch, handOver, headOf, holds, mergeChunks, openPages, planMerged, pushHead, readDefault, readIn, repository, syncWorktree, takenSlugs, threadError,
  threadWorktree, writeMarker,
} from './outerkit-flow/machine.ts'
import { handoverBranch, mockupFolder, namer, planFolder, prBranch, slugOf, today, workBranch, workName } from './outerkit-flow/names.ts'
import { readChunks, trackerDiff, trackerItems } from './outerkit-flow/plan-folder.ts'
import { AGAIN, CHANGE, MERGED, STOP, TAKE_OVER, approval, askOf, handover, incomplete, mockupAsk, planMergeAsk, retryAsk } from './outerkit-flow/questions.ts'
import type { Ask } from './outerkit-flow/questions.ts'
import { nextAttempt } from './outerkit-flow/retry.ts'
import type { Attempt } from './outerkit-flow/retry.ts'
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts'
import type { Role } from './outerkit-flow/roles.ts'
import { LINEAR, NONE, TRACKER_FILE, WITHOUT, issuesOf, keysOf, nameAsk, readSetting, settingFile, trackerAsk, trackerFailed } from './outerkit-flow/tracker.ts'
import type { Setting } from './outerkit-flow/tracker.ts'

const { workflow, step, agent, ask, within, title, stop, sleep, store, pullRequests } = T3

const POOL = 'outerkit-builders'
const ASK_TIMEOUT = '7 days'
const TIMEOUT = { open: '10 minutes', plan: '1 hour', design: '2 hours', build: '2 hours', review: '1 hour', handler: '30 minutes', tracker: '20 minutes', checks: '1 hour' }
const COMPLETE_BRIEF =
  'A decision question of your last result lacks two options with pros and cons. Change no file. Return your whole result again, with each decision question completed: at least two choices, each with `pros` and `cons`. Keep every question; decide none yourself.'
const OPEN_BRIEF = 'This turn only opens the worktree of an outerkit step. Read nothing, change nothing and return `ready` true.'
const CHECKS_FAIL = (url: string) => `The checks of the pull request fail. Read them with \`gh pr checks ${url}\` and their logs, and fix the cause.`

const text = Schema.String
const flag = Schema.Boolean
const list = (of: unknown) => Schema.Array(of)
const record = (fields: Record<string, unknown>) => Schema.Struct(fields)

const choice = record({ value: text, description: text, pros: Schema.optional(list(text)), cons: Schema.optional(list(text)) })
const questions = list(record({ question: text, why: text, decision: Schema.optional(flag), choices: list(choice), recommended: text }))
const done = { done: flag, summary: text, questions }
const RETURNS = {
  ready: record({ ready: flag }),
  align: record({ ...done, ui: flag }),
  design: record({
    done: flag,
    questions,
    mockups: list(record({ name: text, idea: text, page: text, screenshots: list(text) })),
    recommended: Schema.NullOr(record({ name: text, reason: text })),
  }),
  plan: record(done),
  tasks: record({ ...done, pullRequests: list(record({ slug: text, title: text, steps: list(list(text)) })) }),
  build: record({ ...done, tests: list(text), installs: list(text) }),
  review: record({ findings: list(record({ where: text, problem: text, example: text, fix: text })), summary: text, questions }),
  handler: record({ ...done, url: text }),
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

type Level = 'builder' | 'builderUp'
type Chunk = { name: string; title: string; text: string; builder: Level }
type Ref = { base: string; kind: string; role: Role; thread: { threadId: string }; worktree: string; branch: string }
type Built = { name: string; text: string; summary: string; tests: string[] }
type Work = { sha: string; summary: string; tests: string[]; level: Level; vendor: string }
type Status = 'todo' | 'building' | 'in review' | 'stopped'
type Tracking = { off: boolean; note: string | null; ref: Ref | null }
type Report = { slug: string; url: string | null; state: string; checks: Checks | null; openFindings: number; crossReviewed: boolean; tracker: string | null }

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
      if (answer.value.choice === STOP) throw new Stopped('you chose to stop')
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

    const request = oneLine(input.request)
    const short = request.length > 60 ? `${request.slice(0, 60)}…` : request

    function* flow() {
      yield* title(`${short}: starting`)
      const repo = yield* io('repository', record({ root: text, remote: text, defaultBranch: text }), () => repository(input.project))
      const rolesText = yield* io('roles', text, async () => readFileSync(new URL('./outerkit-flow/roles.json', import.meta.url), 'utf8'))
      const roles = readRoles(rolesText)
      const work: string = yield* io('work', text, async () => workName(today(), slugOf(input.request), await takenSlugs(repo.root)))
      const folder = planFolder(work)
      const planBranch = workBranch(work)

      let consented = false
      const others = otherVendors(roles)
      if (others.length > 0) {
        const entry = store.entry(`outerkit-flow/consent/${repo.remote}`, flag)
        const known = yield* step(name('consent-read'), { returns: Schema.NullOr(flag) }, Effect.map(entry.get, Option.getOrNull))
        if (known === null) {
          const reply = yield* put('consent', { title: consentQuestion(others, repo.remote), choices: [{ value: 'Yes' }, { value: 'No' }] })
          consented = reply.choice === 'Yes'
          yield* step(name('consent-save'), { returns: Schema.Void }, Effect.asVoid(entry.set(consented)))
        } else consented = known
      }
      const reviewsFor = (writers: Level[]) => ({ chosen: reviewPlan(roles, consented, writers), inside: reviewPlan(roles, false, writers) })
      const roleOf = (review: { role: keyof typeof roles.roles }) => roles.roles[review.role] as Role

      function* trouble(base: string, role: Role, reason: string, threadId: string | null) {
        if (!cutShort(reason)) {
          yield* put(`failed-${base}`, retryAsk(`${work}, ${base} failed: ${reason}`))
          return null
        }
        const error: string = threadId ? yield* io(`error-${base}`, text, () => threadError(threadId)) : reason
        const providers = providerChoices(roles, role, roles.roles.builder.vendor, consented)
        const labels = providers.map((other) => `Continue on ${other.model} (${other.instance})`)
        const wait = 'Wait, then try again'
        const reply = yield* put(`limit-${base}`, {
          title: `${work}, ${base}: ${role.model} (${role.instance}) was cut short: ${error}`,
          choices: [{ value: wait, description: 'Answer when the provider works again' }, ...labels.map((value) => ({ value })), { value: STOP }],
        })
        return providers[labels.indexOf(reply.choice)] ?? null
      }

      function* open(base: string, kind: string, role: Role, from: string, branch = from, again?: (reason: string) => Generator<unknown, boolean, any>): Generator<unknown, Ref | null, any> {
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
          if (again) return (yield* again(opened.reason)) ? yield* open(base, kind, role, from, branch, again) : null
          const other = yield* trouble(base, role, opened.reason, opened.thread?.threadId ?? null)
          return yield* open(base, kind, other ?? role, from, branch)
        }
        const worktree: string = yield* io(`worktree-${base}`, text, () => threadWorktree(opened.thread.threadId))
        yield* io(`marker-${base}`, Schema.Void, () => writeMarker(worktree, { planFolder: folder, role: kind, checkout: repo.root }))
        return { base, kind, role, thread: opened.thread, worktree, branch }
      }

      function* openSure(base: string, kind: string, role: Role, from: string, branch = from): Generator<unknown, Ref, any> {
        return (yield* open(base, kind, role, from, branch)) as Ref
      }

      function* turn(ref: Ref, brief: string, returns: unknown, timeout: string, options: { counted?: boolean; pooled?: boolean } = {}): Generator<unknown, { ref: Ref; value: any }, any> {
        const { thread } = ref
        function* send(prompt: string) {
          const attempt = agent.try(name(ref.base), { thread, brief: prompt, returns, timeout })
          return yield* options.pooled ? within(POOL, { limit: roles.agentsAtOnce }, attempt) : attempt
        }
        const result = yield* send(brief)
        if (result.outcome === 'done') {
          if (!result.value.questions?.some(incomplete)) return { ref, value: result.value }
          const again = yield* send(COMPLETE_BRIEF)
          return { ref, value: again.outcome === 'done' && again.value.questions.length > 0 ? again.value : result.value }
        }
        if (options.counted && !cutShort(result.reason)) return { ref, value: null }
        const other = yield* trouble(ref.base, ref.role, result.reason, ref.thread.threadId)
        if (!other) return yield* turn(ref, brief, returns, timeout, options)
        const handed = handoverBranch(ref.branch, Number(name(`handed-${ref.base}`).split('-').at(-1)))
        yield* io(`hand-${ref.base}`, text, async () => (await handOver(ref.worktree, handed), handed))
        const next = yield* openSure(ref.base, ref.kind, other, handed, ref.branch)
        return yield* turn(next, brief, returns, timeout, options)
      }

      function* review(base: string, role: Role, fallback: Role, from: string, authors: string[], brief: (answers: Answer[]) => string) {
        const answers: Answer[] = []
        let reviewer = role
        let ref: Ref | null = null
        for (;;) {
          ref ??= yield* openSure(base, 'codeReviewer', reviewer, from)
          const result: { ref: Ref; value: any } = yield* turn(ref as Ref, brief(answers), RETURNS.review, TIMEOUT.review, { counted: true })
          ref = result.ref
          const value = result.value as ReviewResult | null
          if (!value) {
            ref = null
            if (!authors.includes(reviewer.vendor) && reviewer !== fallback) reviewer = fallback
            else yield* put(`failed-${base}`, retryAsk(`${work}, ${base}: the reviewer did not finish`))
            continue
          }
          if (value.questions.length === 0) return { ...value, crossReviewed: !authors.includes(result.ref.role.vendor) }
          answers.push(...(yield* settle(base, value.questions)))
        }
      }

      function* handlerTurn(ref: Ref, brief: (shared: ReturnType<typeof common>) => string) {
        const own: Answer[] = []
        for (;;) {
          const result: { ref: Ref; value: any } = yield* turn(ref, brief(common([...answers, ...own])), RETURNS.handler, TIMEOUT.handler)
          ref = result.ref
          if (result.value.questions.length > 0) {
            own.push(...(yield* settle(ref.base, result.value.questions)))
            continue
          }
          if (result.value.done && /^https:\/\/\S+$/u.test(result.value.url)) return { ref, url: result.value.url as string }
          yield* put(`failed-${ref.base}`, retryAsk(`${work}, ${ref.base}: ${result.value.summary}`))
        }
      }

      function* waitChecks(base: string, url: string, branch: string): Generator<unknown, Checks, any> {
        for (let minute = 0; ; minute++) {
          const listed: boolean = yield* io(`listed-${base}`, flag, () => checksListed(repo.root, url, branch))
          if (listed) break
          if (minute === CHECKS_APPEAR_MINUTES) return 'missing'
          yield* sleep(name(`appear-${base}`), '1 minute')
        }
        const standing = yield* pullRequests.wait(name(`checks-${base}`), { project: repo.root, url }, { until: 'checks', timeout: TIMEOUT.checks })
        return checksState(Option.getOrNull(standing))
      }

      const answers: Answer[] = []
      const common = (given: readonly Answer[] = answers) => ({ work, statusFile: null, statusBoard: null, answers: [...given] })
      const read = (ref: Ref, path: string) => io(`read-${ref.base}`, text, () => readIn(ref.worktree, path))

      function* planTurn(ref: Ref, brief: () => string, returns: unknown, timeout: string) {
        yield* io(`sync-${ref.base}`, Schema.Void, () => syncWorktree(ref.worktree, ref.branch))
        const result = yield* turn(ref, brief(), returns, timeout)
        const sha: string = yield* io(`push-${ref.base}`, text, () => pushHead(result.ref.worktree, result.ref.branch))
        return { ...result, sha }
      }

      function* agreed<V extends { done: boolean; questions: Question[]; summary?: string }>(ref: Ref, brief: () => string, returns: unknown, timeout: string) {
        for (;;) {
          const result = yield* planTurn(ref, brief, returns, timeout)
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

      yield* title(`${short}: interview`)
      let planner = yield* openSure('planner', 'planner', roles.roles.planner, repo.defaultBranch, planBranch)
      let setting: Setting | null | undefined
      const saved: string | null = yield* io('tracker-read', Schema.NullOr(text), () => readDefault(repo.root, repo.defaultBranch, TRACKER_FILE))
      if (saved !== null) setting = readSetting(saved)
      else {
        function* typed(base: string, question: string) {
          for (;;) {
            const value = (yield* put(base, nameAsk(repo.remote, question))).reason?.trim()
            if (value) return value
          }
        }
        const { choice } = yield* put('tracker-choice', trackerAsk(repo.remote))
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
          planner, () => alignBrief({ ...common(), request: input.request }), RETURNS.align, TIMEOUT.plan,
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
          const designed = yield* planTurn(
            designer, () => designBrief({ ...common(), alignmentText: alignment, mockupFolder: mockupFolder(work), remarks }), RETURNS.design, TIMEOUT.design,
          )
          designer = designed.ref
          const value = designed.value
          if (value.questions.length > 0) {
            answers.push(...(yield* settle('designer', value.questions)))
            continue
          }
          if (!value.done || value.mockups.length === 0 || value.mockups.some((m: { page: string }) => /\s/u.test(m.page))) {
            yield* put('failed-designer', retryAsk(`${work}: the designer made no mockup, or a page path holds a space`))
            continue
          }
          const mockups = value.mockups.map((m: { name: string; idea: string; page: string; screenshots: string[] }) => ({
            ...m,
            page: insideFolder(m.page, mockupFolder(work)),
            screenshots: m.screenshots.map((path) => insideFolder(path, mockupFolder(work))),
          }))
          yield* io('open-pages', Schema.Void, () => openPages(designer.worktree, mockups.map((m: { page: string }) => m.page)))
          const asked = mockupAsk<{ name: string; idea: string; page: string; screenshots: string[] }>(mockups, value.recommended)
          const links = mockups.flatMap((m: { name: string; screenshots: string[] }) =>
            m.screenshots.flatMap((path) => link(`${m.name}: ${path.split('/').at(-1)}`, designed.sha, path)),
          )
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
      let chunks: Chunk[] = []
      let grouping: Grouping[] = []
      let planUrl = ''
      for (;;) {
        let planText = ''
        let planOpen: ReviewResult['findings'] = []
        let planCrossReviewed = false
        let planReview = ''
        for (let fixes = 0; ; fixes++) {
          const planned = yield* agreed(planner, () => planBrief({ ...common(), alignmentText: alignment, mockup, findings }), RETURNS.plan, TIMEOUT.plan)
          planner = planned.ref
          planText = yield* read(planner, `${folder}/plan.md`)
          const reviewed = yield* review(
            'plan-reviewer', roleOf(reviewsFor(['builder']).chosen.plan), roleOf(reviewsFor(['builder']).inside.plan), planBranch, [roles.roles.planner.vendor],
            (own) => planReviewBrief({ ...common([...answers, ...own]), alignmentText: alignment, planText, mockup }),
          )
          planOpen = reviewed.findings
          planReview = reviewed.summary
          planCrossReviewed = reviewed.crossReviewed
          if (afterReview(fixes, planOpen.length) !== 'fix') break
          findings = findingsText(planOpen)
        }

        taskCreator ??= yield* openSure('task-creator', 'taskCreator', roles.roles.taskCreator, planBranch)
        const refused: Answer[] = []
        for (;;) {
          const tasked = yield* agreed<{ done: boolean; summary: string; questions: Question[]; pullRequests: Grouping[] }>(
            taskCreator, () => taskCreatorBrief({ ...common([...answers, ...refused]), planText, tracker: false }), RETURNS.tasks, TIMEOUT.plan,
          )
          taskCreator = tasked.ref
          const worktree = tasked.ref.worktree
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
          const problem = found.problem ?? groupingProblem(tasked.value.pullRequests, found.chunks.map((c) => c.name))
          if (!problem) {
            chunks = found.chunks
            grouping = tasked.value.pullRequests
            break
          }
          refused.push({ question: 'The chunk files or the pull requests you returned were refused. Fix them.', answer: problem })
          if (refused.length > MAX_ROUNDS) yield* put('failed-tasks', retryAsk(`${work}: the chunk files are still refused: ${problem}`))
        }

        handler ??= yield* openSure('plan-pr', 'prHandler', roles.roles.prHandler, planBranch)
        yield* io('sync-plan-pr', Schema.Void, () => syncWorktree((handler as Ref).worktree, planBranch))
        const opened = yield* handlerTurn(handler, (shared) => prHandlerBrief({ ...shared, branch: planBranch, title: `Plan: ${short}` }))
        handler = opened.ref
        planUrl = opened.url
        const result = resultText({ summary: planReview, open: planOpen, checks: 'passing', crossReviewed: planCrossReviewed })
        handler = (yield* handlerTurn(handler, (shared) => prHandlerBrief({ ...shared, branch: planBranch, pr: planUrl, review: { result, crossReviewed: planCrossReviewed } }))).ref
        const checks = yield* waitChecks('plan', planUrl, planBranch)
        const sha: string = yield* io('plan-head', text, () => headOf((taskCreator as Ref).worktree))

        const facts = [
          `${short}: the plan is ready. Merge its pull request on GitHub, then answer.`,
          `${grouping.length} pull request(s) will follow: ${grouping.map((pr) => pr.title).join('; ')}`,
          section(planText, 'Pull requests'),
          planOpen.length > 0 ? `${planOpen.length} review finding(s) are still open, see the pull request.` : '',
          planCrossReviewed ? '' : 'The plan was not cross-reviewed.',
          checks === 'passing' || checks === 'closed' ? '' : `On its pull request, ${checksLine(checks)}.`,
        ].filter(Boolean).join('\n')

        let note = ''
        let reply: { choice: string; reason?: string }
        for (;;) {
          reply = yield* put('plan', planMergeAsk(`${facts}${note}`), [{ label: 'Plan pull request', url: planUrl }])
          if (reply.choice !== MERGED) break
          const merged: boolean = yield* io('plan-merged', flag, () => planMerged(repo.root, repo.defaultBranch, planBranch, sha, folder))
          if (merged) break
          note = `\n${repo.defaultBranch} does not hold this plan yet: it is not merged.`
        }
        if (reply.choice === MERGED) break
        findings = `The person wants this changed: ${reply.reason ?? ''}`
      }

      const chunkOf = (chunk: string) => chunks.find((c) => c.name === chunk) as Chunk
      const trackedBy = setting as Setting | null

      function* goOn(tracked: Tracking, label: string, problem: string) {
        const asked = trackerFailed(`${work}: the tracker step ${label} failed: ${problem}`)
        const answer = yield* shown(`tracker-failed-${label}`, asked)
        if (!Option.isNone(answer) && answer.value.choice !== WITHOUT) return true
        const why = Option.isNone(answer) ? 'no answer to the question about it' : 'you chose to go on without it'
        tracked.off = true
        tracked.note = `tracker not updated from ${label} on: ${why}`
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

      function* builderWork(job: { base: string; from: string; chunk: Chunk; findings?: string; target?: string }): Generator<unknown, Work, any> {
        const own: Answer[] = []
        let history: Attempt[] = []
        let ref: Ref | null = null
        let level: Level | null = null
        let start = ''
        for (;;) {
          const next = nextAttempt(history, roles.roles, job.chunk.builder) as Level | 'ask'
          if (next === 'ask') {
            const reply = yield* put(`stuck-${job.base}`, retryAsk(`${work}, ${job.base}: ${history.length} tries failed. Try again?`))
            if (reply.choice === AGAIN) history = []
            continue
          }
          if (!ref || level !== next) {
            ref = yield* openSure(job.base, 'builder', roles.roles[next] as Role, job.from, job.target ?? job.from)
            level = next
            const worktree: string = ref.worktree
            start = yield* io(`start-${job.base}`, text, () => headOf(worktree))
          }
          const brief = builderBrief({ ...common([...answers, ...own]), chunk: job.chunk.name, chunkText: job.chunk.text, mockup, findings: job.findings, branch: job.target })
          const result = yield* turn(ref, brief, RETURNS.build, TIMEOUT.build, { counted: true, pooled: true })
          ref = result.ref
          const value = result.value as BuilderResult | null
          if (value && value.questions.length > 0) {
            own.push(...(yield* settle(job.base, value.questions)))
            continue
          }
          if (value && value.installs.length > 0) {
            const installed = 'Installed'
            yield* put(`install-${job.base}`, {
              title: `${work}: install ${value.installs.join(', ')} in ${ref.worktree}, then answer`,
              choices: [{ value: installed }, { value: STOP }],
            })
            own.push({ question: `Are ${value.installs.join(', ')} installed?`, answer: 'Yes, in your worktree' })
            continue
          }
          if (value?.done) {
            const worktree: string = ref.worktree
            const head: string = yield* io(`head-${job.base}`, text, () => headOf(worktree))
            if (job.target || head !== start) return { sha: head, summary: value.summary || 'No summary was given.', tests: value.tests, level: level as Level, vendor: ref.role.vendor }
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
        const together: Chunk = { ...chunkOf(names[0] as string), text: names.map((n) => chunkOf(n).text).join('\n\n') }

        function* fix(label: string, what: string) {
          const fixed = yield* builderWork({ base: `fix-${pr.slug}-${label}`, from: branch, target: branch, chunk: together, findings: what })
          levels.add(fixed.level)
          vendors.add(fixed.vendor)
        }

        function* buildSteps() {
          yield* io(`branch-${pr.slug}`, text, () => createBranch(repo.root, branch, repo.defaultBranch))
          for (const chunksOfStep of pr.steps) {
            const results: ((Work & { name: string }) | { stopped: string })[] = yield* Effect.all(
              chunksOfStep.map((chunkName) =>
                Effect.gen(function* () {
                  try {
                    return { name: chunkName, ...(yield* builderWork({ base: `build-${pr.slug}-${chunkName}`, from: branch, chunk: chunkOf(chunkName) })) }
                  } catch (error) {
                    if (!(error instanceof Stopped)) throw error
                    return { stopped: `${chunkName}: ${error.message}` }
                  }
                }),
              ),
              { concurrency: 'unbounded' },
            )
            const commits: { chunk: string; sha: string }[] = []
            for (const result of results) {
              if ('stopped' in result) throw new Stopped(result.stopped)
              commits.push({ chunk: result.name, sha: result.sha })
              levels.add(result.level)
              vendors.add(result.vendor)
              built.push({ name: result.name, text: chunkOf(result.name).text, summary: result.summary, tests: result.tests })
            }
            const merged: { conflicts: { chunk: string; sha: string }[] } = yield* io(
              `merge-${pr.slug}`, record({ conflicts: list(record({ chunk: text, sha: text })) }), () => mergeChunks(repo.root, branch, commits),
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
        const opened = yield* handlerTurn(prRef, (shared) => prHandlerBrief({ ...shared, branch, title: heading, chunks: built, ...(issues ? { issues } : {}) }))
        prRef = opened.ref
        const url = opened.url
        report.url = url

        let openFindings: ReviewResult['findings'] = []
        let summary = ''
        let crossReviewed = false
        function* reviewRounds() {
          for (let fixes = 0; ; fixes++) {
            const { chosen, inside } = reviewsFor([...levels])
            const code = yield* review(
              `code-${pr.slug}`, roleOf(chosen.code), roleOf(inside.code), branch, [...vendors],
              (own) => codeReviewBrief({ ...common([...answers, ...own]), pr: url, chunks: chunksForReview }),
            )
            const screen = ui
              ? yield* review(
                  `ui-${pr.slug}`, roleOf(chosen.ui), roleOf(inside.ui), branch, [...vendors],
                  (own) => uiReviewBrief({ ...common([...answers, ...own]), pr: url, chunks: chunksForReview, mockup }),
                )
              : null
            openFindings = [...code.findings, ...(screen?.findings ?? [])]
            summary = [code.summary, screen?.summary].filter(Boolean).join('\n')
            crossReviewed = code.crossReviewed && (screen?.crossReviewed ?? true)
            if (afterReview(fixes, openFindings.length) !== 'fix') break
            yield* fix('review', findingsText(openFindings))
          }
        }

        function* writeResult(checks: Checks) {
          const result = resultText({ summary, open: openFindings, checks, crossReviewed })
          prRef = (yield* handlerTurn(prRef, (shared) => prHandlerBrief({ ...shared, branch, pr: url, review: { result, crossReviewed } }))).ref
        }

        function* greenChecks() {
          for (let fixes = 0; ; fixes++) {
            const checks = yield* waitChecks(pr.slug, url, branch)
            if (checks !== 'failing' || fixes >= MAX_ROUNDS) return checks
            yield* fix('checks', CHECKS_FAIL(url))
          }
        }

        function* reviewAndCheck() {
          yield* reviewRounds()
          yield* writeResult('passing')
          const checks = yield* greenChecks()
          if (checks !== 'passing' && checks !== 'closed') yield* writeResult(checks)
          return checks
        }

        let [, checks] = yield* beside(() => track(tracked, pr.slug, 'review', names, 'in review', url), reviewAndCheck)
        Object.assign(report, { checks, openFindings: openFindings.length, crossReviewed })

        while (checks !== 'closed') {
          const state = [
            checksLine(checks),
            openFindings.length > 0 ? `${openFindings.length} finding(s) open` : 'no open finding',
            crossReviewed ? 'cross-reviewed' : 'not cross-reviewed',
            tracked.note,
          ].filter(Boolean).join(', ')
          const reply = yield* put(`handover-${pr.slug}`, handover(`"${heading}": ${state}`), [{ label: heading, url }])
          if (reply.choice === TAKE_OVER) break
          yield* fix('change', `The person wants this changed: ${reply.reason ?? ''}`)
          checks = yield* greenChecks()
          report.checks = checks
          if (checks !== 'closed') yield* writeResult(checks)
        }
        report.state = checks === 'closed' ? 'merged or closed by you' : 'yours to merge'
      }

      const reports: Report[] = yield* Effect.all(
        grouping.map((pr) =>
          Effect.gen(function* () {
            const report: Report = { slug: pr.slug, url: null, state: 'building', checks: null, openFindings: 0, crossReviewed: false, tracker: null }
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
      return { work, planPullRequest: planUrl, pullRequests: reports }
    }

    try {
      return yield* flow()
    } catch (error) {
      if (!(error instanceof Stopped)) throw error
      return yield* stop(error.message)
    }
  }),
)
