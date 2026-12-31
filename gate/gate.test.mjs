import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import '../plugins/khubaib/lib/test-temp.mjs'
import { checkPr, GATE_IMPORTS } from './check.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const gate = join(here, 'gate.mjs')
const fixture = (name) => JSON.parse(readFileSync(join(here, 'fixtures', `${name}.json`), 'utf8'))
const tmp = () => mkdtempSync(join(tmpdir(), 'gate-'))

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const file = (path, base = 'a\n', head = 'b\n') => ({ path, mode: '100644', base, head })
const withFiles = (pr, ...files) => ({ ...pr, files: [...pr.files, ...files] })
const withRecord = (pr, change) => ({ ...pr, record: JSON.stringify({ ...JSON.parse(pr.record), ...change }) })
const rulesOf = (pr) => [...new Set(checkPr(pr).failures.map(({ rule }) => rule))].sort()
const detailsOf = (pr) => checkPr(pr).failures.map(({ detail }) => detail).join('\n')

test('a plan PR and a chunk PR that are in order pass', () => {
  for (const name of ['plan-pass', 'chunk-pass']) {
    assert.deepEqual(checkPr(fixture(name)), { ok: true, failures: [] }, name)
  }
})

const expected = {
  'no-record': ['no-record-no-allowance'],
  'path-outside-stage': ['path-outside-stage'],
  'record-invalid': ['record-invalid'],
  'answered-by-command': ['approval-not-from-app'],
  'control-path-touched': ['control-path-touched', 'path-outside-stage'],
  'mode-changed': ['mode-changed', 'path-outside-stage'],
  'mode-added': ['mode-changed', 'path-outside-stage'],
  'record-for-another-work': ['record-invalid'],
  'allowance-for-another-pr': ['allowance-invalid', 'no-record-no-allowance'],
}

for (const [name, rules] of Object.entries(expected)) {
  test(`fixture ${name} is refused by ${rules.join(' and ')}`, () => {
    assert.equal(checkPr(fixture(name)).ok, false)
    assert.deepEqual(rulesOf(fixture(name)), rules)
  })
}

test('a path failure names the file and the stage', () => {
  assert.match(detailsOf(fixture('path-outside-stage')), /"\.outerkit\/config\.json".*build/u)
})

test('no failure message holds file contents or an unknown key name of the record', () => {
  const pr = withRecord(withFiles(fixture('chunk-pass'), file('package.json', '{"a":"SECRET-1"}', '{"a":"SECRET-2"}')), {
    'SECRET-KEY': 1,
  })
  assert.equal(checkPr(pr).ok, false)
  assert.doesNotMatch(detailsOf(pr), /SECRET/u)
})

test('a file name cannot start a line of its own', () => {
  const pr = withFiles(fixture('plan-pass'), file('src/a\n::error::b'), file('gate/a\n::error::b'))
  assert.equal(checkPr(pr).failures.length, 3)
  assert.ok(checkPr(pr).failures.every(({ detail }) => !detail.includes('\n')), detailsOf(pr))
})

test('every failure is returned together', () => {
  const pr = withRecord(
    withFiles(fixture('chunk-pass'), file('gate/paths.mjs'), file(`${folder}/mode`), file('.outerkit/x.json')),
    { v: 2, approvals: [{ what: 'plan', answeredBy: 'x', at: '2026-01-02T00:00:00Z' }] },
  )
  assert.deepEqual(rulesOf(pr), [
    'approval-not-from-app',
    'control-path-touched',
    'mode-changed',
    'path-outside-stage',
    'record-invalid',
  ])
})

test('a record for another chunk, kind or stage fails', () => {
  const chunkPr = fixture('chunk-pass')
  const planPr = fixture('plan-pass')
  for (const pr of [
    withRecord(chunkPr, { chunk: '02-other' }),
    withRecord(chunkPr, { stage: 'tasks' }),
    { ...chunkPr, record: planPr.record },
    { ...planPr, record: chunkPr.record },
    withRecord(planPr, { stage: 'build' }),
  ]) {
    assert.deepEqual(rulesOf(pr).filter((rule) => rule !== 'path-outside-stage'), ['record-invalid'], pr.record)
  }
})

test('a record written for another pull request fails', () => {
  const pr = fixture('chunk-pass')
  assert.deepEqual(rulesOf(withRecord(pr, { pr: 9 })), ['record-invalid'])
  assert.match(detailsOf(withRecord(pr, { pr: 9 })), /^record: pr: must be 8/u)
})

