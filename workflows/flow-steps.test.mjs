import '../plugins/khubaib/lib/test-temp.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBranch, markDone, writePlanLists, writeSteps } from './outerkit-flow/machine.ts'
import { parseGrouping } from '../gate/steps.mjs'

const tmp = () => mkdtempSync(join(tmpdir(), 'flow-steps-'))
const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const branch = `feature/${work}-login`
const mail = ['a', 'example.test'].join('@')
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'a',
  GIT_AUTHOR_EMAIL: mail,
  GIT_COMMITTER_NAME: 'a',
  GIT_COMMITTER_EMAIL: mail,
})
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()

function project(files) {
  const origin = tmp()
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
  const root = tmp()
  execFileSync('git', ['clone', '-q', origin, root], { stdio: 'pipe' })
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  git(root, 'add', '-A')
  git(root, 'commit', '-qm', 'base')
  git(root, 'push', '-q', 'origin', 'HEAD:main')
  return root
}

test('the steps file the workflow writes is the one the acceptance checks read', async () => {
  const chunk = (command) => `# A\n\n## Acceptance criteria\n\n- a\n  check: ${command}\n`
  const root = project({
    'package.json': '{"scripts":{"test":"true","lint":"true"}}',
    [`${folder}/record.json`]: '{}',
    [`${folder}/tasks/01-a.md`]: chunk('echo one-ran'),
    [`${folder}/tasks/02-b.md`]: chunk('echo two-ran'),
  })
  const base = git(root, 'rev-parse', 'HEAD')
  await createBranch(root, branch, 'main')
  await writeSteps(root, branch, work, 'login', ['01-a', '02-b'])
  await writeSteps(root, branch, work, 'login', ['01-a', '02-b'])

  git(root, 'fetch', '-q', 'origin')
  git(root, 'checkout', '-q', '--detach', `origin/${branch}`)
  assert.equal(git(root, 'rev-list', '--count', `${base}..HEAD`), '1')
  assert.equal(git(root, 'worktree', 'list').split('\n').length, 1)

  const event = join(tmp(), 'event.json')
  const pull_request = { base: { sha: base, ref: 'main' }, head: { sha: git(root, 'rev-parse', 'HEAD'), ref: branch } }
  writeFileSync(event, JSON.stringify({ repository: { default_branch: 'main' }, pull_request }))
  const checks = join(dirname(fileURLToPath(import.meta.url)), '../gate/checks.mjs')
  const { status, stdout, stderr } = spawnSync(process.execPath, [checks], { cwd: root, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: event } })
  assert.equal(status, 0, `${stdout}${stderr}`)
  assert.match(stdout, /re-run, passed: echo one-ran[\s\S]*re-run, passed: echo two-ran/u)
})

test('the list of pull requests the workflow writes is the one the gate reads', async () => {
  const root = project({ 'a.txt': 'a\n' })
  const pullRequests = [
    { slug: 'login', title: 'Login', steps: [['01-a', '02-b'], ['03-c']] },
    { slug: 'logout', title: 'Logout', steps: [['04-d']] },
  ]
  const sha = await writePlanLists(root, branch, work, pullRequests)
  assert.equal(await writePlanLists(root, branch, work, pullRequests), sha)
  assert.equal(git(root, 'ls-remote', 'origin', `refs/heads/${branch}`).split('\t')[0], sha)
  const written = git(root, 'show', `${sha}:${folder}/pull-requests.json`)
  assert.deepEqual(parseGrouping(written), { login: ['01-a', '02-b', '03-c'], logout: ['04-d'] })
  const rows = ['01-a', '02-b', '03-c', '04-d'].map((name) => `| ${name} | todo |`)
  assert.equal(git(root, 'show', `${sha}:docs/plans/status/${work}.md`), ['| Chunk | Status |', '| --- | --- |', ...rows].join('\n'))
})

test('a list of pull requests of another shape is refused', () => {
  for (const text of ['{', '[]', 'null', '{}', '{"a":[]}', '{"a":["x"]}', '{"A b":["01-a"]}', '{"a":"01-a"}', '{"a":["01-a","01-a"]}', '{"a":["01-a"],"b":["01-a"]}']) {
    assert.throws(() => parseGrouping(text), text)
  }
})

test('a chunk with an issue line and no status line is left as it is', async () => {
  const chunk = '# A\n\nissue: DEMO-1\n'
  const root = project({ [`${folder}/tasks/01-a.md`]: chunk })
  await createBranch(root, branch, 'main')
  const before = git(root, 'ls-remote', 'origin', `refs/heads/${branch}`)
  await markDone(root, branch, work, ['01-a'])
  assert.equal(git(root, 'ls-remote', 'origin', `refs/heads/${branch}`), before)
})
