import '../plugins/khubaib/lib/test-temp.mjs'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkPaths } from '../gate/paths.mjs'
import { validateRecord } from '../gate/record.mjs'
import { MODES } from '../plugins/khubaib/lib/mode.mjs'
import {
  CHUNK_NAME,
  MODE_NAMES,
  STATUSES,
  WORK_NAME,
  modeFile,
  newStatusFile,
  readChunks,
  setChunkStatus,
  setStatusRow,
  trackerDiff,
  trackerItems,
} from './outerkit-flow/plan-folder.ts'

const work = '2026-01-02-demo'
const planFolder = `docs/plans/${work}`
const statusPath = `docs/plans/status/${work}.md`

const chunkText = ({
  title = '# Login form',
  criteria = '- It renders.\n- It submits.\n',
  lines = 'Builder: builder\nStatus: todo\n',
} = {}) => `${title}\n\n${lines}\n## Acceptance criteria\n\n${criteria}`

function makeFolder(files, name = work) {
  const folder = join(mkdtempSync(join(tmpdir(), 'plan-')), name)
  mkdirSync(join(folder, 'tasks'), { recursive: true })
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, 'tasks', file), text)
  return folder
}

const readOne = (text, options) => readChunks(makeFolder({ '01-login-form.md': text }), options)
const tracked = chunkText({ lines: 'Builder: builder\nissue: ABC-12\n' })
const entry = (path, base, head) => ({ path, mode: '100644', base, head })

test('a folder reads its chunks in number order', () => {
  const folder = makeFolder({
    '02-b.md': chunkText({ title: '# Second', lines: 'Builder: builderUp\nStatus: in review\n' }),
    '01-a.md': chunkText({ title: '# First' }),
    '.DS_Store': 'x',
  })
  assert.deepEqual(readChunks(folder), [
    { name: '01-a', title: 'First', criteria: ['It renders.', 'It submits.'], commands: [], status: 'todo', builder: 'builder', issue: null },
    { name: '02-b', title: 'Second', criteria: ['It renders.', 'It submits.'], commands: [], status: 'in review', builder: 'builderUp', issue: null },
  ])
})

test('criteria are kept as written, with their indented lines, up to the next section', () => {
  const criteria = '- [ ] It renders `a  b`.\n  check: npm test\n\n  More about it.\n1. It submits.\n\n## Notes\n\n- Not one.\n'
  assert.deepEqual(readOne(chunkText({ criteria }))[0].criteria, [
    '[ ] It renders `a  b`.\n  check: npm test\n\n  More about it.',
    'It submits.',
  ])
})

test('the check commands of a chunk are read in order', () => {
  const criteria = '- It renders.\n  check: npm test -- a\n  check: npm test -- b\n- It looks right.\n'
  assert.deepEqual(readOne(chunkText({ criteria }))[0].commands, ['npm test -- a', 'npm test -- b'])
})

test('a check line that the acceptance checks would refuse is refused here, naming the file', () => {
  for (const line of ['  check:', '  check: `npm test`', '  check: true \\', '  check: # later', '  Check: true', '  - check: true']) {
    assert.throws(() => readOne(chunkText({ criteria: `- It renders.\n${line}\n` })), /01-login-form\.md: line \d+: /u, line)
  }
})

test('spaces after the list marker are not part of a criterion', () => {
  assert.deepEqual(readOne(chunkText({ criteria: '-    It renders.\n' }))[0].criteria, ['It renders.'])
})

test('CRLF and a missing final newline read the same', () => {
  const plain = readOne(chunkText())
  assert.equal(plain?.[0].status, 'todo')
  assert.deepEqual(readOne(chunkText().replaceAll('\n', '\r\n')), plain)
  assert.deepEqual(readOne(chunkText().trimEnd()), plain)
})

test('the title is trimmed and starts the first line', () => {
  assert.equal(readOne(chunkText({ title: '#    Login form  ' }))[0].title, 'Login form')
  assert.throws(() => readOne(chunkText({ title: 'About # Login form' })), /title/u)
})

