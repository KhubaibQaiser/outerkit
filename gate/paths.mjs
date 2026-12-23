import { posix } from 'node:path'

const planStages = ['align', 'plan', 'tasks']
const planFolderShape = /^docs\/plans\/(\d{4}-\d{2}-\d{2}-[a-z0-9-]+)$/
const symlinkMode = '120000'
const designFolder = '(^|/)\\.outerkit/design/'
const manifestName = 'package.json'
const nodeLocks = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb']
const statusLine = /^Status: (todo|building|in review|done|stopped)$/
const dependencySections = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']

const denyManifests =
  '(^|/)(package\\.json|package-lock\\.json|npm-shrinkwrap\\.json|yarn\\.lock|pnpm-lock\\.yaml|pnpm-workspace\\.yaml|bun\\.lockb?|deno\\.(json|jsonc|lock)|Cargo\\.(toml|lock)|go\\.(mod|sum)|pyproject\\.toml|requirements[^/]*\\.txt|Pipfile(\\.lock)?|poetry\\.lock|uv\\.lock|Gemfile(\\.lock)?|composer\\.(json|lock)|Brewfile(\\.lock\\.json)?)$'

const denyEveryStage = [
  '^\\.github/workflows/',
  '^gate/',
  '(^|/)\\.outerkit/(?!design/)',
  denyManifests,
  '(^|/)(\\.env(\\.[^/]*)?|\\.envrc|\\.npmrc|\\.netrc|secrets?(\\.[^/]*)?)$',
  '\\.(pem|key|p12|pfx|tfstate|tfvars)$',
  '(^|/)(eslint\\.config\\.[^/]+|\\.eslintrc[^/]*|\\.eslintignore|biome\\.jsonc?|\\.prettierrc[^/]*|\\.prettierignore|prettier\\.config\\.[^/]+|\\.stylelintrc[^/]*|stylelint\\.config\\.[^/]+|\\.shellcheckrc|knip\\.[^/]+|tsconfig[^/]*\\.json|(jest|vitest|playwright|cypress)\\.(config|setup|workspace)[^/]*|\\.mocharc[^/]*)$',
]

const denyBuild = [
  '^docs/plans/status/',
  '^docs/plans/STATUS\\.md$',
  '^docs/plans/\\d{4}-\\d{2}-\\d{2}-[^/]+/(tasks/|mode$)',
]

function workOf(planFolder) {
  const match = planFolderShape.exec(planFolder)
  if (!match) throw new Error(`not a plan folder: ${planFolder}`)
  return match[1]
}

const statusFileOf = (planFolder) => `docs/plans/status/${workOf(planFolder)}.md`

export function allowedPaths(stage, planFolder) {
  const work = workOf(planFolder)
  if (stage === 'build') return { allow: ['^'], deny: [...denyEveryStage, ...denyBuild, `^${planFolder}/`] }
  if (!planStages.includes(stage)) throw new Error(`unknown stage: ${stage}`)
  const allow = [`^${planFolder}/`, designFolder]
  if (stage === 'plan') allow.push(`^docs/plans/status/${work}\\.md$`)
  return { allow, deny: [...denyEveryStage] }
}

const matches = (patterns, path, flags) => patterns.some((pattern) => new RegExp(pattern, flags).test(path))

const escapes = (path) =>
  path.includes('\\') || path.split('/').some((part) => part === '' || part === '.' || part === '..')

function linkEscapes({ path, mode, head }) {
  if (mode !== symlinkMode || head === null) return false
  const target = posix.join(posix.dirname(path), head)
  return posix.isAbsolute(head) || target === '..' || target.startsWith('../')
}

const changedRegularFile = ({ mode, base, head }) => mode !== symlinkMode && base !== null && head !== null

function isOwnStatusRow(entry, chunk) {
  if (!chunk || !changedRegularFile(entry)) return false
  const base = entry.base.split('\n')
  const head = entry.head.split('\n')
  const cells = (line) => line.split('|').map((cell) => cell.trim())
  const isOwnRow = (line) => {
    const [before, first, , after, ...rest] = cells(line)
    return before === '' && first === chunk && after === '' && rest.length === 0
  }
  const hasTable = base.some((line) => cells(line).join('|') === '|Chunk|Status|')
  return (
    hasTable &&
    base.length === head.length &&
    base.every((line, index) => line === head[index] || (isOwnRow(line) && isOwnRow(head[index])))
  )
}

function isOwnStatusLine(entry) {
  if (!changedRegularFile(entry)) return false
  const base = entry.base.split('\n')
  const head = entry.head.split('\n')
  const hasOneStatus = (lines) => lines.filter((line) => line.startsWith('Status:')).length === 1
  return (
    hasOneStatus(base) &&
    hasOneStatus(head) &&
    base.length === head.length &&
    base.every((line, index) => line === head[index] || (statusLine.test(line) && statusLine.test(head[index])))
  )
}

function approvedPackages(notes) {
  const chosen = notes.flatMap((note) => [...note.matchAll(/^Chosen: (\S+)@([^\s@]+)\s*$/gm)])
  return new Map(chosen.map(([, name, version]) => [name, version]))
}

function changesOnlyApprovedLines(entry, notes) {
  const approved = approvedPackages(notes)
  if (approved.size === 0 || !changedRegularFile(entry)) return false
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

export function checkPaths(stage, planFolder, files, { chunk, notes }) {
  const { allow, deny } = allowedPaths(stage, planFolder)
  const statusFile = statusFileOf(planFolder)
  const ownChunkFile = `${planFolder}/tasks/${chunk}.md`
  const isDenied = (path) => matches(deny, path, 'i')
  const name = (entry) => posix.basename(entry.path)
  const isDeniedBesidesManifests = (path) =>
    matches(deny.filter((pattern) => pattern !== denyManifests), path, 'i')
  const manifests = files.filter((entry) => name(entry) === manifestName)
  const approvedManifest = (entry) =>
    stage === 'build' &&
    !isDeniedBesidesManifests(entry.path) &&
    changesOnlyApprovedLines(entry, notes)
  const manifestsPass = manifests.length > 0 && manifests.every(approvedManifest)

  const passes = (entry) => {
    const { path } = entry
    if (escapes(path) || linkEscapes(entry) || !matches(allow, path)) return false
    if (path === statusFile && stage === 'plan' && entry.base !== null) return false
    if (path === statusFile && stage === 'build') return isOwnStatusRow(entry, chunk)
    if (chunk && path === ownChunkFile && stage === 'build') return isOwnStatusLine(entry)
    if (name(entry) === manifestName) return !isDenied(path) || approvedManifest(entry)
    if (nodeLocks.includes(name(entry)) && manifestsPass) return !isDeniedBesidesManifests(path)
    return !isDenied(path)
  }

  const outside = files.filter((entry) => !passes(entry)).map((entry) => entry.path)
  return { ok: outside.length === 0, outside }
}
