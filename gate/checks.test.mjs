import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import '../plugins/khubaib/lib/test-temp.mjs'

const checks = join(dirname(fileURLToPath(import.meta.url)), 'checks.mjs')
const tmp = () => mkdtempSync(join(tmpdir(), 'gate-checks-'))

const work = '2026-01-02-demo'
const folder = `docs/plans/${work}`
const chunk = '01-login-form'
const chunkFile = `${folder}/tasks/${chunk}.md`
const otherFile = `${folder}/tasks/02-logout.md`
const statusFile = `docs/plans/status/${work}.md`
const recordFile = `${folder}/record.json`

const criteria = (...items) => `# Login form\n\nStatus: todo\n\n## Acceptance criteria\n\n${items.join('\n')}\n`
const done = (text) => text.replace('Status: todo', 'Status: done')
const checked = (...commands) => criteria(...commands.map((command, index) => `- item ${index + 1}\n  check: ${command}`))
const manifest = (extra = {}, scripts = { test: 'echo suite-ran', lint: 'echo lint-ran' }) =>
  JSON.stringify({ name: 'demo', version: '1.0.0', scripts, ...extra })
const rows = (first, second = 'todo') => `## ${chunk}\nStatus: ${first}\n\n## 02-logout\nStatus: ${second}\n`

const mail = ['a', 'example.test'].join('@')
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'a',
  GIT_AUTHOR_EMAIL: mail,
  GIT_COMMITTER_NAME: 'a',
  GIT_COMMITTER_EMAIL: mail,
  npm_config_cache: tmp(),
  npm_config_userconfig: '/dev/null',
  npm_config_update_notifier: 'false',
}

function fakeNpm() {
  const bin = tmp()
  const real = execFileSync('bash', ['-c', 'command -v npm'], { encoding: 'utf8' }).trim()
  writeFileSync(
    join(bin, 'npm'),
    `#!/bin/bash\nif [ "$1" = ci ]; then echo "ci was run"; touch installed; exit "\${FAKE_CI_STATUS:-0}"; fi\nexec "${real}" "$@"\n`,
  )
  chmodSync(join(bin, 'npm'), 0o755)
  return bin
}
const npmBin = fakeNpm()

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

function repo(base, change) {
  const cwd = tmp()
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  write(cwd, base)
  git('add', '-A')
  git('commit', '-qm', 'base')
  const baseId = git('rev-parse', 'HEAD')
  git('checkout', '-qb', 'topic')
  write(cwd, change)
  git('add', '-A')
  git('commit', '-qm', 'head', '--allow-empty')
  return { cwd, base: baseId, head: git('rev-parse', 'HEAD') }
}

function run({ cwd, base, head }, { args = [], extra = {}, node = [], into = 'main', from = 'topic', repository = { default_branch: 'main' } } = {}) {
  const event = join(tmp(), 'event.json')
  writeFileSync(event, JSON.stringify({ repository, pull_request: { base: { sha: base, ref: into }, head: { sha: head, ref: from } } }))
  const result = spawnSync(process.execPath, [...node, checks, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
    env: { ...env, PATH: `${npmBin}${delimiter}${env.PATH}`, GITHUB_EVENT_PATH: event, ...extra },
  })
  return { status: result.status, out: result.stdout, err: result.stderr }
}

const chunkPr = (text, { files = {}, change = {} } = {}) =>
  repo(
    { 'package.json': manifest(), [recordFile]: '{}', [chunkFile]: text, ...files },
    { [chunkFile]: done(text), ...change },
  )

const faulted = ({ status, out, err }, shape) => {
  assert.equal(status, 2, `${out}${err}`)
  assert.match(err, /^checks fault: /u)
  assert.match(err, shape)
}

test('the suite, lint and every check command run, and each criterion is listed with its result', () => {
  const text = criteria('- shows a form', '  check: true', '- looks right', '- refuses an empty password', '  check: false')
  const { status, out } = run(chunkPr(text))
  assert.equal(status, 1, out)
  assert.match(out, /\| suite-ran/u)
  assert.match(out, /\| lint-ran/u)
  assert.match(out, /^passed: full test suite \(npm test\)$/mu)
  assert.match(out, /^passed: lint \(npm run lint --\)$/mu)
  assert.match(out, /01-login-form criterion 1: shows a form\n  re-run, passed: true\n/u)
  assert.match(out, /01-login-form criterion 2: looks right\n  not re-run\n/u)
  assert.match(out, /01-login-form criterion 3: refuses an empty password\n  re-run, failed \(exit code 1\): false\n/u)
})

