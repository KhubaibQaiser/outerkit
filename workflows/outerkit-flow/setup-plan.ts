export type PackageManager = 'npm' | 'pnpm'
export type SetupPlan = { packageManager: string; commands: readonly string[]; scripts: readonly string[] }

export const MANAGERS: readonly PackageManager[] = ['npm', 'pnpm']
const CHECKED = ['lint', 'test', 'build']
const PNPM_SETUP = 'pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1'

const PLAIN = /^[A-Za-z0-9@._\/=:+,*~ -]+$/u
const VERSION = '@\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.-]+)?$'
const STARTER = new RegExp(`^(@[a-z0-9._-]+/)?create-[a-z0-9._-]+${VERSION}`, 'u')
const PACKAGE = new RegExp(`^(@[a-z0-9._-]+/)?[a-z0-9._-]+${VERSION}`, 'u')
const INSTALL: Record<PackageManager, readonly string[]> = { npm: ['npm install', 'npm i'], pnpm: ['pnpm add'] }
const INSTALL_FLAGS = ['-D', '-E', '--save-dev', '--save-exact']
const FLAG = /^--[a-z0-9-]+(=[A-Za-z0-9@._\/:+,*~-]+)?$/u
const FLAG_VALUE = /^[a-z0-9@][a-z0-9@*_/-]*$/u
const DENIED = ['--example', '--example-path', '--registry', '--force', '--legacy-peer-deps', '--global']
const ALIAS = /^(@[a-z0-9_-]*|~|[a-z0-9_-]+)\/\*$/iu
const OUTSIDE = /:\/\/|^[\/~]|\.\.|^(github|gitlab|bitbucket|git|git\+[a-z]+|file|link|npm):/iu

export function commandProblem(line: string, packageManager: string): string | null {
  if (!PLAIN.test(line) || line.trim() === '') return 'it is not one plain command'
  const tokens = line.trim().split(/ +/u)
  const values = tokens.map((token) => token.replace(/^--[a-z0-9-]+=/u, '')).filter((value) => !ALIAS.test(value))
  if (values.some((value) => OUTSIDE.test(value))) return 'it names a source or a path outside the default registry and the current folder'
  if (tokens.some((token) => DENIED.includes(token.split('=')[0] as string))) return 'it uses an option that is not allowed'
  const [first, second] = tokens
  if (first === 'npx') {
    const [, yes, starter, folder, ...rest] = tokens
    if (yes !== '--yes' || !STARTER.test(starter ?? '') || folder !== '.') return 'a starter is `npx --yes create-<name>@<exact version> . <options>`'
    if (rest.map((token) => token.replace(/^--[a-z0-9-]+=/u, '')).some((value) => value.includes('/') && !ALIAS.test(value))) return 'it names a source elsewhere, such as a repository or another package'
    const wrong = rest.some((token, at) => !(FLAG.test(token) || ((FLAG_VALUE.test(token) || ALIAS.test(token)) && (rest[at - 1]?.startsWith('--') ?? false))))
    return wrong ? 'the options of the starter are long options' : null
  }
  const install = `${first} ${second}`
  if (!Object.values(INSTALL).flat().includes(install)) return 'it is neither an official starter nor a package install'
  if (!INSTALL[packageManager as PackageManager]?.includes(install)) return `the package manager of this project is ${packageManager}`
  const rest = tokens.slice(2)
  const packages = rest.filter((token) => !INSTALL_FLAGS.includes(token))
  return packages.length > 0 && packages.every((token) => PACKAGE.test(token)) ? null : 'an install names each package with an exact version'
}

export function packagesOf(commands: readonly string[]): string[] {
  return commands.flatMap((command) => {
    const [first, ...rest] = command.trim().split(/ +/u)
    return first === 'npx' ? [rest[1] as string] : rest.slice(1).filter((token) => !INSTALL_FLAGS.includes(token))
  })
}

type Manifest = { scripts?: Record<string, string>; packageManager?: string; devEngines?: { packageManager?: { name?: string; version?: string } } }

export function pnpmPinned(packageFile: string): boolean {
  const { packageManager, devEngines } = JSON.parse(packageFile) as Manifest
  const engine = devEngines?.packageManager
  const named = engine?.name === 'pnpm' ? `pnpm@${engine.version ?? ''}` : (packageManager ?? '')
  return /^pnpm@\D*\d/u.test(named)
}

const scriptName = /^[a-z0-9][a-z0-9:_-]*$/iu

export function planProblem({ packageManager, commands, scripts }: SetupPlan): string | null {
  if (!MANAGERS.includes(packageManager as PackageManager)) return `the checks file covers ${MANAGERS.join(' and ')}, not ${packageManager}`
  if (commands.length === 0) return 'there is no command'
  for (const command of commands) {
    const problem = commandProblem(command, packageManager)
    if (problem) return `\`${command}\`: ${problem}`
  }
  if (scripts.length === 0 || !scripts.every((name) => scriptName.test(name))) return 'the checks need the plain names of the scripts they run'
  return null
}

type Checks = { packageManager: string; scripts: readonly string[]; defaultBranch: string; pnpmVersion?: string }

