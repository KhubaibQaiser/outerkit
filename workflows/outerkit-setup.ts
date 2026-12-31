import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import type { Answer, BuilderResult, PrHandlerResult, Question, ReviewResult } from './outerkit-flow/briefs.ts'
import { CHECKS_APPEAR_MINUTES, MAX_ROUNDS, afterReview, checksLine, checksNow, findingsText } from './outerkit-flow/decide.ts'
import { commitFile, createBranch, headOf, pushHead, remoteHead } from './outerkit-flow/machine.ts'
import type { Seen } from './outerkit-flow/machine.ts'
import { namer, slugOf, today } from './outerkit-flow/names.ts'
import { CHANGE, approval, retryAsk, stopChoice } from './outerkit-flow/questions.ts'
import { nextAttempt } from './outerkit-flow/retry.ts'
import type { Attempt } from './outerkit-flow/retry.ts'
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts'
import type { Role } from './outerkit-flow/roles.ts'
import { REVIEW_RETURNS, Stopped, forget, attempt, basics, checksReader, consent, lineKeeper, questions, seats } from './outerkit-flow/shared.ts'
import type { Ref } from './outerkit-flow/shared.ts'
import { setupBuilderBrief, setupPlanBrief, setupPrBrief, setupReviewBrief } from './outerkit-flow/setup-briefs.ts'
import {
  CHECKS_PATH, buildProblem, commitApproved, filesOn, freeBranch, ignoresOuterkit, linkProblem, openSetupPullRequest, pnpmVersion, publishers, pushCommit, removePrepared, runApproved, startCheck, tipOf, tracked, unpushable,
} from './outerkit-flow/setup-machine.ts'
import type { Files, Prepared, Start } from './outerkit-flow/setup-machine.ts'
import { MANAGERS, checksFile, firstCommitBody, namedFiles, packagesOf, planProblem, projectFiles, scriptsOf, shownName } from './outerkit-flow/setup-plan.ts'
import { isSetUp } from './outerkit-flow/setup-state.ts'
import { LINEAR, NONE, TRACKER_FILE, nameAsk, settingFile, trackerAsk } from './outerkit-flow/tracker.ts'
import type { Setting } from './outerkit-flow/tracker.ts'

const { workflow, step, title, stop } = T3

const TIMEOUT = { plan: '1 hour', build: '2 hours', handler: '30 minutes', checks: '1 hour' }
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

const done = { done: flag, summary: text, questions }
const RETURNS = {
  plan: record({ ...done, otherLanguage: text, packageManager: text, commands: list(text), scripts: list(text) }),
  build: record({ ...done, tests: list(text), installs: list(text) }),
  handler: record({ ...done, url: text, number: Schema.Number, head: text }),
}

const START = record({ problem: text, root: text, remote: text, name: text, defaultBranch: text })
const FILES = record({ root: list(text), workflows: list(text), packageFile: Schema.NullOr(text) })
const PREPARED = record({ folder: text, head: text, files: list(text), clashes: list(text), left: list(text), failed: text, refused: text })
const PUBLISHED = record({ lines: list(text), problem: text })
type Level = 'builder' | 'builderUp'
type Plan = { done: boolean; summary: string; questions: Question[]; otherLanguage?: string; packageManager: string; commands: string[]; scripts: string[] }
type Approved = { packageManager: string; commands: string[]; scripts: string[] }