test('criteria end at a first level heading too', () => {
  assert.deepEqual(readOne(chunkText({ criteria: '- One.\n\n# Appendix\n\n- Not one.\n' }))[0].criteria, ['One.'])
})

test('a check line that is not indented is refused with what to do', () => {
  for (const criteria of ['- One.\ncheck: npm test\n', 'check: npm test\n- One.\n']) {
    assert.throws(() => readOne(chunkText({ criteria })), /indent.*"check:"/u, criteria)
  }
})

test('a long line of spaces is read at once', () => {
  const started = performance.now()
  assert.throws(() => readOne(chunkText({ criteria: `-${' '.repeat(60000)}\u2028\n` })), /01-login-form\.md: /u)
  assert.ok(performance.now() - started < 2000)
})

test('chunks come in number order whatever order the folder lists them in', (t) => {
  const folder = makeFolder({ '01-a.md': chunkText(), '02-b.md': chunkText() })
  const list = fs.readdirSync
  t.mock.method(fs, 'readdirSync', (path) => list(path).reverse())
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  assert.deepEqual(readChunks(folder).map(({ name }) => name), ['01-a', '02-b'])
})

test('a chunk without a title, or without acceptance criteria, is refused by name', () => {
  for (const text of [
    chunkText({ title: 'Login form' }),
    chunkText({ title: '# ' }),
    chunkText({ criteria: '' }),
    chunkText({ criteria: '\n## Notes\n- x\n' }),
    chunkText().replace('## Acceptance criteria', '## Criteria'),
    `${chunkText()}\n## Acceptance criteria\n- Again.\n`,
    chunkText({ criteria: 'Some text.\n' }),
    chunkText({ criteria: '- One.\nloose text\n' }),
  ]) {
    assert.throws(() => readOne(text), /01-login-form\.md: /u, text)
  }
})

test('an empty criterion is refused', () => {
  for (const criteria of ['- \n', '-\n', '- [ ]\n', '- [x] \n', '- One.\n- \n', '1. \n']) {
    assert.throws(() => readOne(chunkText({ criteria })), /01-login-form\.md: .*empty criterion/u, criteria)
  }
})

test('a chunk holds exactly one status line with a known value', () => {
  for (const status of ['', 'Status: planned\n', 'Status: Todo\n', 'Status: todo \n', 'status: todo\n', 'Status: todo\nStatus: todo\n', 'Status: todo\nStatus: done\n']) {
    assert.throws(() => readOne(chunkText({ lines: `Builder: builder\n${status}` })), /01-login-form\.md: .*Status/u, status)
  }
})

test('a chunk holds exactly one builder line, builder or builderUp', () => {
  for (const builder of ['', 'Builder: opus\n', 'Builder: builder\nBuilder: builderUp\n', 'Builder:builder\n']) {
    assert.throws(() => readOne(chunkText({ lines: `${builder}Status: todo\n` })), /01-login-form\.md: .*Builder/u, builder)
  }
})

test('with a tracker a chunk has an issue line and no status line', () => {
  const [chunk] = readOne(tracked, { tracker: true })
  assert.equal(chunk.issue, 'ABC-12')
  assert.equal(chunk.status, null)
  assert.equal(readOne(tracked.replace('ABC-12', '#7'), { tracker: true })[0].issue, '#7')
  assert.throws(() => readOne(tracked), /01-login-form\.md: .*(Status|issue)/u)
  assert.throws(() => readOne(chunkText(), { tracker: true }), /01-login-form\.md: .*(Status|issue)/u)
  assert.throws(() => readOne(chunkText({ lines: 'Builder: builder\nStatus: todo\nissue: ABC-12\n' }), { tracker: true }), /Status/u)
  assert.throws(() => readOne(chunkText({ lines: 'Builder: builder\nStatus: todo\nissue: ABC-12\n' })), /issue/u)
})

test('an issue line holds one key and no URL', () => {
  for (const issue of ['', 'https://example.test/ABC-12', 'team/repo#1', 'ABC 12', 'ABC-12\nissue: ABC-13']) {
    const text = chunkText({ lines: `Builder: builder\nissue: ${issue}\n` })
    assert.throws(() => readOne(text, { tracker: true }), /01-login-form\.md: .*issue/u, issue)
  }
})