const statusFile = (state) => `| Chunk | Status |\n| --- | --- |\n| 01-login-form | ${state} |\n| 02-other | done |\n`
const chunkText = (state) => `# Login form\n\nStatus: ${state}\n`
const onBase = (pr, change) => ({ ...pr, base: { ...pr.base, ...change } })

test('a chunk the base plan does not have, or one that is done there, is refused', () => {
  const pr = fixture('chunk-pass')
  for (const state of ['todo', 'building', 'in review', 'stopped']) {
    assert.deepEqual(rulesOf(onBase(pr, { chunks: [chunkText(state)], status: statusFile(state) })), [], state)
  }
  for (const [label, change] of Object.entries({
    'no chunk file': { chunks: [null] },
    'done in both': { chunks: [chunkText('done')], status: statusFile('done') },
    'done in the chunk file': { chunks: [chunkText('done')] },
    'done in the status file': { status: statusFile('done') },
    'no status line': { chunks: ['# Login form\n'] },
    'two status lines': { chunks: [`${chunkText('todo')}Status: todo\n`] },
    'an unknown status': { chunks: [chunkText('finished')] },
    'no status file': { status: null },
    'no table': { status: '| 01-login-form | todo |\n' },
    'no row': { status: '| Chunk | Status |\n| --- | --- |\n| 02-other | todo |\n' },
    'two rows': { status: `${statusFile('todo')}| 01-login-form | todo |\n` },
    'a row with an unknown status': { status: statusFile('finished') },
    'a row with a cell too many': { status: '| Chunk | Status |\n| --- | --- |\n| 01-login-form | todo || x |\n' },
  })) {
    assert.deepEqual(rulesOf(onBase(pr, change)), ['chunk-not-open'], label)
  }
})

test('CRLF line endings are read like any other', () => {
  const pr = fixture('chunk-pass')
  const crlf = (text) => text.replaceAll('\n', '\r\n')
  assert.deepEqual(rulesOf(onBase(pr, { chunks: [crlf(chunkText('building'))], status: statusFile('building') })), [])
  assert.deepEqual(rulesOf(onBase(pr, { chunks: [chunkText('building')], status: crlf(statusFile('building')) })), [])
  for (const change of [{ chunks: [crlf(chunkText('done'))] }, { status: crlf(statusFile('done')) }]) {
    assert.match(detailsOf(onBase(pr, change)), /already done/u)
  }
  const windows = { ...pr, files: pr.files.map((entry) => ({ ...entry, base: entry.base && crlf(entry.base), head: crlf(entry.head) })) }
  assert.deepEqual(rulesOf(windows), [])
  const [code, chunkFile, rows, list] = windows.files
  const relined = { ...chunkFile, head: chunkFile.head.replace('done\r', 'done') }
  assert.deepEqual(rulesOf({ ...windows, files: [code, relined, rows, list] }), ['path-outside-stage'])
})

test('a chunk PR needs a valid plan record on the base', () => {
  const pr = fixture('chunk-pass')
  const holding = (record) => onBase(pr, { record })
  assert.deepEqual(rulesOf(holding(null)), ['record-invalid'])
  assert.deepEqual(rulesOf(holding(pr.record)), ['record-invalid'])
  assert.deepEqual(rulesOf(holding('not json')), ['record-invalid'])
  const signalled = pr.base.record.replaceAll('T3 Code Desktop', 't3 workflow signal')
  assert.deepEqual(rulesOf(holding(signalled)), ['approval-not-from-app'])
})

test('a plan PR for a work that already has a plan record on the base fails', () => {
  const pr = fixture('plan-pass')
  assert.deepEqual(rulesOf({ ...pr, base: { ...pr.base, record: pr.record } }), ['record-invalid'])
})

test('a record that is not JSON, or repeats a key, is invalid', () => {
  const pr = fixture('chunk-pass')
  for (const record of [
    '',
    'not json',
    pr.record.replace('{', '{"v":2,'),
    pr.record.replace('{', '{"\\u0076":1,'),
    pr.record.replace('"what":"chunks"', '"what":"plan","what":"chunks"'),
    `${'['.repeat(100000)}${']'.repeat(100000)}`,
  ]) {
    assert.deepEqual(rulesOf({ ...pr, record }), ['record-invalid'], record)
  }
})

test('a record on a PR that belongs to no work fails, and control paths are still checked', () => {
  const pr = fixture('chunk-pass')
  const outsideFlow = { ...pr, pr: { ...pr.pr, work: null, chunks: [], stepsFile: null } }
  assert.deepEqual(rulesOf(outsideFlow), ['record-invalid'])
  assert.deepEqual(rulesOf({ ...withFiles(outsideFlow, file('gate/x.mjs')), record: null }), [
    'control-path-touched',
    'no-record-no-allowance',
  ])
})

