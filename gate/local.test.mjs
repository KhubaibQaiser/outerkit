import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import '../plugins/khubaib/lib/test-temp.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const tmp = () => mkdtempSync(join(tmpdir(), 'local-'))

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const slice = `feature/${work}-list`
const chunk = '01-list'
const stepsPath = `${folder}/prs/list.json`
const env = { ...process.env, HOME: tmp(), XDG_CONFIG_HOME: tmp(), OUTERKIT_STATE_DIR: tmp(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a' }

const git = (cwd, ...args) => {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env })
  assert.equal(result.status, 0, `${args.join(' ')}: ${result.stderr}`)
  return result.stdout.trim()
}

const put = (repo, path, text = 'a\n') => {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
  git(repo, 'add', '--', path)
}

const hook = (repo, script = join(here, 'pre-commit.sh')) => {
  const path = join(repo, '.git', 'hooks', 'pre-commit')
  writeFileSync(path, `#!/bin/sh\nexec "${script}"\n`)
  chmodSync(path, 0o755)
}

function commit(cwd, extra = {}) {
  const result = spawnSync('git', ['-C', cwd, 'commit', '--allow-empty', '-m', 'x'], { encoding: 'utf8', env: { ...env, ...extra } })
  return { passed: result.status === 0, said: result.stderr }
}

const passes = (cwd) => {
  const { passed, said } = commit(cwd)
  assert.ok(passed, said)
  assert.equal(said, '')
}

const refused = (cwd, ...patterns) => {
  const { passed, said } = commit(cwd)
  assert.ok(!passed, 'the commit went through')
  for (const pattern of patterns) assert.match(said, pattern)
}