test('the tracker option is true or false, never a tracker name', () => {
  assert.throws(() => readOne(chunkText(), { tracker: 'none' }), /tracker/u)
})

test('chunk names are two digits and a lower case slug', () => {
  for (const name of ['1-a.md', '001-a.md', '01-Login.md', '01_a.md', '01-.md.bak', '01-a.txt', 'notes.md', '.01-a.md']) {
    assert.throws(() => readChunks(makeFolder({ '01-ok.md': chunkText(), [name]: chunkText() })), new RegExp(name.replaceAll('.', '\\.'), 'u'), name)
  }
})

test('chunk numbers run from 01 with no gap and no double', () => {
  for (const names of [['02-a'], ['01-a', '03-b'], ['00-a', '01-b'], ['01-a', '01-b'], ['01-a', '02-b', '02-c']]) {
    const folder = makeFolder(Object.fromEntries(names.map((name) => [`${name}.md`, chunkText()])))
    assert.throws(() => readChunks(folder), /number/u, names.join())
  }
})

test('a folder without chunks is refused', () => {
  assert.throws(() => readChunks(makeFolder({})), /no chunk/u)
  const bare = join(mkdtempSync(join(tmpdir(), 'plan-')), work)
  mkdirSync(bare)
  assert.throws(() => readChunks(bare), { code: 'ENOENT' })
})

test('a chunk file, the tasks folder or the plan folder that is a link is refused', () => {
  const target = makeFolder({ '01-a.md': chunkText() })
  const linkedFile = makeFolder({})
  symlinkSync(join(target, 'tasks', '01-a.md'), join(linkedFile, 'tasks', '01-a.md'))
  assert.throws(() => readChunks(linkedFile), /01-a\.md: .*link/u)

  const linkedTasks = join(mkdtempSync(join(tmpdir(), 'plan-')), work)
  mkdirSync(linkedTasks)
  symlinkSync(join(target, 'tasks'), join(linkedTasks, 'tasks'))
  assert.throws(() => readChunks(linkedTasks), /tasks: .*link/u)

  const linkedPlan = join(mkdtempSync(join(tmpdir(), 'plan-')), work)
  symlinkSync(target, linkedPlan)
  assert.throws(() => readChunks(linkedPlan), /demo: .*link/u)

  const folderAsChunk = makeFolder({})
  mkdirSync(join(folderAsChunk, 'tasks', '01-a.md'))
  assert.throws(() => readChunks(folderAsChunk), /01-a\.md: .*not a file/u)
})

test('a plan folder not named date and slug is refused', () => {
  assert.throws(() => readChunks(makeFolder({ '01-a.md': chunkText() }, 'demo')), /demo: .*work/u)
})

test('setChunkStatus changes only the status line', () => {
  const text = chunkText()
  for (const status of STATUSES) {
    assert.equal(setChunkStatus(text, status), text.replace('Status: todo', `Status: ${status}`))
  }
  const windows = text.replaceAll('\n', '\r\n')
  assert.equal(setChunkStatus(windows, 'done'), windows.replace('Status: todo', 'Status: done'))
  assert.equal(setChunkStatus('Status: todo', 'done'), 'Status: done')
})

test('setChunkStatus refuses an unknown status and a text without exactly one status line', () => {
  for (const status of ['planned', 'Done', 'done\n', '', undefined]) {
    assert.throws(() => setChunkStatus(chunkText(), status), /unknown status/u, String(status))
  }
  for (const text of ['# A\n', 'Status: todo\nStatus: todo\n', 'Status: later\n']) {
    assert.throws(() => setChunkStatus(text, 'done'), /Status/u, text)
  }
})

const chunks = [{ name: '01-a' }, { name: '02-b' }]

test('a new status file has one todo row per chunk', () => {
  assert.equal(newStatusFile(chunks), '| Chunk | Status |\n| --- | --- |\n| 01-a | todo |\n| 02-b | todo |\n')
  for (const bad of [[], [{ name: '01-A' }], [{ name: '01-a' }, { name: '01-a' }]]) {
    assert.throws(() => newStatusFile(bad), /chunk/u, JSON.stringify(bad))
  }
})

