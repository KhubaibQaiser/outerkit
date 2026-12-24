export type PackageManager = 'npm' | 'pnpm'
export type SetupPlan = { packageManager: string; commands: readonly string[]; scripts: readonly string[] }

export const MANAGERS: readonly PackageManager[] = ['npm', 'pnpm']
const CHECKED = ['lint', 'test', 'build']

const PLAIN = /^[A-Za-z0-9@._\/=:+,* -]+$/u
const VERSION = '@\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.-]+)?$'
const STARTER = new RegExp(`^(@[a-z0-9._-]+/)?create-[a-z0-9._-]+${VERSION}`, 'u')
const PACKAGE = new RegExp(`^(@[a-z0-9._-]+/)?[a-z0-9._-]+${VERSION}`, 'u')
const INSTALL: Record<PackageManager, readonly string[]> = { npm: ['npm install', 'npm i'], pnpm: ['pnpm add'] }
const INSTALL_FLAGS = ['-D', '-E', '--save-dev', '--save-exact']
const FLAG = /^--[a-z0-9-]+(=[A-Za-z0-9@._\/:+,*-]+)?$/u
const FLAG_VALUE = /^[a-z0-9@][a-z0-9@*_/-]*$/u
const DENIED = ['--example', '--example-path', '--registry', '--force', '--legacy-peer-deps', '--global']
const OUTSIDE = /:\/\/|^[\/~]|\.\.|^(github|gitlab|bitbucket|git|git\+[a-z]+|file|link|npm):/iu

export function commandProblem(line: string, packageManager: string): string | null {
  if (!PLAIN.test(line) || line.trim() === '') return 'it is not one plain command'
  const tokens = line.trim().split(/ +/u)
  if (tokens.some((token) => OUTSIDE.test(token.replace(/^--[a-z0-9-]+=/u, '')))) return 'it names a source or a path outside the default registry and the current folder'
  if (tokens.some((token) => DENIED.includes(token.split('=')[0] as string))) return 'it uses an option that is not allowed'
  const [first, second] = tokens
  if (first === 'npx') {
    const [, yes, starter, folder, ...rest] = tokens
    if (yes !== '--yes' || !STARTER.test(starter ?? '') || folder !== '.') return 'a starter is `npx --yes create-<name>@<exact version> . <options>`'
    const wrong = rest.some((token, at) => !(FLAG.test(token) || (FLAG_VALUE.test(token) && (rest[at - 1]?.startsWith('--') ?? false))))
    return wrong ? 'the options of the starter are long options' : null
  }
  const install = `${first} ${second}`
  if (!Object.values(INSTALL).flat().includes(install)) return 'it is neither an official starter nor a package install'
  if (!INSTALL[packageManager as PackageManager]?.includes(install)) return `the package manager of this project is ${packageManager}`
  const rest = tokens.slice(2)
  const packages = rest.filter((token) => !INSTALL_FLAGS.includes(token))
  return packages.length > 0 && packages.every((token) => PACKAGE.test(token)) ? null : 'an install names each package with an exact version'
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

export function checksFile({ packageManager, scripts, defaultBranch }: { packageManager: string; scripts: readonly string[]; defaultBranch: string }): string {
  const npm = packageManager === 'npm'
  const steps = [...(npm ? ['npm ci'] : ['corepack enable', 'pnpm install --frozen-lockfile']), ...scripts.map((name) => `${packageManager} run ${name}`)]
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
    '      - uses: actions/setup-node@v7',
    '        with:',
    "          node-version: 'lts/*'",
    ...(npm ? ['          cache: npm'] : []),
    ...steps.map((step) => `      - run: ${step}`),
    '',
  ].join('\n')
}

const PROJECT_FILES =
  /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|deno\.jsonc?|pyproject\.toml|requirements.*\.txt|setup\.py|Pipfile|go\.mod|Cargo\.toml|Gemfile|composer\.json|pom\.xml|build\.gradle(\.kts)?|Package\.swift|pubspec\.yaml|.*\.(csproj|sln))$/u

export const projectFiles = (files: readonly string[]) => files.filter((file) => PROJECT_FILES.test(file)).sort()

export type Checked = { packageManager: PackageManager; scripts: string[]; missing: string[] } | { why: string }

export function scriptsOf(packageFile: string | null, files: readonly string[]): Checked {
  if (packageFile === null) return { why: 'the checks file is for JavaScript projects, and there is no package.json' }
  const packageManager = files.includes('package-lock.json') ? 'npm' : files.includes('pnpm-lock.yaml') ? 'pnpm' : null
  if (!packageManager) return { why: `there is no lock file of ${MANAGERS.join(' or ')}` }
  const declared = (JSON.parse(packageFile) as { scripts?: Record<string, string> }).scripts ?? {}
  const scripts = CHECKED.filter((name) => name in declared)
  if (scripts.length === 0) return { why: `package.json has no script called ${CHECKED.join(', ')}` }
  return { packageManager, scripts, missing: CHECKED.filter((name) => !(name in declared)) }
}
