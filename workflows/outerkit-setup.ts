import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import type { Answer, BuilderResult, PrHandlerResult, Question, ReviewResult } from './outerkit-flow/briefs.ts'
import {
  CHECKS_APPEAR_MINUTES, MAX_ROUNDS, checksLine, checksState, consentQuestion, cutShort, findingsText, otherVendors, receiverKey, withoutConsent,
} from './outerkit-flow/decide.ts'
import type { Checks } from './outerkit-flow/decide.ts'
import { commitFile, createBranch, headOf, pullRequestSeen, pushHead, threadWorktree, writeMarker } from './outerkit-flow/machine.ts'
import type { Seen } from './outerkit-flow/machine.ts'
import { namer, planFolder, slugOf, today } from './outerkit-flow/names.ts'
import { CHANGE, STOP, approval, askOf, incomplete, retryAsk, stopChoice } from './outerkit-flow/questions.ts'
import type { Ask } from './outerkit-flow/questions.ts'
import { nextAttempt } from './outerkit-flow/retry.ts'
import type { Attempt } from './outerkit-flow/retry.ts'
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts'
import type { Role } from './outerkit-flow/roles.ts'
import { setupBuilderBrief, setupPlanBrief, setupPrBrief, setupReviewBrief } from './outerkit-flow/setup-briefs.ts'
import {
  CHECKS_PATH, buildProblem, checksThatRan, commitApproved, filesOn, freeBranch, ignoresOuterkit, linkProblem, openSetupPullRequest, pnpmVersion, publishers, pushCommit, removePrepared, runApproved, startCheck, tipOf, tracked,
} from './outerkit-flow/setup-machine.ts'
import type { Files, Prepared, Start } from './outerkit-flow/setup-machine.ts'
import { MANAGERS, checksFile, firstCommitBody, namedFiles, packagesOf, planProblem, projectFiles, scriptsOf, shownName } from './outerkit-flow/setup-plan.ts'
import { isSetUp } from './outerkit-flow/setup-state.ts'
import { LINEAR, NONE, TRACKER_FILE, nameAsk, settingFile, trackerAsk } from './outerkit-flow/tracker.ts'
import type { Setting } from './outerkit-flow/tracker.ts'

const { workflow, step, agent, ask, title, stop, sleep, store, pullRequests } = T3

const ASK_TIMEOUT = '7 days'
const TIMEOUT = { open: '10 minutes', plan: '1 hour', build: '2 hours', review: '1 hour', handler: '30 minutes', checks: '1 hour' }
const COMPLETE_BRIEF =
  'A decision question of your last result lacks two options with pros and cons. Change no file. Return your whole result again, with each decision question completed: at least two choices, each with `pros` and `cons`. Keep every question with its text unchanged; decide none yourself.'
const OPEN_BRIEF = 'This turn only opens the worktree of an outerkit step. Read nothing, change nothing and return `ready` true.'
const NEW = 'New project'
const EXISTING = 'Existing project'
const PUSH = 'Push'
const LEAVE = 'Leave some out'
const TAKE_BACK = 'Take some back'
const INSTALLED_FROM = /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml)$/u
const ADD = 'Add the checks file'
const WITHOUT_CHECKS = 'Go on without checks'
const NOT_NEW = /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/u

const text = Schema.String
const flag = Schema.Boolean
const list = (of: unknown) => Schema.Array(of)
const record = (fields: Record<string, unknown>) => Schema.Struct(fields)

const choice = record({ value: text, description: text, pros: Schema.optional(list(text)), cons: Schema.optional(list(text)) })
const questions = list(record({ question: text, why: text, decision: Schema.optional(flag), choices: list(choice), recommended: text }))
const done = { done: flag, summary: text, questions }
const RETURNS = {
  ready: record({ ready: flag }),
  plan: record({ ...done, otherLanguage: text, packageManager: text, commands: list(text), scripts: list(text) }),
  build: record({ ...done, tests: list(text), installs: list(text) }),
  review: record({ findings: list(record({ where: text, problem: text, example: text, fix: text })), summary: text, questions }),
  handler: record({ ...done, url: text, number: Schema.Number, head: text }),
}