test('a PR whose commands all pass passes', () => {
  const { status, out, err } = run(chunkPr(checked('true', 'echo two')))
  assert.equal(status, 0, `${out}${err}`)
})

test('a failing suite or lint fails the check whatever the criteria say', () => {
  for (const scripts of [{ test: 'false', lint: 'true' }, { test: 'true', lint: 'false' }]) {
    const { status, out } = run(chunkPr(checked('true'), { files: { 'package.json': manifest({}, scripts) } }))
    assert.equal(status, 1, out)
  }
})

test('the commands come from the base, not from the pull request', () => {
  const weakened = run(chunkPr(checked('false'), { change: { [chunkFile]: done(checked('true')) } }))
  assert.equal(weakened.status, 1, weakened.out)
  const added = run(chunkPr(checked('true'), { change: { [chunkFile]: done(checked('false')) } }))
  assert.equal(added.status, 0, added.out)
})

test('quotes, pipes and a trailing CR reach the shell as written', () => {
  const text = checked(`printf '%s\\n' "a  b" | grep -x 'a  b'`, 'echo last | grep last').replaceAll('\n', '\r\n')
  const { status, out, err } = run(chunkPr(text))
  assert.equal(status, 0, `${out}${err}`)
  assert.match(out, /\| a {2}b/u)
  assert.match(out, /re-run, passed: echo last \| grep last\n/u)
})

test('a failure inside a pipe or before the last command fails the criterion', () => {
  for (const command of ['false | true', 'false; true']) {
    const { status, out } = run(chunkPr(checked(command)))
    assert.equal(status, 1, `${command}: ${out}`)
  }
})

test('a check line that could be silently skipped or cut is a fault that names the file', () => {
  const cases = {
    'only spaces': criteria('- a', '  check:    '),
    backticks: criteria('- a', '  check: `npm test`'),
    'a trailing backslash': criteria('- a', '  check: true \\'),
    'a list item': criteria('- a', '  - check: true'),
    'a capital letter': criteria('- a', '  Check: true'),
    'before the first criterion': criteria('check: true', '- a'),
    'outside the criteria': `${criteria('- a')}\n## Notes\n\ncheck: true\n`,
    'only a comment': criteria('- a', '  check: # TODO write it'),
    'on the criterion line': criteria('- x. check: false'),
    'on a later line of a criterion': criteria('- x', '  and check: false'),
    plural: criteria('- a', '  checks: false'),
    'a plural on the criterion line': criteria('- x. Checks: false'),
  }
  for (const [name, text] of Object.entries(cases)) {
    const result = run(chunkPr(text))
    faulted(result, /01-login-form\.md/u)
    assert.doesNotMatch(result.out, /suite-ran/u, name)
  }
})

test('a criterion that only mentions a check line, and a command with a # inside it, are read as written', () => {
  const text = criteria('- the doc shows a `check:` line', '- the health-check: page loads', '  check: echo "a # b"')
  const { status, out, err } = run(chunkPr(text))
  assert.equal(status, 0, `${out}${err}`)
  assert.match(out, /re-run, passed: echo "a # b"\n/u)
})

test('a command that a signal ends has failed', () => {
  const { status, out } = run(chunkPr(checked('kill -9 $$')))
  assert.equal(status, 1, out)
  assert.match(out, /re-run, failed \(signal SIGKILL\): kill -9 \$\$\n/u)
})

test('without --time-limit each command has 10 minutes', () => {
  const folder = tmp()
  const seen = join(folder, 'timers')
  const spy = join(folder, 'spy.mjs')
  writeFileSync(
    spy,
    `import { appendFileSync } from 'node:fs'
const real = globalThis.setTimeout
globalThis.setTimeout = (run, ms, ...rest) => {
  appendFileSync(${JSON.stringify(seen)}, ms + '\\n')
  return real(run, ms, ...rest)
}
`,
  )
  const { status, out, err } = run(chunkPr(checked('true')), { node: ['--import', spy] })
  assert.equal(status, 0, `${out}${err}`)
  const limits = readFileSync(seen, 'utf8').trim().split('\n').filter((ms) => ms !== '5000')
  assert.deepEqual(limits, ['600000', '600000', '600000'])
})