test('setStatusRow changes only the named chunk row', () => {
  for (const text of [newStatusFile(chunks), newStatusFile(chunks).replaceAll('\n', '\r\n'), newStatusFile(chunks).trimEnd()]) {
    assert.equal(setStatusRow(text, '02-b', 'in review'), text.replace('| 02-b | todo |', '| 02-b | in review |'))
    assert.equal(setStatusRow(text, '01-a', 'done'), text.replace('| 01-a | todo |', '| 01-a | done |'))
  }
})

test('setStatusRow refuses a missing or doubled row, an unknown status and a file that is not a status table', () => {
  const text = newStatusFile(chunks)
  assert.throws(() => setStatusRow(text, '03-c', 'done'), /row/u)
  assert.throws(() => setStatusRow(`${text}| 01-a | todo |\n`, '01-a', 'done'), /row/u)
  assert.throws(() => setStatusRow(text, '01-a', 'planned'), /unknown status/u)
  assert.throws(() => setStatusRow(text.replace('| Chunk | Status |\n', ''), '01-a', 'done'), /table/u)
  assert.throws(() => setStatusRow(text.replace('| 01-a | todo |', '| 01-a | later |'), '01-a', 'done'), /01-a/u)
  for (const row of ['| 01-a | todo | extra |', '| 01-a | todo | extra', '| 01-a | todo | | extra |']) {
    assert.throws(() => setStatusRow(text.replace('| 01-a | todo |', row), '01-a', 'done'), /row/u, row)
  }
})

test('the mode file is JSON with a known mode', () => {
  assert.equal(modeFile('standard'), '{"mode": "standard"}\n')
  assert.deepEqual(MODE_NAMES, MODES)
  for (const mode of MODES) assert.deepEqual(JSON.parse(modeFile(mode)), { mode })
  for (const mode of ['fast', '', undefined]) assert.throws(() => modeFile(mode), /mode/u)
})

const roles = {
  roles: {
    builder: { model: 'model-b' },
    builderUp: { model: 'model-up' },
    codeReviewer: { model: 'model-r' },
  },
}
const planned = [
  { name: '01-a', title: 'First', builder: 'builder' },
  { name: '02-b', title: 'Second', builder: 'builderUp' },
]
const state = () => ({
  work,
  title: 'Demo',
  status: 'building',
  chunks: {
    '01-a': { status: 'done', pr: 'https://example.test/pull/1', reviewer: 'codeReviewer' },
    '02-b': { status: 'todo', pr: null, reviewer: 'builderUp' },
  },
})
const items = () => trackerItems(planned, state(), roles)

test('the tracker list holds the work and one item per chunk', () => {
  assert.deepEqual(items(), [
    { id: `${work}/overview`, title: 'Demo', parent: null, status: 'building', build: null, review: null, pr: null },
    { id: `${work}/01`, title: 'First', parent: `${work}/overview`, status: 'done', build: 'model-b', review: 'model-r', pr: 'https://example.test/pull/1' },
    { id: `${work}/02`, title: 'Second', parent: `${work}/overview`, status: 'todo', build: 'model-up', review: 'model-up', pr: null },
  ])
})

test('the tracker list is refused for a bad work name, status, chunk state or role', () => {
  const broken = [
    (s) => (s.work = 'demo'),
    (s) => (s.title = ''),
    (s) => (s.status = 'planned'),
    (s) => delete s.chunks['02-b'],
    (s) => (s.chunks['03-c'] = s.chunks['01-a']),
    (s) => (s.chunks['01-a'].status = 'later'),
    (s) => delete s.chunks['01-a'].pr,
    (s) => (s.chunks['01-a'].reviewer = 'nobody'),
  ]
  for (const breakIt of broken) {
    const changed = state()
    breakIt(changed)
    assert.throws(() => trackerItems(planned, changed, roles), Error, String(breakIt))
  }
})