const START = record({ problem: text, root: text, remote: text, name: text, defaultBranch: text })
const FILES = record({ root: list(text), workflows: list(text), packageFile: Schema.NullOr(text) })
const PREPARED = record({ folder: text, head: text, files: list(text), clashes: list(text), left: list(text), failed: text, refused: text })
const PUBLISHED = record({ lines: list(text), problem: text })
const SEEN = record({ open: flag, number: Schema.Number, conflicting: flag, head: text, base: text, commit: text, pushed: text, checks: Schema.Number, failing: list(text) })

type Level = 'builder' | 'builderUp'
type Ref = { base: string; thread: { threadId: string }; worktree: string }
type Plan = { done: boolean; summary: string; questions: Question[]; otherLanguage?: string; packageManager: string; commands: string[]; scripts: string[] }
type Approved = { packageManager: string; commands: string[]; scripts: string[] }

class Stopped extends Error {}

workflow(
  'outerkit-setup',
  { version: 1, payload: record({ project: text, request: Schema.optional(text) }) },
  Effect.fn(function* (input: { project: string; request?: string }) {
    const name = namer()
    const io = (base: string, returns: unknown, work: () => Promise<unknown>) =>
      step(
        name(base),
        { returns, retry: { times: 2, schedule: Schedule.spaced('10 seconds') } },
        attempt(work),
      )
    const attempt = (work: () => Promise<unknown>) => Effect.tryPromise({ try: work, catch: (error: unknown) => (error instanceof Error ? error.message : String(error)) })
    let scratch = ''

    function* put(base: string, asked: Ask, links: { label: string; url: string }[] = []) {
      const [heading, ...rest] = asked.title.split('\n')
      const body = [...rest, asked.body].filter(Boolean).join('\n\n')
      const answer = yield* ask(name(base), { title: heading, choices: asked.choices, links, data: body ? { body } : undefined, timeout: ASK_TIMEOUT })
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

    function* flow() {
      yield* title('Setup: starting')
      const start: Start = yield* io('start', START, () => startCheck(input.project))
      if (start.problem) throw new Stopped(start.problem)
      const { root, remote, defaultBranch } = start
      const open: string | null = yield* io('open-pr', Schema.NullOr(text), () => openSetupPullRequest(start.name))
      if (open) throw new Stopped(`A setup pull request is open: ${open}. Merge or close it, then start again.`)
      if (yield* io('set-up', flag, () => isSetUp(root, defaultBranch))) throw new Stopped(`${start.name} is already set up: ${defaultBranch} holds .outerkit/.`)
      if (yield* io('ignored', flag, () => ignoresOuterkit(root))) throw new Stopped(`.gitignore covers .outerkit/, which has to be committed. Remove that line from .gitignore, then start again.`)
      const files: Files = yield* io('files', FILES, () => filesOn(root, defaultBranch))
      const configured = readRoles(yield* io('roles', text, async () => readFileSync(new URL('./outerkit-flow/roles.json', import.meta.url), 'utf8')))
      const work: string = yield* io('work', text, async () => `${today()}-setup-${slugOf(start.name.split('/')[1] as string)}`)
      const answers: Answer[] = []
      const common = () => ({ work, answers: [...answers] })
      const notes: string[] = []

      const found = projectFiles(files.root)
      const kinds = [
        { value: NEW, description: 'Setup creates a JavaScript or TypeScript app with commands you approve. For another language, create the project yourself and choose the other answer.' },
        { value: EXISTING, description: 'No app is created' },
      ]
      const { choice: kind } = yield* put('kind', {
        title: `${start.name}: is this a new project or an existing one? ${found.length > 0 ? `Found: ${found.join(', ')}` : 'No project file found.'}`,
        choices: [...(found.length > 0 ? [...kinds].reverse() : kinds), stopChoice],
      })
      const creating = kind === NEW
      const holds = files.root.filter((file) => NOT_NEW.test(file))
      if (creating && holds.length > 0) throw new Stopped(`This repository is not new: it holds ${holds.join(', ')}. Nothing was run. Start again and choose "${EXISTING}".`)
      if (creating && found.length > 0) {
        yield* put('on-top', {
          title: `${start.name} holds files of a project already: ${found.join(', ')}. Add a new app on top of them?`,
          choices: [{ value: 'Add a new app' }, stopChoice],
        })
      }

      let consented = false
      const others = otherVendors(configured)
      if (others.length > 0) {
        const consent = record({ yes: flag, to: list(text) })
        const entry = store.entry(`outerkit-flow/consent-to/${remote}`, consent)
        const known = yield* step(name('consent-read'), { returns: Schema.NullOr(consent) }, Effect.map(entry.get, Option.getOrNull))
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
      const roles = allowed.file
      const reviewerRole = (writers: Level[]) => roles.roles[reviewPlan(roles, consented, writers).code.role] as Role

      let setting: Setting | null = null
      const { choice: tracker } = yield* put('tracker-choice', trackerAsk(start.name))
      if (tracker !== NONE) {
        function* typed(base: string, question: string) {
          for (;;) {
            const value = (yield* put(base, nameAsk(start.name, question))).reason?.trim()
            if (value) return value
          }
        }
        const linear = tracker === LINEAR
        const tool = linear ? LINEAR : yield* typed('tracker-tool', 'Which tool is it?')
        const space = yield* typed('tracker-space', linear ? 'Which team?' : 'Which space?')
        setting = { tracker: tool, space, container: yield* typed('tracker-container', linear ? 'Which project?' : 'Which project or board?') }
      }

      const branch: string = yield* io('branch', text, () => freeBranch(root))

      function* openThread(base: string, kindOfRole: string, role: Role, from: string): Generator<unknown, Ref, any> {
        for (;;) {
          const opened = yield* agent.try(name(`open-${base}`), {
            project: root,
            model: { instanceId: role.instance, model: role.model },
            workspace: { type: 'worktree', baseRef: `origin/${from}`, startFromOrigin: true },
            title: `${work}: ${base}`,
            brief: OPEN_BRIEF,
            returns: RETURNS.ready,
            timeout: TIMEOUT.open,
          })
          if (opened.outcome === 'done') {
            const worktree: string = yield* io(`worktree-${base}`, text, () => threadWorktree(opened.thread.threadId))
            yield* io(`marker-${base}`, Schema.Void, () => writeMarker(worktree, { planFolder: planFolder(work), role: kindOfRole, checkout: root }))
            return { base, thread: opened.thread, worktree }
          }
          yield* put(`failed-${base}`, retryAsk(`${work}, ${base} did not start: ${opened.reason}`))
        }
      }

      function* turn(ref: Ref, brief: string, returns: unknown, timeout: string, counted = false): Generator<unknown, any, any> {
        for (;;) {
          const send = (prompt: string) => agent.try(name(ref.base), { thread: ref.thread, brief: prompt, returns, timeout })
          const result = yield* send(brief)
          if (result.outcome === 'done') {
            if (!result.value.questions?.some(incomplete)) return result.value
            const again = yield* send(COMPLETE_BRIEF)
            const kept = again.outcome === 'done' && result.value.questions.every(({ question }: Question) => again.value.questions.some((q: Question) => q.question === question))
            return kept ? again.value : result.value
          }
          if (counted && !cutShort(result.reason)) return null
          yield* put(`failed-${ref.base}`, retryAsk(`${work}, ${ref.base} failed: ${result.reason}`))
        }
      }

      const fence = (language: string, content: string) => `\`\`\`${language}\n${content.replace(/\n$/u, '')}\n\`\`\``
      function* localPnpm(): Generator<unknown, string, any> {
        const local: string = yield* io('pnpm-local', text, () => pnpmVersion())
        const here = `pnpm ${local}, as on this machine`
        for (;;) {
          const reply = yield* put('pnpm-version', {
            title: `${start.name}: package.json names no pnpm version in packageManager. Which one should the checks file install?`,
            choices: [{ value: here }, { value: 'Another version', requireReason: true }, stopChoice],
          })
          const version = reply.choice === here ? local : (reply.reason ?? '').trim()
          if (/^\d+(\.\d+){0,2}$/u.test(version)) return version
        }
      }

      function* ownChecks(): Generator<unknown, { why: string } | (Approved & { file: string; missing: string[] }), any> {
        const own = scriptsOf(files.packageFile, files.root)
        if ('why' in own) return own
        const { packageManager, scripts, missing, unpinned } = own
        const version = unpinned ? yield* localPnpm() : undefined
        return { packageManager, scripts, missing, commands: [], file: checksFile({ packageManager, scripts, defaultBranch, pnpmVersion: version }) }
      }

      let approved: Approved = { packageManager: '', commands: [], scripts: [] }
      let checks: string | null = null
      let builder: Ref | null = null
      let level: Level | null = null
      let prepared: Prepared | null = null
      let base = ''
      function* branchOnce() {
        if (!base) base = yield* io('create-branch', text, () => createBranch(root, branch, defaultBranch))
      }

      let leftOut: string[] = []

      function* reviewFirstCommit(run: Prepared): Generator<unknown, void, any> {
        let problem = ''
        leftOut = []
        while (run.files.length > 0) {
          const files = run.files.filter((file) => !leftOut.includes(file))
          const named = 'Name files or folders, one per line or separated by commas'
          const reply = yield* put('first-commit', {
            title: `${start.name}: push these ${files.length} files to GitHub? Nothing is pushed yet.${problem}`,
            body: firstCommitBody(files, run.left, leftOut),
            choices: [
              { value: PUSH },
              { value: LEAVE, description: named, requireReason: true },
              ...(leftOut.length > 0 ? [{ value: TAKE_BACK, description: named, requireReason: true }] : []),
              stopChoice,
            ],
          })
          if (reply.choice === PUSH) return
          const back = reply.choice === TAKE_BACK
          const { gone, unknown } = namedFiles(back ? leftOut : files, reply.reason ?? '')
          const needed = back ? [] : gone.filter((file) => INSTALLED_FROM.test(file))
          if (unknown.length > 0) problem = ` These names match no file: ${unknown.map(shownName).join(', ')}.`
          else if (needed.length > 0) problem = ` ${needed.map(shownName).join(', ')} cannot be left out: the checks install from package.json and the lock file, so the setup could not finish.`
          else {
            problem = ''
            leftOut = back ? leftOut.filter((file) => !gone.includes(file)) : [...leftOut, ...gone]
          }
        }
      }

      if (creating) {
        yield* title('Setup: choosing')
        const planner = yield* openThread('planner', 'planner', roles.roles.planner, defaultBranch)
        let findings: string | undefined
        let refused = 0
        for (;;) {
          const plan: Plan = yield* turn(planner, setupPlanBrief({ ...common(), request: input.request, files: files.root, findings }), RETURNS.plan, TIMEOUT.plan)
          if (plan.otherLanguage) {
            return {
              pullRequest: '',
              checks: '',
              openFindings: '',
              crossReviewed: false,
              notes: [],
              next: `Setup creates JavaScript and TypeScript projects only, not ${plan.otherLanguage}. Create the project yourself, commit it and push it, then start setup again and choose "${EXISTING}". Nothing was run or pushed.`,
            }
          }
          if (plan.questions.length > 0) {
            answers.push(...(yield* settle('planner', plan.questions)))
            continue
          }
          const manager = plan.packageManager
          if (manager && !(MANAGERS as readonly string[]).includes(manager)) {
            yield* put('not-covered', {
              title: `Setup covers ${MANAGERS.join(' and ')} only, for its commands and its checks file, and not ${manager}.`,
              choices: [{ value: `Choose ${MANAGERS.join(' or ')}` }, stopChoice],
            })
            findings = `Setup covers ${MANAGERS.join(' or ')} only, not ${manager}. Ask the person which of the two, and give the commands for it.`
            continue
          }
          let problem = plan.done ? planProblem(plan) : `it is not done: ${plan.summary}`
          let published: string[] = []
          if (!problem) {
            const found: { lines: string[]; problem: string } = yield* io('publishers', PUBLISHED, () => publishers(packagesOf(plan.commands)))
            published = found.lines
            problem = found.problem || null
          }
          if (problem) {
            findings = `The commands were refused. ${problem}`
            if (++refused > MAX_ROUNDS) {
              yield* put('failed-planner', retryAsk(`${work}: the planner has no usable commands: ${problem}`))
              refused = 0
            }
            continue
          }
          const { packageManager, commands, scripts } = plan
          const file = files.workflows.length > 0 ? null : checksFile({ packageManager, scripts, defaultBranch })
          const body = [
            plan.summary,
            'These commands run exactly as written, in a new, empty folder:',
            fence('sh', commands.join('\n')),
            `Who publishes what they fetch from npm:\n\n${published.join('\n')}`,
            file === null ? `The repository has checks already (${files.workflows.join(', ')}). They stay as they are.` : `The checks file ${CHECKS_PATH}:`,
            file === null ? '' : fence('yaml', file),
          ].filter(Boolean).join('\n\n')
          const reply = yield* put('approve', { ...approval(`${start.name}: run these commands for the setup?`), body })
          if (reply.choice === CHANGE) {
            findings = `The person wants this changed: ${reply.reason ?? ''}`
            continue
          }
          approved = { packageManager, commands, scripts }
          checks = file
          const from: string = yield* io('base', text, () => tipOf(root, defaultBranch))
          const run: Prepared = yield* step(name('run-commands'), { returns: PREPARED }, attempt(() => runApproved(commands, packageManager, start.name, planner.worktree, root, from)))
          if (run.refused) throw new Stopped(run.refused)
          if (run.failed) {
            findings = `The approved commands failed, and nothing of them was kept. Correct them.\n${run.failed}`
            continue
          }
          scratch = run.folder
          yield* reviewFirstCommit(run)
          const commit: string = yield* io('commit-approved', text, () => commitApproved(root, run.folder, from, run.head, leftOut, packageManager))
          yield* io('push-first', text, () => pushCommit(root, commit, branch))
          prepared = { ...run, head: commit }
          if (run.clashes.length > 0) notes.push(`The repository's own files stay, so the commands' versions of these are not in the setup: ${run.clashes.map(shownName).join(', ')}.`)
          if (run.left.length > 0) notes.push(`Left out of the first commit: ${run.left.map(shownName).join(', ')}.`)
          if (leftOut.length > 0) notes.push(`You left out of the first commit: ${leftOut.map(shownName).join(', ')}.`)
          break
        }
      } else if (files.workflows.length > 0) {
        notes.push(`The checks that are there stay as they are: ${files.workflows.join(', ')}.`)
      } else {
        const own = yield* ownChecks()
        if ('why' in own) {
          yield* put('no-checks', {
            title: `${start.name}: no checks file can be added, because ${own.why}. Nothing would check the pull requests of this setup.`,
            choices: [{ value: WITHOUT_CHECKS }, stopChoice],
          })
          notes.push(`No checks file is added: ${own.why}.`)
        } else {
          const body = [
            own.missing.length > 0 ? `package.json has no script ${own.missing.join(', ')}, so the checks leave that out.` : '',
            fence('yaml', own.file),
          ].filter(Boolean).join('\n\n')
          const reply = yield* put('checks-file', {
            title: `${start.name}: add this checks file in the setup pull request?`,
            body,
            choices: [{ value: ADD }, { value: WITHOUT_CHECKS }, stopChoice],
          })
          if (reply.choice === ADD) {
            checks = own.file
            approved = own
          } else notes.push('The setup adds no checks, so nothing checks its pull requests.')
        }
      }

      let history: Attempt[] = []
      const said: string[] = []

      function* build(problem: string | undefined): Generator<unknown, Ref, any> {
        let findings = problem
        let last = 'It gave no summary.'
        const open: Ref | null = builder
        const since: string = problem === undefined || !open ? (prepared as Prepared).head : yield* io('since', text, () => headOf(open.worktree))
        for (;;) {
          const next = nextAttempt(history, roles.roles, 'builder') as Level | 'ask'
          if (next === 'ask') {
            yield* put('stuck-builder', retryAsk(`${work}: the setup is not done after ${history.length} tries. The builder last said: ${last} Try again?`))
            history = []
            continue
          }
          if (!builder || level !== next) {
            builder = yield* openThread('builder', 'builder', roles.roles[next] as Role, branch)
            level = next
          }
          const worktree: string = builder.worktree
          const brief = setupBuilderBrief({
            ...common(),
            commands: approved.commands,
            scripts: approved.scripts,
            defaultBranch,
            findings,
            packageManager: approved.packageManager,
            leftOut: leftOut.map(shownName),
            ...(prepared && prepared.clashes.length > 0 ? { clashes: { folder: prepared.folder, files: prepared.clashes } } : {}),
          })
          const value = (yield* turn(builder, brief, RETURNS.build, TIMEOUT.build, true)) as BuilderResult | null
          if (value && value.questions.length > 0) {
            answers.push(...(yield* settle('builder', value.questions)))
            continue
          }
          if (value && value.installs.length > 0) {
            yield* put('install', { title: `${work}: install ${value.installs.join(', ')} in ${worktree}, then answer`, choices: [{ value: 'Installed' }, stopChoice] })
            answers.push({ question: `Are ${value.installs.join(', ')} installed?`, answer: 'Yes, in your worktree' })
            continue
          }
          if (value) last = value.summary || last
          if (value?.done) {
            const wrong: string | null = yield* io('built', Schema.NullOr(text), () => buildProblem(worktree, since, approved.scripts, approved.packageManager, prepared?.head, leftOut))
            if (!wrong) {
              said.push(value.summary)
              return builder
            }
            findings = wrong
            last = wrong
          }
          history.push({ outcome: 'failed' })
        }
      }

      if (!creating) yield* branchOnce()
      let writer: Ref
      if (creating) {
        yield* title('Setup: building')
        writer = yield* build(undefined)
      } else writer = yield* openThread('writer', 'prHandler', roles.roles.prHandler, branch)

      const worktree = writer.worktree
      const linked: string = yield* io('links', text, async () => (await linkProblem(worktree, TRACKER_FILE)) || (checks === null ? '' : await linkProblem(worktree, CHECKS_PATH)))
      if (linked) throw new Stopped(linked)
      yield* io('write-tracker', Schema.Void, () => commitFile(worktree, TRACKER_FILE, settingFile(setting), 'Record the tracker of this repository'))
      if (checks !== null) {
        const content = checks
        const taken: boolean = yield* io('checks-there', flag, () => tracked(worktree, CHECKS_PATH))
        if (taken) notes.push(`${CHECKS_PATH} is there already and stays as it is.`)
        else yield* io('write-checks', Schema.Void, () => commitFile(worktree, CHECKS_PATH, content, 'Add the checks that run on every pull request'))
      }
      yield* io('push', text, () => pushHead(worktree, branch))

      function* fix(problem: string) {
        const fixed = yield* build(problem)
        yield* io('push-fix', text, () => pushHead(fixed.worktree, branch))
      }

      yield* title('Setup: review')
      let openFindings: ReviewResult['findings'] = []
      let summary = ''
      const role = reviewerRole(['builder'])
      const reviewer = yield* openThread('reviewer', 'codeReviewer', role, branch)
      for (let fixes = 0; ; ) {
        const reviewed = (yield* turn(
          reviewer,
          setupReviewBrief({ ...common(), commands: approved.commands, scripts: approved.scripts, defaultBranch, branch }),
          RETURNS.review,
          TIMEOUT.review,
        )) as ReviewResult
        if (reviewed.questions.length > 0) {
          answers.push(...(yield* settle('reviewer', reviewed.questions)))
          continue
        }
        openFindings = reviewed.findings
        summary = reviewed.summary
        if (!creating || openFindings.length === 0 || fixes >= MAX_ROUNDS) break
        fixes++
        yield* fix(findingsText(openFindings))
      }
      const crossReviewed = role.vendor !== roles.roles.builder.vendor

      const handler = yield* openThread('setup-pr', 'prHandler', roles.roles.prHandler, branch)
      function* publish(): Generator<unknown, string, any> {
        const result = [summary, openFindings.length > 0 ? `Open findings:\n${findingsText(openFindings)}` : '', ...notes, ...said.map((each) => `The builder said: ${each}`)]
          .filter(Boolean)
          .join('\n\n')
        for (;;) {
          const opened = (yield* turn(
            handler,
            setupPrBrief({ ...common(), branch, title: 'Set up outerkit', commands: approved.commands, result: result || 'The review found nothing to report.', crossReviewed }),
            RETURNS.handler,
            TIMEOUT.handler,
          )) as PrHandlerResult
          if (opened.questions.length > 0) {
            answers.push(...(yield* settle('setup-pr', opened.questions)))
            continue
          }
          let problem = opened.summary
          if (opened.done && /^https:\/\/\S+$/u.test(opened.url)) {
            const seen: Seen = yield* io('pr-seen', SEEN, () => pullRequestSeen(root, opened.url, branch))
            if (seen.head === branch && seen.base === defaultBranch) return opened.url
            problem = `the pull request is from ${seen.head} into ${seen.base}`
          }
          yield* put('failed-setup-pr', retryAsk(`${work}: there is no setup pull request: ${problem}`))
        }
      }
      const url = yield* publish()

      function* waitChecks(): Generator<unknown, { state: Checks; failing: string[] }, any> {
        const look = () => io('listed', SEEN, () => pullRequestSeen(root, url, branch))
        for (let minute = 0; ; minute++) {
          const seen: Seen = yield* look()
          if (!seen.open) return { state: 'closed', failing: [] }
          if (seen.conflicting) return { state: 'conflicting', failing: [] }
          if (seen.commit === seen.pushed && seen.checks > 0 && (yield* io('ran', Schema.Number, () => checksThatRan(url))) > 0) break
          if (minute === CHECKS_APPEAR_MINUTES) return { state: 'missing', failing: [] }
          yield* sleep(name('appear'), '1 minute')
        }
        const standing = yield* pullRequests.wait(name('checks'), { project: root, url }, { until: 'checks', timeout: TIMEOUT.checks })
        const state = checksState(Option.getOrNull(standing))
        return { state, failing: state === 'failing' ? (yield* look()).failing : [] }
      }

      function* offerChecks(): Generator<unknown, boolean, any> {
        const own = creating
          ? { file: checksFile({ packageManager: approved.packageManager, scripts: approved.scripts, defaultBranch }), missing: [] }
          : yield* ownChecks()
        if ('why' in own) {
          notes.push(`No check ran on the pull request, and no checks file can be added: ${own.why}.`)
          return false
        }
        const tree = (builder ?? writer).worktree
        if (yield* io('checks-there-late', flag, () => tracked(tree, CHECKS_PATH))) {
          notes.push(`${CHECKS_PATH} is there already, and no check of it ran on the pull request.`)
          return false
        }
        const reply = yield* put('checks-file', {
          title: `${start.name}: no check ran on the setup pull request within ${CHECKS_APPEAR_MINUTES} minutes, so the workflows in the repository (${files.workflows.join(', ')}) check no pull request. Add this checks file to the same pull request?`,
          body: fence('yaml', own.file),
          choices: [{ value: ADD }, { value: WITHOUT_CHECKS }, stopChoice],
        })
        if (reply.choice !== ADD) {
          notes.push('No check ran on the pull request, and the setup adds none.')
          return false
        }
        const linkedLate: string = yield* io('links-late', text, () => linkProblem(tree, CHECKS_PATH))
        if (linkedLate) throw new Stopped(linkedLate)
        yield* io('write-checks-late', Schema.Void, () => commitFile(tree, CHECKS_PATH, own.file, 'Add the checks that run on every pull request'))
        yield* io('push-checks', text, () => pushHead(tree, branch))
        notes.push(`No check ran on the pull request, so ${CHECKS_PATH} was added to it.`)
        return true
      }

      let standing = 'no checks run on it'
      if (checks !== null || files.workflows.length > 0) {
        let offered = checks !== null
        for (let fixes = 0; ; ) {
          const { state, failing } = yield* waitChecks()
          standing = checksLine(state, failing) || 'the pull request is closed'
          if (state === 'missing' && !offered) {
            offered = true
            if (yield* offerChecks()) {
              yield* publish()
              continue
            }
          }
          if (!creating || state !== 'failing' || fixes >= MAX_ROUNDS) break
          fixes++
          yield* fix(`The checks of the pull request fail: ${failing.join(', ')}. Read them with \`gh pr checks ${url}\` and their logs, and fix the cause.`)
        }
      }

      yield* title('Setup: done')
      return {
        pullRequest: url,
        checks: standing,
        openFindings: openFindings.length > 0 ? findingsText(openFindings) : '',
        crossReviewed,
        notes,
        next: `Review and merge the pull request yourself. Then the feature run can start. Branch protection is what makes the checks required: switch it on at https://github.com/${start.name}/settings/branches, and require the check "checks" only after this pull request is merged.`,
      }
    }

    if (!isAbsolute(input.project)) return yield* stop('`project` takes the folder of the repository, as a full path. A T3 Code project id is not accepted.')
    function* removeFolder() {
      if (!scratch) return
      const folder = scratch
      scratch = ''
      yield* io('remove-folder', Schema.Void, () => removePrepared(folder))
    }
    return yield* Effect.tapError(
      Effect.gen(function* () {
        try {
          const result = yield* flow()
          yield* removeFolder()
          return result
        } catch (error) {
          if (!(error instanceof Stopped)) throw error
          yield* removeFolder()
          return yield* stop(error.message)
        }
      }),
      () => Effect.gen(removeFolder),
    )
  }),
)
