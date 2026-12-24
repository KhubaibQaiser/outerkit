import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { after, describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'

const require = createRequire(new URL('../../lint-plugin/package.json', import.meta.url))
const cli = join(dirname(require.resolve('eslint/package.json')), 'bin', 'eslint.js')
const parser = pathToFileURL(require.resolve('typescript-eslint')).href
const shared = new URL('../index.mjs', import.meta.url).href

const root = realpathSync(mkdtempSync(join(tmpdir(), 'imports-')))
after(() => rmSync(root, { recursive: true, force: true }))

let projects = 0
function project(files, chain, extra = []) {
  const folder = join(root, String(projects++))
  const all = {
    'eslint.config.mjs': `import tseslint from '${parser}'
import shared, { aliases, layering } from '${shared}'
export default [{ files: ['**/*.{ts,tsx,js,jsx}'], languageOptions: { parser: tseslint.parser } }, ...shared${[chain && `, layering(${JSON.stringify(chain)})`, ...extra.map((block) => `, ${block}`)].filter(Boolean).join('')}]
`,
    ...files,
  }
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  return folder
}

function lint(folder, cwd = folder) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, '--format', 'json', '--config', join(folder, 'eslint.config.mjs'), '.'], { cwd, encoding: 'utf8' })
  assert.ok(status === 0 || status === 1, stderr)
  const found = []
  for (const { filePath, messages } of JSON.parse(stdout)) {
    for (const { ruleId, severity, message } of messages) {
      assert.equal(severity, 2, message)
      found.push(`${relative(cwd, filePath)} ${ruleId}`)
    }
  }
  return { status, found: found.sort() }
}

const cycle = (path) => `${path} import-x/no-cycle`
const upward = (path) => `${path} import-x/no-restricted-paths`
const uses = (from) => `import { b } from '${from}'\nexport const a = () => b\n`
const value = 'export const b = 1\n'

describe('import cycles', () => {
  it('reports both files of a cycle of two', () => {
    const folder = project({ 'lib/one.ts': uses('./two'), 'lib/two.ts': "import { a } from './one'\nexport const b = () => a\n" })
    assert.deepEqual(lint(folder), { status: 1, found: [cycle('lib/one.ts'), cycle('lib/two.ts')] })
  })

  it('reports every file of a cycle of three', () => {
    const folder = project({
      'lib/one.ts': uses('./two'),
      'lib/two.ts': "import { c } from './three'\nexport const b = () => c\n",
      'lib/three.ts': "import { a } from './one'\nexport const c = () => a\n",
    })
    assert.deepEqual(lint(folder).found, [cycle('lib/one.ts'), cycle('lib/three.ts'), cycle('lib/two.ts')])
  })

  for (const [name, one, two] of [
    ['import type', "import type { B } from './two'\nexport type A = B[]\n", "import type { A } from './one'\nexport type B = A | 1\n"],
    ['inline type specifiers', "import { type B } from './two'\nexport type A = B[]\n", "import { type A } from './one'\nexport type B = A | 1\n"],
    ['export type from', "export type { B } from './two'\nexport type A = 1\n", "export type { A } from './one'\nexport type B = 1\n"],
  ]) {
    it(`reports a cycle made only of types: ${name}`, () => {
      const folder = project({ 'lib/one.ts': one, 'lib/two.ts': two })
      assert.deepEqual(lint(folder).found, [cycle('lib/one.ts'), cycle('lib/two.ts')])
    })
  }

  it('reports a cycle with one type-only side', () => {
    const folder = project({ 'lib/one.ts': uses('./two'), 'lib/two.ts': "import type { a } from './one'\nexport const b: typeof a | 1 = 1\n" })
    assert.deepEqual(lint(folder).found, [cycle('lib/one.ts'), cycle('lib/two.ts')])
  })

  it('reports a file that imports itself', () => {
    const folder = project({ 'lib/one.ts': "import { a } from './one'\nexport const b = a\nexport { b as a }\n" })
    assert.deepEqual(lint(folder).found, ['lib/one.ts import-x/no-self-import'])
  })

  it('reports a cycle through a path alias', () => {
    const folder = project({
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      'src/lib/one.ts': uses('@/lib/two'),
      'src/lib/two.ts': "import { a } from '@/lib/one'\nexport const b = () => a\n",
    })
    assert.deepEqual(lint(folder).found, [cycle('src/lib/one.ts'), cycle('src/lib/two.ts')])
  })

  it('reports a cycle written with .js names for .ts files', () => {
    const folder = project({ 'lib/one.ts': uses('./two.js'), 'lib/two.ts': "import { a } from './one.js'\nexport const b = () => a\n" })
    assert.deepEqual(lint(folder).found, [cycle('lib/one.ts'), cycle('lib/two.ts')])
  })
})

const chain = ['app', 'features', 'components', 'hooks', 'lib', 'utils']
const steps = chain.slice(1).map((lower, index) => [chain[index], lower])