test('a PR that is not into the default branch is a fault and runs nothing', () => {
  const pr = chunkPr(checked('true'))
  for (const options of [{ into: 'feature/other' }, { repository: {} }]) {
    const result = run(pr, options)
    faulted(result, /not into the default branch/u)
    assert.equal(result.out, '')
  }
})

test('a chunk file with no acceptance criteria is a fault', () => {
  faulted(run(chunkPr('# Login form\n\nStatus: todo\n')), /no acceptance criteria/u)
})

test('a criterion may span lines and holds its check', () => {
  const text = criteria('1. refuses an empty', '   password', '   check: true', '2. second')
  const { status, out } = run(chunkPr(text))
  assert.equal(status, 0, out)
  assert.match(out, /criterion 1: refuses an empty password\n  re-run, passed: true\n/u)
  assert.match(out, /criterion 2: second\n  not re-run\n/u)
})

test('the same command twice runs twice and both criteria get a result', () => {
  const pr = chunkPr(checked('echo x >> count', 'echo x >> count'))
  const { status, out } = run(pr)
  assert.equal(status, 0, out)
  assert.equal(readFileSync(join(pr.cwd, 'count'), 'utf8'), 'x\nx\n')
  assert.equal(out.match(/re-run, passed: echo x >> count/gu).length, 2)
})

test('a command that writes over the chunk file does not change what runs next', () => {
  const pr = chunkPr(checked(`echo junk > ${chunkFile}`, 'false'))
  const { status, out } = run(pr)
  assert.equal(status, 1, out)
  assert.match(out, /re-run, failed \(exit code 1\): false/u)
})

test('a command that never ends is stopped with what it started, and the next one still runs', () => {
  const pr = chunkPr(checked('(sleep 3; touch late) & sleep 300', 'echo next'))
  const started = Date.now()
  const { status, out } = run(pr, { args: ['--time-limit', '1'] })
  assert.equal(status, 1, out)
  assert.match(out, /re-run, timed out after 1 s: /u)
  assert.match(out, /re-run, passed: echo next/u)
  assert.ok(Date.now() - started < 60000)
  execFileSync('sleep', ['4'])
  assert.ok(!existsSync(join(pr.cwd, 'late')))
})

test('a background process left by a command does not hold the check open', () => {
  const pr = chunkPr(checked('(sleep 3; touch late) &'))
  const { status, out } = run(pr)
  assert.equal(status, 0, out)
  execFileSync('sleep', ['4'])
  assert.ok(!existsSync(join(pr.cwd, 'late')))
})

test('a process that left the group and holds the output does not hold the check open', () => {
  const leave = `node -e "const c = require('child_process').spawn('sleep', ['30'], { detached: true, stdio: 'inherit' }); require('fs').writeFileSync('pid', String(c.pid)); c.unref()"`
  const pr = chunkPr(checked(leave))
  const started = Date.now()
  const { status, out } = run(pr)
  const elapsed = Date.now() - started
  process.kill(Number(readFileSync(join(pr.cwd, 'pid'), 'utf8')), 'SIGKILL')
  assert.equal(status, 0, out)
  assert.ok(elapsed < 25000, String(elapsed))
})

test('a command that waits for input gets none', () => {
  const { status, out } = run(chunkPr(checked('cat')), { args: ['--time-limit', '30'] })
  assert.equal(status, 0, out)
})

test('only the end of long output is printed, and no line of it is a runner command', () => {
  const { status, out } = run(chunkPr(checked("echo first-line; head -c 500000 /dev/zero | tr '\\0' x | fold -w 40; printf '\\n::error::x\\r::warning::y\\n'")))
  assert.equal(status, 0, out)
  assert.ok(out.length < 200000, String(out.length))
  assert.doesNotMatch(out, /\| first-line/u)
  assert.match(out, /earlier bytes are left out/u)
  assert.match(out, /\| ::error::x/u)
  assert.doesNotMatch(out, /(^|[\r\n])\s*::/u)
})

test('a chunk file missing on the base of a planned work is a fault', () => {
  const pr = repo({ 'package.json': manifest(), [recordFile]: '{}' }, { [chunkFile]: checked('true') })
  faulted(run(pr), /01-login-form\.md is missing on the base/u)
})

test('a plan PR runs the suite and lint and no check of its own chunk files', () => {
  const pr = repo({ 'package.json': manifest() }, { [recordFile]: '{}', [chunkFile]: checked('false'), [statusFile]: rows('todo') })
  const { status, out, err } = run(pr)
  assert.equal(status, 0, `${out}${err}`)
  assert.match(out, /suite-ran/u)
  assert.match(out, /no chunk whose checks are on the base/u)
})