test('mode may be added only by the plan PR, and never changed or removed', () => {
  const planPr = fixture('plan-pass')
  const mode = `${folder}/mode`
  const only = (entry) => ({ ...planPr, files: [entry] })
  assert.ok(checkPr(only(file(mode, null, 'x'))).ok)
  for (const entry of [file(mode, 'a', 'b'), file(mode, 'a', null), file('docs/plans/2026-01-01-old/mode', 'a', 'b')]) {
    assert.ok(rulesOf(only(entry)).includes('mode-changed'), entry.path)
  }
  assert.ok(rulesOf(only(file('docs/plans/2026-01-01-old/mode', null, 'x'))).includes('mode-changed'))
  assert.ok(rulesOf(only(file(`docs/plans/${work}/MODE`, 'a', 'b'))).includes('mode-changed'))
  assert.ok(rulesOf(only(file(`docs/plans/${work}/\uff4dode`, 'a', 'b'))).includes('mode-changed'))
})

test('a rename is checked on both sides', () => {
  const pr = fixture('chunk-pass')
  for (const [from, to] of [
    ['gate/paths.mjs', 'src/paths.mjs'],
    ['src/paths.mjs', 'gate/paths.mjs'],
  ]) {
    assert.ok(rulesOf(withFiles(pr, file(from, 'a', null), file(to, null, 'a'))).includes('control-path-touched'), from)
  }
})

test('the gate, what it imports and the folders that hold them are control paths', () => {
  const pr = fixture('chunk-pass')
  for (const path of ['gate', 'gate/new.mjs', 'gate/fixtures/a.json', 'GATE/gate.mjs', '\uff47ate/x.mjs', 'plugins/khubaib/lib/log.mjs', 'plugins/khubaib/lib', '.github/workflows/gate.yml', '.GitHub/Workflows/GATE.yml', '.github/workflows', '.github', '.github/workflows/\uff47ate.yml', ...GATE_IMPORTS]) {
    assert.ok(rulesOf(withFiles(pr, file(path))).includes('control-path-touched'), path)
  }
  for (const path of ['plugins/khubaib/lib/mode.mjs', '.github/workflows/ci.yml']) {
    assert.ok(!rulesOf(withFiles(pr, file(path))).includes('control-path-touched'), path)
  }
})

const importsOf = (path, seen = new Set()) => {
  for (const [, target] of readFileSync(path, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/gu)) {
    const next = resolve(dirname(path), target)
    if (!seen.has(next)) importsOf(next, seen.add(next))
  }
  return seen
}

test('the list of imported files matches the imports', () => {
  const outside = [...importsOf(gate)].map((path) => relative(root, path)).filter((path) => !path.startsWith('gate/'))
  assert.deepEqual([...GATE_IMPORTS].sort(), outside.sort())
})

function run(args, env = {}) {
  const state = env.OUTERKIT_STATE_DIR ?? tmp()
  const result = spawnSync(process.execPath, [gate, ...args], {
    encoding: 'utf8',
    env: { ...process.env, OUTERKIT_STATE_DIR: state, ...env },
  })
  const log = join(state, 'events.jsonl')
  const lines = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, lines }
}

function runText(text, env) {
  const path = join(tmp(), 'pr.json')
  writeFileSync(path, text)
  return run(['check', '--pr', path], env)
}

const runPr = (pr, env) => runText(JSON.stringify(pr), env)

test('the command exits 0 on a pass and writes nothing', () => {
  const { status, stdout, stderr, lines } = run(['check', '--pr', join(here, 'fixtures', 'chunk-pass.json')])
  assert.deepEqual({ status, stdout, stderr, lines }, { status: 0, stdout: '', stderr: '', lines: [] })
})

test('the command exits 1 with one line per failure and one log line per refusing rule', () => {
  const pr = withFiles(fixture('chunk-pass'), file('.outerkit/a.json'), file('.outerkit/b.json'), file('gate/x.mjs'))
  const { status, stdout, lines } = runPr(pr)
  assert.equal(status, 1)
  const printed = stdout.trimEnd().split('\n')
  assert.equal(printed.length, checkPr(pr).failures.length)
  assert.ok(printed.every((line) => /^[a-z-]+: /u.test(line)), stdout)
  assert.deepEqual(
    lines.map(({ decision, hook, rule }) => `${decision} ${hook} ${rule}`).sort(),
    [`stage-refused gate control-path-touched:${work}`, `stage-refused gate path-outside-stage:${work}`],
  )
  assert.doesNotMatch(JSON.stringify(lines), /outerkit\/|\.json/u)
})

