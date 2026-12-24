import '../../plugins/khubaib/lib/test-temp.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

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

const run = (...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })
  return { status, stdout, stderr }
}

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
    ['src/components/card.tsx: rule 4 (folder): this unit has 2 files; move them into src/components/card/'],
  ))

test('rule 4: platform files make one unit of several files', () =>
  findings(
    {
      'src/main.tsx': app(use('useSwap', './hooks/use-swap')),
      'src/features/list.tsx': component('List', use('useSwap', '../hooks/use-swap')),
      'src/hooks/use-swap.web.ts': 'export const useSwap = () => 1\n',
      'src/hooks/use-swap.native.ts': 'export const useSwap = () => 2\n',
    },
    ['src/hooks/use-swap.native.ts: rule 4 (folder): this unit has 2 files; move them into src/hooks/use-swap/'],
  ))

test('rule 4: a test stays next to its unit', () =>
  findings(
    {
      'src/main.tsx': app(use('sum', './lib/sum'), use('List', './list')),
      'src/list.tsx': component('List', use('sum', './lib/sum')),
      'src/lib/sum.ts': 'export const sum = 1\n',
      'src/other/sum.test.ts': use('sum', '../lib/sum'),
    },
    ['src/other/sum.test.ts: rule 4 (folder): a test or story stays next to its unit; move it to src/lib/'],
  ))

test('rule 4: a folder holding one file is that file', () =>
  findings(
    { 'src/main.tsx': app(use('Card', './components/card/card')), 'src/components/card/card.tsx': component('Card') },
    ['src/components/card/card.tsx: rule 4 (folder): a unit of one file is not a folder; move it to src/components/card.tsx'],
  ))

test('rule 7: a file one unit imports sits in that unit', () =>
  findings(
    {
      'src/main.tsx': app(use('Card', './components/card/card')),
      'src/components/card/card.tsx': component('Card', use('format', '../../lib/format')),
      'src/components/card/styles.css': '',
      'src/lib/format.ts': 'export const format = 1\n',
    },
    ['src/lib/format.ts: rule 7 (placed by use): only src/components/card/ imports it; move it to src/components/card/format.ts'],
  ))

test('rule 7: a private file of a single-file unit makes that unit a folder', () =>
  findings(
    {
      'src/components/card.tsx': component('Card', use('format', '../lib/format')),
      'src/lib/format.ts': 'export const format = 1\n',
    },
    ['src/lib/format.ts: rule 7 (placed by use): only src/components/card.tsx imports it; move it to src/components/card/format.ts, with card.tsx beside it'],
  ))

test('rule 7: a file two units import is not inside one of them', () =>
  findings(
    {
      'src/main.tsx': app(use('Card', './components/card/card'), use('List', './list')),
      'src/list.tsx': component('List', use('format', './components/card/format')),
      'src/components/card/card.tsx': component('Card', use('format', './format')),
      'src/components/card/format.ts': 'export const format = 1\n',
    },
    ['src/components/card/format.ts: rule 7 (placed by use): 2 units import it; move it to the shared level, src/lib/format.ts'],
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
    ['src/card/pad.ts: rule 7 (placed by use): only src/card/components/row/ imports it; move it to src/card/components/row/pad.ts'],
  ))

