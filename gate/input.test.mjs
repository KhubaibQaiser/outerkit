import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, chmodSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import '../plugins/khubaib/lib/test-temp.mjs'
import { createBranch, markDone, writePlanLists, writeSteps } from '../workflows/outerkit-flow/machine.ts'

const here = dirname(fileURLToPath(import.meta.url))
const tmp = () => mkdtempSync(join(tmpdir(), 'gate-input-'))
const run = promisify(execFile)

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const chunk = '01-login-form'
const chunkFile = `${folder}/tasks/${chunk}.md`
const statusFile = `docs/plans/status/${work}.md`
const marker = '<!-- outerkit-record -->'

const whats = ['alignment', 'plan', 'chunks']
const approvals = (count) =>
  whats.slice(0, count).map((what, index) => ({ what, answeredBy: 'T3 Code Desktop', at: `2026-01-02T0${index}:00:00Z` }))
const planRecord = JSON.stringify({ v: 1, work, kind: 'plan', stage: 'tasks', approvals: approvals(2), run: 'run-1' })
const chunkRecord = JSON.stringify({ v: 1, work, kind: 'chunk', pr: 8, chunk, stage: 'build', approvals: approvals(3), run: 'run-1' })
const status = (state) => `## ${chunk}\nStatus: ${state}\n`
const chunkText = (state) => `# Login form\n\nStatus: ${state}\n`

const mail = ['a', 'example.test'].join('@')
const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'a',
  GIT_AUTHOR_EMAIL: mail,
  GIT_COMMITTER_NAME: 'a',
  GIT_COMMITTER_EMAIL: mail,
}
const gitIn = (cwd) => (...args) => execFileSync('git', args, { cwd, env: gitEnv, encoding: 'utf8' }).trim()

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    const target = join(cwd, path)
    if (content === null) rmSync(target)
    else {
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, content)
    }
  }
}

const planBase = { 'src/login.ts': 'old\n', 'README.md': 'readme\n' }
const buildBase = {
  ...planBase,
  [`${folder}/record.json`]: planRecord,
  [chunkFile]: chunkText('building'),
  [statusFile]: status('building'),
  [`${folder}/pull-requests.json`]: `{"login":["${chunk}"]}\n`,
}
const planChange = {
  [`${folder}/record.json`]: planRecord,
  [`${folder}/plan.md`]: '# Plan\n',
  [chunkFile]: chunkText('todo'),
  [statusFile]: status('todo'),
  [`${folder}/pull-requests.json`]: `{"login":["${chunk}"]}\n`,
}
const stepsPath = `${folder}/prs/login.json`
const stepsOf = (...steps) => `${JSON.stringify({ steps })}\n`
const workflowRef = `feature/${work}-login`
const buildChange = { 'src/login.ts': 'new\n', [chunkFile]: chunkText('done'), [statusFile]: status('done'), [stepsPath]: stepsOf(chunk) }

function repos(base, change, { prepare } = {}) {
  const origin = tmp()
  const inOrigin = gitIn(origin)
  inOrigin('init', '-q', '-b', 'main')
  write(origin, base)
  inOrigin('add', '-A')
  inOrigin('commit', '-qm', 'base')
  inOrigin('checkout', '-qb', 'topic')
  write(origin, change)
  prepare?.(origin, inOrigin)
  inOrigin('add', '-A')
  inOrigin('commit', '-qm', 'head', '--allow-empty')
  const head = inOrigin('rev-parse', 'HEAD')
  inOrigin('checkout', '-q', 'main')
  const clone = tmp()
  gitIn(clone)('clone', '-q', '--single-branch', '--branch', 'main', `file://${origin}`, '.')
  const ref = stepsPath in change ? workflowRef : 'topic'
  return { origin, clone, head, ref, base: inOrigin('rev-parse', 'main'), inOrigin }
}

const comment = (body, association = 'OWNER', login = 'owner') => ({ body, author_association: association, user: { login } })
const marked = (record, association, login) => comment(`${marker}\n${record}\n`, association, login)
const granted = (permission) => () => ({ body: JSON.stringify({ permission, role_name: permission }) })
const asksPermission = /^\/repos\/owner\/name\/collaborators\/([^/]+)\/permission$/u

