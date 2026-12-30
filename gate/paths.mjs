import { posix } from 'node:path'

const planStages = ['align', 'plan', 'tasks']
const planFolderShape = /^docs\/plans\/(\d{4}-\d{2}-\d{2}-[a-z0-9-]+)$/
const linkModes = ['120000', '160000']
const fileModes = ['100644', '100755', ...linkModes]
const entryKeys = ['base', 'head', 'mode', 'path']
const designFolder = '^\\.outerkit/design/'
const manifestName = 'package.json'
const nodeLocks = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb']
const statuses = ['todo', 'building', 'in review', 'done', 'stopped']
const statusLine = new RegExp(`^Status: (${statuses.join('|')})(\r?)$`, 'u')
const dependencySections = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
const exactVersion =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(\.(0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(\+[0-9a-zA-Z-]+(\.[0-9a-zA-Z-]+)*)?$/u
const hiddenMarkers = /<[\p{L}!?/]|```|~~~/u
const blankLine = /^[ \t]*$/u
const chosenLine = /^Chosen: ((?:@[^\s@/:]+\/)?[^\s@/:]+)@(\S+)$/u

const codeEndings = 'ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|rs|rb|java|kt|swift|cs|php|vue|svelte'

const controlPaths = [
  '^\\.github/workflows/',
  '^\\.github/actions/',
  '^gate/',
  '^\\.outerkit(?!/design/)(/|$)',
  '/\\.outerkit(/|$)',
  '(^|/)\\.claude/',
  '(^|/)\\.cursor/',
  '(^|/)\\.mcp\\.json$',
  '(^|/)\\.gitattributes$',
  '(^|/)\\.gitmodules$',
]

const manifestNames = [
  'package\\.json',
  'package-lock\\.json',
  'npm-shrinkwrap\\.json',
  'yarn\\.lock',
  'pnpm-lock\\.yaml',
  'pnpm-workspace\\.yaml',
  'bun\\.lockb?',
  'deno\\.(json|jsonc|lock)',
  'Cargo\\.(toml|lock)',
  'go\\.(mod|sum|work)',
  'pyproject\\.toml',
  'requirements[^/]*\\.txt',
  'constraints\\.txt',
  'setup\\.py',
  'Pipfile(\\.lock)?',
  'poetry\\.lock',
  'uv\\.lock',
  'Gemfile(\\.lock)?',
  'composer\\.(json|lock)',
  'Brewfile(\\.lock\\.json)?',
  '\\.pnpmfile\\.cjs',
  '\\.yarnrc\\.yml',
  'bunfig\\.toml',
  'Podfile(\\.lock)?',
  'Package\\.(swift|resolved)',
  'build\\.gradle(\\.kts)?',
  'pom\\.xml',
  'pubspec\\.yaml',
  '[^/]*\\.csproj',
]

const dependencyFolders = ['(^|/)\\.yarn/', '^((packages|apps)/[^/]+/)?patches/', '(^|/)requirements/[^/]*\\.txt$']

const secretPaths = [
  '(^|/)secrets/',
  '\\.env$',
  '(^|/)\\.env\\.[^/]*$',
  '(^|/)\\.envrc$',
  '(^|/)\\.npmrc$',
  '(^|/)\\.netrc$',
  '(^|/)\\.pypirc$',
  `(^|/)secrets?(?![^/]*\\.(${codeEndings})$)(\\.[^/]*)?$`,
  '(^|/)id_(rsa|dsa|ecdsa|ed25519)(_sk)?$',
  '(^|/)(\\.git-)?credentials(\\.(json|ya?ml|toml|ini|xml|csv|enc|properties))?$',
  '\\.(pem|key|p8|p12|pfx|jks|keystore|tfstate|tfvars)$',
]

const configNames = [
  'eslint\\.config\\.[^/]+',
  '\\.eslintrc[^/]*',
  '\\.eslintignore',
  'biome\\.jsonc?',
  '\\.prettierrc[^/]*',
  '\\.prettierignore',
  'prettier\\.config\\.[^/]+',
  '\\.stylelintrc[^/]*',
  'stylelint\\.config\\.[^/]+',
  '\\.shellcheckrc',
  'knip\\.[^/]+',
  'tsconfig[^/]*\\.json',
  'jsconfig\\.json',
  '(jest|vitest|playwright|cypress)\\.(config|setup|workspace)[^/]*',
  '\\.mocharc[^/]*',
  'vite\\.config\\.[^/]+',
  'babel\\.config\\.[^/]+',
  '\\.oxlintrc\\.json',
  '\\.editorconfig',
  'pytest\\.ini',
  'tox\\.ini',
  'ruff\\.toml',
  '\\.golangci\\.yml',
  '\\.rubocop\\.yml',
  '\\.swiftlint\\.yml',
  'lefthook\\.yml',
  '\\.pre-commit-config\\.yaml',
]

const configFolders = ['(^|/)\\.husky/']

const denyManifests = `(^|/)(${manifestNames.join('|')})$`

const denyEveryStage = [
  ...controlPaths,
  denyManifests,
  ...dependencyFolders,
  ...secretPaths,
  `(^|/)(${configNames.join('|')})$`,
  ...configFolders,
]

const stepsFolder = '^docs/plans/[^/]+/prs(/|$)'

const denyBuild = ['^docs/plans/status/', '^docs/plans/STATUS\\.md$', '^docs/plans/\\d{4}-\\d{2}-\\d{2}-[^/]+/']

function workOf(planFolder) {
  const match = planFolderShape.exec(planFolder)
  if (!match) throw new Error(`not a plan folder: ${planFolder}`)
  return match[1]
}

const statusFileOf = (planFolder) => `docs/plans/status/${workOf(planFolder)}.md`

export function allowedPaths(stage, planFolder) {
  const work = workOf(planFolder)
  if (stage === 'build') return { allow: ['^'], deny: [...denyEveryStage, ...denyBuild] }
  if (!planStages.includes(stage)) throw new Error(`unknown stage: ${stage}`)
  const allow = [`^${planFolder}/`, designFolder]
  if (stage === 'tasks') allow.push(`^docs/plans/status/${work}\\.md$`)
  return { allow, deny: [...denyEveryStage] }
}

const matches = (patterns, path, flags) => patterns.some((pattern) => new RegExp(pattern, flags).test(path))

function isProtected(patterns, path) {
  const compatible = path.normalize('NFKC')
  return [path, compatible, compatible.toLowerCase().toUpperCase()].some((form) => matches(patterns, form, 'iu'))
}

const cells = (line) => line.split('|').map((cell) => cell.trim())

const isStatusHeader = (line) => cells(line).join('|') === '|Chunk|Status|'

const escapes = (path) =>
  path.includes('\\') || path.split('/').some((part) => part === '' || part === '.' || part === '..')

const isText = (value) => value === null || typeof value === 'string'

function assertEntry(entry) {
  const valid =
    typeof entry === 'object' &&
    entry !== null &&
    Object.keys(entry).sort().join() === entryKeys.join() &&
    typeof entry.path === 'string' &&
    fileModes.includes(entry.mode) &&
    isText(entry.base) &&
    isText(entry.head) &&
    (entry.base !== null || entry.head !== null)
  if (!valid) throw new Error(`not a file entry: ${JSON.stringify(entry?.path ?? entry)}`)
}

const addsLink = ({ mode, head }) => head !== null && linkModes.includes(mode)

const isEdit = ({ base, head }) => base !== null && head !== null

function isOwnStatusRow(entry, chunks) {
  if (!isEdit(entry)) return false
  const base = entry.base.split('\n')
  const head = entry.head.split('\n')
  const isOwnRow = (line) => {
    const [before, first, , after, ...rest] = cells(line)
    return before === '' && chunks.includes(first) && after === '' && rest.length === 0
  }
  const hasTable = base.some(isStatusHeader)
  return (
    hasTable &&
    base.length === head.length &&
    base.every(
      (line, index) =>
        line === head[index] ||
        (isOwnRow(line) &&
          isOwnRow(head[index]) &&
          cells(line)[1] === cells(head[index])[1] &&
          statuses.includes(cells(head[index])[2])),
    )
  )
}

export function chunkStatus(text) {
  const lines = text.split(/\r?\n/u).filter((line) => line.startsWith('Status:'))
  return lines.length === 1 ? (statusLine.exec(lines[0])?.[1] ?? null) : null
}

export function rowStatus(text, chunk) {
  const lines = text.split('\n')
  if (!lines.some(isStatusHeader)) return null
  const rows = lines.map(cells).filter((row) => row.length === 4 && row[0] === '' && row[1] === chunk && row[3] === '')
  return rows.length === 1 && statuses.includes(rows[0][2]) ? rows[0][2] : null
}

const isStatusChange = (before, after) => {
  const ending = statusLine.exec(before)?.[2]
  return ending !== undefined && statusLine.exec(after)?.[2] === ending
}

function isOwnStatusLine(entry) {
  if (!isEdit(entry)) return false
  const base = entry.base.split('\n')
  const head = entry.head.split('\n')
  const hasOneStatus = (lines) => lines.filter((line) => line.startsWith('Status:')).length === 1
  return (
    hasOneStatus(base) &&
    hasOneStatus(head) &&
    base.length === head.length &&
    base.every((line, index) => line === head[index] || isStatusChange(line, head[index]))
  )
}

function isNewStatusFile(text, chunkNames) {
  const lines = text.trimEnd().split(/\r?\n/)
  const titled = lines[0].startsWith('# ') ? lines.slice(1) : lines
  const start = titled.findIndex((line) => line !== '')
  const [header = '', divider = '', ...rows] = titled.slice(start)
  const named = rows.map((row) => {
    const [before, name, status, after, ...rest] = cells(row)
    return before === '' && status === 'todo' && after === '' && rest.length === 0 ? name : null
  })
  return (
    isStatusHeader(header) &&
    /^\|( *:?-+:? *\|){2}$/u.test(divider.trimEnd()) &&
    chunkNames.length > 0 &&
    JSON.stringify(named.sort()) === JSON.stringify([...chunkNames].sort())
  )
}

function approvedPackage(note) {
  if (hiddenMarkers.test(note)) throw new Error('approval note may not hold markup or a code fence')
  const all = note.split(/\r\n|\r|\n/)
  const lines = all.slice(0, all.findLastIndex((line) => !blankLine.test(line)) + 1)
  const chosen = lines.filter((line) => line.startsWith('Chosen:'))
  const separated = lines.length === 1 || blankLine.test(lines.at(-2))
  if (chosen.length !== 1 || !lines.at(-1)?.startsWith('Chosen:') || !separated) {
    throw new Error(`approval note must end with a blank line and its only Chosen: line, found ${chosen.length}`)
  }
  const [, name, version] = chosenLine.exec(chosen[0].replace(/[ \t]+$/u, '')) ?? []
  if (!name || !exactVersion.test(version)) {
    throw new Error(`approval note needs name@exact-version: ${chosen[0]}`)
  }
  return [name, version]
}

function changesOnlyApprovedLines(entry, approved) {
  if (approved.size === 0 || !isEdit(entry)) return false
  const base = JSON.parse(entry.base)
  const head = JSON.parse(entry.head)
  const changed = [...approved.keys()].filter((name) =>
    dependencySections.some((section) => base[section]?.[name] !== head[section]?.[name]),
  )
  const atApprovedVersion = changed.every((name) =>
    dependencySections.every(
      (section) => base[section]?.[name] === head[section]?.[name] || head[section]?.[name] === approved.get(name),
    ),
  )
  if (changed.length === 0 || !atApprovedVersion) return false

  const otherLines = (text) =>
    text
      .split('\n')
      .filter((line) => !changed.some((name) => line.trim().startsWith(`${JSON.stringify(name)}:`)))
      .map((line) => line.replace(/,\s*$/, ''))
      .join('\n')
  const otherValues = (manifest) =>
    JSON.stringify(manifest, function (key, value) {
      const inDependencies = dependencySections.some((section) => manifest[section] === this)
      return inDependencies && changed.includes(key) ? undefined : value
    })
  return otherLines(entry.base) === otherLines(entry.head) && otherValues(base) === otherValues(head)
}

function nearestLockFolder(folder, lockFolders) {
  if (lockFolders.has(folder) || folder === '.') return folder
  return nearestLockFolder(posix.dirname(folder), lockFolders)
}

export function checkPaths(stage, planFolder, files, { chunks, stepsFile, notes }) {
  const { allow, deny } = allowedPaths(stage, planFolder)
  if (!Array.isArray(files)) throw new Error('files must be a list of file entries')
  files.forEach(assertEntry)
  const approved = new Map(notes.map(approvedPackage))
  const statusFile = statusFileOf(planFolder)
  const ownChunkFiles = chunks.map((chunk) => `${planFolder}/tasks/${chunk}.md`)

  const isDenied = (path) => isProtected(deny, path)
  const isDeniedBesidesManifests = (path) => isProtected(deny.filter((pattern) => pattern !== denyManifests), path)
  const isAllowed = (entry) => !addsLink(entry) && !escapes(entry.path) && matches(allow, entry.path, 'u')
  const name = (entry) => posix.basename(entry.path)

  const manifests = files.filter((entry) => name(entry) === manifestName)
  const approvedManifest = (entry) =>
    stage === 'build' &&
    isAllowed(entry) &&
    !isDeniedBesidesManifests(entry.path) &&
    changesOnlyApprovedLines(entry, approved)
  const lockFolders = new Set(
    files.filter((entry) => nodeLocks.includes(name(entry))).map((entry) => posix.dirname(entry.path)),
  )
  const unlocked =
    manifests.length > 0 && manifests.every(approvedManifest)
      ? manifests.map((entry) => nearestLockFolder(posix.dirname(entry.path), lockFolders))
      : []
  const isApprovedLock = (entry) =>
    nodeLocks.includes(name(entry)) && isEdit(entry) && unlocked.includes(posix.dirname(entry.path))

  const chunkNames = files
    .filter((entry) => entry.head !== null && posix.dirname(entry.path) === `${planFolder}/tasks`)
    .filter((entry) => entry.path.endsWith('.md'))
    .map((entry) => posix.basename(entry.path, '.md'))

  const passes = (entry) => {
    const { path } = entry
    if (!isAllowed(entry)) return false
    if (isProtected([stepsFolder], path)) return stage === 'build' && path === stepsFile && entry.base === null
    if (path === statusFile && stage === 'tasks') {
      return entry.base === null && entry.head !== null && isNewStatusFile(entry.head, chunkNames)
    }
    if (path === statusFile && stage === 'build') return isOwnStatusRow(entry, chunks)
    if (ownChunkFiles.includes(path) && stage === 'build') return isOwnStatusLine(entry)
    if (name(entry) === manifestName) return !isDenied(path) || approvedManifest(entry)
    if (isApprovedLock(entry)) return !isDeniedBesidesManifests(path)
    return !isDenied(path)
  }

  const outside = files.filter((entry) => !passes(entry)).map((entry) => entry.path)
  return { ok: outside.length === 0, outside }
}