test('a builderUp chunk runs at builder when the roles have no builderUp', () => {
  const run = state()
  run.chunks['02-b'].reviewer = 'codeReviewer'
  const without = { roles: { builder: roles.roles.builder, codeReviewer: roles.roles.codeReviewer } }
  assert.equal(trackerItems(planned, run, without)[2].build, 'model-b')
  assert.throws(() => trackerItems(planned, run, { roles: { ...without.roles, builderUp: {} } }), /builderUp/u)
  assert.throws(() => trackerItems(planned, run, { roles: { codeReviewer: roles.roles.codeReviewer } }), /builder/u)
})

test('trackerDiff is empty for a match, whatever the order or extra fields', () => {
  assert.deepEqual(trackerDiff(items(), items().reverse().map((item) => ({ ...item, key: 'ABC-1' }))), [])
})

test('trackerDiff reports a missing, a doubled, a changed and an unknown item', () => {
  const [overview, first, second] = items()
  assert.deepEqual(trackerDiff(items(), [overview, first]), [{ id: second.id, problem: 'missing' }])
  assert.deepEqual(trackerDiff(items(), [overview, first, first, second]), [{ id: first.id, problem: 'doubled' }])
  assert.deepEqual(trackerDiff(items(), [overview, { ...first, status: 'todo', pr: null }, second]), [
    { id: first.id, problem: 'different', fields: ['status', 'pr'] },
  ])
  assert.deepEqual(trackerDiff(items(), [...items(), { ...second, id: `${work}/09` }]), [{ id: `${work}/09`, problem: 'unknown' }])
  for (const field of ['title', 'parent', 'status', 'build', 'review', 'pr']) {
    const changed = items()
    delete changed[1][field]
    assert.deepEqual(trackerDiff(items(), changed), [{ id: first.id, problem: 'different', fields: [field] }], field)
  }
})

test('trackerDiff leaves out items of other works and items without a ref', () => {
  const others = [{ ...items()[1], id: '2026-01-01-old/01' }, { id: `${work}-more/01` }, { title: 'x' }, { id: 7 }, { id: null }, null]
  assert.deepEqual(trackerDiff(items(), [...items(), ...others]), [])
})

test('trackerDiff compares text without extra spaces, and the state without case', () => {
  const loose = items().map((item) => ({
    ...item,
    id: ` ${item.id} `,
    title: ` ${item.title} `,
    status: item.status.toUpperCase(),
    build: item.build && `${item.build}  `,
  }))
  assert.deepEqual(trackerDiff(items(), loose), [])
  const spaced = items()
  spaced[0].title = 'A  long   title'
  const folded = items()
  folded[0].title = 'A long title'
  assert.deepEqual(trackerDiff(spaced, folded), [])
  const tabbed = items()
  tabbed[0].title = 'A\tlong title'
  assert.deepEqual(trackerDiff(folded, tabbed), [{ id: folded[0].id, problem: 'different', fields: ['title'] }])
  const [overview, first, second] = items()
  for (const [field, value] of [['title', 'first'], ['title', 'Fi rst'], ['title', 'First\n'.repeat(2)], ['build', 'MODEL-B'], ['pr', ''], ['status', 'don e']]) {
    assert.deepEqual(trackerDiff(items(), [overview, { ...first, [field]: value }, second]), [
      { id: first.id, problem: 'different', fields: [field] },
    ], `${field} ${value}`)
  }
})

test('trackerDiff refuses a read-back that is not a list', () => {
  for (const readBack of [undefined, {}, 'x']) {
    assert.throws(() => trackerDiff(items(), readBack), /read back/u, JSON.stringify(readBack))
  }
})

const gateSource = (file) => readFileSync(new URL(`../gate/${file}`, import.meta.url), 'utf8')

test('the status words and the names agree with the gate', () => {
  assert.ok(gateSource('paths.mjs').includes(`const statuses = [${STATUSES.map((status) => `'${status}'`).join(', ')}]`))
  for (const file of ['check.mjs', 'record.mjs']) {
    assert.ok(gateSource(file).includes(`const chunkName = /${CHUNK_NAME.source}/u`), file)
  }
  assert.ok(gateSource('check.mjs').includes(`const workId = /${WORK_NAME.source}/u`))
})