workflow(
  'outerkit-setup',
  { version: 3, payload: record({ project: text, request: Schema.optional(text) }), onEnd: forget },
  Effect.fn(function* (input: { project: string; request?: string }, run: { id: string }) {
    const name = namer()
    const { io, put, settle } = basics(name)
    let scratch = ''

    let unmarkAll: () => Generator<unknown, void, any> = function* () {}
    let markerNote = () => ''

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

      const { roles, consented } = yield* consent(name, remote, configured)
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
        const wrong = 'A wrong name stops the feature run later.'
        for (;;) {
          const tool = linear ? LINEAR : yield* typed('tracker-tool', 'Which tool is it?')
          const space = yield* typed('tracker-space', linear
            ? `Which Linear team?\nType the team's full name, as Linear's sidebar shows it for a team you have joined, for example "Web Platform". Not "none": every Linear project belongs to a team. ${wrong}`
            : `Which space?\nType the name of the workspace or space that holds the work, as the tool shows it, for example "Engineering". ${wrong}`)
          const container = yield* typed('tracker-container', linear
            ? `Which Linear project?\nType the project's exact name, as the team's Projects page shows it, for example "Website". The project has to exist already, so create it in Linear first if needed. ${wrong}`
            : `Which project or board?\nType the exact name of the project or board in that space, for example "Website". It has to exist already. ${wrong}`)
          const { choice } = yield* put('tracker-check', {
            title: `${start.name}: use these for the tracker?\nTool: ${tool}\n${linear ? 'Team' : 'Space'}: ${space}\n${linear ? 'Project' : 'Project or board'}: ${container}`,
            choices: [{ value: 'Yes, go on' }, { value: 'Type them again' }, stopChoice],
          })
          setting = { tracker: tool, space, container }
          if (choice !== 'Type them again') break
        }
      }

      const branch: string = yield* io('branch', text, () => freeBranch(root))

      let prepared: Prepared | null = null
      let leftOut: string[] = []

      function* keep(ref: Ref): Generator<unknown, boolean, any> {
        if (ref.base === 'planner') return false
        const problem: string | null = yield* io('handable', Schema.NullOr(text), async () => {
          const tip = await remoteHead(root, ref.branch)
          return unpushable(ref.worktree, tip, prepared?.head ?? tip, leftOut, true)
        })
        if (!problem) return true
        notes.push(`The unfinished work of the ${ref.base} is not handed over. ${problem}`)
        untracked.push(ref.worktree)
        return false
      }
      const { openSure, turn, review, stuck, on, limits, switches, untracked, unmark, markerNote: noted } = seats({ name, run: run.id, root, work, roles, consented, keep })
      unmarkAll = () => unmark('end', () => true)
      markerNote = noted
      const reader = checksReader(name, root, TIMEOUT.checks, CHECKS_APPEAR_MINUTES)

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
      let base = ''
      function* branchOnce() {
        if (!base) base = yield* io('create-branch', text, () => createBranch(root, branch, defaultBranch))
      }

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
        let planner = yield* openSure('planner', 'planner', roles.roles.planner, defaultBranch)
        let findings: string | undefined
        let refused = 0
        for (;;) {
          const planning = yield* turn(planner, setupPlanBrief({ ...common(), request: input.request, files: files.root, findings }), RETURNS.plan, TIMEOUT.plan)
          planner = planning.ref
          const plan = planning.value as Plan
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

      const levels = new Set<Level>()
      const vendors = new Set<string>()
      let history: Attempt[] = []
      let line: Level = 'builder'
      let instance: string | undefined
      const said: string[] = []

      function* build(problem: string | undefined): Generator<unknown, Ref, any> {
        let findings = problem
        let last = 'It gave no summary.'
        const open: Ref | null = builder
        const since: string = problem === undefined || !open ? (prepared as Prepared).head : yield* io('since', text, () => headOf(open.worktree))
        for (;;) {
          const next = nextAttempt(history, roles.roles, line) as Level | 'ask'
          if (next === 'ask') {
            const switched = yield* stuck('stuck-builder', 'setup', builder as Ref, `${work}: the setup is not done after ${history.length} tries. The builder last said: ${last} Try again?`)
            if (switched) {
              instance = switched.instance
              builder = switched.ref
              line = level as Level
            }
            history = []
            continue
          }
          if (!builder || level !== next) {
            const seat = roles.roles[next] as Role
            builder = yield* openSure('builder', 'builder', seat, branch, branch, [], on(instance, seat))
            level = next
          }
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
          const building: { ref: Ref; value: any } = yield* turn(builder, brief, RETURNS.build, TIMEOUT.build, { counted: true, wrote: vendors })
          builder = building.ref
          const worktree = builder.worktree
          const value = building.value as BuilderResult | null
          if (value && value.questions.length > 0) {
            answers.push(...(yield* settle('builder', value.questions)))
            continue
          }
          if (value && value.installs.length > 0) {
            yield* put('install', { title: `${work}: install ${value.installs.join(', ')} in ${worktree}, then answer`, choices: [{ value: 'Installed' }, stopChoice] })
            answers.push({ question: `Are ${value.installs.join(', ')} installed?`, answer: `Yes, in ${worktree}` })
            continue
          }
          if (value) last = value.summary || last
          if (value?.done) {
            const wrong: string | null = yield* io('built', Schema.NullOr(text), () => buildProblem(worktree, since, approved.scripts, approved.packageManager, prepared?.head, leftOut))
            if (!wrong) {
              said.push(value.summary)
              levels.add(next)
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
      } else writer = yield* openSure('writer', 'prHandler', roles.roles.prHandler, branch)

      const worktree = writer.worktree
      const linked: string = yield* io('links', text, async () => (await linkProblem(worktree, TRACKER_FILE)) || (checks === null ? '' : await linkProblem(worktree, CHECKS_PATH)))
      if (linked) throw new Stopped(linked)
      yield* io('write-tracker', Schema.Void, () => commitFile(worktree, TRACKER_FILE, settingFile(setting), 'Record the tracker of this repository'))
      let added = false
      if (checks !== null) {
        const content = checks
        const taken: boolean = yield* io('checks-there', flag, () => tracked(worktree, CHECKS_PATH))
        if (taken) notes.push(`${CHECKS_PATH} is there already and stays as it is.`)
        else {
          yield* io('write-checks', Schema.Void, () => commitFile(worktree, CHECKS_PATH, content, 'Add the checks that run on every pull request'))
          added = true
        }
      }
      yield* io('push', text, () => pushHead(worktree, branch))

      function* fix(problem: string) {
        const fixed = yield* build(problem)
        yield* io('push-fix', text, () => pushHead(fixed.worktree, branch))
      }

      yield* title('Setup: review')
      let openFindings: ReviewResult['findings'] = []
      let summary = ''
      let crossReviewed = false
      let reviewedAt = ''
      const lines = lineKeeper()
      const head = (label: string) => io(label, text, () => remoteHead(root, branch))

      function* moved(): Generator<unknown, boolean, any> {
        const now: string = yield* head('moved')
        return now !== '' && now !== reviewedAt
      }

      function* reviewOnce() {
        const writers: Level[] = levels.size > 0 ? [...levels] : ['builder']
        const commit: string = yield* head('reviewed')
        const since = reviewedAt ? { reviewedBefore: reviewedAt } : {}
        const code = yield* review(
          'reviewer', reviewerRole(writers), branch,
          vendors.size > 0 ? [...vendors] : [roles.roles.builder.vendor],
          (own) => setupReviewBrief({ ...common(), answers: [...answers, ...own], commands: approved.commands, scripts: approved.scripts, defaultBranch, branch, ...since }),
          REVIEW_RETURNS.codeReview,
        )
        lines.take(code, commit)
        openFindings = code.findings
        summary = code.summary
        crossReviewed = code.crossReviewed
        reviewedAt = commit
      }

      for (let fixes = 0; ; fixes++) {
        yield* reviewOnce()
        if (!creating || afterReview(fixes, openFindings.length) !== 'fix') break
        yield* fix(findingsText(openFindings))
      }

      let handler = yield* openSure('setup-pr', 'prHandler', roles.roles.prHandler, branch)
      function* publish(): Generator<unknown, string, any> {
        const line = yield* lines.current(() => head('line-head'))
        const earlierLine = !line && lines.written ? lines.written : undefined
        const unreviewed: boolean = yield* moved()
        const result = [
          unreviewed ? 'The last change of the code is not reviewed.' : '',
          `Reviewed commit: ${reviewedAt.slice(0, 12)}.`,
          summary,
          openFindings.length > 0 ? `Open findings:\n${findingsText(openFindings)}` : '',
          ...notes,
          lines.note,
          ...said.map((each) => `The builder said: ${each}`),
        ].filter(Boolean).join('\n\n')
        for (;;) {
          const turned: { ref: Ref; value: any } = yield* turn(
            handler,
            setupPrBrief({ ...common(), branch, title: 'Set up outerkit', commands: approved.commands, result, crossReviewed: crossReviewed && !unreviewed, line, earlierLine }),
            RETURNS.handler,
            TIMEOUT.handler,
          )
          handler = turned.ref
          const opened = turned.value as PrHandlerResult
          if (opened.questions.length > 0) {
            answers.push(...(yield* settle('setup-pr', opened.questions)))
            continue
          }
          let problem = opened.summary
          if (opened.done && /^https:\/\/\S+$/u.test(opened.url)) {
            const seen: Seen = yield* reader.look('pr-seen', opened.url, branch)
            if (seen.head === branch && seen.base === defaultBranch) return opened.url
            problem = `the pull request is from ${seen.head} into ${seen.base}`
          }
          yield* put('failed-setup-pr', retryAsk(`${work}: there is no setup pull request: ${problem}`))
        }
      }
      const url = yield* publish()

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
        added = true
        notes.push(`No check ran on the pull request, so ${CHECKS_PATH} was added to it.`)
        return true
      }

      let standing = 'no checks run on it'
      let ran: string[] = []
      let offered = checks !== null
      let left = MAX_ROUNDS
      function* checked(): Generator<unknown, boolean, any> {
        if (checks === null && files.workflows.length === 0) return true
        for (;;) {
          const waited = yield* reader.wait('setup', url, branch, (seen) => seen.latest.some((each) => !each.skipped))
          const seen: Seen = yield* reader.look('state', url, branch)
          const now = checksNow(seen)
          ran = [...new Set(seen.latest.filter((each) => !each.skipped).map((each) => each.name))]
          standing = checksLine(now.checks, now.failing, now.skipped) || 'the pull request is closed'
          if (now.checks === 'closed') return false
          if (waited.checks === 'missing' && !offered) {
            offered = true
            if (yield* offerChecks()) continue
          }
          if (!creating || left === 0 || (waited.checks !== 'failing' && now.checks !== 'failing')) return true
          left--
          const failing = now.failing.length > 0 ? now.failing : waited.failing
          yield* fix(`The checks of the pull request fail: ${failing.join(', ')}. Read them with \`gh pr checks ${url}\` and their logs, and fix the cause.`)
        }
      }

      for (;;) {
        if (!(yield* checked()) || !(yield* moved())) break
        yield* reviewOnce()
        if (creating && openFindings.length > 0 && left > 0) {
          left--
          yield* fix(findingsText(openFindings))
          continue
        }
        yield* publish()
      }
      const stale: boolean = yield* moved()

      const required = added
        ? 'require the check "checks" only after this pull request is merged'
        : ran.length > 0
          ? `require the checks seen on this pull request: ${ran.map((each) => `"${each}"`).join(', ')}`
          : "choose the project's own checks as the required ones"
      yield* title('Setup: done')
      return {
        pullRequest: url,
        checks: standing,
        openFindings: openFindings.length > 0 ? findingsText(openFindings) : '',
        crossReviewed: crossReviewed && !stale,
        notes: [...notes, lines.note].filter(Boolean),
        limits: [...limits].sort(),
        switches: [...switches].sort(),
        untracked: [...untracked].sort(),
        next: `Review and merge the pull request yourself. Then the feature run can start. Branch protection is what makes the checks required: switch it on at https://github.com/${start.name}/settings/branches, and ${required}.`,
      }
    }

    if (!isAbsolute(input.project)) return yield* stop('`project` takes the folder of the repository, as a full path. A T3 Code project id is not accepted.')
    function* removeFolder() {
      if (!scratch) return
      const folder = scratch
      scratch = ''
      yield* io('remove-folder', Schema.Void, () => removePrepared(folder))
    }
    function* cleanUp() {
      yield* removeFolder()
      yield* unmarkAll()
    }
    let stopping = false
    const beside = (message: string) => [message, markerNote()].filter(Boolean).join('\n')
    return yield* Effect.tapError(
      Effect.gen(function* () {
        try {
          const result = yield* flow()
          yield* cleanUp()
          return markerNote() ? { ...result, unremoved: markerNote() } : result
        } catch (error) {
          yield* cleanUp()
          if (error instanceof Stopped) {
            stopping = true
            return yield* stop(beside(error.message))
          }
          if (!markerNote()) throw error
          throw new Error(beside(String(error)), { cause: error })
        }
      }),
      (failure) =>
        Effect.gen(function* () {
          yield* cleanUp()
          if (!stopping && markerNote()) yield* stop(beside(String(failure)))
        }),
    )
  }),
)
