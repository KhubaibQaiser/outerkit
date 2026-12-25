import '../../plugins/khubaib/lib/test-temp.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { app as fixtureApp, moved } from './fixture-app.mjs'

const script = fileURLToPath(new URL('./placement.mjs', import.meta.url))
const manifest = (deps = { react: '19.0.0' }) => JSON.stringify({ dependencies: deps })
const component = (name, ...imports) => `${imports.join('\n')}\nexport function ${name}() {\n  return <div />\n}\n`
const use = (name, from) => `import { ${name} } from '${from}'`

const repo = (files, { git = true, deps } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'placement-'))
  for (const [path, text] of Object.entries({ 'package.json': manifest(deps), ...files })) {
    if (text === null) continue
    mkdirSync(join(dir, dirname(path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  if (git) assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0)
  return dir
}

const runScript = (path, ...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return { status, stdout, stderr }
}

const run = (...args) => runScript(script, ...args)

const clean = (files, options) => assert.deepEqual(run(repo(files, options)), { status: 0, stdout: '', stderr: '' })

const findings = (files, expected, options) => {
  const { status, stdout, stderr } = run(repo(files, options))
  assert.equal(stderr, '')
  assert.deepEqual(stdout.trimEnd().split('\n'), expected)
  assert.equal(status, 1)
}

const cannot = (args, message) => {
  const { status, stdout, stderr } = run(...args)
  assert.equal(stdout, '')
  assert.match(stderr, message)
  assert.equal(status, 2)
}

const app = (...imports) => component('App', ...imports)

const tidy = {
  'src/main.tsx': app(use('Card', './components/card/card'), use('List', './features/list/list')),
  'src/components/card/card.tsx': component('Card', use('useCard', './use-card'), use('Badge', './components/badge')),
  'src/components/card/use-card.ts': 'export const useCard = () => 1\n',
  'src/components/card/use-card.test.ts': use('useCard', './use-card'),
  'src/components/card/card.test.tsx': use('Card', './card'),
  'src/components/card/card.module.css': '.a {}\n',
  'src/components/card/components/badge.tsx': component('Badge', use('useTheme', '../../../hooks/use-theme')),
  'src/features/list/list.tsx': component('List', use('useTheme', '../../hooks/use-theme'), use('Card', '../../components/card/card')),
  'src/hooks/use-theme.ts': 'export const useTheme = () => 1\n',
  'src/orphan.ts': 'export const orphan = 1\n',
}

test('a clean repository has no findings', () => clean(tidy))

test('rule 4: a unit with companion files is a folder', () =>
  findings(
    {
      'src/main.tsx': app(use('Card', './components/card')),
      'src/components/card.tsx': component('Card'),
      'src/components/card.test.tsx': use('Card', './card'),
    },
    ['src/components/card.tsx: rule 4 (folder): this unit has 2 files; move src/components/card.test.tsx to src/components/card/card.test.tsx, src/components/card.tsx to src/components/card/card.tsx'],
  ))

test('rule 4: platform files make one unit of several files', () =>
  findings(
    {
      'src/main.tsx': app(use('useSwap', './hooks/use-swap')),
      'src/features/list.tsx': component('List', use('useSwap', '../hooks/use-swap')),
      'src/hooks/use-swap.web.ts': 'export const useSwap = () => 1\n',
      'src/hooks/use-swap.native.ts': 'export const useSwap = () => 2\n',
    },
    ['src/hooks/use-swap.native.ts: rule 4 (folder): this unit has 2 files; move src/hooks/use-swap.native.ts to src/hooks/use-swap/use-swap.native.ts, src/hooks/use-swap.web.ts to src/hooks/use-swap/use-swap.web.ts'],
  ))

test('rule 4: a test stays next to its unit', () =>
  findings(
    {
      'src/main.tsx': app(use('sum', './utils/sum'), use('List', './list')),
      'src/list.tsx': component('List', use('sum', './utils/sum')),
      'src/utils/sum.ts': 'export const sum = 1\n',
      'src/other/sum.test.ts': use('sum', '../utils/sum'),
    },
    ['src/other/sum.test.ts: rule 4 (folder): a test or story stays next to its unit; also src/utils/sum.ts: rule 4 (folder): this unit has 2 files; move src/other/sum.test.ts to src/utils/sum/sum.test.ts, src/utils/sum.ts to src/utils/sum/sum.ts'],
  ))

test('rule 4: a folder holding one file is that file', () =>
  findings(
    { 'src/main.tsx': app(use('Card', './components/card/card')), 'src/components/card/card.tsx': component('Card') },
    ['src/components/card/card.tsx: rule 4 (folder): a unit of one file is not a folder; move src/components/card/card.tsx to src/components/card.tsx'],
  ))

test('rule 7: a file one unit imports sits in that unit', () =>
  findings(
    {
      'src/main.tsx': app(use('Card', './components/card/card')),
      'src/components/card/card.tsx': component('Card', use('format', '../../utils/format')),
      'src/components/card/styles.css': '',
      'src/utils/format.ts': 'export const format = 1\n',
    },
    ['src/utils/format.ts: rule 7 (placed by use): only src/components/card/ imports it; move src/utils/format.ts to src/components/card/format.ts'],
  ))

test('rule 7: a private file of a single-file unit makes that unit a folder', () =>
  findings(
    {
      'src/components/card.tsx': component('Card', use('format', '../utils/format')),
      'src/utils/format.ts': 'export const format = 1\n',
    },
    ['src/utils/format.ts: rule 7 (placed by use): only src/components/card.tsx imports it; move src/components/card.tsx to src/components/card/card.tsx, src/utils/format.ts to src/components/card/format.ts'],
  ))

test('rule 7: a file two units import is not inside one of them', () =>
  findings(
    {
      'src/main.tsx': app(use('Card', './components/card/card'), use('List', './list')),
      'src/list.tsx': component('List', use('format', './components/card/format')),
      'src/components/card/card.tsx': component('Card', use('format', './format')),
      'src/components/card/format.ts': 'export const format = 1\n',
    },
    [
      'src/components/card/format.ts: rule 7 (placed by use): 2 units import it; also src/components/card/card.tsx: rule 4 (folder): a unit of one file is not a folder; move src/components/card/card.tsx to src/components/card.tsx, src/components/card/format.ts to src/lib/card/format.ts',
    ],
  ))

test('rule 7: a file a deeper unit alone imports moves down to it', () =>
  findings(
    {
      'src/main.tsx': app(use('Card', './card/card')),
      'src/card/card.tsx': component('Card', use('Row', './components/row/row')),
      'src/card/components/row/row.tsx': component('Row', use('pad', '../../pad')),
      'src/card/components/row/row.css': '',
      'src/card/pad.ts': 'export const pad = 1\n',
    },
    ['src/card/pad.ts: rule 7 (placed by use): only src/card/components/row/ imports it; move src/card/pad.ts to src/card/components/row/pad.ts'],
  ))

test('rule 5: a hook two features use sits in the hooks folder', () =>
  findings(
    {
      'src/features/a/a.tsx': component('A', use('useUser', './use-user')),
      'src/features/a/use-user.ts': 'export const useUser = 1\n',
      'src/features/b/b.tsx': component('B', use('useUser', '../a/use-user')),
    },
    ['src/features/a/use-user.ts: rule 5 (shared hook): 2 features use it; move src/features/a/use-user.ts to src/hooks/a/use-user.ts'],
  ))

test('rule 5: two units of one feature may share a hook inside it', () =>
  clean({
    'src/features/a/one.tsx': component('One', use('useUser', './use-user')),
    'src/features/a/two.tsx': component('Two', use('useUser', './use-user')),
    'src/features/a/use-user.ts': 'export const useUser = 1\n',
  }))

test('rule 9: a lazily loaded file has no other importer', () =>
  findings(
    {
      'src/main.tsx': app(use('Chart', './chart'), use('Panel', './panel')),
      'src/panel.tsx': component('Panel', "const load = () => import('./chart')"),
      'src/chart.tsx': component('Chart'),
    },
    ['src/chart.tsx: rule 9 (lazy code): src/panel.tsx loads it with import(), and src/main.tsx imports it directly; keep import() as its only importer, and move what others need into its own file'],
  ))

test('rule 9: a type import of a lazy file is not a second importer', () =>
  clean({
    'src/main.tsx': app("const load = () => import('./chart')", "import type { Props } from './chart'"),
    'src/panel.tsx': component('Panel', "import { type Props } from './chart'"),
    'src/chart.tsx': component('Chart', 'export type Props = object'),
  }))

test('rule 9: a lazily loaded file has one loader', () =>
  findings(
    {
      'src/a.tsx': component('A', "const load = () => import('./chart')"),
      'src/b.tsx': component('B', "const load = () => import('./chart')"),
      'src/chart.tsx': component('Chart'),
    },
    ['src/chart.tsx: rule 9 (lazy code): src/a.tsx loads it with import(), and so does src/b.tsx; keep import() as its only importer, and move what others need into its own file'],
  ))

test('tests and stories are not importers', () =>
  clean({
    'src/x-parts/y.ts': 'export const y = 1\n',
    'src/z.stories.tsx': use('y', './x-parts/y'),
    'src/__tests__/z.tsx': use('y', '../x-parts/y'),
    'src/x.tsx': component('X'),
  }))

const layout = {
  'src/main.tsx': app(use('Card', './card/card')),
  'src/card/card.tsx': component('Card', use('Badge', './badge')),
  'src/card/badge.tsx': component('Badge'),
}
const layoutFinding = ['src/card/badge.tsx: folder-hierarchy (layout): a subcomponent sits in components/; move src/card/badge.tsx to src/card/components/badge.tsx']
const switches = (state) => ({ '.outerkit/guardrails.json': JSON.stringify({ version: 1, switches: { 'folder-hierarchy': state } }) })

test('folder-hierarchy is on by default', () => findings(layout, layoutFinding))

test('folder-hierarchy stays on where the project says on', () => findings({ ...layout, ...switches('on') }, layoutFinding))

test('the layout check is skipped where the project switches it off, and the rules still apply', () => {
  clean({ ...layout, ...switches('off') })
  findings(
    { ...switches('off'), 'src/a.tsx': component('A', use('x', './utils/x')), 'src/utils/x.ts': 'export const x = 1\n' },
    ['src/utils/x.ts: rule 7 (placed by use): only src/a.tsx imports it; move src/a.tsx to src/a/a.tsx, src/utils/x.ts to src/a/x.ts'],
  )
})

test('a switch file it cannot read stops the run', () =>
  cannot([repo({ ...tidy, '.outerkit/guardrails.json': '{' })], /^placement: could not check: project layer file .*not JSON/))

test('a repository without React gets no output, whatever it holds', () => {
  const files = { 'src/a.ts': "import { x } from './utils/x'\n", 'src/utils/x.ts': 'export const x = 1\n', 'src/broken.ts': 'const = (\n' }
  clean(files, { deps: {} })
})

test('a next.config file makes a React repository', () =>
  findings(
    { 'next.config.mjs': 'export default {}\n', 'a.ts': "import './utils/x'\n", 'utils/x.ts': 'export const x = 1\n' },
    ['utils/x.ts: rule 7 (placed by use): only a.ts imports it; move a.ts to a/a.ts, utils/x.ts to a/x.ts'],
    { deps: {} },
  ))

test('Next.js: route files stay, and what one route uses is not moved into it', () =>
  clean(
    {
      'app/layout.tsx': component('Layout', use('Nav', '../components/nav')),
      'app/page.tsx': component('Page', use('Table', './components/table'), use('Sk', '../components/sk'), use('Nav', '../components/nav')),
      'app/components/table.tsx': component('Table'),
      'app/loading.tsx': component('Loading', use('Sk', '../components/sk')),
      'components/sk.tsx': component('Sk'),
      'components/nav.tsx': component('Nav'),
    },
    { deps: { next: '16.0.0', react: '19.0.0' } },
  ))

test('Next.js: what one route alone uses may not sit under another route', () =>
  findings(
    {
      'app/a/page.tsx': component('Page'),
      'app/a/components/table.tsx': component('Table'),
      'app/b/page.tsx': component('Page', use('Table', '../a/components/table')),
    },
    ['app/a/components/table.tsx: rule 7 (placed by use): only app/b/page.tsx imports it; move app/a/components/table.tsx to app/b/components/table.tsx'],
    { deps: { next: '16.0.0' } },
  ))

test('Next.js: a skeleton a loading screen imports stays beside its component', () =>
  clean(
    {
      'app/page.tsx': component('Page', use('Meals', '../components/meals/meals')),
      'app/loading.tsx': component('Loading', use('Sk', '../components/meals/components/meals-skeleton')),
      'components/meals/meals.tsx': component('Meals', use('Sk', './components/meals-skeleton')),
      'components/meals/components/meals-skeleton.tsx': component('Sk'),
    },
    { deps: { next: '16.0.0' } },
  ))

test('Expo Router: routes keep their names, and other code leaves app/', () =>
  findings(
    {
      'app/index.tsx': component('Index', use('Row', './row')),
      'app/[id].tsx': component('Id', use('Row', './row')),
      'app/row.tsx': component('Row'),
    },
    ['app/row.tsx: rule 4 (routes): only route files go under app/, and this one is imported; move app/row.tsx to components/row.tsx'],
    { deps: { expo: '54.0.0', 'expo-router': '6.0.0', react: '19.0.0' } },
  ))

test('an import cycle ends, and neither side is told to move into the other', () =>
  clean({
    'src/a.ts': "import './b'\n",
    'src/b.ts': "import './a'\n",
    'src/c.tsx': component('C'),
  }))

test('a member of a cycle is placed by the importers outside it', () =>
  findings({ 'src/x.tsx': component('X', "import './a'"), 'src/a.ts': "import './b'\n", 'src/b.ts': "import './a'\n" }, [
    'src/a.ts: rule 7 (placed by use): only src/x.tsx imports it; also src/x.tsx: rule 7 (placed by use): only src/b.ts imports it; move src/a.ts to src/b/components/x/a.ts, src/b.ts to src/b/b.ts, src/x.tsx to src/b/components/x/x.tsx',
  ]))

test('tsconfig paths are followed, through extends and references', () => {
  const finding = ['src/utils/x.ts: rule 7 (placed by use): only src/a.tsx imports it; move src/a.tsx to src/a/a.tsx, src/utils/x.ts to src/a/x.ts']
  const files = { 'src/a.tsx': component('A', use('x', '@/utils/x')), 'src/utils/x.ts': 'export const x = 1\n' }
  findings({ ...files, 'tsconfig.json': '{ "extends": "./base.json" }', 'base.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }' }, finding)
  findings(
    {
      ...files,
      'tsconfig.json': '{ "files": [], "references": [{ "path": "./tsconfig.app.json" }] }',
      'tsconfig.app.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }',
    },
    finding,
  )
  findings({ ...files, 'jsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }' }, finding)
})

test('require, export from, import equals and import types count as imports', () => {
  const x = 'export const x = 1\n'
  for (const line of ["require('./utils/x')", "export { x } from './utils/x'\nconst y = 1", "import x = require('./utils/x')", "type X = import('./utils/x').X"]) {
    const { stdout } = run(repo({ 'src/a.ts': `${line}\n`, 'src/utils/x.ts': x }))
    assert.match(stdout, /^src\/utils\/x\.ts: rule 7 /, line)
  }
})

test('monorepo: a package is judged by itself, and what another package imports is shared', () =>
  findings(
    {
      'package.json': '{}',
      'packages/ui/package.json': manifest(),
      'packages/ui/src/a.tsx': component('A', use('x', './utils/x'), use('y', './utils/y')),
      'packages/ui/src/utils/x.ts': 'export const x = 1\n',
      'packages/ui/src/utils/y.ts': 'export const y = 1\n',
      'packages/web/package.json': manifest(),
      'packages/web/b.tsx': component('B', use('x', '../ui/src/utils/x')),
      'packages/api/package.json': '{}',
      'packages/api/c.ts': "import './utils/z'\n",
      'packages/api/utils/z.ts': 'export const z = 1\n',
    },
    ['packages/ui/src/utils/y.ts: rule 7 (placed by use): only packages/ui/src/a.tsx imports it; move packages/ui/src/a.tsx to packages/ui/src/a/a.tsx, packages/ui/src/utils/y.ts to packages/ui/src/a/y.ts'],
  ))

test('a package entry and a config file are left where they are', () =>
  held({
    'package.json': JSON.stringify({ dependencies: { react: '19.0.0' }, main: './src/utils/entry.ts' }),
    'src/a.tsx': component('A', use('e', './utils/entry')),
    'src/utils/entry.ts': 'export const e = 1\n',
    'vite.config.ts': 'export default {}\n',
    'src/b.ts': "import '../vite.config'\n",
  }, 'src/utils/entry.ts', 'src/utils/entry.ts is a public or app entry'))

test('a file it cannot parse stops the run', () =>
  cannot([repo({ ...tidy, 'src/broken.ts': 'const = (\n' })], /^placement: could not check: src\/broken\.ts:1 cannot be parsed/))

test('a file it cannot read stops the run', () => {
  const dir = repo(tidy)
  symlinkSync('nowhere.ts', join(dir, 'src/gone.ts'))
  cannot([dir], /^placement: could not check: .*gone\.ts/)
})

test('a broken package.json or tsconfig stops the run', () => {
  cannot([repo({ 'package.json': '{', 'a.ts': '' })], /package\.json is not valid JSON/)
  cannot([repo({ ...tidy, 'tsconfig.json': '{ "extends": "./absent.json" }' })], /^placement: could not check: .*absent\.json/)
})

test('a folder outside git, a missing folder and a second argument stop the run', () => {
  cannot([repo(tidy, { git: false })], /^placement: could not check: .*git/)
  cannot([join(tmpdir(), 'absent-folder')], /^placement: could not check: /)
  cannot(['a', 'b'], /usage/)
})

const x = 'export const x = 1\n'
const moving = (moves) => `move ${Object.keys(moves).sort().map((from) => `${from} to ${moves[from]}`).join(', ')}`
const only = (file, user, to, beside) =>
  `${file}: rule 7 (placed by use): only ${user} imports it; ${moving({ [file]: to, ...(beside && { [user]: `${user.replace(/\.[^.]+$/, '')}/${beside}` }) })}`
const unjudged = (file, reason, rule = 'rule 7 (placed by use)') => `placement: not judged: ${file}: ${rule} applies, but ${reason}`

test('a file in lib/, components/ui/ or components/form/ may have one user', () =>
  clean({
    'src/a.tsx': component('A', use('x', './lib/x'), use('Button', './components/ui/button'), use('Field', './components/form/field')),
    'src/lib/x.ts': x,
    'src/components/ui/button.tsx': component('Button'),
    'src/components/form/field.tsx': component('Field'),
  }))

test('a single-use component loose in components/ is still reported', () =>
  findings({ 'src/a.tsx': component('A', use('Row', './components/row')), 'src/components/row.tsx': component('Row') }, [
    only('src/components/row.tsx', 'src/a.tsx', 'src/a/components/row.tsx', 'a.tsx'),
  ]))

test('a file inside one feature that another feature uses is still reported', () =>
  findings(
    {
      'src/features/a/a.tsx': component('A', use('x', './x')),
      'src/features/a/x.ts': x,
      'src/features/b/b.tsx': component('B', use('x', '../a/x')),
    },
    ['src/features/a/x.ts: rule 7 (placed by use): 2 units import it; move src/features/a/x.ts to src/lib/a/x.ts'],
  ))

test('tool files are neither judged nor counted as users', () =>
  clean({
    'src/main.tsx': app(use('P', './providers')),
    'src/providers.tsx': component('P'),
    '.storybook/preview.tsx': "import '../src/providers'\nimport './mock'\n",
    '.storybook/mock.ts': x,
    'tailwind.config.ts': "import './src/theme/colors'\n",
    'src/theme/colors.ts': x,
    'vitest.setup.ts': "import './src/mocks/server'\n",
    'src/mocks/server.ts': x,
    'scripts/seed.ts': "import './helper'\nimport '../src/utils/db'\n",
    'scripts/helper.ts': x,
    'src/utils/db.ts': x,
  }))

test('a destination keeps the folder, so files of one name do not meet', () =>
  findings(
    {
      'src/a.tsx': component('A', use('x', './one/x'), "import './two/x'"),
      'src/one/x.ts': x,
      'src/two/x.ts': x,
    },
    [
      'src/one/x.ts: rule 7 (placed by use): only src/a.tsx imports it; also src/two/x.ts: rule 7 (placed by use): only the unit of src/a.tsx imports it; move src/a.tsx to src/a/a.tsx, src/one/x.ts to src/a/one/x.ts, src/two/x.ts to src/a/two/x.ts',
    ],
  ))

test('a path that exists is never named', () =>
  findings(
    {
      'src/card/card.tsx': component('Card', use('x', '../utils/x')),
      'src/card/x.ts': x,
      'src/card/card.css': '',
      'src/utils/x.ts': x,
      'src/other.tsx': component('O', use('x', './card/x')),
      'src/third.tsx': component('T', use('x', './card/x')),
      'src/lib/card/x.ts': x,
    },
    [unjudged('src/card/x.ts', 'src/lib/card/x.ts is already taken'), unjudged('src/utils/x.ts', 'src/card/x.ts is already taken')],
  ))

test('two findings that would name one path name none', () =>
  findings(
    {
      'src/features/a/x.ts': x,
      'src/utils/a/x.ts': x,
      'src/c.tsx': component('C', "import './features/a/x'", "import './utils/a/x'"),
    },
    [unjudged('src/features/a/x.ts', 'two moves would take src/c/a/x.ts'), unjudged('src/utils/a/x.ts', 'two moves would take src/c/a/x.ts')],
  ))

test('a feature or a route named tests or test is code like any other', () => {
  const files = {
    'src/features/tests/tests.tsx': component('Tests', use('x', '../../utils/x')),
    'src/features/tests/tests.css': '',
    'src/utils/x.ts': x,
    'src/billing.tsx': component('B', use('x', './utils/x')),
  }
  clean(files)
  clean(
    { 'app/test/page.tsx': component('P', use('x', '../../utils/x')), 'app/pay/page.tsx': component('Q', use('x', '../../utils/x')), 'utils/x.ts': x },
    { deps: { next: '16.0.0' } },
  )
})

test("a test in a package's own test folder is left alone, and nothing there is a user", () =>
  findings(
    {
      'src/a.tsx': component('A', use('x', './utils/x'), use('y', './utils/y'), use('z', './utils/z')),
      'src/b.tsx': component('B', use('x', './utils/x')),
      'src/utils/x.ts': x,
      'src/utils/y.ts': x,
      'src/utils/z.ts': x,
      'tests/lib/x.test.ts': "import '../../src/utils/x'\n",
      'e2e/x.spec.ts': "import '../src/utils/x'\n",
      'test/helpers.ts': "import '../src/utils/y'\n",
      'src/__mocks__/z.ts': "import '../utils/z'\n",
    },
    [
      'src/utils/y.ts: rule 7 (placed by use): only src/a.tsx imports it; also src/utils/z.ts: rule 7 (placed by use): only the unit of src/a.tsx imports it; move src/a.tsx to src/a/a.tsx, src/utils/y.ts to src/a/y.ts, src/utils/z.ts to src/a/z.ts',
    ],
  ))

const routed = manifest(
  Object.fromEntries(['react', 'react-router-dom', '@tanstack/react-router', 'wouter', 'react-router', '@react-navigation/stack', 'lucide-react'].map((name) => [name, '19.0.0'])),
)

test('a file that builds routes with a routing library is an entry file', () => {
  const pages = { 'package.json': routed, 'src/main.tsx': app(use('router', './routing/table')), 'src/pages/home.tsx': component('Home') }
  for (const [pkg, api] of [['react-router-dom', 'createBrowserRouter'], ['@tanstack/react-router', 'createRootRoute'], ['wouter', 'Route'], ['react-router', 'useRoutes'], ['@react-navigation/stack', 'createStackNavigator']]) {
    clean({ ...pages, 'src/routing/table.tsx': `import { ${api} } from '${pkg}'\nimport { Home } from '../pages/home'\nexport const router = [${api}, Home]\n` })
  }
  findings({ ...pages, 'src/routing/table.tsx': "import { Link } from 'react-router-dom'\nimport { Home } from '../pages/home'\nexport const router = [Link, Home]\n" }, [
    only('src/pages/home.tsx', 'src/routing/table.tsx', 'src/routing/table/components/home.tsx', 'table.tsx'),
  ])
})

test('a file an .mdx file imports is not moved, and the rest of its package is judged', () => {
  const files = { ...lone, 'src/c.tsx': component('C', use('Row', './components/row')), 'src/components/row.tsx': component('Row'), 'src/docs/post.mdx': "import { Row } from '../components/row'\n\n<Row />\n" }
  held(files, 'src/components/row.tsx', 'src/docs/post.mdx names src/components/row.tsx by its path')
  assert.ok(movesOf(files).moves['src/utils/x.ts'])
})

test('a file is never told to move to where it is: its owner moves instead', () =>
  findings({ 'src/a.tsx': component('A', use('B', './a/components/b'), use('C', './a/components/c')), 'src/a/components/b.tsx': component('B'), 'src/a/components/c.tsx': component('C') }, [
    'src/a.tsx: rule 4 (folder): it uses files in src/a/, so it belongs there; move src/a.tsx to src/a/a.tsx',
  ]))

test('a component with its own style file is a folder', () =>
  findings(
    { 'src/main.tsx': app(use('Card', './components/card')), 'src/components/card.tsx': component('Card', "import './card.module.css'"), 'src/components/card.module.css': '.a {}\n' },
    ['src/components/card.tsx: rule 4 (folder): this unit has 2 files; move src/components/card.module.css to src/components/card/card.module.css, src/components/card.tsx to src/components/card/card.tsx'],
  ))

test('a move that follows from another is part of the same line', () =>
  findings(
    {
      'src/x.tsx': component('X', "import './utils/a'"),
      'src/utils/a.ts': "import './b'\n",
      'src/utils/b.ts': "import './c'\n",
      'src/utils/c.ts': x,
    },
    [
      'src/utils/a.ts: rule 7 (placed by use): only src/x.tsx imports it; also src/utils/c.ts: rule 7 (placed by use): only src/utils/b.ts imports it; also src/utils/b.ts: rule 7 (placed by use): only the unit of src/x.tsx imports it; move src/utils/a.ts to src/x/a.ts, src/utils/b.ts to src/x/b/b.ts, src/utils/c.ts to src/x/b/c.ts, src/x.tsx to src/x/x.tsx',
    ],
  ))

test('a missing package stops the run', () => {
  const copy = mkdtempSync(join(tmpdir(), 'placement-copy-'))
  for (const part of ['plugins/khubaib/lib', 'plugins/khubaib/skills/react-practices/scripts', 'lint-plugin/placement']) {
    cpSync(fileURLToPath(new URL(`../../${part}`, import.meta.url)), join(copy, part), { recursive: true })
  }
  const { status, stdout, stderr } = runScript(join(copy, 'lint-plugin/placement/placement.mjs'), repo(tidy))
  assert.equal(stdout, '')
  assert.match(stderr, /^placement: could not check: .*typescript/)
  assert.equal(status, 2)
})

test('a folder it cannot read stops the run', () => {
  for (const tracked of [false, true]) {
    const dir = repo({ ...tidy, 'src/hidden/u.ts': x })
    if (tracked) assert.equal(spawnSync('git', ['-C', dir, 'add', '-A']).status, 0)
    chmodSync(join(dir, 'src/hidden'), 0)
    try {
      cannot([dir], /^placement: could not check: /)
    } finally {
      chmodSync(join(dir, 'src/hidden'), 0o755)
    }
  }
})

test('the work to check 6,000 files stays within its limit', () => {
  const files = { 'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }' }
  const count = 6000
  for (let i = 0; i < count; i += 1) {
    const imports = [1, 7, 31, 101, 503, 1009].filter((step) => i + step < count).map((step) => `import '@/features/f${(i + step) % 40}/c${i + step}'`)
    files[`src/features/f${i % 40}/c${i}.tsx`] = component(`C${i}`, ...imports)
  }
  const dir = repo(files)
  const counts = mkdtempSync(join(tmpdir(), 'placement-counts-'))
  const { status, stderr } = spawnSync(process.execPath, [script, dir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, NODE_V8_COVERAGE: counts } })
  assert.equal(stderr, '')
  assert.equal(status, 1)
  const { functions } = readdirSync(counts)
    .flatMap((name) => JSON.parse(readFileSync(join(counts, name))).result)
    .find(({ url }) => url.endsWith('/placement.mjs'))
  const work = functions.flatMap(({ ranges }) => ranges).reduce((sum, { count }) => sum + count, 0)
  assert.ok(work > 0 && work < 90_000_000, `${work} blocks run`)
})

const owner = 'src/features/profile/profile-form'
const fixtureReports = [
  [only('src/app/actions.ts', `${owner}/`, `${owner}/actions.ts`), { 'src/app/actions.ts': `${owner}/actions.ts` }],
  [
    only('src/components/theme-provider.tsx', 'src/components/providers.tsx', 'src/components/providers/components/theme-provider.tsx', 'providers.tsx'),
    { 'src/components/theme-provider.tsx': 'src/components/providers/components/theme-provider.tsx', 'src/components/providers.tsx': 'src/components/providers/providers.tsx' },
  ],
  [
    only('src/constants/routes.ts', 'src/components/site-header.tsx', 'src/components/site-header/routes.ts', 'site-header.tsx'),
    { 'src/constants/routes.ts': 'src/components/site-header/routes.ts', 'src/components/site-header.tsx': 'src/components/site-header/site-header.tsx' },
  ],
  [
    'src/features/meals/delete-meal-dialog.tsx: rule 7 (placed by use): only src/features/meals/meal-detail.tsx imports it; also src/features/meals/query-keys.ts: rule 7 (placed by use): only the unit of src/features/meals/meal-detail.tsx imports it; move src/features/meals/delete-meal-dialog.tsx to src/features/meals/meal-detail/components/delete-meal-dialog.tsx, src/features/meals/meal-detail.tsx to src/features/meals/meal-detail/meal-detail.tsx, src/features/meals/query-keys.ts to src/features/meals/meal-detail/query-keys.ts',
    {
      'src/features/meals/delete-meal-dialog.tsx': 'src/features/meals/meal-detail/components/delete-meal-dialog.tsx',
      'src/features/meals/meal-detail.tsx': 'src/features/meals/meal-detail/meal-detail.tsx',
      'src/features/meals/query-keys.ts': 'src/features/meals/meal-detail/query-keys.ts',
    },
  ],
  [
    only('src/features/meals/meal-card.tsx', 'src/features/meals/meal-list/', 'src/features/meals/meal-list/components/meal-card.tsx'),
    { 'src/features/meals/meal-card.tsx': 'src/features/meals/meal-list/components/meal-card.tsx' },
  ],
  [
    only('src/hooks/use-theme.ts', 'src/app/settings/components/theme-toggle.tsx', 'src/app/settings/components/theme-toggle/use-theme.ts', 'theme-toggle.tsx'),
    {
      'src/hooks/use-theme.ts': 'src/app/settings/components/theme-toggle/use-theme.ts',
      'src/app/settings/components/theme-toggle.tsx': 'src/app/settings/components/theme-toggle/theme-toggle.tsx',
    },
  ],
  [only('src/types/user.ts', `${owner}/`, `${owner}/user.ts`), { 'src/types/user.ts': `${owner}/user.ts` }],
]

test('an app of about 50 files gets exactly the reports its single-use files earn', () =>
  findings(fixtureApp, fixtureReports.map(([report]) => report)))

test('following every report on that app leaves nothing to report', () => {
  clean(moved(fixtureApp, Object.assign({}, ...fixtureReports.map(([, moves]) => moves))))
})

const next = { deps: { next: '16.0.0', react: '19.0.0' } }
const loneX = only('src/utils/x.ts', 'src/a.tsx', 'src/a/x.ts', 'a.tsx')
const usingX = { 'src/a.tsx': component('A', use('x', './utils/x')), 'src/utils/x.ts': x }
const chart = { 'src/chart.tsx': component('Chart'), 'src/lazy.tsx': component('L', "const load = () => import('./chart')") }
const also = (line) => `src/chart.tsx: rule 9 (lazy code): src/lazy.tsx loads it with import(), and ${line} imports it directly; keep import() as its only importer, and move what others need into its own file`

test('declaration files, imports of test files and tool folders below the root do not change who uses a file', () => {
  findings({ ...usingX, 'src/global.d.ts': "import './utils/x'\n", 'src/c.ts': "import './utils/x.test'\n", 'src/utils/x.test.ts': x }, [
    'src/utils/x.ts: rule 7 (placed by use): only src/a.tsx imports it; move src/a.tsx to src/a/a.tsx, src/utils/x.test.ts to src/a/x/x.test.ts, src/utils/x.ts to src/a/x/x.ts',
  ])
  clean({ ...usingX, 'src/features/scripts/list.tsx': component('List', use('x', '../../utils/x')) })
})

test('a spec file stays next to its unit', () =>
  findings({ ...usingX, 'src/b.tsx': component('B', use('x', './utils/x')), 'src/other/x.spec.ts': "import '../utils/x'\n" }, [
    'src/other/x.spec.ts: rule 4 (folder): a test or story stays next to its unit; also src/utils/x.ts: rule 4 (folder): this unit has 2 files; move src/other/x.spec.ts to src/utils/x/x.spec.ts, src/utils/x.ts to src/utils/x/x.ts',
  ]))

test('an import that leads out of the repository files is not followed', () =>
  clean({
    '.gitignore': 'node_modules/\n',
    'node_modules/z/package.json': '{',
    'node_modules/z/index.js': x,
    'src/a.tsx': component('A', "import 'z'"),
  }))

test('a platform file importing its sibling is not a second importer of a lazy file', () => {
  const { stdout } = run(
    repo({ 'package.json': manifest(), 'src/chart.web.tsx': component('Chart', "import './chart.native'"), 'src/chart.native.tsx': component('Chart'), 'src/lazy.tsx': chart['src/lazy.tsx'] }),
  )
  assert.doesNotMatch(stdout, /rule 9/)
})

test('a container folder or a package folder is never a unit', () => {
  clean({ 'src/utils/utils.ts': x, 'src/utils/y.ts': x, 'src/a.tsx': component('A', use('x', './utils/y')), 'src/b.tsx': component('B', use('x', './utils/y')) })
  clean({
    'packages/ui/package.json': manifest(),
    'packages/ui/ui.ts': x,
    'packages/ui/y.ts': x,
    'packages/ui/a.tsx': component('A', use('x', './y')),
    'packages/ui/other/b.tsx': component('B', use('x', '../y')),
  })
})

test('a unit folder may be spelled in another case than its main file', () =>
  clean({ 'src/Card/card.tsx': component('Card', use('x', './y')), 'src/Card/y.ts': x }))

test('cycles of any length are left to the linter, and an import into a finished one still counts', () => {
  findings({ 'src/x.tsx': component('X', "import './utils/a'"), 'src/utils/a.ts': "import './b'\n", 'src/utils/b.ts': "import './c'\n", 'src/utils/c.ts': "import './a'\n" }, [
    'src/utils/a.ts: rule 7 (placed by use): only src/x.tsx imports it; also src/x.tsx: rule 7 (placed by use): only src/utils/c.ts imports it; move src/utils/a.ts to src/utils/c/components/x/a.ts, src/utils/c.ts to src/utils/c/c.ts, src/x.tsx to src/utils/c/components/x/x.tsx',
  ])
  findings({ 'src/r.tsx': component('R', "import './utils/p'", "import './utils/q'"), 'src/utils/p.ts': x, 'src/utils/q.ts': "import './p'\n" }, [
    'src/utils/q.ts: rule 7 (placed by use): only src/r.tsx imports it; also src/utils/p.ts: rule 7 (placed by use): only the unit of src/r.tsx imports it; move src/r.tsx to src/r/r.tsx, src/utils/p.ts to src/r/p.ts, src/utils/q.ts to src/r/q.ts',
  ])
})

test("a unit's own files do not make its main a shared or misplaced file", () =>
  clean({ 'src/card/card.tsx': component('Card'), 'src/card/demo.ts': "import './card'\n" }))

test('a loading screen still counts when it is the only importer, and only a framework screen is set aside', () => {
  findings(
    { 'app/a/components/sk.tsx': component('Sk'), 'app/b/loading.tsx': component('Loading', use('Sk', '../a/components/sk')) },
    [only('app/a/components/sk.tsx', 'app/b/loading.tsx', 'app/b/components/sk.tsx')],
    next,
  )
  clean({ ...usingX, 'src/loading.ts': "import './utils/x'\n" })
})

test('only the shared lib/ may hold a file with one user, and a lib file may have its own folder of helpers', () => {
  findings({ 'src/a.tsx': component('A', use('x', './features/f/lib/x')), 'src/features/f/lib/x.ts': x }, [
    only('src/features/f/lib/x.ts', 'src/a.tsx', 'src/a/f/x.ts', 'a.tsx'),
  ])
  clean({ 'src/lib/a.ts': "import './a/b'\n", 'src/lib/a/b.ts': x })
})

test('a destination has no components/ when the layout is off, and a unit folder moves as it is', () => {
  const row = { 'src/a.tsx': component('A', use('Row', './row')), 'src/row.tsx': component('Row') }
  findings({ ...switches('off'), ...row }, [only('src/row.tsx', 'src/a.tsx', 'src/a/row.tsx', 'a.tsx')])
  findings(
    { 'src/a.tsx': component('A', use('Row', './components/row/row')), 'src/components/row/row.tsx': component('Row'), 'src/components/row/row.css': '' },
    ['src/components/row/row.tsx: rule 7 (placed by use): only src/a.tsx imports it; move src/a.tsx to src/a/a.tsx, src/components/row/row.css to src/a/components/row/row.css, src/components/row/row.tsx to src/a/components/row/row.tsx'],
  )
})

test('a file under one route used by two other places moves to the shared level, and one used within its route stays', () => {
  findings(
    { 'app/a/components/table.tsx': component('Table'), 'app/b/page.tsx': component('P', use('Table', '../a/components/table')), 'app/c/page.tsx': component('P', use('Table', '../a/components/table')) },
    ['app/a/components/table.tsx: rule 7 (placed by use): 2 units import it; move app/a/components/table.tsx to components/table.tsx'],
    next,
  )
  clean({ 'app/a/components/table.tsx': component('Table'), 'app/a/page.tsx': component('P', use('Table', './components/table')), 'app/a/layout.tsx': component('L', use('Table', './components/table')) }, next)
})

test('a shared destination follows what the file is: a hook, a component or neither', () => {
  const two = (from, name) => ({ 'src/features/b/one.tsx': component('One', use(name, from)), 'src/features/c/two.tsx': component('Two', use(name, from)) })
  const shared = (path, to) => `${path}: rule 7 (placed by use): 2 units import it; move ${path} to ${to}`
  findings({ 'src/features/a/use-toast.tsx': component('Toast'), ...two('../a/use-toast', 'Toast') }, [
    'src/features/a/use-toast.tsx: rule 5 (shared hook): 2 features use it; move src/features/a/use-toast.tsx to src/hooks/a/use-toast.tsx',
  ])
  findings({ 'src/features/a/schema.ts': 'export const Schema = (value) => value\n', ...two('../a/schema', 'Schema') }, [shared('src/features/a/schema.ts', 'src/lib/a/schema.ts')])
  findings({ 'src/features/a/row.tsx': component('Row'), ...two('../a/row', 'Row') }, [shared('src/features/a/row.tsx', 'src/components/a/row.tsx')])
  findings({ 'src/features/a/row/row.tsx': component('Row'), 'src/features/a/row/row.css': '', ...two('../a/row/row', 'Row') }, [
    'src/features/a/row/row.tsx: rule 7 (placed by use): 2 units import it; move src/features/a/row/row.css to src/components/a/row/row.css, src/features/a/row/row.tsx to src/components/a/row/row.tsx',
  ])
  findings({ 'src/features/a/[id]/schema.ts': x, ...two('../a/[id]/schema', 'x') }, [shared('src/features/a/[id]/schema.ts', 'src/lib/a/schema.ts')])
})

test('a file only another package imports is left where it is', () =>
  held(
    {
      'package.json': '{}',
      'packages/ui/package.json': manifest(),
      'packages/ui/z.ts': x,
      'packages/web/package.json': manifest(),
      'packages/web/b.tsx': component('B', use('x', '../ui/z')),
    },
    'packages/ui/z.ts',
    'packages/ui/z.ts is imported from another package, by packages/web/b.tsx',
  ))

test('Expo Router under src/ names a destination under src/', () =>
  findings(
    { 'src/app/index.tsx': component('I', use('Row', './row')), 'src/app/row.tsx': component('Row') },
    ['src/app/row.tsx: rule 4 (routes): only route files go under app/, and this one is imported; move src/app/row.tsx to src/components/row.tsx'],
    { deps: { 'expo-router': '6.0.0', react: '19.0.0' } },
  ))

test('an entry or router file is not judged itself', () => {
  clean({ 'src/main.tsx': app(), 'src/main.test.tsx': use('App', './main') })
  clean({
    'package.json': routed,
    'src/main.tsx': app(use('router', './table')),
    'src/table.tsx': "import { createBrowserRouter as make } from 'react-router-dom'\nexport const router = make([])\n",
    'src/table.test.tsx': use('router', './table'),
  })
})

test('a renamed router function counts, and the same names from elsewhere do not', () => {
  const page = { 'package.json': routed, 'src/main.tsx': app(use('router', './table')), 'src/home.tsx': component('Home'), 'src/router-kit.ts': 'export const createRouter = 1\n' }
  const table = (line) => ({ ...page, 'src/table.ts': `${line}\nimport { Home } from './home'\nexport const router = Home\n` })
  clean(table("import { createBrowserRouter as make } from 'react-router-dom'"))
  findings(table("import { Route } from 'lucide-react'"), [only('src/home.tsx', 'src/table.ts', 'src/table/components/home.tsx', 'table.ts')])
  findings(table("import { createRouter } from './router-kit'"), [
    'src/home.tsx: rule 7 (placed by use): only src/table.ts imports it; also src/router-kit.ts: rule 7 (placed by use): only the unit of src/table.ts imports it; move src/home.tsx to src/table/components/home.tsx, src/router-kit.ts to src/table/router-kit.ts, src/table.ts to src/table/table.ts',
  ])
})

test("an owner's own finding is not replaced by what its helpers say about it", () =>
  findings({ 'src/a.tsx': component('A', use('B', './a/components/b')), 'src/a.test.tsx': use('A', './a'), 'src/a/components/b.tsx': component('B') }, [
    'src/a.tsx: rule 4 (folder): this unit has 2 files; move src/a.test.tsx to src/a/a.test.tsx, src/a.tsx to src/a/a.tsx',
  ]))

test('a test in a package without React is not reported', () =>
  clean({ 'package.json': '{}', 'ui/package.json': manifest(), 'ui/a.ts': x, 'api/x.ts': x, 'api/other/x.test.ts': "import '../x'\n" }))

test('only an import that carries no code is a type import', () => {
  for (const line of ["import './chart'", "import Chart, { type P } from './chart'", "import { Chart, type P } from './chart'", "import {} from './chart'"]) {
    findings({ ...chart, 'src/main.tsx': app(line) }, [also('src/main.tsx')])
  }
  clean({ ...chart, 'src/main.tsx': app("export type { P } from './chart'") })
})

test('an import() or require() of a path built at run time is passed over, whatever the variable is called', () =>
  clean({
      'tsconfig.json': '{ "compilerOptions": { "paths": { "name": ["./src/chart"] } } }',
      'src/a.ts': 'export const load = (name) => [import(name), require(name), require()]\n',
      'src/chart.tsx': component('Chart'),
      'src/main.tsx': app(use('Chart', './chart')),
  }))

test('platform files and plain JavaScript are found by an import without a suffix', () => {
  for (const file of ['x.web.ts', 'x.native.ts', 'x.ios.ts', 'x.android.ts', 'x.js', 'x.jsx']) {
    findings({ 'src/a.tsx': component('A', use('x', './utils/x')), [`src/utils/${file}`]: x }, [
      only(`src/utils/${file}`, 'src/a.tsx', `src/a/${file}`, 'a.tsx'),
    ])
  }
})

test('a tsconfig that includes no file is not an error', () => {
  for (const config of ['{ "include": ["nowhere"] }', '{ "files": [] }']) clean({ ...tidy, 'tsconfig.json': config })
})

test('Next.js: pages/, root files and a next.config without the dependency are entries', () => {
  clean({ 'pages/index.tsx': component('Index', use('About', './about')), 'pages/about.tsx': component('About') }, next)
  clean({ 'src/middleware.ts': "import './utils/x'\n", 'src/utils/x.ts': x }, next)
  clean({ 'next.config.mjs': 'export default {}\n', 'app/page.tsx': component('P', use('x', '../utils/x')), 'utils/x.ts': x })
})

test('a file named like an app entry deeper in the tree is an ordinary file', () =>
  findings({ 'src/features/f/main.tsx': component('M', use('x', '../../utils/x')), 'src/utils/x.ts': x }, [
    only('src/utils/x.ts', 'src/features/f/main.tsx', 'src/features/f/main/x.ts', 'main.tsx'),
  ]))

test('a tracked file that was deleted is not looked for', () => {
  const dir = repo(tidy)
  assert.equal(spawnSync('git', ['-C', dir, 'add', '-A']).status, 0)
  rmSync(join(dir, 'src/orphan.ts'))
  assert.deepEqual(run(dir), { status: 0, stdout: '', stderr: '' })
})

test('a destination that is taken in any spelling or extension is not named', () => {
  const card = { 'src/main.tsx': app(use('Card', './components/card')), 'src/components/card.tsx': component('Card'), 'src/components/card.css': '' }
  findings({ ...card, 'src/components/card/CARD.css': '' }, [unjudged('src/components/card.tsx', 'src/components/card/card.css is already taken', 'rule 4 (folder)')])
  findings({ ...usingX, 'src/a/x.tsx': x }, [unjudged('src/utils/x.ts', 'src/a/x.ts is already taken')])
})

test('a unit that moves takes its helpers, subcomponents and tests along in one line', () => {
  const unit = { 'src/x.tsx': component('X', use('Card', './card/card')), 'src/card/card.css': '' }
  const moved = { 'src/card/card.css': 'src/x/components/card/card.css', 'src/card/card.tsx': 'src/x/components/card/card.tsx', 'src/x.tsx': 'src/x/x.tsx' }
  findings({ ...unit, 'src/card/card.tsx': component('Card', use('y', '../utils/y')), 'src/utils/y.ts': x }, [
    `src/utils/y.ts: rule 7 (placed by use): only src/card/ imports it; also src/card/card.tsx: rule 7 (placed by use): only src/x.tsx imports it; ${moving({ ...moved, 'src/utils/y.ts': 'src/x/components/card/y.ts' })}`,
  ])
  findings({ ...unit, 'src/card/card.tsx': component('Card', use('Badge', './badge')), 'src/card/badge.tsx': component('Badge') }, [
    `src/card/badge.tsx: folder-hierarchy (layout): a subcomponent sits in components/; also src/card/card.tsx: rule 7 (placed by use): only src/x.tsx imports it; ${moving({ ...moved, 'src/card/badge.tsx': 'src/x/components/card/components/badge.tsx' })}`,
  ])
})

test('files that only use each other end up in one unit', () =>
  findings(
    {
      'src/card/card.tsx': component('Card'),
      'src/card/y.ts': "import '../h'\n",
      'src/h.ts': "import './card/card'\nimport './utils/k'\n",
      'src/utils/k.ts': x,
    },
    [
      'src/h.ts: rule 7 (placed by use): only src/card/ imports it; also src/utils/k.ts: rule 7 (placed by use): only src/card/ imports it; move src/h.ts to src/card/h.ts, src/utils/k.ts to src/card/k.ts',
    ],
  ))

test('a file under a route with a user inside the route and one outside moves to the shared level', () =>
  findings(
    { 'app/a/components/table.tsx': component('Table'), 'app/a/other/view.tsx': component('V', use('Table', '../components/table')), 'app/b/page.tsx': component('P', use('Table', '../a/components/table')) },
    ['app/a/components/table.tsx: rule 7 (placed by use): 2 units import it; move app/a/components/table.tsx to components/table.tsx'],
    next,
  ))

test('a hook written in a .tsx file is not sent to a components/ folder', () =>
  findings({ 'src/a.tsx': component('A', use('Toast', './utils/use-toast')), 'src/utils/use-toast.tsx': component('Toast') }, [
    only('src/utils/use-toast.tsx', 'src/a.tsx', 'src/a/use-toast.tsx', 'a.tsx'),
  ]))

test('a file named like its package folder is not the main file of a unit', () =>
  findings({ 'package.json': '{}', 'packages/ui/package.json': manifest(), 'packages/ui/ui.ts': x, 'packages/ui/a.tsx': component('A', use('x', './ui')) }, [
    only('packages/ui/ui.ts', 'packages/ui/a.tsx', 'packages/ui/a/ui.ts', 'a.tsx'),
  ]))

test('a test in __tests__ goes with the module it imports, not with a folder of the same name', () => {
  const dir = {
    'src/main.tsx': app(use('List', './list'), use('Row', './list/list')),
    'src/list.ts': x,
    'src/list/list.tsx': component('Row', use('y', './y')),
    'src/list/y.ts': x,
    'src/list/__tests__/list.test.ts': "import '../../list'\n",
  }
  const { stdout } = run(repo(dir))
  assert.match(stdout, /src\/list\/__tests__\/list\.test\.ts to src\/list\.test\.ts$/m)
})

test('an import of a folder that holds no index does not resolve', () =>
  findings({ 'src/utils/x.ts': x, 'src/a.ts': "import './utils/'\n" }, ["placement: not judged: the repository root package: './utils/' in src/a.ts does not resolve"]))

test('a lazy-code line names files by where they are now', () => {
  const { stdout } = run(
    repo({
      'src/a.tsx': component('A', use('P', './utils/panel')),
      'src/utils/panel.tsx': component('P', "const load = () => import('./chart')", "const other = () => import('./b')"),
      'src/utils/chart.tsx': component('Chart'),
      'src/utils/b.tsx': component('B', use('Chart', './chart')),
    }),
  )
  assert.match(stdout, /^src\/utils\/chart\.tsx: rule 9 \(lazy code\): src\/utils\/panel\.tsx loads it/m)
})

const movesOf = (files, options) => {
  const { status, stdout, stderr } = run(repo(files, options))
  assert.equal(stderr, '')
  const lines = stdout.trimEnd().split('\n')
  const pairs = lines.flatMap((line) => line.split('; move ')[1]?.split(', ') ?? []).map((pair) => pair.split(' to '))
  return { status, lines, moves: Object.fromEntries(pairs) }
}

const held = (files, file, reason, options) => {
  const { lines, moves } = movesOf(files, options)
  assert.equal(moves[file], undefined, lines.join('\n'))
  assert.ok(
    lines.some((line) => line.startsWith('placement: not judged: ') && line.endsWith(reason)),
    lines.join('\n'),
  )
}

const lone = { 'src/a.tsx': component('A', use('x', './utils/x')), 'src/utils/x.ts': x }

test('mocks and snapshots in their own folders move with their unit', () => {
  const { moves } = movesOf({ ...lone, 'src/utils/__mocks__/x.ts': x, 'src/utils/__snapshots__/x.snap': '' })
  assert.equal(moves['src/utils/__mocks__/x.ts'], 'src/a/__mocks__/x.ts')
  assert.equal(moves['src/utils/__snapshots__/x.snap'], 'src/a/__snapshots__/x.snap')
})

test('a test of a module with the same name elsewhere does not move with this one', () => {
  const { moves, lines } = movesOf({
    ...lone,
    'src/b.tsx': component('B', use('x', './lib/x')),
    'src/lib/x.ts': x,
    'src/lib/x.test.ts': '',
    'src/utils/__tests__/x.test.ts': use('x', '../../lib/x'),
  })
  assert.equal(moves['src/utils/x.ts'] === undefined, false, lines.join('\n'))
  assert.equal(moves['src/utils/__tests__/x.test.ts'], undefined, lines.join('\n'))
})

test('a unit folder that holds a package stays', () =>
  held(
    { 'src/a.tsx': component('A', use('Card', './ui-parts/card/card')), 'src/ui-parts/card/card.tsx': component('Card'), 'src/ui-parts/card/sample/package.json': '{}' },
    'src/ui-parts/card/card.tsx',
    'src/ui-parts/card/sample/package.json is a public or app entry',
  ))

test('a unit folder that holds a router or a route file stays', () => {
  held(
    {
      'src/a.tsx': component('A', use('Card', './ui-parts/card/card')),
      'src/ui-parts/card/card.tsx': component('Card'),
      'src/ui-parts/card/table.tsx': component('Table', use('Route', 'react-router')),
    },
    'src/ui-parts/card/card.tsx',
    'src/ui-parts/card/table.tsx is a public or app entry',
    { deps: { react: '19.0.0', 'react-router': '7.0.0' } },
  )
  held(
    {
      'app/blog/blog.tsx': component('Blog'),
      'app/blog/page.tsx': component('Page', use('Blog', './blog')),
      'app/other/page.tsx': component('Page', use('Blog', '../blog/blog')),
    },
    'app/blog/blog.tsx',
    'app/blog/page.tsx is a public or app entry',
    { deps: { react: '19.0.0', next: '16.0.0' } },
  )
})

test('Expo Router: an imported file with a default export or a layout name stays in app/', () => {
  const deps = { react: '19.0.0', 'expo-router': '6.0.0' }
  for (const [file, text] of [
    ['app/helper.tsx', 'export default function Helper() {\n  return <div />\n}\n'],
    ['app/_layout.tsx', component('Layout')],
  ]) {
    held({ 'src/a.tsx': component('A', `import '../${file.replace('.tsx', '')}'`), [file]: text }, file, `${file} is a public or app entry`, { deps })
  }
})

test('a unit folder with a file another package imports stays', () =>
  held(
    {
      'src/features/b/list.tsx': component('List', use('Card', '../a/card/card')),
      'src/features/a/card/card.tsx': component('Card'),
      'src/features/a/card/format.ts': x,
      'packages/b/package.json': manifest(),
      'packages/b/screen.ts': use('x', '../../src/features/a/card/format'),
    },
    'src/features/a/card/card.tsx',
    'src/features/a/card/format.ts is imported from another package, by packages/b/screen.ts',
  ))

test('no unit folder takes the name of a folder of shared files', () =>
  held({ 'src/a.ts': "import './utils/types'\n", 'src/utils/types.ts': x, 'src/utils/types.test.ts': '' }, 'src/utils/types.ts', 'a folder named types/ holds shared files, not one unit'))

test('a unit keeps out of a folder of shared files when it has a user', () =>
  held(
    { 'src/a.ts': "import './utils/lib'\n", 'src/utils/lib.ts': x, 'src/utils/lib.test.ts': '' },
    'src/utils/lib.ts',
    'a folder named lib/ holds shared files, not one unit',
  ))

test('no move makes a route or an app entry', () =>
  held(
    { 'app/blog/page.tsx': component('Page', use('List', './list')), 'app/blog/list.tsx': component('List', use('Shell', '../../utils/layout')), 'utils/layout.tsx': component('Shell') },
    'utils/layout.tsx',
    'app/blog/list/components/layout.tsx would be a route or app entry',
    { deps: { react: '19.0.0', next: '16.0.0' } },
  ))

test('no move crosses into another package', () =>
  held({ ...lone, 'src/a/package.json': '{}' }, 'src/utils/x.ts', 'src/a/a.tsx is in another package'))

test('a workspace import that does not resolve stops placement by use in both packages', () => {
  const { lines, moves } = movesOf({
    'packages/app/package.json': manifest({ react: '19.0.0', ui: '1.0.0' }),
    'packages/app/main.ts': "import 'ui/nope'\n",
    'packages/ui/package.json': JSON.stringify({ name: 'ui', dependencies: { react: '19.0.0' } }),
    'packages/ui/src/a.tsx': component('A', use('x', './utils/x')),
    'packages/ui/src/utils/x.ts': x,
  })
  assert.deepEqual(moves, {})
  assert.deepEqual(lines, [
    "placement: not judged: packages/app: 'ui/nope' in packages/app/main.ts does not resolve",
    "placement: not judged: packages/ui: 'ui/nope' in packages/app/main.ts does not resolve",
  ])
})

test('a computed import of an unknown alias does not resolve', () =>
  findings({ 'src/a.ts': 'export const load = (n) => import(`~/screens/${n}`)\n' }, [
    "placement: not judged: the repository root package: '~/screens/' in src/a.ts does not resolve",
  ]))

test('assets, built-ins, virtual modules, other file types and mocks need not resolve', () =>
  clean({
    'src/a.tsx': component('A', "import 'fs'", "import 'virtual:pwa'", "import './nope.svg'", "import './grammar.peg'", "vi.mock('./missing')"),
    'src/grammar.peg': '',
  }))

test('a path a config, a manifest, a tool file or an HTML file holds keeps the file', () => {
  for (const [where, text] of [
    ['package.json', JSON.stringify({ dependencies: { react: '19.0.0' }, jest: { setupFiles: ['./src/utils/x.ts'] } })],
    ['package.json', JSON.stringify({ dependencies: { react: '19.0.0' }, jest: { setupFiles: ['./src/utils/x'] } })],
    ['vite.config.ts', "export default { entry: 'src/utils/x.ts' }\n"],
    ['scripts/build.ts', "export const input = './src/utils/x'\n"],
    ['index.html', '<script type="module" src="/src/utils/x.ts"></script>\n'],
  ]) {
    held({ ...lone, [where]: text }, 'src/utils/x.ts', `${where} names src/utils/x.ts by its path`)
  }
})

test('a computed import keeps its folder even when the move stays inside it', () =>
  held(
    { 'src/main.ts': 'export const load = (n) => import(`./utils/${n}`)\n', 'src/utils/x.ts': x, 'src/utils/x.test.ts': '' },
    'src/utils/x.ts',
    'src/main.ts names src/utils/x.test.ts by its path',
  ))

test('a snapshot goes with the test that moves to its unit', () => {
  const { moves } = movesOf({ ...lone, 'src/b.tsx': component('B', use('x', './utils/x')), 'src/other/x.test.ts': use('x', '../utils/x'), 'src/other/__snapshots__/x.test.ts.snap': '' })
  assert.equal(moves['src/other/__snapshots__/x.test.ts.snap'], 'src/utils/x/__snapshots__/x.test.ts.snap')
})

test('a folder of one file keeps it when another file moves in beside it', () => {
  const { moves, lines } = movesOf({
    'src/features/a/list/list.tsx': component('List', use('Delta', '../../b/delta')),
    'src/features/b/delta.tsx': component('Delta'),
  })
  assert.deepEqual(moves, { 'src/features/b/delta.tsx': 'src/features/a/list/components/b/delta.tsx' }, lines.join('\n'))
  assert.equal(lines.length, 1)
})

test('a line that the planned moves settle is not left behind', () =>
  findings(
    {
      'src/features/a/beta.ts': x,
      'src/features/a/list/list.ts': "import '../beta'\n",
      'src/features/a/list.tsx': component('List'),
    },
    ['src/features/a/beta.ts: rule 7 (placed by use): only src/features/a/list/ imports it; move src/features/a/beta.ts to src/features/a/list/beta.ts'],
  ))

test('a layout the rules would turn round in is left as it is, and the rest is still reported', () =>
  findings(
    {
      'src/features/a/list.ts': "import '../../utils/alpha'\n",
      'src/features/a/list/delta.tsx': component('Delta', "import '../../../utils/gamma'"),
      'src/features/a/list/x.tsx': component('X', "import './alpha'"),
      'src/features/a/list/alpha.tsx': component('Alpha', "import '../../../utils/gamma'"),
      'src/features/a/list/alpha.test.tsx': '',
      'src/utils/gamma.ts': "import '../components/delta'\n",
      'src/utils/alpha.ts': "import '../features/a/list/delta'\n",
      'src/components/delta.ts': "import '../features/a/list'\n",
    },
    [
      'src/utils/gamma.ts: rule 7 (placed by use): only src/features/a/list/alpha.tsx imports it; move src/features/a/list/alpha.test.tsx to src/features/a/list/alpha/alpha.test.tsx, src/features/a/list/alpha.tsx to src/features/a/list/alpha/alpha.tsx, src/utils/gamma.ts to src/features/a/list/alpha/gamma.ts',
    ],
  ))

test('a subcomponent in a folder under components/ is where it belongs', () =>
  clean({
    'src/main.tsx': app(use('List', './features/a/list/list')),
    'src/features/a/list/list.tsx': component('List', use('Delta', './components/b/delta')),
    'src/features/a/list/components/b/delta.tsx': component('Delta'),
  }))

const barrel = (...names) => names.map((name) => `export * from './${name}'\n`).join('')
const viaBarrel = 'is reached only through a re-export file'

test('what is reached only through a re-export file is not moved, nor is the re-export file', () => {
  const flat = {
    'src/main.tsx': app(use('Chip', './components')),
    'src/components/index.ts': barrel('chip', 'tag'),
    'src/components/chip.tsx': component('Chip'),
    'src/components/tag.tsx': component('Tag'),
  }
  assert.deepEqual(movesOf(flat).moves, {})
  held(flat, 'src/components/chip.tsx', `src/components/chip.tsx ${viaBarrel}`)
  const shared = {
    'src/features/a/list.tsx': component('List', use('Card', '../../components/card')),
    'src/features/b/grid.tsx': component('Grid', use('Card', '../../components/card')),
    'src/components/card/index.ts': barrel('card', 'title'),
    'src/components/card/card.tsx': component('Card'),
    'src/components/card/title.tsx': component('Title'),
  }
  assert.deepEqual(movesOf(shared).moves, {})
  held(shared, 'src/components/card/index.ts', `src/components/card/index.ts ${viaBarrel}`)
})

test('a destination git ignores, or one that exists on disk, is not named', () => {
  const files = { 'src/features/a/a.tsx': component('A', use('x', '../../utils/x')), 'src/utils/x.ts': x, 'src/features/b/b.tsx': component('B', use('x', '../../utils/x')), 'src/features/a/use-y.ts': x }
  const shared = { 'src/features/a/list.tsx': component('List', use('x', './x')), 'src/features/b/grid.tsx': component('Grid', use('x', '../a/x')), 'src/features/a/x.ts': x }
  held({ ...shared, '.gitignore': 'lib/\n' }, 'src/features/a/x.ts', 'src/lib/a/x.ts is ignored by git')
  held({ ...shared, '.gitignore': '*.log\n', 'src/lib/a/x.ts/build.log': '' }, 'src/features/a/x.ts', 'src/lib/a/x.ts is already taken')
  assert.equal(movesOf({ ...shared, '.gitignore': 'lib/\n' }).status, 1)
})

test('server-only and client-only need no package in a Next.js package', () => {
  const files = { ...lone, 'src/b.ts': "import 'server-only'\nimport 'client-only'\n" }
  assert.ok(movesOf(files, { deps: { react: '19.0.0', next: '16.0.0' } }).moves['src/utils/x.ts'])
  assert.deepEqual(movesOf(files).moves, {})
})

test('a unit that imports a stylesheet, an image or data with another name by a relative path stays whole', () => {
  for (const asset of ['styles.module.css', 'logo.svg', 'data.json', 'medal.png']) {
    const files = {
      'src/a.tsx': component('A', use('Card', './ui-parts/card')),
      'src/ui-parts/card.tsx': component('Card', `import './${asset}'`),
      'src/ui-parts/card.test.tsx': use('Card', './card'),
      [`src/ui-parts/${asset.replace('medal.', 'medal@2x.')}`]: '{}',
    }
    assert.deepEqual(movesOf(files).moves, {})
    held(files, 'src/ui-parts/card.tsx', `src/ui-parts/card.tsx imports src/ui-parts/${asset}, which would not move with it`)
  }
})

test('a stylesheet or a declaration with the name of its unit still moves with it', () => {
  const { moves, lines } = movesOf({
    'src/a.tsx': component('A', use('Card', './ui-parts/card')),
    'src/ui-parts/card.tsx': component('Card', "import './card.module.css?inline'"),
    'src/ui-parts/card.module.css': '',
  })
  assert.equal(moves['src/ui-parts/card.module.css'], 'src/a/components/card/card.module.css', lines.join('\n'))
})

test('a file of nothing but imports and exports of other files is a re-export file, whatever its name', () => {
  const parts = { 'src/components/chip.tsx': component('Chip'), 'src/components/tag.tsx': component('Tag') }
  for (const [name, text] of [
    ['index.ts', "import { Chip } from './chip'\nimport Tag from './tag'\nexport { Chip }\nexport default Tag\n"],
    ['all.ts', barrel('chip', 'tag')],
  ]) {
    const files = { ...parts, 'src/main.tsx': app(use('Chip', `./components/${name.slice(0, -3)}`)), [`src/components/${name}`]: text }
    assert.deepEqual(movesOf(files).moves, {})
    assert.ok(movesOf(files).lines.some((line) => line.startsWith('placement: not judged: src/components/chip.tsx: ') && line.endsWith(viaBarrel)))
  }
})

test('a file a re-export file and other code import is judged', () =>
  assert.ok(
    movesOf({
      'src/features/a/x.ts': x,
      'src/features/a/index.ts': barrel('x'),
      'src/features/b/b.tsx': component('B', use('x', '../a/x')),
    }).moves['src/features/a/x.ts'],
  ))

test('a path pattern with nothing before its first * names no file', () => {
  for (const [where, text] of [
    ['vite.config.ts', "export default { include: '**/*', also: '*/*' }\n"],
    ['src/x.test.ts', "export const all = '**/*.ts'\n"],
  ]) {
    assert.ok(movesOf({ ...lone, [where]: text }).moves['src/utils/x.ts'], where)
  }
})

test('a destination behind a symbolic link is not judged, and the rest is checked', () => {
  const dir = repo({ ...lone, 'src/c.tsx': component('C', use('y', './lib2/y')), 'src/lib2/y.ts': x, 'elsewhere/keep': '' })
  symlinkSync(join(dir, 'elsewhere'), join(dir, 'src/a'))
  const { status, stdout, stderr } = run(dir)
  assert.equal(stderr, '')
  assert.match(stdout, /^placement: not judged: src\/utils\/x\.ts: .*, but src\/a\/a\.tsx is behind a symbolic link$/m)
  assert.match(stdout, /^src\/lib2\/y\.ts: rule 7 /m)
  assert.equal(status, 1)
})

test('a not-judged line about what has to stay exits 0, one about a destination exits 1', () => {
  assert.equal(movesOf({ ...lone, 'index.html': '<script src="/src/utils/x.ts"></script>\n' }).status, 0)
  assert.equal(movesOf({ ...lone, 'src/a/x.ts/build.log': '', '.gitignore': '*.log\n' }).status, 1)
  assert.equal(movesOf({ 'src/a.tsx': component('A', use('Card', './ui-parts/card')), 'src/ui-parts/card.tsx': component('Card', "import './other.css'"), 'src/ui-parts/other.css': '' }).status, 0)
})

test('a template that only starts with a dot names no folder', () =>
  assert.ok(movesOf({ ...lone, 'src/ext.ts': 'export const ext = (e) => import(`.${e}`)\n' }).moves['src/utils/x.ts']))

test('a git that cannot answer about ignored files stops the run', () => {
  const dir = repo(lone)
  const bin = mkdtempSync(join(tmpdir(), 'placement-git-'))
  writeFileSync(join(bin, 'git'), `#!/bin/sh\n[ "$3" = check-ignore ] && { echo broken >&2; exit 128; }\nPATH='${process.env.PATH}' exec git "$@"\n`, { mode: 0o755 })
  const { status, stderr } = spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
  assert.match(stderr, /git check-ignore failed/)
  assert.equal(status, 2)
})

test('a group another package imports is named as not judged', () =>
  held(
    { 'src/utils/x.ts': x, 'packages/b/package.json': manifest(), 'packages/b/screen.ts': "import '../../src/utils/x'\n" },
    'src/utils/x.ts',
    'src/utils/x.ts is imported from another package, by packages/b/screen.ts',
  ))

test('only a string that starts with ./ or ../ is a pattern of paths', () => {
  const { moves, lines } = movesOf({ ...lone, 'src/pattern.ts': "export const any = new RegExp('.*')\n" })
  assert.ok(moves['src/utils/x.ts'], lines.join('\n'))
})

test('a path a test file reads keeps the file', () =>
  held(
    { ...lone, 'src/x.test.ts': "import { readFileSync } from 'node:fs'\nreadFileSync('src/utils/x.ts')\n" },
    'src/utils/x.ts',
    'src/x.test.ts names src/utils/x.ts by its path',
  ))

test('a path pattern of a package with nothing before its first * names no file', () =>
  assert.ok(
    movesOf({
      'packages/ui/package.json': manifest(),
      'packages/ui/src/all.test.ts': "export const include = '**/*.ts'\n",
      'packages/ui/src/a.tsx': lone['src/a.tsx'],
      'packages/ui/src/utils/x.ts': x,
    }).moves['packages/ui/src/utils/x.ts'],
  ))

test('an .mdx import by a path alias and a Sass partial are read', () => {
  held(
    {
      ...lone,
      'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["src"] }',
      'docs/post.mdx': "import { x } from '@/utils/x'\n",
    },
    'src/utils/x.ts',
    'docs/post.mdx names src/utils/x.ts by its path',
  )
  held(
    {
      'src/a.tsx': component('A', use('Card', './ui-parts/card')),
      'src/ui-parts/card.tsx': component('Card', "import './card.scss'"),
      'src/ui-parts/card.scss': "@use 'colors';\n",
      'src/ui-parts/_colors.scss': '',
    },
    'src/ui-parts/card.tsx',
    'src/ui-parts/card.scss names src/ui-parts/card.scss by its path',
  )
})

const indexBarrel = (extra) => ({
  'src/features/a/list.tsx': component('List', use('Chip', '../../components')),
  'src/features/b/grid.tsx': component('Grid', use('Tag', '../../components')),
  'src/components/index.ts': `${barrel('chip', 'tag')}${extra}\n`,
  'src/components/chip.tsx': component('Chip'),
  'src/components/tag.tsx': component('Tag'),
})

for (const [what, extra] of [
  ['a type', 'export type Size = "s" | "m"'],
  ['a constant', 'export const VERSION = 1'],
  ['a directive', "'use client'"],
]) {
  test(`an index file that re-exports other files and also holds ${what} is a re-export file`, () =>
    held(indexBarrel(extra), 'src/components/index.ts', `src/components/index.ts ${viaBarrel}`))
}

test('an index file that exports what it imported and also holds a constant is a re-export file', () => {
  for (const text of [
    "import { Chip } from './chip'\nimport * as tag from './tag'\nexport { Chip, tag as Tag }\nexport const VERSION = 1\n",
    "import Chip from './chip'\nexport default Chip\nexport const VERSION = 1\n",
  ]) {
    held({ ...indexBarrel(''), 'src/components/index.ts': text }, 'src/components/chip.tsx', `src/components/chip.tsx ${viaBarrel}`)
  }
})

test('an index file that exports only its own code is judged', () => {
  const { moves, lines } = movesOf({
    'src/a.tsx': component('A', use('x', './utils')),
    'src/utils/index.ts': "import { y } from '../lib/y'\nconst x = y\nexport { x }\nexport default x\n",
    'src/lib/y.ts': 'export const y = 1\n',
  })
  assert.ok(moves['src/utils/index.ts'], lines.join('\n'))
})

test('a file that default-exports an expression is not a re-export file', () => {
  const { moves, lines } = movesOf({ ...lone, 'src/utils/x.ts': "import { y } from '../lib/y'\nexport default { y }\n", 'src/lib/y.ts': 'export const y = 1\n' })
  assert.ok(moves['src/utils/x.ts'], lines.join('\n'))
})

test('a test file that imports a file does not count as an importer beside a re-export file', () => {
  const files = { ...indexBarrel(''), 'src/components/chip.test.tsx': use('Chip', './chip') }
  held(files, 'src/components/chip.tsx', `src/components/chip.tsx ${viaBarrel}`)
})

test('a destination under a symbolic link further up is not judged', () => {
  const dir = repo({ 'src/features/a/list.tsx': component('List', use('x', './x')), 'src/features/b/grid.tsx': component('Grid', use('x', '../a/x')), 'src/features/a/x.ts': x, 'elsewhere/keep': '' })
  symlinkSync(join(dir, 'elsewhere'), join(dir, 'src/lib'))
  const { stdout, stderr } = run(dir)
  assert.equal(stderr, '')
  assert.match(stdout, /, but src\/lib\/a\/x\.ts is behind a symbolic link$/m)
})

test('a mocked asset with another name does not keep its unit', () => {
  const { moves, lines } = movesOf({
    'src/a.tsx': component('A', use('Card', './ui-parts/card')),
    'src/ui-parts/card.tsx': component('Card'),
    'src/ui-parts/card.test.tsx': `${use('Card', './card')}\nvi.mock('./data.json')\n`,
    'src/ui-parts/data.json': '{}',
  })
  assert.ok(moves['src/ui-parts/card.tsx'], lines.join('\n'))
})

test('an address with a scheme names no file of the repository', () => {
  const { moves, lines } = movesOf({ ...lone, 'index.html': '<a href="mailto:/../src/utils/x.ts"></a>\n' })
  assert.ok(moves['src/utils/x.ts'], lines.join('\n'))
})

test('a path that starts with / is read from the package folder', () =>
  held({ ...lone, 'pages/index.html': '<script src="/src/utils/x.ts"></script>\n' }, 'src/utils/x.ts', 'pages/index.html names src/utils/x.ts by its path'))

test('a tree with nothing to move asks git about no ignored file', () => {
  const dir = repo({ 'src/main.tsx': app() })
  const bin = mkdtempSync(join(tmpdir(), 'placement-git-'))
  writeFileSync(join(bin, 'git'), `#!/bin/sh\n[ "$3" = check-ignore ] && { echo broken >&2; exit 128; }\nPATH='${process.env.PATH}' exec git "$@"\n`, { mode: 0o755 })
  const { status, stderr } = spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
  assert.equal(stderr, '')
  assert.equal(status, 0)
})