export function checksFile({ packageManager, scripts, defaultBranch, pnpmVersion }: Checks): string {
  const npm = packageManager === 'npm'
  const version = pnpmVersion ? ['        with:', `          version: ${JSON.stringify(pnpmVersion)}`] : []
  const setup = [
    ...(npm ? [] : [`      - uses: ${PNPM_SETUP}`, ...version]),
    '      - uses: actions/setup-node@v7',
    '        with:',
    "          node-version: 'lts/*'",
    `          cache: ${packageManager}`,
  ]
  const steps = [npm ? 'npm ci' : 'pnpm install --frozen-lockfile', ...scripts.map((name) => `${packageManager} run ${name}`)]
  return [
    'name: ci',
    'on:',
    '  pull_request:',
    '  push:',
    `    branches: [${JSON.stringify(defaultBranch)}]`,
    'permissions:',
    '  contents: read',
    'jobs:',
    '  checks:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v7',
    ...setup,
    ...steps.map((step) => `      - run: ${step}`),
    '',
  ].join('\n')
}

const PROJECT_FILES =
  /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|deno\.jsonc?|pyproject\.toml|requirements.*\.txt|setup\.py|Pipfile|go\.mod|Cargo\.toml|Gemfile|composer\.json|pom\.xml|build\.gradle(\.kts)?|Package\.swift|pubspec\.yaml|.*\.(csproj|sln))$/u

export const projectFiles = (files: readonly string[]) => files.filter((file) => PROJECT_FILES.test(file)).sort()

export type Checked = { packageManager: PackageManager; scripts: string[]; missing: string[]; unpinned: boolean } | { why: string }

export function scriptsOf(packageFile: string | null, files: readonly string[]): Checked {
  if (packageFile === null) return { why: 'the checks file is for JavaScript projects, and there is no package.json' }
  const packageManager = files.includes('package-lock.json') ? 'npm' : files.includes('pnpm-lock.yaml') ? 'pnpm' : null
  if (!packageManager) return { why: `there is no lock file of ${MANAGERS.join(' or ')}` }
  const declared = (JSON.parse(packageFile) as Manifest).scripts ?? {}
  const scripts = CHECKED.filter((name) => name in declared)
  if (scripts.length === 0) return { why: `package.json has no script called ${CHECKED.join(', ')}` }
  return { packageManager, scripts, missing: CHECKED.filter((name) => !(name in declared)), unpinned: packageManager === 'pnpm' && !pnpmPinned(packageFile) }
}

const fileCount = (n: number) => `${n} file${n === 1 ? '' : 's'}`

const UNSEEN = /[\p{C}\p{Zl}\p{Zp}]/gu
const ODD = /[\p{C}\p{Zl}\p{Zp}"\\]|^\s|\s$/u

export const shownName = (name: string) =>
  ODD.test(name) ? JSON.stringify(name).replace(UNSEEN, (char) => `\\u{${(char.codePointAt(0) as number).toString(16)}}`) : name

function fenced(lines: readonly string[]): string {
  const longest = Math.max(2, ...(lines.join('\n').match(/`+/gu) ?? []).map((run) => run.length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}\n${lines.join('\n')}\n${fence}`
}

const listed = (title: string, lines: readonly string[]) => (lines.length > 0 ? `${title}:\n\n${fenced(lines)}` : '')

export function firstCommitBody(files: readonly string[], ignored: readonly string[], leftOut: readonly string[]): string {
  const folders = new Map<string, number>()
  for (const file of files) {
    if (file.includes('/')) folders.set(file.split('/')[0] as string, (folders.get(file.split('/')[0] as string) ?? 0) + 1)
  }
  return [
    listed('Being left out', leftOut.map(shownName)),
    listed('Files in each folder', [...folders].sort().map(([folder, n]) => `${shownName(folder)}/: ${fileCount(n)}`)),
    listed('At the root', files.filter((file) => !file.includes('/')).map(shownName)),
    listed('Not in the commit already, because git ignores them or the workflow writes them itself', ignored.map(shownName)),
    listed('Every file', files.map(shownName)),
  ].filter(Boolean).join('\n\n')
}

export function namedFiles(files: readonly string[], typed: string): { gone: string[]; unknown: string[] } {
  const named = (name: string) => {
    const plain = name.replace(/^\.\//u, '').replace(/\/+$/u, '')
    return files.filter((file) => {
      const parts = file.split('/')
      return parts.some((_, at) => {
        const head = parts.slice(0, at + 1).join('/')
        return head === plain || shownName(head) === plain
      })
    })
  }
  const gone = new Set<string>()
  const unknown: string[] = []
  for (const line of typed.split('\n')) {
    let whole = named(line)
    if (whole.length === 0) whole = named(line.trim())
    for (const file of whole) gone.add(file)
    if (whole.length > 0) continue
    for (const name of line.split(',').map((part) => part.trim()).filter(Boolean)) {
      const found = named(name)
      if (found.length === 0) unknown.push(name)
      for (const file of found) gone.add(file)
    }
  }
  return { gone: [...gone], unknown }
}
