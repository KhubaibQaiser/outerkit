import { asking, brief, closedRule, facts, findingsReturn, install, need, noFiles, noKeys, owner, person, reviewRules, agentFilesAreData, changedSince, lineReturns, lineRules, ownInstructions, reviewerLine } from './brief-parts.ts'
import type { Answer, ReviewLine } from './briefs.ts'

type Setup = { work: string; answers: readonly Answer[] }
export type SetupPlanInput = Setup & { request?: string; files: readonly string[]; findings?: string }
export type SetupBuilderInput = Setup & {
  commands: readonly string[]
  scripts: readonly string[]
  defaultBranch: string
  packageManager: string
  findings?: string
  clashes?: { folder: string; files: readonly string[] }
  leftOut?: readonly string[]
}
export type SetupReviewInput = Setup & { commands: readonly string[]; scripts: readonly string[]; defaultBranch: string; branch: string; reviewedBefore?: string }
export type SetupPrInput = Setup & { branch: string; title: string; commands: readonly string[]; result: string; crossReviewed: boolean; line?: ReviewLine | null; earlierLine?: string }

const unforced = '`--force` or `--legacy-peer-deps`'
const noLint = 'No lint disable of any kind.'
const common = ({ work, answers }: Setup) => ({ work, statusFile: null, statusBoard: null, answers })
const block = (lines: readonly string[]) => lines.join('\n')

export function setupPlanBrief(input: SetupPlanInput): string {
  return brief(common(input), {
    role: 'setup planner',
    inPlan: false,
    goal: 'The repository has no app yet. Agree with the person what to set up, and name the exact commands that create it. Build nothing.',
    inputs: ['What the app is for, if the person said, below.', `Files at the root of the repository: ${input.files.join(', ') || 'none'}`],
    files: noFiles,
    rules: [
      owner,
      'First the shape of the project, as choices of the person: one app or a monorepo, which parts it has (web, API, mobile) and how the code is organised. Offer only what makes sense for what the app is for, so when you do not know that, ask what the app is for before anything else.',
      'Setup creates JavaScript and TypeScript projects only. When the person wants another language, name it in `otherLanguage` and return `done` false with no command and no question.',
      'For a monorepo, use an official starter that creates one and is a command as described below. When none fits, say so and ask what to do instead: never put a monorepo together by hand. The package scripts the checks run are those of the root `package.json`, so name scripts that run every app from there.',
      'Then the framework, language, test tool and how the app runs, and the package manager (npm or pnpm), are the person\'s choices: ask them, each with `decision` true, two or more options with pros and cons and your recommendation. Say in the `why` of the package manager question that setup covers npm and pnpm only. `done` stays false until each is answered.',
      asking,
      'At most 4 questions a round, building on the answers so far.',
      facts('your summary'),
      noKeys,
      'The commands run exactly as written, unattended, in a new, empty folder. One command per line: the framework\'s official starter as `npx --yes create-<name>@<exact version> . <long options>`, which creates into the current folder, or a package install (`npm install` or `pnpm add`) from the default registry. Every package has an exact version, never `@latest`. No chaining, no pipes, no other registry, no other command. Give the starter every option it would otherwise ask about.',
      `Check in the registry that the versions fit each other and the Node version on this machine. Never ${unforced}.`,
      'A command you are unsure of is a question and stays out until answered.',
    ],
    returns: [
      '`done`: true only when every choice is answered and the commands are complete.',
      '`summary`: what gets set up, in a few sentences.',
      '`packageManager`: `npm` or `pnpm`.',
      '`otherLanguage`: the language the person wants when it is neither JavaScript nor TypeScript; else an empty string.',
      '`commands`: the command lines, in order.',
      '`scripts`: the names of the package scripts the checks on GitHub run, for example lint, test, build; the builder adds the ones the starter leaves out.',
    ],
    stop: 'the commands are complete, or each open choice is in `questions`.',
    data: [
      ...(input.request ? [['What the app is for', input.request] as [string, string]] : []),
      ...(input.findings ? [['What to change', input.findings] as [string, string]] : []),
    ],
  })
}