async function api(answer, permit, reviews) {
  const seen = []
  const server = createServer((request, response) => {
    seen.push({ url: request.url, authorization: request.headers.authorization })
    const { pathname, searchParams } = new URL(request.url, 'http://x')
    const asked = asksPermission.exec(pathname)
    const { status: code = 200, body } = asked
      ? permit(decodeURIComponent(asked[1]))
      : pathname.endsWith('/reviews')
        ? pages(reviews)(Number(searchParams.get('page')))
        : answer(Number(searchParams.get('page')))
    response.writeHead(code, { 'content-type': 'application/json' })
    response.end(body)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() }
}

const pages = (comments) => (page) => ({ body: JSON.stringify(comments.slice((page - 1) * 100, page * 100)) })

async function build(repo, { comments = [], answer = pages(comments), permit = granted('admin'), reviews = [], author = 'owner', ownerType = 'User', event = {}, env = {} } = {}) {
  const server = await api(answer, permit, reviews)
  const scratch = tmp()
  const eventPath = join(scratch, 'event.json')
  const out = join(scratch, 'pr.json')
  const payload = {
    pull_request: { number: 8, head: { sha: repo.head, ref: repo.ref }, base: { sha: repo.base, ref: 'main' }, user: { login: author } },
    repository: { default_branch: 'main', owner: { login: 'owner', type: ownerType } },
    ...event,
  }
  writeFileSync(eventPath, JSON.stringify(payload))
  const child = run(process.execPath, [join(here, 'input.mjs'), out], {
    cwd: repo.clone,
    env: {
      ...gitEnv,
      GITHUB_EVENT_PATH: eventPath,
      GITHUB_REPOSITORY: 'owner/name',
      GITHUB_API_URL: server.url,
      GITHUB_TOKEN: 'test-token',
      ...env,
    },
  })
  const result = await child.then(
    ({ stdout, stderr }) => ({ status: 0, stdout, stderr }),
    ({ code, stdout, stderr }) => ({ status: code, stdout, stderr }),
  )
  server.close()
  const input = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null
  return { ...result, input, out, seen: server.seen }
}

async function gateOn(repo, options) {
  const built = await build(repo, options)
  assert.equal(built.status, 0, built.stderr)
  const result = await run(process.execPath, [join(here, 'gate.mjs'), 'check', '--pr', built.out], {
    env: { ...process.env, OUTERKIT_STATE_DIR: tmp() },
  }).then(
    ({ stdout }) => ({ status: 0, stdout }),
    ({ code, stdout }) => ({ status: code, stdout }),
  )
  return { ...result, input: built.input }
}

const faulted = ({ status, stderr, input }, label) => {
  assert.equal(status, 2, `${label}: ${stderr}`)
  assert.match(stderr, /^gate fault: /u, label)
  assert.equal(input, null, label)
}

const entry = (input, path) => input.files.find((file) => file.path === path)

test('a plan PR takes its work from the files and its record from its own plan folder', async () => {
  const repo = repos(planBase, planChange)
  const result = await gateOn(repo)
  assert.equal(result.status, 0, result.stdout)
  assert.deepEqual(result.input.pr, { number: 8, head: repo.head, work, chunks: [], stepsFile: null })
  assert.equal(result.input.record, planRecord)
  assert.deepEqual(result.input.base, { record: null, notes: [], chunks: [], status: null, grouping: null, mode: null, built: [] })
  assert.equal(result.input.allowance, null)
})

test('a chunk PR is refused until its record is on it, then passes with no new commit', async () => {
  const repo = repos(buildBase, buildChange)
  const before = await gateOn(repo)
  assert.equal(before.status, 1)
  assert.match(before.stdout, /^no-record-no-allowance: /u)
  const after = await gateOn(repo, { comments: [comment('LGTM'), marked(chunkRecord)] })
  assert.equal(after.status, 0, after.stdout)
  assert.deepEqual(after.input.pr, { number: 8, head: repo.head, work, chunks: [chunk], stepsFile: stepsPath })
  assert.equal(after.input.base.record, planRecord)
  assert.equal(after.input.record.trim(), chunkRecord)
})

test('a chunk PR cannot supply its own plan record', async () => {
  const repo = repos(buildBase, { ...buildChange, [`${folder}/record.json`]: planRecord.replace('run-1', 'run-2') })
  const result = await gateOn(repo, { comments: [marked(chunkRecord)] })
  assert.equal(result.input.base.record, planRecord)
  assert.equal(result.status, 1)
  assert.match(result.stdout, /path-outside-stage: .*record\.json/u)
})

test('only a marked comment from the owner, a member or a collaborator counts', async () => {
  const repo = repos(buildBase, buildChange)
  for (const association of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    const { input } = await build(repo, { comments: [marked(chunkRecord, association)] })
    assert.equal(input.record?.trim(), chunkRecord, association)
  }
  for (const other of [
    marked(chunkRecord, 'CONTRIBUTOR'),
    marked(chunkRecord, 'NONE'),
    comment(chunkRecord),
    comment(`> ${marker}\n${chunkRecord}`),
    comment(`text\n${marker}\n${chunkRecord}`),
    comment(`${marker} draft\n${chunkRecord}`),
  ]) {
    const { input } = await build(repo, { comments: [other] })
    assert.equal(input.record, null, other.body)
  }
  const windows = await build(repo, { comments: [comment(`${marker}\r\n${chunkRecord}\r\n`)] })
  assert.equal(windows.input.record.trim(), chunkRecord)
})

test('comments are read across pages, with the token', async () => {
  const repo = repos(buildBase, buildChange)
  const comments = [...Array.from({ length: 100 }, () => comment('x')), marked(chunkRecord)]
  const { input, seen } = await build(repo, { comments })
  assert.equal(input.record.trim(), chunkRecord)
  assert.deepEqual(
    seen.map(({ url }) => url),
    [
      ...[1, 2].map((page) => `/repos/owner/name/issues/8/comments?per_page=100&page=${page}`),
      '/repos/owner/name/collaborators/owner/permission',
    ],
  )
  assert.ok(seen.every(({ authorization }) => authorization === 'Bearer test-token'))
})

test('two marked comments are a fault', async () => {
  const repo = repos(buildBase, buildChange)
  faulted(await build(repo, { comments: [marked(chunkRecord), marked(chunkRecord)] }), 'two records')
})

test('an API answer that fails, is cut off, is empty or has the wrong shape is a fault', async () => {
  const repo = repos(buildBase, buildChange)
  for (const [label, answer] of Object.entries({
    'status 500': () => ({ status: 500, body: '[]' }),
    'status 403': () => ({ status: 403, body: '{"message":"no"}' }),
    'cut off': () => ({ body: '[{"body":' }),
    empty: () => ({ body: '' }),
    'not a list': () => ({ body: '{}' }),
    'not comments': () => ({ body: '[1]' }),
    'a second page that fails': (page) =>
      page === 1 ? pages(Array.from({ length: 100 }, () => comment('x')))(1) : { status: 502, body: '' },
    'pages that never end': () => pages(Array.from({ length: 100 }, () => comment('x')))(1),
  })) {
    faulted(await build(repo, { answer }), label)
  }
  for (const body of ['{}', '[1]']) {
    assert.match((await build(repo, { answer: () => ({ body }) })).stderr, /not a list of comments/u, body)
  }
  faulted(await build(repo, { env: { GITHUB_API_URL: 'http://127.0.0.1:1' } }), 'no server')
})

test('a fetch that fails, a missing commit or an empty change is a fault, never an empty list', async () => {
  const repo = repos(buildBase, buildChange)
  const pr = { number: 8, head: { sha: repo.head, ref: repo.ref }, base: { sha: repo.base, ref: 'main' } }
  const absent = 'b'.repeat(40)
  faulted(await build(repo, { event: { pull_request: { ...pr, head: { sha: absent, ref: repo.ref } } } }), 'head not there')
  faulted(await build(repo, { event: { pull_request: { ...pr, base: { sha: absent, ref: 'main' } } } }), 'base not there')
  faulted(await build(repo, { event: { pull_request: { ...pr, head: { sha: repo.base, ref: repo.ref } } } }), 'no change')
  faulted(await build(repos(buildBase, {})), 'empty commit')
  const unfetched = repos(buildBase, buildChange)
  rmSync(unfetched.origin, { recursive: true })
  const gone = await build(unfetched)
  faulted(gone, 'origin gone')
  assert.match(gone.stderr, /git fetch failed/u)
  const noGit = await build(repo, { env: { PATH: tmp() } })
  faulted(noGit, 'no git')
  assert.match(noGit.stderr, /git fetch did not finish \(ENOENT\)/u)
})

test('an event that is not a pull request into the default branch is a fault', async () => {
  const repo = repos(buildBase, buildChange)
  const pr = { number: 8, head: { sha: repo.head, ref: repo.ref }, base: { sha: repo.base, ref: 'main' } }
  for (const [label, event] of Object.entries({
    'another base branch': { pull_request: { ...pr, base: { sha: repo.base, ref: 'topic' } } },
    'no pull request': { pull_request: undefined },
    'no default branch': { repository: {} },
    'a head that is not a commit id': { pull_request: { ...pr, head: { sha: '--upload-pack=x' } } },
    'a head that is a branch name': { pull_request: { ...pr, head: { sha: 'topic' } } },
    'a base that is a branch name': { pull_request: { ...pr, base: { sha: 'main', ref: 'main' } } },
    'no head branch': { pull_request: { ...pr, head: { sha: repo.head } } },
    'a number that is not one': { pull_request: { ...pr, number: '8' } },
  })) {
    faulted(await build(repo, { event }), label)
  }
  faulted(await build(repo, { env: { GITHUB_EVENT_PATH: join(tmp(), 'none') } }), 'no event file')
})

test('the change is measured from the merge base, so later commits on the base are not the PR', async () => {
  const repo = repos(buildBase, buildChange)
  write(repo.origin, { 'gate/later.mjs': 'x\n' })
  repo.inOrigin('add', '-A')
  repo.inOrigin('commit', '-qm', 'later')
  gitIn(repo.clone)('pull', '-q')
  const { input } = await build({ ...repo, base: repo.inOrigin('rev-parse', 'main') })
  assert.deepEqual(input.files.map(({ path }) => path).sort(), [chunkFile, statusFile, stepsPath, 'src/login.ts'].sort())
})

test('two merge bases are a fault', async () => {
  const repo = repos(buildBase, buildChange)
  const git = repo.inOrigin
  git('checkout', '-qb', 'left', 'main')
  write(repo.origin, { left: '1\n' })
  git('add', '-A')
  git('commit', '-qm', 'left')
  git('checkout', '-qb', 'right', 'main')
  write(repo.origin, { right: '1\n' })
  git('add', '-A')
  git('commit', '-qm', 'right')
  git('checkout', '-qb', 'cross', 'left')
  git('merge', '-q', '--no-edit', 'right')
  git('checkout', '-q', 'right')
  git('merge', '-q', '--no-edit', 'left')
  const base = git('rev-parse', 'right')
  const head = git('rev-parse', 'cross')
  git('checkout', '-q', 'main')
  git('update-ref', 'refs/heads/main', base)
  gitIn(repo.clone)('fetch', '-q', 'origin')
  faulted(await build({ ...repo, base, head }), 'criss-cross')
})

test('odd names arrive whole, and a rename shows both paths', async () => {
  const names = ['a b.txt', 'quote"\'.txt', 'line\nbreak.txt', 'ünïcode-日本.txt', '-dash', '$(x).txt']
  const repo = repos(
    { 'old name.txt': 'same content\n'.repeat(5) },
    { 'old name.txt': null, 'new name.txt': 'same content\n'.repeat(5), ...Object.fromEntries(names.map((name) => [name, name])) },
  )
  const { input } = await build(repo)
  assert.deepEqual(input.files.map(({ path }) => path).sort(), ['old name.txt', 'new name.txt', ...names].sort())
  assert.equal(entry(input, 'old name.txt').head, null)
  assert.equal(entry(input, 'new name.txt').base, null)
  assert.equal(entry(input, 'line\nbreak.txt').head, 'line\nbreak.txt')
})

test('mode changes, symlinks, submodules and binary files are visible', async () => {
  const repo = repos(
    { 'run.sh': 'x\n', 'was-file': 'x\n' },
    { 'was-file': null, image: Buffer.from([0xff, 0x00, 0xfe]) },
    {
      prepare: (origin, git) => {
        chmodSync(join(origin, 'run.sh'), 0o755)
        symlinkSync('run.sh', join(origin, 'link'))
        symlinkSync('run.sh', join(origin, 'was-file'))
        git('update-index', '--add', '--cacheinfo', `160000,${'c'.repeat(40)},sub`)
        mkdirSync(join(origin, 'sub'))
      },
    },
  )
  const { input, stderr } = await build(repo)
  assert.ok(input, stderr)
  assert.equal(entry(input, 'run.sh').mode, '100755')
  assert.equal(entry(input, 'link').mode, '120000')
  assert.equal(entry(input, 'link').head, 'run.sh')
  assert.equal(entry(input, 'was-file').mode, '120000')
  assert.equal(entry(input, 'sub').mode, '160000')
  assert.equal(entry(input, 'sub').head, `Subproject commit ${'c'.repeat(40)}`)
  assert.match(entry(input, 'image').head, /^not UTF-8: [0-9a-f]{40}$/u)
})

test('a submodule is visible when the base asks git to ignore it', async () => {
  const gitmodules = '[submodule "sub"]\n\tpath = sub\n\turl = x\n\tignore = all\n'
  const repo = repos(
    { '.gitmodules': gitmodules },
    {},
    {
      prepare: (origin, git) => {
        git('update-index', '--add', '--cacheinfo', `160000,${'c'.repeat(40)},sub`)
        mkdirSync(join(origin, 'sub'))
      },
    },
  )
  const { input, stderr } = await build(repo)
  assert.ok(input, stderr)
  assert.equal(entry(input, 'sub').mode, '160000')
})

test('a path that is not UTF-8 is a fault', async () => {
  const repo = repos({ a: 'x\n' }, {})
  const git = repo.inOrigin
  const at = (args, input) => execFileSync('git', args, { cwd: repo.origin, env: gitEnv, input, encoding: 'utf8' }).trim()
  git('checkout', '-q', 'topic')
  const blob = at(['hash-object', '-w', '--stdin'], 'x')
  at(['update-index', '--index-info'], Buffer.concat([Buffer.from(`100644 ${blob}\tbad`), Buffer.from([0xff, 0x0a])]))
  git('commit', '-qm', 'bad name')
  const head = git('rev-parse', 'HEAD')
  git('checkout', '-qf', 'main')
  const result = await build({ ...repo, head })
  faulted(result, 'bad path')
  assert.match(result.stderr, /a path is not UTF-8/u)
})

test('the head of the PR stays data: nothing of it lands in the working folder or runs', async () => {
  const repo = repos(planBase, {
    'gate/gate.mjs': 'process.exit(0)\n',
    'gate/check.mjs': 'process.exit(0)\n',
    '.gitattributes': '*.txt filter=evil diff=evil\n',
    'a.txt': 'x\n',
  })
  const { input, stderr } = await build(repo)
  assert.ok(input, stderr)
  const git = gitIn(repo.clone)
  assert.equal(git('rev-parse', 'HEAD'), repo.base)
  assert.equal(git('status', '--porcelain'), '')
  assert.ok(!existsSync(join(repo.clone, 'gate')) && !existsSync(join(repo.clone, 'a.txt')))
  assert.equal(entry(input, 'gate/gate.mjs').head, 'process.exit(0)\n')
})

test('the work and steps come from the steps file, and a record that disagrees is refused', async () => {
  const repo = repos(buildBase, buildChange)
  for (const over of [{ chunk: '02-other' }, { work: '2026-01-02-other' }]) {
    const record = JSON.stringify({ ...JSON.parse(chunkRecord), ...over })
    const result = await gateOn(repo, { comments: [marked(record)] })
    assert.deepEqual([result.input.pr.work, result.input.pr.chunks], [work, [chunk]], record)
    assert.equal(result.status, 1)
  }
})

test('without a steps file a PR holds no step: the record names no more than the work of a plan', async () => {
  const repo = repos(buildBase, { 'src/login.ts': 'new\n' })
  const named = await gateOn(repo, { comments: [marked(chunkRecord)] })
  assert.deepEqual([named.input.pr.work, named.input.pr.chunks], [null, []])
  assert.equal(named.status, 1, named.stdout)
  const bare = await build(repo)
  assert.deepEqual([bare.input.pr.work, bare.input.pr.chunks, bare.input.record], [null, [], null])
  for (const record of ['not json', '"text"', 'null', JSON.stringify({ work: '../x', chunk: '../y' })]) {
    const result = await gateOn(repo, { comments: [marked(record)] })
    assert.deepEqual([result.input.pr.work, result.input.pr.chunks], [null, []], record)
    assert.equal(result.status, 1, record)
  }
})

test('a PR on a work with a plan record and no steps file belongs to none, whatever chunk files it changes', async () => {
  for (const change of [{ [`${folder}/plan.md`]: '# other\n' }, { [chunkFile]: chunkText('done') }]) {
    const { input } = await build(repos(buildBase, change))
    assert.deepEqual([input.pr.work, input.pr.chunks, input.record], [null, [], null])
  }
})

test('a workflow branch without its own steps file is a fault', async () => {
  const { [stepsPath]: _, ...unlisted } = buildChange
  for (const [label, change] of Object.entries({
    'no file': unlisted,
    'the file of another branch': { ...unlisted, [`${folder}/prs/logout.json`]: stepsOf(chunk) },
  })) {
    const result = await build({ ...repos(buildBase, change), ref: workflowRef }, { comments: [marked(chunkRecord)] })
    faulted(result, label)
    assert.match(result.stderr, /holds no docs\/plans\/<work>\/prs\/<name>\.json/u, label)
  }
})

test('a steps file that cannot be read as written is a fault', async () => {
  for (const text of ['{', '{"steps":[]}', '{"steps":["login"]}', `{"steps":["${chunk}","${chunk}"]}`]) {
    const result = await build(repos(buildBase, { ...buildChange, [stepsPath]: text }))
    faulted(result, text)
    assert.match(result.stderr, /prs\/login\.json is not a steps file/u)
  }
})

test('each step is read from the base, in the order of the file', async () => {
  const other = `${folder}/tasks/02-other.md`
  const change = { ...buildChange, [stepsPath]: stepsOf('02-other', chunk, '03-social') }
  const { input, stderr } = await build(repos({ ...buildBase, [other]: chunkText('todo') }, change), { comments: [marked(chunkRecord)] })
  assert.ok(input, stderr)
  assert.deepEqual(input.pr.chunks, ['02-other', chunk, '03-social'])
  assert.deepEqual(input.base.chunks, [chunkText('todo'), chunkText('building'), null])
})

test('approved decision notes come from the base only', async () => {
  const notes = `${folder}/decisions`
  const approved = 'Which one.\n\nChosen: a@1.0.0\n'
  const repo = repos(
    { ...buildBase, [`${notes}/01-a.md`]: approved, [`${notes}/readme.txt`]: 'x', 'package.json': '{\n  "dependencies": {\n    "a": "0.9.0"\n  }\n}\n' },
    { ...buildChange, [`${notes}/02-b.md`]: 'Chosen: b@1.0.0\n', 'package.json': '{\n  "dependencies": {\n    "a": "1.0.0"\n  }\n}\n' },
  )
  const { input } = await build(repo, { comments: [marked(chunkRecord)] })
  assert.deepEqual(input.base.notes, [approved])
})

test('a plan PR takes no record from a comment', async () => {
  const { [`${folder}/record.json`]: _, ...change } = planChange
  const result = await gateOn(repos(planBase, change), { comments: [marked(planRecord)] })
  assert.deepEqual([result.input.pr.work, result.input.record], [work, null])
  assert.equal(result.status, 1)
  assert.match(result.stdout, /^no-record-no-allowance: /u)
})

test('a deleted file keeps the mode it had', async () => {
  const repo = repos(buildBase, { ...buildChange, 'src/login.ts': null })
  const result = await gateOn(repo, { comments: [marked(chunkRecord)] })
  assert.equal(result.status, 0, result.stdout)
  assert.deepEqual(entry(result.input, 'src/login.ts'), { path: 'src/login.ts', mode: '100644', base: 'old\n', head: null })
})

test('a file arrives whole, with its byte order mark and past a megabyte', async () => {
  const contents = { 'bom.txt': '\ufefftext\n', 'big.txt': 'x\n'.repeat(1_000_000) }
  const { input, stderr } = await build(repos(planBase, contents))
  assert.ok(input, stderr)
  for (const [path, content] of Object.entries(contents)) assert.ok(entry(input, path).head === content, path)
})

test('a marked comment counts only when its author has write access', async () => {
  const repo = repos(buildBase, buildChange)
  for (const [permission, role, counts] of [
    ['admin', 'admin', true],
    ['write', 'write', true],
    ['write', 'maintain', true],
    ['read', 'triage', false],
    ['read', 'read', false],
    ['none', 'none', false],
  ]) {
    const permit = () => ({ body: JSON.stringify({ permission, role_name: role }) })
    const result = await gateOn(repo, { comments: [marked(chunkRecord, 'MEMBER', 'sam')], permit })
    assert.equal(result.input.record === null, !counts, role)
    assert.equal(result.status, counts ? 0 : 1, role)
  }
})

test('each author of a marked comment is asked about once, and no one else is', async () => {
  const repo = repos(buildBase, buildChange)
  const comments = [
    comment('LGTM', 'MEMBER', 'talker'),
    marked(chunkRecord, 'NONE', 'outsider'),
    marked('{}', 'MEMBER', 'reader[bot]'),
    marked('{}', 'MEMBER', 'reader[bot]'),
    marked(chunkRecord, 'MEMBER', 'writer'),
  ]
  const permit = (login) => granted(login === 'writer' ? 'write' : 'read')()
  const { input, seen } = await build(repo, { comments, permit })
  assert.equal(input.record.trim(), chunkRecord)
  assert.deepEqual(
    seen.slice(1).map(({ url, authorization }) => [url, authorization]),
    ['reader%5Bbot%5D', 'writer'].map((login) => [`/repos/owner/name/collaborators/${login}/permission`, 'Bearer test-token']),
  )
})

test('a permission answer that fails or is odd is a fault, never a yes', async () => {
  const repo = repos(buildBase, buildChange)
  for (const [label, permit] of Object.entries({
    'status 404': () => ({ status: 404, body: '{"message":"Not Found"}' }),
    'status 403': () => ({ status: 403, body: '{"permission":"admin"}' }),
    'status 500': () => ({ status: 500, body: '' }),
    'cut off': () => ({ body: '{"permission":"adm' }),
    empty: () => ({ body: '' }),
    'no permission': () => ({ body: '{}' }),
    'a role in place of a permission': granted('maintain'),
    'not a text': () => ({ body: '{"permission":["admin"]}' }),
    null: () => ({ body: 'null' }),
  })) {
    faulted(await build(repo, { comments: [marked(chunkRecord)], permit }), label)
  }
  for (const user of [null, {}, { login: '' }, { login: 7 }]) {
    faulted(await build(repo, { comments: [{ ...marked(chunkRecord), user }] }), JSON.stringify(user))
  }
})

test("a chunk's state is read from the base, never from the PR", async () => {
  const other = `${folder}/tasks/03-social.md`
  const unknown = JSON.stringify({ ...JSON.parse(chunkRecord), chunk: '03-social' })
  const change = { ...buildChange, [other]: chunkText('todo'), [stepsPath]: stepsOf('03-social') }
  const added = await gateOn(repos(buildBase, change), { comments: [marked(unknown)] })
  assert.deepEqual([added.input.base.chunks, added.status], [[null], 1])
  assert.match(added.stdout, /^chunk-not-open: /mu)

  for (const finished of [{ [chunkFile]: chunkText('done') }, { [statusFile]: status('done') }]) {
    const repo = repos({ ...buildBase, ...finished }, { 'src/login.ts': 'new\n', ...buildChange })
    const result = await gateOn(repo, { comments: [marked(chunkRecord)] })
    assert.equal(result.status, 1, result.stdout)
    assert.match(result.stdout, /^chunk-not-open: /mu)
  }

  const open = await gateOn(repos(buildBase, buildChange), { comments: [marked(chunkRecord)] })
  assert.deepEqual([open.input.base.chunks, open.input.base.status], [[chunkText('building')], status('building')])
  assert.equal(open.status, 0, open.stdout)
})

test('the list of pull requests is read from the base, never from the PR', async () => {
  const path = `${folder}/pull-requests.json`
  const listed = `{"login":["${chunk}","02-other"]}\n`
  const repo = repos({ ...buildBase, [path]: listed }, { ...buildChange, [path]: `{"login":["${chunk}"]}\n` })
  const { status, stdout, input } = await gateOn(repo, { comments: [marked(chunkRecord)] })
  assert.equal(input.base.grouping, listed)
  assert.equal(status, 1)
  assert.match(stdout, /^steps-not-planned: /mu)
})

test('the plan PR and a chunk PR as the workflow writes them pass the gate', async () => {
  Object.assign(process.env, gitEnv)
  const origin = tmp()
  const inOrigin = gitIn(origin)
  inOrigin('init', '-q', '-b', 'main')
  write(origin, planBase)
  inOrigin('add', '-A')
  inOrigin('commit', '-qm', 'base')
  const author = tmp()
  const inAuthor = gitIn(author)
  inAuthor('clone', '-q', `file://${origin}`, '.')
  const gateClone = tmp()
  gitIn(gateClone)('clone', '-q', '--single-branch', '--branch', 'main', `file://${origin}`, '.')
  const judged = (ref, head, options) => {
    gitIn(gateClone)('pull', '-q', 'origin', 'main')
    return gateOn({ clone: gateClone, ref, head, base: inOrigin('rev-parse', 'main') }, options)
  }

  inAuthor('checkout', '-qb', 'work/demo')
  write(author, { [`${folder}/plan.md`]: '# Plan\n', [`${folder}/record.json`]: planRecord, [chunkFile]: chunkText('todo') })
  inAuthor('add', '-A')
  inAuthor('commit', '-qm', 'plan')
  const planHead = await writePlanLists(author, 'work/demo', work, [{ slug: 'login', steps: [[chunk]] }])
  const plan = await judged('work/demo', planHead)
  assert.equal(plan.status, 0, plan.stdout)

  inOrigin('merge', '-q', '--no-ff', '--no-edit', 'work/demo')
  const planned = inOrigin('rev-parse', 'main')
  const chunkPr = async (from, text) => {
    await createBranch(author, workflowRef, from)
    await writeSteps(author, workflowRef, work, 'login', [chunk])
    inAuthor('fetch', '-q', 'origin')
    inAuthor('checkout', '-q', '-B', workflowRef, `origin/${workflowRef}`)
    write(author, { 'src/login.ts': text })
    inAuthor('commit', '-qam', 'build')
    inAuthor('push', '-q', 'origin', `HEAD:${workflowRef}`)
    await markDone(author, workflowRef, work, [chunk])
    inAuthor('pull', '-q', 'origin', workflowRef)
    return inAuthor('rev-parse', 'HEAD')
  }
  const head = await chunkPr('main', 'new\n')
  const built = await judged(workflowRef, head, { comments: [marked(chunkRecord)] })
  assert.equal(built.status, 0, built.stdout)

  inOrigin('merge', '-q', '--no-ff', '--no-edit', workflowRef)
  assert.match(inOrigin('show', `main:${chunkFile}`), /^Status: done$/mu)
  assert.match(inOrigin('show', `main:${statusFile}`), /^## 01-login-form\nStatus: done$/mu)
  inOrigin('branch', '-D', workflowRef)
  inOrigin('branch', 'planned', inOrigin('commit-tree', `${planned}^{tree}`, '-p', planned, '-m', 'a later base'))
  const second = await judged(workflowRef, await chunkPr('planned', 'again\n'), { comments: [marked(chunkRecord)] })
  assert.equal(second.status, 1, second.stderr)
  assert.match(second.stdout, /^chunk-not-open: 01-login-form: it is already done on the base$/mu)
})

const allowance = (run, login) => comment(`<!-- outerkit-allowance -->\n{"run":"${run}"}\n`, 'MEMBER', login)
const change = { 'src/login.ts': 'new\n' }
const settings = (account) => ({ ...planBase, '.outerkit/gate.json': `{"account":"${account}"}\n` })

test('only the latest allowance comment of the account itself is read', async () => {
  const repo = repos(planBase, change)
  const comments = [allowance('old'), allowance('new'), allowance('theirs', 'teammate')]
  const { input } = await build(repo, { comments })
  assert.deepEqual([input.account, input.author, input.allowance, input.approvedBy, input.ignoredBy], ['owner', 'owner', '{"run":"new"}\n', null, null])
  assert.equal((await build(repo, { comments: [allowance('theirs', 'teammate')] })).input.ignoredBy, 'teammate')
  assert.equal((await build(repo, { author: 'stranger', comments: [allowance('mine')] })).input.ignoredBy, 'owner')
  assert.equal((await build(repo, { comments: [allowance('old')], permit: granted('read') })).input.allowance, null)
})

test('the account is the one the base branch names, else an owner who is a person', async () => {
  const named = repos(settings('teammate'), change)
  const comments = [allowance('mine'), allowance('theirs', 'teammate')]
  const { input } = await build(named, { author: 'teammate', ownerType: 'Organization', comments })
  assert.deepEqual([input.account, input.allowance], ['teammate', '{"run":"theirs"}\n'])
  const none = await build(repos(planBase, change), { author: 'teammate', ownerType: 'Organization', comments })
  assert.deepEqual([none.input.account, none.input.allowance, none.input.approvedBy], [null, null, null])
  const own = await build(repos(planBase, { ...change, '.outerkit/gate.json': '{"account":"stranger"}\n' }), { author: 'stranger' })
  assert.equal(own.input.account, 'owner')
  for (const text of ['SECRET', '{}', '{"account":""}', '{"account":"a","more":1}']) {
    faulted(await build(repos({ ...planBase, '.outerkit/gate.json': text }, change)), text)
  }
})

test('an approving review of a writer counts on the head of another author', async () => {
  const repo = repos(planBase, change)
  const review = (state = 'APPROVED', commit = repo.head, login = 'owner', type = 'User') => ({ state, commit_id: commit, user: { login, type } })
  const by = async (options) => (await build(repo, { author: 'stranger', ...options })).input.approvedBy
  assert.equal(await by({ reviews: [review(), review('COMMENTED')] }), 'owner')
  assert.equal(await by({ reviews: [review('CHANGES_REQUESTED', repo.head, 'second'), review('APPROVED', repo.head, 'second'), review()] }), 'second')
  for (const [label, reviews] of Object.entries({
    'an older commit': [review('APPROVED', 'b'.repeat(40))],
    'taken back': [review(), review('CHANGES_REQUESTED')],
    'dismissed': [review('DISMISSED')],
    'a bot': [review('APPROVED', repo.head, 'helper', 'Bot')],
    'the author': [review('APPROVED', repo.head, 'stranger')],
    'changes another writer asks for': [review('CHANGES_REQUESTED', 'b'.repeat(40), 'second'), review()],
  })) {
    assert.equal(await by({ reviews }), null, label)
  }
  assert.equal(await by({ reviews: [review()], permit: granted('read') }), null)
  assert.equal(await by({ reviews: [review()], author: 'owner' }), null)
})

test('in yolo the pull request of fixes reads the mode and the merged steps files from the base', async () => {
  const path = `${folder}/prs/review-fixes.json`
  const held = { v: 1, work, kind: 'fixes', pr: 8, stage: 'build', approvals: approvals(3), run: 'run-1' }
  const base = {
    ...buildBase,
    [`${folder}/mode`]: '{"mode": "yolo"}\n',
    [`${folder}/pull-requests.json`]: JSON.stringify({ login: [chunk], 'review-fixes': [] }),
    [`${folder}/prs/login.json`]: `{"steps":["${chunk}"]}\n`,
  }
  const repo = { ...repos(base, { [path]: '{"steps":[]}\n', 'src/login.ts': 'fixed\n' }), ref: `feature/${work}-review-fixes` }
  const result = await gateOn(repo, { comments: [marked(JSON.stringify(held))] })
  assert.deepEqual(result.input.base.built, ['login'])
  assert.equal(result.status, 0, result.stdout + result.stderr)
})