test('a PR with no chunk runs the suite and lint and says so', () => {
  const { status, out } = run(repo({ 'package.json': manifest() }, { 'src/a.txt': 'a\n' }))
  assert.equal(status, 0, out)
  assert.match(out, /lint-ran/u)
  assert.match(out, /no chunk whose checks are on the base/u)
})

test('a chunk PR that changes only its status row has its checks run, and no other row', () => {
  const pr = repo(
    { 'package.json': manifest(), [recordFile]: '{}', [chunkFile]: checked('false'), [otherFile]: checked('echo other-ran'), [statusFile]: rows('todo') },
    { [statusFile]: rows('done') },
  )
  const { status, out } = run(pr)
  assert.equal(status, 1, out)
  assert.doesNotMatch(out, /other-ran/u)
})

test('a PR that touches two chunks has the checks of both run', () => {
  const pr = chunkPr(checked('true'), { files: { [otherFile]: checked('false') }, change: { [otherFile]: null } })
  const { status, out } = run(pr)
  assert.equal(status, 1, out)
  assert.match(out, /02-logout criterion 1/u)
  assert.match(out, /01-login-form criterion 1/u)
})

test('a chunk file of a repository with a tracker is read the same way', () => {
  const text = checked('false').replace('Status: todo', 'issue: ABC-1')
  const { status, out } = run(chunkPr(text, { change: { [chunkFile]: `${text}\n` } }))
  assert.equal(status, 1, out)
})

test('changes that reached the base after the branch left it are not read as the PR\'s', () => {
  const pr = repo({ 'package.json': manifest(), [recordFile]: '{}', [chunkFile]: checked('false') }, { 'a.txt': 'a\n' })
  const git = (...args) => execFileSync('git', args, { cwd: pr.cwd, env, encoding: 'utf8' }).trim()
  git('checkout', '-q', 'main')
  write(pr.cwd, { [chunkFile]: done(checked('false')) })
  git('commit', '-qam', 'later')
  const base = git('rev-parse', 'HEAD')
  git('checkout', '-q', 'topic')
  const { status, out } = run({ ...pr, base })
  assert.equal(status, 0, out)
})

test('a project without a test script, a lint script or a package.json fails with the reason, and the checks still run', () => {
  const cases = [
    [manifest({}, { lint: 'true' }), /no test script/u],
    [manifest({}, { test: 'true' }), /no lint script/u],
    [null, /no test script[\s\S]*no lint script/u],
  ]
  for (const [content, reason] of cases) {
    const files = content === null ? {} : { 'package.json': content }
    const pr = repo({ [recordFile]: '{}', [chunkFile]: checked('echo still-ran'), ...files }, { [chunkFile]: done(checked('echo still-ran')) })
    const { status, out } = run(pr)
    assert.equal(status, 1, out)
    assert.match(out, reason)
    assert.match(out, /\| still-ran/u)
  }
})

test('npm ci runs first when there is an npm lock file', () => {
  for (const lock of ['package-lock.json', 'npm-shrinkwrap.json']) {
    const files = { [lock]: '{}', 'package.json': manifest({ devDependencies: { a: '1.0.0' } }, { test: 'test -f installed', lint: 'true' }) }
    const { status, out } = run(chunkPr(checked('true'), { files }))
    assert.equal(status, 0, out)
    assert.match(out, /ci was run/u)
  }
})

test('a project with nothing to install is not installed', () => {
  const { out } = run(chunkPr(checked('true')))
  assert.doesNotMatch(out, /ci was run/u)
})

test('a failed install fails the check and runs nothing else', () => {
  const { status, out } = run(chunkPr(checked('echo never'), { files: { 'package-lock.json': '{}' } }), { extra: { FAKE_CI_STATUS: '1' } })
  assert.equal(status, 1, out)
  assert.doesNotMatch(out, /suite-ran|never\n/u)
})