function repository() {
  const repo = tmp()
  git(repo, 'init', '-q', '-b', 'main')
  put(repo, 'README.md')
  git(repo, 'commit', '-q', '-m', 'start')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  git(repo, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
  hook(repo)
  return repo
}

function sliceRepository() {
  const repo = repository()
  git(repo, 'switch', '-q', '-c', slice)
  put(repo, stepsPath, `{"steps":["${chunk}"]}\n`)
  git(repo, 'commit', '-q', '--no-verify', '-m', 'steps')
  return repo
}

const mark = (tree, planFolder = folder) => {
  const path = git(tree, 'rev-parse', '--path-format=absolute', '--git-path', 'outerkit-work.json')
  writeFileSync(path, JSON.stringify({ planFolder, role: 'builder', checkout: '.' }))
}

const threadTree = (repo, from = slice) => {
  const tree = join(tmp(), 'tree')
  git(repo, 'worktree', 'add', '-q', '-b', 't3code/abc123', tree, from)
  return tree
}

test('a commit outside a workflow branch and without a marker passes silently', () => {
  const repo = repository()
  put(repo, 'package.json', '{"scripts":{"lint":"false"}}\n')
  passes(repo)
  git(repo, 'switch', '-q', '-c', 'work/my-own-idea')
  put(repo, 'src/a.js')
  passes(repo)
})

test('on a pull request branch a file outside the stage is refused, with the file and the step', () => {
  const repo = sliceRepository()
  put(repo, 'src/a.js')
  passes(repo)
  put(repo, 'docs/plans/STATUS.md')
  refused(repo, /path-outside-stage: "docs\/plans\/STATUS\.md" is outside what the build stage may change/, /01-list/, /prs\/list\.json/)
})

test('a plan branch takes the files of its plan and refuses code', () => {
  const repo = repository()
  git(repo, 'switch', '-q', '-c', 'work/demo')
  put(repo, `${folder}/plan.md`)
  passes(repo)
  put(repo, 'src/a.js')
  refused(repo, /"src\/a\.js" is outside what the tasks stage may change/, /holds no step/)
})

test('a marked worktree is checked on any branch name', () => {
  const tree = threadTree(sliceRepository())
  mark(tree)
  put(tree, 'src/a.js')
  passes(tree)
  put(tree, 'docs/plans/STATUS.md')
  refused(tree, /"docs\/plans\/STATUS\.md"/, /01-list/)
})

test('a work with no plan folder has no stage to check', () => {
  const repo = repository()
  const tree = threadTree(repo, 'main')
  mark(tree, 'docs/plans/2026-01-02-setup-demo')
  put(tree, 'src/a.js')
  passes(tree)
})

test('what a merge brings in from main is not counted as the change', () => {
  const repo = sliceRepository()
  git(repo, 'switch', '-q', 'main')
  put(repo, 'docs/plans/STATUS.md')
  git(repo, 'commit', '-q', '-m', 'board')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  git(repo, 'switch', '-q', slice)
  git(repo, 'merge', '-q', '--no-commit', '--no-ff', 'main')
  passes(repo)
  put(repo, 'src/a.js')
  passes(repo)
})

test('a marker and a branch that name different work block the commit', () => {
  const repo = sliceRepository()
  mark(repo, 'docs/plans/2026-01-02-other')
  refused(repo, /gate fault/, /2026-01-02-other/, /This commit is blocked\./, /outerkit-work\.json.*delete that file/)
})

test('a fault blocks the commit and says how to repair it', () => {
  const broken = sliceRepository()
  mark(broken)
  writeFileSync(git(broken, 'rev-parse', '--path-format=absolute', '--git-path', 'outerkit-work.json'), '{')
  refused(broken, /gate fault/, /outerkit-work\.json/, /Repair or delete the marker file/)

  const noMain = sliceRepository()
  git(noMain, 'symbolic-ref', '-d', 'refs/remotes/origin/HEAD')
  git(noMain, 'update-ref', '-d', 'refs/remotes/origin/main')
  refused(noMain, /gate fault/, /git remote set-head origin --auto/)

  const noSteps = repository()
  git(noSteps, 'switch', '-q', '-c', slice)
  put(noSteps, 'src/a.js')
  refused(noSteps, /gate fault/, /prs\//, /made by hand takes a name/)
  assert.doesNotMatch(commit(noSteps).said, /outerkit clone|Every commit/)
})

test('a fault in the gate itself blocks every commit, outside a workflow too', () => {
  const copy = tmp()
  cpSync(here, join(copy, 'gate'), { recursive: true })
  cpSync(join(here, '..', 'plugins'), join(copy, 'plugins'), { recursive: true })
  const repo = repository()
  hook(repo, join(copy, 'gate', 'pre-commit.sh'))
  passes(repo)
  writeFileSync(join(copy, 'gate', 'local.mjs'), 'const x = (\n')
  refused(repo, /gate fault/, /Every commit in this repository/, /Update the outerkit clone/)
  rmSync(join(copy, 'gate', 'pre-commit.mjs'))
  refused(repo, /blocked/, /update the outerkit clone/)
})

test('without Node on the PATH the commit is blocked with the reason', () => {
  const repo = repository()
  const bin = tmp()
  const found = spawnSync('sh', ['-c', 'command -v git; command -v dirname; command -v sh'], { encoding: 'utf8' }).stdout.trim().split('\n')
  for (const tool of found) writeFileSync(join(bin, tool.split('/').pop()), `#!/bin/sh\nexec ${tool} "$@"\n`, { mode: 0o755 })
  const { passed, said } = commit(repo, { PATH: [bin].join(delimiter), GIT_EXEC_PATH: '' })
  assert.ok(!passed)
  assert.match(said, /Node/)
})

test("the project's lint runs where the path rule does, and its failure blocks", () => {
  const repo = repository()
  put(repo, 'package.json', '{"scripts":{"lint":"exit 1"}}\n')
  git(repo, 'commit', '-q', '--no-verify', '-m', 'lint')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  git(repo, 'switch', '-q', '-c', slice)
  put(repo, stepsPath, `{"steps":["${chunk}"]}\n`)
  git(repo, 'commit', '-q', '--no-verify', '-m', 'steps')
  git(repo, 'switch', '-q', 'main')
  put(repo, 'src/a.js')
  passes(repo)
  const tree = threadTree(repo)
  mark(tree)
  put(tree, 'src/a.js')
  refused(tree, /lint fails/)
})

test('the branch of the review fixes takes code and refuses the plan folder', () => {
  const repo = repository()
  git(repo, 'switch', '-q', '-c', `feature/${work}-review-fixes`)
  put(repo, `${folder}/prs/review-fixes.json`, '{"steps":[]}\n')
  put(repo, 'src/a.js')
  passes(repo)
  put(repo, `${folder}/plan.md`)
  refused(repo, /outside what the build stage may change/, /holds the fixes of the review/)
})

test('a marker left on the default branch names itself in the refusal', () => {
  const repo = repository()
  put(repo, `${folder}/plan.md`)
  git(repo, 'commit', '-q', '--no-verify', '-m', 'plan')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  mark(repo)
  put(repo, 'docs/plans/STATUS.md')
  refused(repo, /path-outside-stage/, /outerkit-work\.json.*delete that file/)
})

test('a branch that adds two steps files for its work is a fault', () => {
  const tree = threadTree(sliceRepository())
  mark(tree)
  put(tree, `${folder}/prs/other.json`, `{"steps":["${chunk}"]}\n`)
  refused(tree, /gate fault/, /more than one steps file/)
})

test("a marked worktree may not change the check's own files", () => {
  const tree = threadTree(sliceRepository())
  mark(tree)
  put(tree, 'gate/paths.mjs')
  refused(tree, /control-path-touched: "gate\/paths\.mjs"/)
})

test('a package change passes only with the decision note on the default branch', () => {
  const manifest = (dependencies) => `${JSON.stringify({ dependencies }, null, 2)}\n`
  const start = (note) => {
    const repo = repository()
    put(repo, 'package.json', manifest({ zod: '3.0.0' }))
    if (note) put(repo, `${folder}/decisions/01-zod.md`, '# Decision\n\nChosen: zod@3.1.0\n')
    git(repo, 'commit', '-q', '--no-verify', '-m', 'base')
    git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
    git(repo, 'switch', '-q', '-c', slice)
    put(repo, stepsPath, `{"steps":["${chunk}"]}\n`)
    put(repo, 'package.json', manifest({ zod: '3.1.0' }))
    return repo
  }
  passes(start(true))
  refused(start(false), /"package\.json" is outside/)
})

test('of two plans with one name the one the commit changes is the work, else the latest', () => {
  const repo = repository()
  put(repo, 'docs/plans/2026-01-01-demo/plan.md')
  put(repo, `${folder}/plan.md`)
  git(repo, 'commit', '-q', '--no-verify', '-m', 'plans')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  git(repo, 'switch', '-q', '-c', 'work/demo')
  put(repo, 'src/a.js')
  refused(repo, new RegExp(`tasks stage of ${work},`))
  git(repo, 'rm', '-qf', 'src/a.js')
  put(repo, 'docs/plans/2026-01-01-demo/plan.md', 'b\n')
  passes(repo)
})

test('a new plan folder that is not staged does not count', () => {
  const repo = repository()
  git(repo, 'switch', '-q', '-c', 'work/demo')
  mkdirSync(join(repo, folder), { recursive: true })
  writeFileSync(join(repo, folder, 'plan.md'), 'a\n')
  put(repo, 'src/a.js')
  passes(repo)
})

test('the default branch is the one origin/HEAD names', () => {
  const repo = sliceRepository()
  git(repo, 'update-ref', 'refs/remotes/origin/trunk', 'HEAD')
  git(repo, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk')
  git(repo, 'update-ref', '-d', 'refs/remotes/origin/main')
  put(repo, 'src/a.js')
  refused(repo, /gate fault/, /steps file/)
})