test('a refusal outside any work is logged with the rule alone', () => {
  const pr = fixture('no-record')
  const { status, lines } = runPr({ ...pr, pr: { ...pr.pr, work: null, chunks: [], stepsFile: null }, base: { ...pr.base, chunks: [] } })
  assert.equal(status, 1)
  assert.deepEqual(lines.map(({ rule }) => rule), ['no-record-no-allowance'])
})

test('a log that cannot be written leaves the refusal in place and says so', () => {
  const { status, stdout, stderr } = runPr(fixture('no-record'), { OUTERKIT_STATE_DIR: 'relative' })
  assert.equal(status, 1)
  assert.match(stdout, /^no-record-no-allowance: /u)
  assert.match(stderr, /log could not be written/u)
})

const faulted = ({ status, stdout, stderr }, label) => {
  assert.equal(status, 2, `${label}: ${stdout}${stderr}`)
  assert.match(stderr, /^gate fault: /u, label)
  assert.doesNotMatch(stderr, /SECRET|\n {4}at /u, label)
}

test('the command exits 2 for wrong arguments', () => {
  const passing = join(here, 'fixtures', 'chunk-pass.json')
  for (const args of [
    [],
    ['check'],
    ['check', '--pr'],
    ['other', '--pr', passing],
    ['check', '--file', passing],
    ['check', '--pr', passing, 'extra'],
  ]) {
    faulted(run(args), args.join(' '))
  }
})

test('the command exits 2 for a missing file, a folder, text that is not JSON and an empty file', () => {
  faulted(run(['check', '--pr', join(tmp(), 'none.json')]), 'missing')
  faulted(run(['check', '--pr', tmp()]), 'folder')
  faulted(runText('SECRET not json'), 'not JSON')
  faulted(runText(''), 'empty')
  faulted(runText(JSON.stringify(fixture('chunk-pass')).slice(0, 200)), 'cut off')
})

test('the command exits 2 for a PR file with a repeated key', () => {
  const text = JSON.stringify(fixture('chunk-pass'))
  faulted(runText(text.replace('{', '{"complete":false,')), 'top level')
  faulted(runText(text.replace('"path":', '"path":"gate/x","path":')), 'in a file entry')
})

test('the command exits 2 for incomplete or malformed input, never a pass', () => {
  const pr = fixture('chunk-pass')
  const { complete: _, ...unmarked } = pr
  const { files: __, ...noFiles } = pr
  const { base: ___, ...noBase } = pr
  for (const [label, bad] of Object.entries({
    'marked incomplete': { ...pr, complete: false },
    'complete not true': { ...pr, complete: 'true' },
    unmarked,
    noFiles,
    noBase,
    'empty file list': { ...pr, files: [] },
    'files not a list': { ...pr, files: {} },
    'unknown key': { ...pr, SECRET: 1 },
    'not an object': [pr],
    'no pr number': { ...pr, pr: { ...pr.pr, number: '8' } },
    'short head': { ...pr, pr: { ...pr.pr, head: 'abc' } },
    'work not a plan id': { ...pr, pr: { ...pr.pr, work: '../x' } },
    'chunk name': { ...pr, pr: { ...pr.pr, chunks: ['../x'] } },
    'chunk without work': { ...pr, pr: { ...pr.pr, work: null } },
    'record not text': { ...pr, record: {} },
    'allowance not text': { ...pr, allowance: {} },
    'base record not text': { ...pr, base: { ...pr.base, record: {} } },
    'notes not texts': { ...pr, base: { ...pr.base, notes: [1] } },
    'chunk text not text': onBase(pr, { chunks: [{}] }),
    'status text not text': onBase(pr, { status: 1 }),
    'no chunk text': { ...pr, base: { record: pr.base.record, notes: [], status: pr.base.status } },
    'no status text': { ...pr, base: { record: pr.base.record, notes: [], chunks: pr.base.chunks } },
  })) {
    faulted(runPr(bad), label)
  }
})

test('a fault in the input names the field', () => {
  const pr = fixture('chunk-pass')
  assert.match(runPr({ ...pr, base: { ...pr.base, notes: [1] } }).stderr, /base\.notes/u)
  assert.match(runPr({ ...pr, record: {} }).stderr, /the PR file\.record/u)
})

test('the command exits 2 when a check throws, and prints no content', () => {
  const pr = fixture('chunk-pass')
  faulted(runPr(withFiles(pr, { ...file('src/a', 'SECRET', 'SECRET'), previousPath: 'gate/a' })), 'bad entry')
  faulted(runPr(withFiles(pr, { mode: '100644', base: 'SECRET', head: 'SECRET' })), 'entry without a path')
  faulted(runPr({ ...pr, base: { ...pr.base, notes: ['Chosen: SECRET'] } }), 'bad note')
  faulted(runPr(withFiles({ ...pr, base: { ...pr.base, notes: ['Chosen: a@1.0.0'] } }, file('package.json', 'SECRET{', '{}'))), 'bad manifest')
})

