import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { after, describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'

import { install } from './project.mjs'

const installed = await install()
const { cli, require, outerkit, ESLint, folderWith } = installed
const parser = pathToFileURL(require.resolve('typescript-eslint')).href
const config = new URL('./imports.mjs', pathToFileURL(require.resolve('eslint-config-outerkit'))).href
after(installed.remove)

const root = realpathSync(mkdtempSync(join(tmpdir(), 'imports-')))
after(() => rmSync(root, { recursive: true, force: true }))

let projects = 0
function project(files, chain, name = '') {
  const folder = join(root, String(projects++), name)
  const all = {
    'eslint.config.mjs': `import tseslint from '${parser}'
import { imports } from '${config}'
export default [{ files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'], languageOptions: { parser: tseslint.parser } }, ...imports({ root: import.meta.dirname, chain: ${JSON.stringify(chain)} })]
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

  for (const [name, extension, code] of [
    ['require() in a .js file', 'js', "const { b } = require('./two')\nexports.a = () => b\n"],
    ['require() in a .cjs file', 'cjs', "const { b } = require('./two.mjs')\nexports.a = () => b\n"],
    ['import x = require()', 'ts', "import two = require('./two')\nexport const a = () => two.b\n"],
  ]) {
    it(`reports the ${name} side of a cycle that returns through import`, () => {
      const other = extension === 'cjs' ? 'mjs' : extension
      const folder = project({ [`lib/one.${extension}`]: code, [`lib/two.${other}`]: `import { a } from './one.${extension}'\nexport const b = () => a\n` })
      assert.ok(lint(folder).found.includes(cycle(`lib/one.${extension}`)))
    })
  }

  it('reports a file that requires itself', () => {
    const folder = project({ 'lib/one.js': "exports.a = require('./one')\n" })
    assert.deepEqual(lint(folder).found, ['lib/one.js import-x/no-self-import'])
  })

  it('reports a cycle through a path alias', () => {
    const folder = project({
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      'src/lib/one.ts': uses('@/lib/two'),
      'src/lib/two.ts': "import { a } from '@/lib/one'\nexport const b = () => a\n",
    })
    assert.deepEqual(lint(folder).found, [cycle('src/lib/one.ts'), cycle('src/lib/two.ts')])
  })

  for (const [written, real] of [['js', 'ts'], ['js', 'tsx'], ['jsx', 'tsx'], ['mjs', 'mts'], ['cjs', 'cts']]) {
    it(`reports a cycle written with .${written} names for .${real} files`, () => {
      const folder = project({ [`lib/one.${real}`]: uses(`./two.${written}`), [`lib/two.${real}`]: `import { a } from './one.${written}'\nexport const b = () => a\n` })
      assert.deepEqual(lint(folder).found, [cycle(`lib/one.${real}`), cycle(`lib/two.${real}`)])
    })
  }

  for (const extension of ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs']) {
    it(`reads the imports of a .${extension} file`, () => {
      const folder = project({ [`lib/one.${extension}`]: uses(`./two.${extension}`), [`lib/two.${extension}`]: `import { a } from './one.${extension}'\nexport const b = () => a\n` })
      assert.deepEqual(lint(folder).found, [cycle(`lib/one.${extension}`), cycle(`lib/two.${extension}`)])
    })
  }

  for (const [name, extension, one, two] of [
    ['import()', 'ts', "export const a = () => import('./two')\n", "export const b = () => import('./one')\n"],
    ['export * from', 'ts', "export * from './two'\nexport const a = 1\n", "export * from './one'\nexport const b = 1\n"],
  ]) {
    it(`reports a cycle written with ${name}`, () => {
      const folder = project({ [`lib/one.${extension}`]: one, [`lib/two.${extension}`]: two })
      assert.deepEqual(lint(folder).found, [cycle(`lib/one.${extension}`), cycle(`lib/two.${extension}`)])
    })
  }

  for (const [kind, extension] of [['tsconfig.json', 'ts'], ['jsconfig.json', 'js']]) {
    const paths = JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } })
    const files = (base) => ({
      [`${base}${kind}`]: paths,
      [`${base}src/lib/one.${extension}`]: uses('@/lib/two'),
      [`${base}src/lib/two.${extension}`]: "import { a } from '@/lib/one'\nexport const b = () => a\n",
    })

    it(`reads a path alias of ${kind}`, () => {
      assert.deepEqual(lint(project(files(''))).found, [cycle(`src/lib/one.${extension}`), cycle(`src/lib/two.${extension}`)])
    })

    it(`reads a path alias of the ${kind} of each package, run from the root`, () => {
      const folder = project({ ...files('packages/web/'), ...files('apps/admin/') })
      const found = ['apps/admin', 'packages/web'].flatMap((base) => [cycle(`${base}/src/lib/one.${extension}`), cycle(`${base}/src/lib/two.${extension}`)])
      assert.deepEqual(lint(folder).found, found)
    })
  }

  for (const base of ['', 'packages/web/']) {
    it(`reads a path alias of a tsconfig.json that only references another one, under "${base}"`, () => {
      const folder = project({
        [`${base}tsconfig.json`]: JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
        [`${base}tsconfig.app.json`]: JSON.stringify({ compilerOptions: { composite: true, paths: { '@/*': ['./src/*'] } }, include: ['src'] }),
        [`${base}src/lib/one.ts`]: uses('@/features/two'),
        [`${base}src/features/two.ts`]: value,
        'packages/other/tsconfig.json': '{}',
      })
      assert.deepEqual(lint(folder).found, [upward(`${base}src/lib/one.ts`)])
    })
  }
})

const chain = ['app', 'features', 'components', 'hooks', 'lib', 'utils']
const steps = chain.slice(1).map((lower, index) => [chain[index], lower])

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
    const folder = project({
      'packages/web/tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      'packages/web/src/lib/one.ts': uses('@/features/two'),
      'packages/web/src/features/two.ts': value,
    })
    assert.deepEqual(lint(folder, join(folder, 'packages/web')).found, [upward('src/lib/one.ts')])
  })

  for (const [name, files, file] of [
    ['is not valid JSON', { 'tsconfig.json': '{ broken' }, 'tsconfig.json'],
    ['extends a missing file', { 'tsconfig.json': '{ "extends": "./missing.json" }' }, 'tsconfig.json'],
    ['of a package is not valid JSON', { 'tsconfig.json': '{}', 'packages/web/tsconfig.json': '{ broken' }, 'packages/web/tsconfig.json'],
  ]) {
    it(`stops the run when a tsconfig.json ${name}`, () => {
      const folder = project({ 'lib/one.ts': value, ...files })
      const { status, stderr } = spawnSync(process.execPath, [cli, '.'], { cwd: folder, encoding: 'utf8' })
      assert.equal(status, 2, stderr)
      assert.ok(stderr.includes(`cannot read ${join(folder, file)}`), stderr)
      assert.match(stderr, /Fix the file, or/)
    })
  }

  it('does not read a tsconfig.json of an installed package or of a dot folder', () => {
    const folder = project({ 'lib/one.ts': value, 'node_modules/dependency/tsconfig.json': '{ broken', '.build/tsconfig.json': '{ broken' })
    assert.deepEqual(lint(folder), { status: 0, found: [] })
  })

  for (const extension of ['json', 'node']) {
    it(`resolves an import of a .${extension} file written without the extension`, () => {
      const folder = project({ 'lib/one.ts': uses('../app/data'), [`app/data.${extension}`]: '{}' })
      assert.deepEqual(lint(folder).found, [upward('lib/one.ts')])
    })
  }

  it('reports require() and import x = require() of an upper layer', () => {
    const folder = project({
      'lib/one.js': "exports.a = require('../app/two')\n",
      'lib/two.ts': "import two = require('../app/two')\nexport const a = two.b\n",
      'app/two.ts': value,
    })
    assert.deepEqual(lint(folder).found, [upward('lib/one.js'), upward('lib/two.ts')])
  })

  for (const path of ['lib/tests/render.ts', 'lib/test/render.ts', 'lib/__tests__/render.ts', 'lib/e2e/render.ts', 'lib/scripts/render.ts', 'tests/utils/render.tsx', 'lib/one.test.ts', 'lib/one.spec.tsx']) {
    it(`leaves the direction of ${path} alone, and still reports its cycle`, () => {
      const up = `${'../'.repeat(path.split('/').length - 1)}app/two`
      assert.deepEqual(lint(project({ [path]: uses(up), 'app/two.ts': value })).found, [])
      const folder = project({ [path]: uses(up), 'app/two.ts': `import { a } from '../${path}'\nexport const b = () => a\n` })
      assert.deepEqual(lint(folder).found, [cycle('app/two.ts'), cycle(path)].sort())
    })
  }

  it('checks nothing for direction inside a package named after a layer, and still reports cycles there', () => {
    const files = { 'packages/app/src/lib/one.ts': uses('../features/two'), 'packages/app/src/features/two.ts': value }
    assert.deepEqual(lint(project(files)).found, [])
    const folder = project({ ...files, 'packages/app/src/features/two.ts': "import { a } from '../lib/one'\nexport const b = () => a\n" })
    assert.deepEqual(lint(folder).found, [cycle('packages/app/src/features/two.ts'), cycle('packages/app/src/lib/one.ts')])
  })

  for (const name of ['shop [new]', 'shop {a,b}', 'shop *', 'shop ?', 'shop @(a)', 'shop +(a)', 'shop !(a)']) {
    it(`stops the run when the project folder is named "${name}"`, () => {
      const folder = project({ 'lib/one.ts': value }, undefined, name)
      const { status, stderr } = spawnSync(process.execPath, [cli, '.'], { cwd: folder, encoding: 'utf8' })
      assert.equal(status, 2, stderr)
      assert.ok(stderr.includes(`cannot check import direction in ${folder}: rename`), stderr)
    })
  }

  it('checks a project whose folder name holds characters a glob reads as text', () => {
    const folder = project({ 'lib/one.ts': uses('../app/two'), 'app/two.ts': value }, undefined, '.shop (copy) + @ ! #1')
    assert.deepEqual(lint(folder).found, [upward('lib/one.ts')])
  })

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

describe('features do not import each other', () => {
  for (const base of ['', 'src/', 'packages/web/src/', 'packages/@acme/web/src/']) {
    it(`reports one feature importing another, under "${base}"`, () => {
      const folder = project({ [`${base}features/clients/one.ts`]: uses('../plans/two'), [`${base}features/plans/two.ts`]: value })
      assert.deepEqual(lint(folder), { status: 1, found: [upward(`${base}features/clients/one.ts`)] })
    })
  }

  it('passes imports inside one feature, from app, and of a file that belongs to no feature', () => {
    const folder = project({
      'features/clients/ui/one.ts': uses('../model/two'),
      'features/clients/model/two.ts': value,
      'features/clients/three.ts': uses('../shared'),
      'features/shared.ts': value,
      'app/page.ts': uses('../features/clients/three'),
      'features/plans/four.ts': value,
    })
    assert.deepEqual(lint(folder).found, [])
  })

  it('reports a type import and an aliased import of another feature', () => {
    const folder = project({
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
      'src/features/clients/one.ts': uses('@/features/plans/two'),
      'src/features/clients/type.ts': "import type { b } from '../plans/two'\nexport type A = typeof b\n",
      'src/features/plans/two.ts': value,
    })
    assert.deepEqual(lint(folder).found, [upward('src/features/clients/one.ts'), upward('src/features/clients/type.ts')])
  })

  it('reports a feature of one package importing a feature of another', () => {
    const folder = project({ 'packages/web/features/clients/one.ts': uses('../../../admin/features/clients/two'), 'packages/admin/features/clients/two.ts': value })
    assert.deepEqual(lint(folder).found, [upward('packages/web/features/clients/one.ts')])
  })

  it('leaves a feature test file alone', () => {
    const folder = project({ 'features/clients/one.test.ts': uses('../plans/two'), 'features/plans/two.ts': value })
    assert.deepEqual(lint(folder).found, [])
  })

  it('stops the run when a feature folder name is read as a glob', () => {
    const folder = project({ 'features/[id]/one.ts': value })
    const { status, stderr } = spawnSync(process.execPath, [cli, '.'], { cwd: folder, encoding: 'utf8' })
    assert.equal(status, 2, stderr)
    assert.ok(stderr.includes(`cannot check import direction in ${join(folder, 'features/[id]')}: rename`), stderr)
  })
})

function stops(folder, message, cwd = folder) {
  const { status, stderr } = spawnSync(process.execPath, [cli, '--config', join(folder, 'eslint.config.mjs'), '.'], { cwd, encoding: 'utf8' })
  assert.equal(status, 2, stderr)
  assert.ok(stderr.includes(`eslint-config-outerkit: ${message}`), stderr)
}

describe('a setup that would check nothing stops the run', () => {
  const files = { 'app/two.ts': value, 'libs/one.ts': uses('../app/two') }

  it('names each stated layer that no folder has', () => {
    stops(project(files, ['app', 'lib', 'util']), 'no folder is named lib, util')
  })

  it('stops when no folder has a layer of the default chain', () => {
    stops(project({ 'source/one.ts': value }), 'no folder is named app, features, components, hooks, lib, utils')
  })

  it('lets a stated layer be missing from one package', () => {
    const folder = project({ 'packages/web/ui/one.ts': value, 'packages/web/domain/two.ts': value, 'packages/api/domain/one.ts': uses('../../web/ui/one') }, ['ui', 'domain'])
    assert.deepEqual(lint(folder).found, [upward('packages/api/domain/one.ts')])
  })

  for (const chain of [[], ['app'], 'app', ['app', 'shared/lib'], ['app', ''], ['app', 'app'], ['app', 1]]) {
    it(`says what a chain looks like when given ${JSON.stringify(chain)}`, () => {
      stops(project(files, chain), 'chain must list two or more different folder names, highest layer first')
    })
  }

  it('asks for the folder of the config file when it is not given', () => {
    const folder = project({ 'lib/one.ts': value, 'eslint.config.mjs': `import { imports } from '${config}'\nexport default imports()\n` })
    stops(folder, 'pass root: import.meta.dirname')
  })
})

describe('direction does not depend on depth or on the folder lint runs from', () => {
  it('checks a layer folder many folders deep', () => {
    const base = 'apps/web/src/modules/billing/deep/deeper'
    const folder = project({ [`${base}/lib/one.ts`]: uses('../app/two'), [`${base}/app/two.ts`]: value })
    assert.deepEqual(lint(folder).found, [upward(`${base}/lib/one.ts`)])
  })

  for (const from of ['lib', 'lib/date', 'features/clients']) {
    it(`checks the same when lint runs from ${from}`, () => {
      const folder = project({ [`${from}/one.ts`]: uses(`${'../'.repeat(from.split('/').length)}app/two`), 'app/two.ts': value, 'features/plans/two.ts': value })
      assert.deepEqual(lint(folder, join(folder, from)).found, [upward('one.ts')])
    })
  }
})

describe('folder names', () => {
  for (const name of ['(a|b)', '(?:a)']) {
    it(`stops the run for a feature folder named ${name}`, () => {
      const folder = project({ [`features/${name}/one.ts`]: value, 'features/plans/two.ts': value })
      stops(folder, `cannot check import direction in ${join(folder, 'features', name)}: rename`)
    })
  }

  it('stops the run for a layer folder below a folder read as a pattern', () => {
    const folder = project({ 'sites/[id]/lib/one.ts': value })
    stops(folder, `cannot check import direction in ${join(folder, 'sites/[id]/lib')}: rename`)
  })

  it('checks features and layers named as Next.js route groups', () => {
    const folder = project({
      'features/(shop)/one.ts': uses('../(account)/two'),
      'features/(account)/two.ts': value,
      '(site)/lib/one.ts': uses('../../features/(account)/two'),
    })
    assert.deepEqual(lint(folder).found, [upward('(site)/lib/one.ts'), upward('features/(shop)/one.ts')])
  })
})

describe('features folders below another layer', () => {
  for (const base of ['src/app/', 'src/components/', 'apps/web/src/app/']) {
    it(`keeps the features of ${base}features apart`, () => {
      const folder = project({ [`${base}features/clients/one.ts`]: uses('../plans/two'), [`${base}features/plans/two.ts`]: value })
      assert.deepEqual(lint(folder).found, [upward(`${base}features/clients/one.ts`)])
    })
  }

  it('leaves the features of a package named after a layer alone', () => {
    const folder = project({
      'packages/app/package.json': '{ "name": "app" }',
      'packages/app/src/features/clients/one.ts': uses('../plans/two'),
      'packages/app/src/features/plans/two.ts': value,
    })
    assert.deepEqual(lint(folder).found, [])
  })

  it('does not read the folders of a package named features as features', () => {
    const folder = project({
      'packages/features/package.json': '{ "name": "features" }',
      'packages/features/src/one.ts': uses('../config/two'),
      'packages/features/config/two.ts': value,
    })
    assert.deepEqual(lint(folder).found, [])
  })

  it('does not read the Cucumber folders as two features', () => {
    const folder = project({
      'features/login.feature': 'Feature: login\n',
      'features/step_definitions/one.ts': uses('../support/two'),
      'features/support/two.ts': value,
      'lib/one.ts': value,
    })
    assert.deepEqual(lint(folder).found, [])
  })

  it('keeps a feature named support apart where there are no step definitions', () => {
    const folder = project({ 'features/support/one.ts': uses('../plans/two'), 'features/plans/two.ts': value })
    assert.deepEqual(lint(folder).found, [upward('features/support/one.ts')])
  })
})

describe('platform files', () => {
  for (const platform of ['native', 'web', 'ios', 'android']) {
    it(`follows a module that exists only as a .${platform} file`, () => {
      const folder = project({
        'lib/one.ts': uses('./two'),
        [`lib/two.${platform}.tsx`]: "import { a } from './one'\nexport const b = () => a\n",
        'lib/up.ts': uses('../app/data'),
        [`app/data.${platform}.ts`]: value,
      })
      assert.deepEqual(lint(folder).found, [cycle('lib/one.ts'), cycle(`lib/two.${platform}.tsx`), upward('lib/up.ts')])
    })
  }

  it('does not follow a .native file when the plain file exists', () => {
    const folder = project({ 'lib/one.ts': uses('./two'), 'lib/two.ts': value, 'lib/two.native.ts': "import { a } from './one'\nexport const b = () => a\n" })
    assert.deepEqual(lint(folder).found, [])
  })
})

describe('documented gaps', () => {
  for (const [name, files] of [
    ['require() between the files of a longer cycle', { 'lib/a.js': "exports.a = require('./b')\n", 'lib/b.js': "exports.b = require('./c')\n", 'lib/c.js': "import { a } from './a'\nexport const c = () => a\n" }],
    ['a template literal import', { 'lib/a.js': 'export const a = () => import(`../app/b`)\n', 'app/b.js': value }],
    ['a type written as import()', { 'lib/a.ts': "export type A = import('../app/b').B\n", 'app/b.ts': 'export type B = 1\n' }],
  ]) {
    it(`does not report ${name}, as the README says`, () => {
      assert.deepEqual(lint(project(files)).found, [])
    })
  }
})

describe('a config the resolver cannot read is shown with its mistake', () => {
  const comma = '{\n  "compilerOptions": {\n    "strict": true\n    "noEmit": true\n  }\n}\n'
  const solution = '{ "files": [], "references": [{ "path": "./app.json" }] }'

  for (const [name, files, shown] of [
    ['a forgotten comma', { 'tsconfig.json': comma }, ["tsconfig.json(4,5): error TS1005: ',' expected."]],
    ['text that is not JSON', { 'tsconfig.json': '{ broken' }, ['tsconfig.json(1,3): error TS1136']],
    ['a missing extends file', { 'tsconfig.json': '{ "extends": "./missing.json" }' }, ['error TS5083', "missing.json'"]],
    ['a missing extends package', { 'tsconfig.json': '{ "extends": "no-such-package/tsconfig" }' }, ["tsconfig.json(1,14): error TS6053: File 'no-such-package/tsconfig' not found."]],
    ['a mistake in the extended file', { 'tsconfig.json': '{ "extends": "./base.json" }', 'base.json': comma }, ["base.json(4,5): error TS1005: ',' expected."]],
    ['a mistake in a referenced project', { 'tsconfig.json': solution, 'app.json': comma }, ["app.json(4,5): error TS1005: ',' expected."]],
    ['a missing referenced project', { 'tsconfig.json': '{ "files": [], "references": [{ "path": "./nope" }] }' }, ['error TS5083', "nope/tsconfig.json'"]],
    ['a mistake TypeScript does not report', { 'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": "src" } } }' }, ['TypeScript reports no mistake in it']],
  ]) {
    it(`stops and shows ${name}`, () => {
      const folder = project({ 'lib/one.ts': value, ...files })
      const { status, stderr } = spawnSync(process.execPath, [cli, '.'], { cwd: folder, encoding: 'utf8' })
      assert.equal(status, 2, stderr)
      for (const text of [`cannot read ${join(folder, 'tsconfig.json')}. Fix the file, or remove it if nothing uses it`, ...shown]) assert.ok(stderr.includes(text), stderr)
      assert.doesNotMatch(stderr, /TS1800[23]/)
    })
  }

  const alias = '"paths": { "@/*": ["./*"] }'
  for (const [name, tsconfig] of [
    ['that includes no file', `{ "compilerOptions": { ${alias} }, "include": ["nothing"] }`],
    ['with an empty files list', `{ "compilerOptions": { ${alias} }, "files": [] }`],
    ['with an unknown option', `{ "compilerOptions": { "strct": true, ${alias} } }`],
    ['with an unknown option value', `{ "compilerOptions": { "target": "es1", ${alias} } }`],
    ['with comments and trailing commas', `{ // aliases\n "compilerOptions": { ${alias}, }, }`],
  ]) {
    it(`lints with a tsconfig.json ${name}`, () => {
      const folder = project({ 'tsconfig.json': tsconfig, 'lib/one.ts': uses('@/app/two'), 'app/two.ts': value })
      assert.deepEqual(lint(folder).found, [upward('lib/one.ts')])
    })
  }
})

describe('the packed shared config', () => {
  it('reports upward imports and import cycles only in the selected files', async () => {
    const files = {
      'src/app/a.js': "import { b } from '../lib/b.js'\nexport const a = () => b",
      'src/lib/b.js': "import { a } from '../app/a.js'\nexport const b = () => a",
      'other/lib/c.js': "import { a } from '../../src/app/a.js'\nexport const c = () => a",
    }
    const root = folderWith(files)
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: outerkit({ tailwind: false, root, chain: ['app', 'lib'], files: ['src/**'] }),
    })
    const results = await eslint.lintFiles(Object.keys(files))
    const ids = (path) => results.find((result) => result.filePath === join(root, path)).messages.map((message) => message.ruleId)
    assert.deepEqual(ids('src/app/a.js'), ['import-x/no-cycle'])
    assert.deepEqual(ids('src/lib/b.js').sort(), ['import-x/no-cycle', 'import-x/no-restricted-paths'])
    assert.deepEqual(ids('other/lib/c.js'), [])
  })
})