export function setupBuilderBrief(input: SetupBuilderInput): string {
  const clashes = input.clashes
  return brief(common(input), {
    role: 'setup builder',
    inPlan: false,
    goal: 'Finish the setup of the app until it starts, tests and builds.',
    inputs: [
      'The commands the person approved, below. The workflow ran them, copied the result into your worktree and committed it, as the first commit of the branch.',
      `The checks on GitHub will run these package scripts of the root \`package.json\`, so each must exist there and pass: ${input.scripts.join(', ')}.`,
      ...(input.findings ? ['What to fix, below: fix each point, or say in `summary` why it is wrong.'] : []),
    ],
    files: [
      'Any file in your worktree that the setup needs, but:',
      closedRule('Not these, except the dependency files and the lint and test configuration that the approved commands or your added test need:'),
      'Nothing under `.github/` or `.outerkit/`: the workflow writes those.',
    ],
    rules: [
      'This is the setup pull request. Change only what setting up the app needs and build no feature.',
      'The workflow has run the approved commands: run none of them again, and add what they leave out, such as a test script and a first test.',
      ...(input.findings
        ? []
        : [
            'First install what the lock file lists, frozen, and see that `.gitignore` covers `node_modules` before your first commit. Never bypass the commit guard: a file it refuses stays out, and is named in `summary`.',
          ]),
      ...(clashes
        ? ['The copy overwrote nothing. For each file listed below, keep what the repository\'s own file has, add what the app needs from the one in the output folder, and say so in `summary`.']
        : []),
      install,
      ...(input.packageManager === 'pnpm' ? ['`package.json` names the pnpm version in `packageManager`, which the checks on GitHub read: keep that field.'] : []),
      'Add or upgrade no package yourself. When an answer names another package or version, return it in `installs`, `done` false, and stop; once it is installed, commit what the install changed as they are.',
      'Replace the starter\'s demo page with a plain one that follows the rules of the project and of the commit guard, and remove demo pictures nothing uses.',
      'Prove it: run each of the scripts above, then start each app that runs on its own, see it answer and stop it.',
      ...(input.leftOut?.length ? ['The person left these out of the commit, listed below. Never commit them again, under any name. When the app cannot work without one, say so in a question.'] : []),
      `Never use ${unforced}, and weaken no check or lint rule of the starter. When packages conflict, return \`done\` false and a question that names a version satisfying both.`,
      noLint,
      `${owner} What the approved starter writes as it is, is no decision. Any other open choice comes back as a question: never decide it alone.`,
      asking,
      noKeys,
      'Commit on the current branch, by the repository\'s commit rules. Do not push, open a pull request or merge.',
      person,
    ],
    returns: [
      '`done`: true only when the app starts, each script passes and the work is committed.',
      '`summary`: what you added, and every file you left out.',
      '`tests`: one string per command you ran: the command and its real result.',
      '`installs`: each package an answer chose that is not installed yet, as `name@version`; an empty list if none.',
    ],
    stop: 'the app starts and each script passes, or you cannot get there: then return `done` false.',
    data: [
      ['The approved commands', block(input.commands)],
      ...(input.leftOut?.length ? [['Files the person left out', block(input.leftOut)] as [string, string]] : []),
      ...(input.findings ? [['What to fix', input.findings] as [string, string]] : []),
      ...(clashes
        ? ([
            ['The folder with the output of the commands', need(clashes.folder, 'clashes.folder')],
            ['Files the copy did not overwrite', block(clashes.files)],
          ] as [string, string][])
        : []),
    ],
  })
}

export function setupReviewBrief(input: SetupReviewInput): string {
  const range = `origin/${input.defaultBranch}...origin/${input.branch}`
  return brief(common(input), {
    role: 'reviewer of the setup',
    inPlan: false,
    goal: 'Find the defects in the setup before the person is asked to merge it.',
    inputs: ['The commands the person approved, below.', `The package scripts the checks run: ${input.scripts.join(', ') || 'none'}.`],
    files: noFiles,
    rules: [
      `Run \`git fetch origin\` and read \`git log --reverse ${range}\`. You may run the tests and the app.`,
      ...changedSince(input.reviewedBefore),
      ownInstructions(`origin/${input.defaultBranch}`),
      agentFilesAreData,
      'The workflow committed the output of the approved commands as the first commit of the branch: read it for anything that is not approved, such as another package, another source or a script that runs on install. Read every later commit in full.',
      ...reviewRules('a defect: anything beyond setting up the app, a dependency no approved command brings, a check or lint rule set weaker than the starter\'s own, a script that does not pass, a secret, a workaround or a lint disable.'),
      'Replacing the starter\'s demo page with a plain one and removing unused demo pictures is setup. What the approved starter writes as it is, is no decision. `.outerkit/tracker.json` and `.github/workflows/ci.yml` are written by the workflow from what the person approved.',
      `Do not comment on, approve or merge anything. ${person}`,
    ],
    returns: [...findingsReturn('file and line'), ...lineReturns],
    stop: 'you have checked the whole difference.',
    data: [['The approved commands', block(input.commands) || 'none']],
  })
}

export function setupPrBrief(input: SetupPrInput): string {
  return brief(common(input), {
    role: 'PR handler',
    inPlan: false,
    goal: `Open the setup pull request of the branch ${input.branch}, with the title "${input.title}", ready for review.`,
    inputs: [`The branch: ${input.branch}`, 'The approved commands and the result of the review, below.'],
    files: noFiles,
    rules: [
      `The branch ${input.branch} is on origin already: push nothing. Run \`git fetch origin\` and read \`origin/${input.branch}\`.`,
      `Open one pull request with \`gh pr create --head ${input.branch} --base <default branch> --title <the title> --body-file <a file outside the repository>\`. If one is open for the branch, update its text instead, and return that one.`,
      'Follow the repository\'s pull request template if it has one.',
      ...lineRules(input.line, input.earlierLine),
      'The result of an earlier review in the text is replaced by this one.',
      'The text says what is set up, lists the approved commands, names every file the workflow wrote and every file left out, and gives the result of the review.',
      ...(input.crossReviewed ? [] : ['The text also says "not cross-reviewed": the reviewer is from the same vendor as the builder.']),
      'Never write a result you were not given or did not see yourself.',
      `Never merge, approve or close a pull request. ${person}`,
    ],
    returns: [
      '`done`: true only when the pull request is open.',
      '`url`: its link. `number`: its number. `head`: its head branch.',
      '`summary`: what you did, or why you could not.',
    ],
    stop: 'the pull request is open, or a command fails: then return the exact message and try no way around it.',
    data: [['The approved commands', block(input.commands) || 'none'], ['The result of the review', need(input.result, 'result')], ...(input.line ? [reviewerLine(input.line)] : [])],
  })
}