function copyOfTheGate() {
  const copy = tmp()
  mkdirSync(join(copy, 'plugins', 'khubaib', 'lib'), { recursive: true })
  cpSync(here, join(copy, 'gate'), { recursive: true })
  for (const path of GATE_IMPORTS) cpSync(join(root, path), join(copy, path))
  return copy
}

const runCopy = (copy) =>
  spawnSync(process.execPath, [join(copy, 'gate', 'gate.mjs'), 'check', '--pr', join(here, 'fixtures', 'chunk-pass.json')], {
    encoding: 'utf8',
    env: { ...process.env, OUTERKIT_STATE_DIR: tmp() },
  })

test('the command exits 2 when the gate or a module it imports cannot load', () => {
  assert.equal(runCopy(copyOfTheGate()).status, 0)
  for (const path of ['gate/check.mjs', 'gate/paths.mjs', 'gate/record.mjs', ...GATE_IMPORTS]) {
    const broken = copyOfTheGate()
    writeFileSync(join(broken, path), 'const SECRET = (\n')
    faulted(runCopy(broken), `syntax error in ${path}`)
    const gone = copyOfTheGate()
    rmSync(join(gone, path))
    faulted(runCopy(gone), `${path} missing`)
  }
})

test('the fixtures are all used', () => {
  const used = ['plan-pass', 'chunk-pass', ...Object.keys(expected)].map((name) => `${name}.json`)
  assert.deepEqual(readdirSync(join(here, 'fixtures')).sort(), used.sort())
})

test('a very long list of problems is still a refusal, not a gate fault', () => {
  const pr = fixture('chunk-pass')
  const approvals = Array.from({ length: 200000 }, () => 1)
  assert.equal(checkPr(withRecord(pr, { approvals })).ok, false)
})

test('a work id too long for the log is a gate fault', () => {
  const pr = fixture('no-record')
  faulted(runPr({ ...pr, pr: { ...pr.pr, work: `2026-01-02-${'a'.repeat(200)}` } }), 'long work id')
})

const workflow = readFileSync(join(root, '.github', 'workflows', 'gate.yml'), 'utf8')
const blockOf = (name, indent = '') => {
  const lines = workflow.split('\n')
  const start = lines.indexOf(`${indent}${name}:`)
  assert.ok(start >= 0, `no ${name} block`)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line !== '' && !line.startsWith(`${indent} `))
  return rest.slice(0, end < 0 ? rest.length : end).filter((line) => line !== '')
}
const keysOf = (lines) => {
  const depth = lines[0].length - lines[0].trimStart().length
  return lines.filter((line) => line.length - line.trimStart().length === depth).map((line) => line.trim())
}
const valuesOf = (key, text = workflow) =>
  [...text.matchAll(new RegExp(`^\\s*(?:- )?${key}: (.+)$`, 'gmu'))].map(([, value]) => value)
const jobOf = (name) => blockOf(name, '  ').join('\n')
const gateJob = jobOf('outerkit-gate')
const checksJob = jobOf('outerkit-acceptance')

test('the workflow starts only from a pull request and from a caller', () => {
  assert.deepEqual(keysOf(blockOf('on')), ['pull_request:', 'pull_request_target:', 'workflow_call:'])
  assert.deepEqual(valuesOf('types'), Array(2).fill('[opened, synchronize, reopened, edited]'))
})

test('the gate job never runs for pull_request, and the checks job runs for nothing else', () => {
  assert.deepEqual(valuesOf('if', gateJob), ["github.event_name != 'pull_request'"])
  assert.deepEqual(valuesOf('if', checksJob), ["github.event_name == 'pull_request'"])
})

test('each job has its check name only when it runs, so a skipped one never stands in for it', () => {
  assert.deepEqual(valuesOf('name', gateJob)[0], "${{ github.event_name != 'pull_request' && 'outerkit-gate' || 'outerkit-gate-not-run' }}")
  assert.deepEqual(
    valuesOf('name', checksJob)[0],
    "${{ github.event_name == 'pull_request' && 'outerkit-acceptance' || 'outerkit-acceptance-not-run' }}",
  )
})