const monorepo = {
  'packages/web/tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
  'packages/web/src/lib/one.ts': uses('@/features/two'),
  'packages/web/src/features/two.ts': value,
}

describe('imports run downhill', () => {
  for (const base of ['', 'src/', 'packages/web/', 'packages/web/src/', 'packages/@acme/web/src/']) {
    for (const [upper, lower] of steps) {
      it(`reports ${lower} importing ${upper} and passes the reverse, under "${base}"`, () => {
        const up = project({ [`${base}${lower}/one.ts`]: uses(`../${upper}/two`), [`${base}${upper}/two.ts`]: value })
        assert.deepEqual(lint(up), { status: 1, found: [upward(`${base}${lower}/one.ts`)] })
        const down = project({ [`${base}${upper}/one.ts`]: uses(`../${lower}/two`), [`${base}${lower}/two.ts`]: value })
        assert.deepEqual(lint(down), { status: 0, found: [] })
      })
    }
  }

  it('reports an upward import that skips layers, a type one and a dynamic one', () => {
    const folder = project({
      'utils/one.ts': uses('../app/two'),
      'utils/type.ts': "import type { b } from '../app/two'\nexport type A = typeof b\n",
      'utils/later.ts': "export const later = () => import('../app/two')\n",
      'app/two.ts': value,
    })
    assert.deepEqual(lint(folder).found, [upward('utils/later.ts'), upward('utils/one.ts'), upward('utils/type.ts')])
  })

  it('lets one feature import another, since both sit in one layer', () => {
    const folder = project({ 'features/cart/one.ts': uses('../user/two'), 'features/user/two.ts': value })
    assert.deepEqual(lint(folder).found, [])
  })

  it('takes the layer from the outermost layer folder', () => {
    const folder = project({
      'src/features/cart/components/one.tsx': uses('../cart-total'),
      'src/features/cart/cart-total.ts': value,
      'src/components/card/lib/format.ts': uses('../card-size'),
      'src/components/card/card-size.ts': value,
      'src/lib/date/components/one.ts': uses('../../../components/card/card-size'),
    })
    assert.deepEqual(lint(folder).found, [upward('src/lib/date/components/one.ts')])
  })

  it('reports an upward import through a path alias', () => {
    const folder = project({
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      'src/lib/one.ts': uses('@/features/two'),
      'src/features/two.ts': value,
    })
    assert.deepEqual(lint(folder).found, [upward('src/lib/one.ts')])
  })

  it('reads the path alias of a monorepo package run from the package', () => {
    const folder = project(monorepo)
    assert.deepEqual(lint(folder, join(folder, 'packages/web')).found, [upward('src/lib/one.ts')])
  })

  it('reads the path alias of each monorepo package a project names, run from the root', () => {
    const folder = project(
      {
        ...monorepo,
        'packages/admin/tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./code/*'] } } }),
        'packages/admin/code/lib/one.ts': uses('@/app/two'),
        'packages/admin/code/app/two.ts': value,
      },
      undefined,
      ['web', 'admin'].map((name) => `{ files: ['packages/${name}/**'], ...aliases(import.meta.dirname + '/packages/${name}/tsconfig.json') }`),
    )
    assert.deepEqual(lint(folder).found, [upward('packages/admin/code/lib/one.ts'), upward('packages/web/src/lib/one.ts')])
  })

  for (const [name, files, extra, file] of [
    ['a named tsconfig file does not exist', {}, ["aliases('missing.json')"], 'missing.json'],
    ['the tsconfig file is not valid JSON', { 'tsconfig.json': '{ broken' }, [], 'tsconfig.json'],
    ['the tsconfig file extends a missing one', { 'tsconfig.json': '{ "extends": "./missing.json" }' }, [], 'tsconfig.json'],
  ]) {
    it(`stops the run when ${name}`, () => {
      const folder = project({ 'lib/one.ts': value, ...files }, undefined, extra)
      const { status, stderr } = spawnSync(process.execPath, [cli, '.'], { cwd: folder, encoding: 'utf8' })
      assert.equal(status, 2, stderr)
      assert.ok(stderr.includes(`cannot read ${join(folder, file)}`), stderr)
    })
  }

  it('does not read an installed package as a layer of the project', () => {
    const folder = project({
      'utils/one.ts': uses('dependency/lib/two'),
      'node_modules/dependency/package.json': '{ "name": "dependency" }',
      'node_modules/dependency/lib/two.js': value,
    })
    assert.deepEqual(lint(folder).found, [])
  })

  it('replaces the default chain with the chain a project states', () => {
    const files = {
      'domain/one.ts': uses('../ui/two'),
      'ui/two.ts': value,
      'hooks/one.ts': uses('../components/two'),
      'components/two.ts': value,
    }
    assert.deepEqual(lint(project(files, ['ui', 'domain'])).found, [upward('domain/one.ts')])
    assert.deepEqual(lint(project(files)).found, [upward('hooks/one.ts')])
  })
})