test('rule 5: a hook two features use sits in the hooks folder', () =>
  findings(
    {
      'src/features/a/a.tsx': component('A', use('useUser', './use-user')),
      'src/features/a/use-user.ts': 'export const useUser = 1\n',
      'src/features/b/b.tsx': component('B', use('useUser', '../a/use-user')),
    },
    ['src/features/a/use-user.ts: rule 5 (shared hook): 2 features use it; move it to src/hooks/use-user.ts'],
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
const layoutFinding = ['src/card/badge.tsx: folder-hierarchy (layout): a subcomponent sits in components/; move it to src/card/components/badge.tsx']
const switches = (state) => ({ '.outerkit/guardrails.json': JSON.stringify({ version: 1, switches: { 'folder-hierarchy': state } }) })

test('folder-hierarchy is on by default', () => findings(layout, layoutFinding))

test('folder-hierarchy stays on where the project says on', () => findings({ ...layout, ...switches('on') }, layoutFinding))

test('the layout check is skipped where the project switches it off, and the rules still apply', () => {
  clean({ ...layout, ...switches('off') })
  findings(
    { ...switches('off'), 'src/a.tsx': component('A', use('x', './lib/x')), 'src/lib/x.ts': 'export const x = 1\n' },
    ['src/lib/x.ts: rule 7 (placed by use): only src/a.tsx imports it; move it to src/a/x.ts, with a.tsx beside it'],
  )
})

test('a switch file it cannot read stops the run', () =>
  cannot([repo({ ...tidy, '.outerkit/guardrails.json': '{' })], /^placement: could not check: project layer file .*not JSON/))

test('a repository without React gets no output, whatever it holds', () => {
  const files = { 'src/a.ts': "import { x } from './lib/x'\n", 'src/lib/x.ts': 'export const x = 1\n', 'src/broken.ts': 'const = (\n' }
  clean(files, { deps: {} })
})

test('a next.config file makes a React repository', () =>
  findings(
    { 'next.config.mjs': 'export default {}\n', 'a.ts': "import './lib/x'\n", 'lib/x.ts': 'export const x = 1\n' },
    ['lib/x.ts: rule 7 (placed by use): only a.ts imports it; move it to a/x.ts, with a.ts beside it'],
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
    ['app/a/components/table.tsx: rule 7 (placed by use): only app/b/page.tsx imports it; move it to app/b/components/table.tsx'],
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
    ['app/row.tsx: rule 4 (routes): only route files go under app/, and this one is imported; move it to components/row.tsx'],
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
    'src/a.ts: rule 7 (placed by use): only src/x.tsx imports it; move it to src/x/a.ts, with x.tsx beside it',
  ]))

test('tsconfig paths are followed, through extends and references', () => {
  const finding = ['src/lib/x.ts: rule 7 (placed by use): only src/a.tsx imports it; move it to src/a/x.ts, with a.tsx beside it']
  const files = { 'src/a.tsx': component('A', use('x', '@/lib/x')), 'src/lib/x.ts': 'export const x = 1\n' }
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
  for (const line of ["require('./lib/x')", "export { x } from './lib/x'", "import x = require('./lib/x')", "type X = import('./lib/x').X"]) {
    const { stdout } = run(repo({ 'src/a.ts': `${line}\n`, 'src/lib/x.ts': x }))
    assert.match(stdout, /^src\/lib\/x\.ts: rule 7 /, line)
  }
})

test('monorepo: a package is judged by itself, and what another package imports is shared', () =>
  findings(
    {
      'package.json': '{}',
      'packages/ui/package.json': manifest(),
      'packages/ui/src/a.tsx': component('A', use('x', './lib/x'), use('y', './lib/y')),
      'packages/ui/src/lib/x.ts': 'export const x = 1\n',
      'packages/ui/src/lib/y.ts': 'export const y = 1\n',
      'packages/web/package.json': manifest(),
      'packages/web/b.tsx': component('B', use('x', '../ui/src/lib/x')),
      'packages/api/package.json': '{}',
      'packages/api/c.ts': "import './lib/z'\n",
      'packages/api/lib/z.ts': 'export const z = 1\n',
    },
    ['packages/ui/src/lib/y.ts: rule 7 (placed by use): only packages/ui/src/a.tsx imports it; move it to packages/ui/src/a/y.ts, with a.tsx beside it'],
  ))

test('a package entry and a config file are left where they are', () =>
  clean({
    'package.json': JSON.stringify({ dependencies: { react: '19.0.0' }, main: './src/lib/entry.ts' }),
    'src/a.tsx': component('A', use('e', './lib/entry')),
    'src/lib/entry.ts': 'export const e = 1\n',
    'vite.config.ts': 'export default {}\n',
    'src/b.ts': "import '../vite.config'\n",
  }))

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