test('the workflow token can only read, and only what is named', () => {
  assert.deepEqual(keysOf(blockOf('permissions')), ['contents: read', 'pull-requests: read'])
  assert.deepEqual(keysOf(blockOf('permissions', '    ')), ['contents: read'])
  assert.match(checksJob, /^ {4}permissions:\n {6}contents: read\n {4}\S/mu)
  assert.doesNotMatch(workflow, /write|secrets/u)
  assert.equal(workflow.match(/permissions:/gu).length, 2)
})

test('there are two jobs, each with a time limit, and one run per PR and event', () => {
  assert.deepEqual(keysOf(blockOf('jobs')), ['outerkit-gate:', 'outerkit-acceptance:'])
  assert.deepEqual(valuesOf('timeout-minutes', gateJob), ['10'])
  assert.deepEqual(valuesOf('timeout-minutes', checksJob), ['60'])
  assert.deepEqual(valuesOf('group'), [
    "outerkit-gate-${{ github.event.pull_request.number }}${{ github.event_name == 'pull_request' && '-checks' || '' }}",
  ])
  assert.deepEqual(valuesOf('cancel-in-progress'), ['true'])
  assert.doesNotMatch(workflow, /continue-on-error/u)
})

test('nothing the checks job produces can reach the gate job', () => {
  assert.doesNotMatch(workflow, /needs:|outputs:|artifact|actions\/cache|cache:/u)
})