test('dependencies without an npm lock file stop the check with the reason', () => {
  const cases = [
    { 'package.json': manifest({ dependencies: { a: '1.0.0' } }) },
    { 'package.json': manifest({ devDependencies: { a: '1.0.0' } }) },
    { 'package.json': manifest({ optionalDependencies: { a: '1.0.0' } }) },
    { 'package.json': manifest({ workspaces: ['packages/*'] }) },
    { 'yarn.lock': '' },
    { 'pnpm-lock.yaml': '' },
    { 'bun.lock': '' },
    { 'bun.lockb': '' },
  ]
  for (const files of cases) {
    const { status, out } = run(chunkPr(checked('true'), { files }))
    assert.equal(status, 1, out)
    assert.match(out, /only npm with a lock file/u)
    assert.doesNotMatch(out, /suite-ran/u)
  }
})

test('the check is a fault, never a pass, when it cannot do its job', () => {
  const pr = chunkPr(checked('true'))
  faulted(run(pr, { extra: { GITHUB_EVENT_PATH: join(pr.cwd, 'none') } }), /./u)
  faulted(run({ ...pr, base: 'main' }), /commit/u)
  faulted(run({ ...pr, base: '0'.repeat(40) }), /git/u)
  faulted(run(pr, { args: ['--time-limit', '0'] }), /usage/u)
  faulted(run(chunkPr(checked('true'), { files: { 'package.json': '{' } })), /package\.json/u)
})

const stepsFile = `${folder}/prs/login.json`
const workflowBranch = `feature/${work}-login`
const stepsOf = (...steps) => `${JSON.stringify({ steps })}\n`
const planned = (files = {}) => ({ 'package.json': manifest(), [recordFile]: '{}', [chunkFile]: checked('echo first-ran'), [otherFile]: checked('false'), ...files })

test('a pull request has the checks of every step its steps file names run, whether or not it touches their files', () => {
  const pr = repo(planned(), { [stepsFile]: stepsOf(chunk, '02-logout'), 'src/a.txt': 'a\n' })
  const { status, out, err } = run(pr, { from: workflowBranch })
  assert.equal(status, 1, `${out}${err}`)
  assert.match(out, /01-login-form criterion 1: item 1\n  re-run, passed: echo first-ran\n/u)
  assert.match(out, /02-logout criterion 1: item 1\n  re-run, failed \(exit code 1\): false\n/u)
})

test('a workflow pull request without its own steps file is a fault', () => {
  const cases = {
    'no file': { 'src/a.txt': 'a\n' },
    'the file of another pull request': { [`${folder}/prs/logout.json`]: stepsOf(chunk) },
    'only a chunk file': { [chunkFile]: done(checked('echo first-ran')) },
  }
  for (const [name, change] of Object.entries(cases)) {
    const result = run(repo(planned(), change), { from: workflowBranch })
    faulted(result, /holds no docs\/plans\/<work>\/prs\/<name>\.json/u)
    assert.equal(result.out, '', name)
  }
})

test('a steps file that cannot be read as written is a fault that names it', () => {
  for (const text of ['{', '[]', 'null', '{}', '{"steps":[]}', '{"steps":"01-login-form"}', '{"steps":["login"]}', `{"steps":["${chunk}","${chunk}"]}`, `{"steps":["${chunk}"],"more":1}`]) {
    faulted(run(repo(planned(), { [stepsFile]: text }), { from: workflowBranch }), /prs\/login\.json/u)
  }
})

test('a step named by a steps file must have its chunk file on the base', () => {
  const pr = repo({ 'package.json': manifest() }, { [stepsFile]: stepsOf(chunk) })
  faulted(run(pr, { from: workflowBranch }), /01-login-form\.md is missing on the base/u)
})

test('package.json of this repository runs every test command of its CI', () => {
  const root = join(dirname(checks), '..')
  const script = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts.test
  const commands = ['ci.yml', 'lint-plugin.yml']
    .flatMap((file) => readFileSync(join(root, '.github/workflows', file), 'utf8').match(/(?<=- run: )(?:bash tests|node --test|npm ci).*$/gmu))
  assert.ok(commands.length > 5)
  for (const command of commands) {
    for (const word of command.split(' ')) assert.ok(script.split(' ').includes(word), word)
  }
})

test('the pull request of fixes holds no step: the suite and lint run, and no criterion', () => {
  const work = '2026-01-02-demo'
  const fixes = repo({ 'package.json': manifest() }, { [`docs/plans/${work}/prs/review-fixes.json`]: '{"steps":[]}\n' })
  const { status, out, err } = run(fixes, { from: `feature/${work}-review-fixes` })
  assert.equal(status, 0, `${out}${err}`)
  assert.match(out, /^passed: full test suite/mu)
  assert.doesNotMatch(out, /criterion/u)
})