test('the gate accepts the files of a plan PR', () => {
  const read = readChunks(makeFolder({ '01-a.md': chunkText(), '02-b.md': chunkText() }))
  const added = (path, head) => entry(path, null, head)
  const files = [
    added(`${planFolder}/mode`, modeFile('standard')),
    ...read.map(({ name }) => added(`${planFolder}/tasks/${name}.md`, chunkText())),
    added(statusPath, newStatusFile(read)),
  ]
  assert.deepEqual(checkPaths('tasks', planFolder, files, { chunks: [], stepsFile: null, notes: [] }), { ok: true, outside: [] })
})

test('the gate accepts the status changes of a chunk PR, for every status', () => {
  const text = chunkText()
  const table = newStatusFile(chunks)
  for (const status of ['building', 'in review', 'done', 'stopped']) {
    const files = [
      entry(`${planFolder}/tasks/01-a.md`, text, setChunkStatus(text, status)),
      entry(statusPath, table, setStatusRow(table, '01-a', status)),
    ]
    assert.deepEqual(checkPaths('build', planFolder, files, { chunks: ['01-a'], stepsFile: null, notes: [] }), { ok: true, outside: [] }, status)
  }
})

test('the gate accepts a chunk record with a chunk name that was read', () => {
  const [{ name }] = readOne(chunkText())
  const at = '2026-01-02T03:04:05Z'
  const approvals = ['alignment', 'plan', 'chunks', 'merge'].map((what) => ({ what, answeredBy: 'T3 Code Desktop', at }))
  const record = { v: 1, work, kind: 'chunk', stage: 'build', chunk: name, approvals, run: 'run-1' }
  const chunkProblems = (chunk) => validateRecord({ ...record, chunk }, planFolder).problems.filter((problem) => problem.startsWith('chunk:'))
  assert.deepEqual(chunkProblems(name), [])
  assert.notDeepEqual(chunkProblems(name.toUpperCase()), [])
})

function repository() {
  const root = mkdtempSync(join(tmpdir(), 'repo-'))
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  const tried = (...args) => spawnSync('git', ['-C', root, ...args], { env, encoding: 'utf8' })
  const git = (...args) => {
    const result = tried(...args)
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stdout}${result.stderr}`)
    return result.stdout
  }
  git('init', '--quiet', '--initial-branch=main')
  git('config', 'user.name', 'test')
  git('config', 'user.email', ['test', 'example.test'].join('@'))
  return { root, git, tried }
}

test('three chunk branches merge one after the other when each writes its row again on main', () => {
  const { root, git, tried } = repository()
  const names = ['01-a', '02-b', '03-c']
  const table = join(root, statusPath)
  mkdirSync(join(root, 'docs/plans/status'), { recursive: true })
  const commit = (message) => {
    git('add', '.')
    git('commit', '--quiet', '-m', message)
  }
  writeFileSync(table, newStatusFile(names.map((name) => ({ name }))))
  commit('plan')
  for (const name of names) {
    git('switch', '--quiet', '-c', name, 'main')
    writeFileSync(table, setStatusRow(readFileSync(table, 'utf8'), name, 'done'))
    writeFileSync(join(root, name), name)
    commit(name)
    git('switch', '--quiet', 'main')
  }
  git('merge', '--quiet', '--no-ff', '-m', 'merge 01-a', '01-a')

  assert.notEqual(tried('merge-tree', '--write-tree', 'main', '02-b').status, 0)

  for (const name of names.slice(1)) {
    git('switch', '--quiet', name)
    tried('merge', '--no-ff', '--no-commit', 'main')
    writeFileSync(table, setStatusRow(git('show', `main:${statusPath}`), name, 'done'))
    git('add', statusPath)
    assert.equal(git('diff', '--name-only', '--diff-filter=U'), '')
    git('commit', '--quiet', '--no-edit')
    git('switch', '--quiet', 'main')
    git('merge', '--quiet', '--no-ff', '-m', `merge ${name}`, name)
  }
  assert.equal(readFileSync(table, 'utf8'), newStatusFile(names.map((name) => ({ name }))).replaceAll('todo', 'done'))
})