test('every action is pinned to a full commit', () => {
  const uses = valuesOf('uses')
  assert.equal(uses.length, 6)
  for (const action of uses) assert.match(action, /^actions\/[a-z-]+@[0-9a-f]{40}( #.*)?$/u)
})

test('the gate job checks out only the base and the gate itself, never the head of the PR', () => {
  assert.deepEqual(valuesOf('ref', gateJob), ['${{ job.workflow_sha }}', '${{ github.event.pull_request.base.sha }}'])
  assert.deepEqual(valuesOf('repository', gateJob), ['${{ job.workflow_repository }}'])
  assert.deepEqual(valuesOf('path', gateJob), ['outerkit', 'repository'])
  assert.doesNotMatch(workflow, /head\.|head_ref|refs\/pull/u)
})

test('the checks job takes its own code from the base or the pinned commit, never from the PR', () => {
  assert.deepEqual(valuesOf('repository', checksJob), ['${{ job.workflow_repository }}'])
  assert.deepEqual(valuesOf('ref', checksJob), [
    '${{ job.workflow_repository == github.repository && github.event.pull_request.base.sha || job.workflow_sha }}',
  ])
  assert.deepEqual(valuesOf('path', checksJob), ['outerkit', 'repository'])
})

test('the gate job runs only the gate', () => {
  assert.deepEqual(valuesOf('run', gateJob), [
    'test -n "$CODE_REPOSITORY" && test -n "$CODE_COMMIT"',
    'node "$GITHUB_WORKSPACE/outerkit/gate/input.mjs" "$RUNNER_TEMP/pr.json"',
    'node "$GITHUB_WORKSPACE/outerkit/gate/gate.mjs" check --pr "$RUNNER_TEMP/pr.json"',
  ])
  assert.deepEqual(valuesOf('working-directory', gateJob), ['repository'])
})

test('the checks job runs the runner in the PR checkout, as its last step', () => {
  assert.deepEqual(valuesOf('run', checksJob), [
    'test -n "$CODE_REPOSITORY" && test -n "$CODE_COMMIT"',
    'node "$GITHUB_WORKSPACE/outerkit/gate/checks.mjs" --time-limit "${{ job.workflow_repository == github.repository && 1800 || 600 }}"',
  ])
  assert.deepEqual(valuesOf('working-directory', checksJob), ['repository'])
  assert.ok(checksJob.endsWith('run: node "$GITHUB_WORKSPACE/outerkit/gate/checks.mjs" --time-limit "${{ job.workflow_repository == github.repository && 1800 || 600 }}"'))
})

const envEntries = () =>
  workflow.split('\n').flatMap((line, at, lines) => {
    const found = /^(\s*(?:- )?)env:(.*)$/u.exec(line)
    if (!found) return []
    if (found[2].trim() !== '') return [found[2].trim()]
    const rest = lines.slice(at + 1)
    const end = rest.findIndex((next) => next !== '' && next.length - next.trimStart().length <= found[1].length)
    return rest.slice(0, end < 0 ? rest.length : end).filter((next) => next !== '').map((next) => next.trim())
  })

test('both jobs run on a GitHub-hosted runner with the whole history and no stored credentials', () => {
  assert.deepEqual(valuesOf('runs-on'), ['ubuntu-latest', 'ubuntu-latest'])
  assert.deepEqual(valuesOf('fetch-depth'), ['0', '0'])
  assert.deepEqual(valuesOf('persist-credentials', gateJob), ['false'])
  assert.deepEqual(valuesOf('persist-credentials', checksJob), ['false', 'false'])
})

test('a job or a step is given these values and no others', () => {
  assert.deepEqual(envEntries(), [
    'CODE_REPOSITORY: ${{ job.workflow_repository }}',
    'CODE_COMMIT: ${{ job.workflow_sha }}',
    'GITHUB_TOKEN: ${{ github.token }}',
    'CODE_REPOSITORY: ${{ job.workflow_repository }}',
    'CODE_COMMIT: ${{ job.workflow_sha }}',
  ])
})

const stepsPath = `${folder}/prs/login.json`
const second = '02-logout'
const twoSteps = () => {
  const pr = fixture('chunk-pass')
  const list = { path: stepsPath, mode: '100644', base: null, head: `{"steps":["01-login-form","${second}"]}\n` }
  const grouping = `{"login":["01-login-form","${second}"]}\n`
  const rows = (first, next) => `| Chunk | Status |\n| --- | --- |\n| 01-login-form | ${first} |\n| ${second} | ${next} |\n`
  return {
    ...pr,
    pr: { ...pr.pr, chunks: ['01-login-form', second] },
    files: [
      pr.files[0],
      pr.files[1],
      file(`${folder}/tasks/${second}.md`, chunkText('building'), chunkText('done')),
      file(`docs/plans/status/${work}.md`, rows('building', 'building'), rows('done', 'done')),
      list,
    ],
    base: { ...pr.base, chunks: [chunkText('building'), chunkText('building')], status: rows('building', 'building'), grouping },
  }
}

test('a PR of several steps may close each of them, and no other', () => {
  const pr = twoSteps()
  assert.deepEqual(checkPr(pr), { ok: true, failures: [] })
  assert.deepEqual(checkPr(withRecord(pr, { chunk: second })), { ok: true, failures: [] })
  assert.deepEqual(rulesOf(withRecord(pr, { chunk: '03-social' })), ['record-invalid'])
  const other = file(`${folder}/tasks/03-social.md`, chunkText('building'), chunkText('done'))
  assert.deepEqual(rulesOf(withFiles(pr, other)), ['path-outside-stage'])
  const [code, chunkFile, secondFile, rows, list] = pr.files
  const swapped = { ...rows, head: rows.head.replace(second, '01-login-form') }
  assert.deepEqual(rulesOf({ ...pr, files: [code, chunkFile, secondFile, swapped, list] }), ['path-outside-stage'])
})

test('each step of a PR has to be open on the base', () => {
  const pr = twoSteps()
  for (const [text, reason] of [[null, /no such chunk/u], [chunkText('done'), /already done/u]]) {
    const closed = { ...pr, base: { ...pr.base, chunks: [chunkText('building'), text] } }
    assert.deepEqual(rulesOf(closed), ['chunk-not-open'])
    assert.match(detailsOf(closed), reason)
    assert.match(detailsOf(closed), /^02-logout: /u)
  }
})

test('under the steps folders a PR may only add its own steps file', () => {
  const pr = fixture('chunk-pass')
  const added = (path) => ({ path, mode: '100644', base: null, head: '{"steps":["01-login-form"]}\n' })
  for (const entry of [
    added(`${folder}/prs/logout.json`),
    added(`${folder}/prs/login.json.bak`),
    added('docs/plans/2026-01-01-old/prs/login.json'),
    added(`${folder}/PRS/logout.json`),
    file(`${folder}/prs/logout.json`),
    file(`${folder}/prs/logout.json`, 'a\n', null),
  ]) {
    assert.deepEqual(rulesOf(withFiles(pr, entry)), ['path-outside-stage'], JSON.stringify(entry))
  }
  const others = pr.files.filter(({ path }) => path !== stepsPath)
  for (const entry of [file(stepsPath), file(stepsPath, 'a\n', null)]) {
    assert.deepEqual(rulesOf({ ...pr, files: [...others, entry] }), ['path-outside-stage'])
  }
  assert.deepEqual(rulesOf(withFiles(fixture('plan-pass'), added(stepsPath))), ['path-outside-stage'])
})

test('a PR file whose steps do not fit together is a fault', () => {
  const pr = fixture('chunk-pass')
  const path = join(tmp(), 'pr.json')
  for (const change of [
    { pr: { ...pr.pr, chunks: '01-login-form' } },
    { pr: { ...pr.pr, chunks: ['login'] } },
    { pr: { ...pr.pr, chunks: ['01-login-form', '01-login-form'] } },
    { pr: { ...pr.pr, stepsFile: null } },
    { pr: { ...pr.pr, stepsFile: 'docs/plans/2026-01-01-old/prs/login.json' } },
    { pr: { ...pr.pr, chunks: [] } },
    { base: { ...pr.base, chunks: [] } },
    { base: { ...pr.base, chunks: [1] } },
  ]) {
    writeFileSync(path, JSON.stringify({ ...pr, ...change }))
    const { status, stderr } = run(['check', '--pr', path])
    assert.equal(status, 2, `${JSON.stringify(change)} ${stderr}`)
  }
})

test('the steps file has to be the one the plan on the base lists', () => {
  const pr = twoSteps()
  const planned = (grouping) => ({ ...pr, base: { ...pr.base, grouping: grouping && JSON.stringify(grouping) } })
  const steps = ['01-login-form', second]
  assert.deepEqual(checkPr(planned({ login: steps, other: ['03-social'] })), { ok: true, failures: [] })
  for (const [label, grouping] of Object.entries({
    'a step left out of the file': { login: [...steps, '03-social'] },
    'a step the plan puts elsewhere': { login: ['01-login-form'], other: [second] },
    'another order': { login: [second, '01-login-form'] },
    'another name': { other: steps },
    'no list on the base': null,
  })) {
    assert.deepEqual(rulesOf(planned(grouping)), ['steps-not-planned'], label)
  }
})

test('a list of pull requests on the base that cannot be read is a fault', () => {
  const pr = fixture('chunk-pass')
  for (const grouping of ['SECRET', '{"login":[]}', '[]']) {
    faulted(runPr({ ...pr, base: { ...pr.base, grouping } }), grouping)
  }
  faulted(runPr({ ...pr, base: { ...pr.base, grouping: 1 } }), 'not text')
})

test('a chunk PR cannot change the list of pull requests, and the plan PR adds it', () => {
  const path = `${folder}/pull-requests.json`
  const list = '{"login":["01-login-form"]}\n'
  for (const entry of [file(path, list, `${list} `), file(path, list, null), file(path, null, list)]) {
    assert.deepEqual(rulesOf(withFiles(fixture('chunk-pass'), entry)), ['path-outside-stage'])
  }
  assert.deepEqual(checkPr(fixture('plan-pass')), { ok: true, failures: [] })
})

test('a plan PR lists each of its chunks in one pull request, once', () => {
  const pr = fixture('plan-pass')
  const path = `${folder}/pull-requests.json`
  const others = pr.files.filter((entry) => entry.path !== path)
  const listed = (head) => ({ ...pr, files: [...others, { path, mode: '100644', base: null, head }] })
  const second = file(`${folder}/tasks/02-logout.md`, null, chunkText('todo'))
  const two = (head) => {
    const rows = others.map((entry) => (entry.path.includes('/status/') ? { ...entry, head: `${entry.head}| 02-logout | todo |\n` } : entry))
    return { ...pr, files: [...rows, second, { path, mode: '100644', base: null, head }] }
  }
  assert.deepEqual(checkPr(two('{"login":["01-login-form"],"out":["02-logout"]}')), { ok: true, failures: [] })
  for (const [label, bad] of Object.entries({
    'no list': { ...pr, files: others },
    'not JSON': listed('SECRET'),
    'another shape': listed('[]'),
    'a chunk that is not in the plan': listed('{"login":["01-login-form","02-logout"]}'),
    'a chunk left out': two('{"login":["01-login-form"]}'),
    'a chunk in two pull requests': two('{"login":["01-login-form","02-logout"],"out":["02-logout"]}'),
  })) {
    assert.deepEqual(rulesOf(bad), ['steps-not-planned'], label)
    assert.doesNotMatch(detailsOf(bad), /SECRET/u, label)
  }
})

test('a chunk with an issue line and no status line is not judged by a status', () => {
  const pr = fixture('chunk-pass')
  const on = (text, status = null) => ({ ...pr, base: { ...pr.base, chunks: [text], status } })
  const done = pr.base.status.replace('building', 'done')
  const tracked = '# Login form\n\nissue: DEMO-1\n'
  for (const status of [null, pr.base.status, done]) {
    assert.deepEqual(checkPr(on(tracked, status)), { ok: true, failures: [] })
  }
  for (const [label, bad] of Object.entries({
    'no such chunk': on(null),
    'neither line': on('# Login form\n', pr.base.status),
    'a done status beside the issue': on(`${tracked}Status: done\n`, pr.base.status),
    'a status beside the issue and no status file': on(`${tracked}Status: todo\n`),
  })) {
    assert.deepEqual(rulesOf(bad), ['chunk-not-open'], label)
  }
})
