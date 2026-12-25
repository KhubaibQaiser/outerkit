import '../../plugins/khubaib/lib/test-temp.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { app as nextApp } from './fixture-app.mjs'

const script = fileURLToPath(new URL('./placement.mjs', import.meta.url))
const manifest = (extra) => JSON.stringify({ dependencies: { react: '19.0.0' }, ...extra })
const component = (name, ...lines) => `${lines.join('\n')}\nexport function ${name}() {\n  return <div />\n}\n`
const use = (name, from) => `import { ${name} } from '${from}'`

const git = (dir, ...args) => {
  const { status, stdout, stderr } = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
  assert.equal(status, 0, stderr)
  return stdout
}

const create = (files, links = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'follow-'))
  for (const [link, folder] of Object.entries(links)) {
    mkdirSync(join(dir, dirname(link)), { recursive: true })
    symlinkSync(join(dir, folder), join(dir, link))
  }
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  git(dir, 'init', '-q')
  return dir
}

const listed = (dir) =>
  git(dir, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .split('\0')
    .filter((path) => path && statSync(join(dir, path), { throwIfNoEntry: false })?.isFile())
    .sort()

const read = (dir) => Object.fromEntries(listed(dir).map((path) => [path, readFileSync(join(dir, path), 'utf8')]))

const run = (dir) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' })
  assert.equal(stderr, '')
  return { status, stdout }
}

const movesIn = (stdout) =>
  stdout
    .split('\n')
    .filter((line) => line.includes('; move '))
    .flatMap((line) => line.slice(line.lastIndexOf('; move ') + '; move '.length).split(', '))
    .map((move) => move.split(' to '))

const CODE = /\.[cm]?[jt]sx?$/
const ENDINGS = ['.ts', '.tsx', '.js', '.jsx'].flatMap((extension) => ['', '.web', '.native', '.ios', '.android'].map((platform) => `${platform}${extension}`))

const fileAt = (files, base) => [base, ...ENDINGS.map((ending) => `${base}${ending}`), ...ENDINGS.map((ending) => `${base}/index${ending}`)].find((path) => path in files)

const packagesOf = (files) =>
  Object.entries(files)
    .filter(([path]) => posix.basename(path) === 'package.json')
    .map(([path, text]) => ({ folder: posix.dirname(path), ...JSON.parse(text) }))

const exported = ({ folder, exports = {} }, subpath) => {
  for (const [key, target] of Object.entries(exports)) {
    const [head, tail] = key.split('*')
    if (tail === undefined ? key === subpath : subpath.startsWith(head) && subpath.endsWith(tail)) {
      return posix.join(folder, target.replace('*', subpath.slice(head.length, subpath.length - (tail ?? '').length)))
    }
  }
  return null
}

const resolveIn = (files, aliases, from, specifier) => {
  if (specifier.startsWith('.')) return { path: fileAt(files, posix.join(posix.dirname(from), specifier)) }
  const alias = Object.entries(aliases[packagesOf(files).map(({ folder }) => folder).filter((folder) => folder === '.' || from.startsWith(`${folder}/`)).at(-1)] ?? {}).find(([prefix]) => specifier.startsWith(prefix))
  if (alias) return { path: fileAt(files, posix.join(alias[1], specifier.slice(alias[0].length))) }
  const owner = packagesOf(files).find(({ name }) => name && (specifier === name || specifier.startsWith(`${name}/`)))
  if (!owner) return { external: true }
  return { byName: true, path: fileAt(files, exported(owner, `.${specifier.slice(owner.name.length)}`) ?? '') }
}

const specifiersIn = (text) => ts.preProcessFile(text, true, true).importedFiles

const assertResolves = (files, aliases) => {
  for (const [path, text] of Object.entries(files)) {
    if (!CODE.test(path)) continue
    for (const { fileName } of specifiersIn(text)) {
      const found = resolveIn(files, aliases, path, fileName)
      assert.ok(found.external || found.path || fileName.endsWith('.css'), `${path} no longer resolves ${fileName}`)
    }
  }
  for (const pkg of packagesOf(files)) {
    for (const [key, target] of Object.entries(pkg.exports ?? {})) {
      if (!key.includes('*')) assert.ok(posix.join(pkg.folder, target) in files, `export ${key} of ${pkg.name} is gone`)
    }
  }
}

const follow = (dir, aliases) => {
  const before = read(dir)
  assertResolves(before, aliases)
  const { stdout } = run(dir)
  const moves = new Map(movesIn(stdout))
  assert.equal(moves.size, movesIn(stdout).length, `a file is moved twice:\n${stdout}`)
  const after = {}
  for (const [path, text] of Object.entries(before)) {
    const to = moves.get(path) ?? path
    assert.ok(!(to in after), `${path} overwrites ${to}`)
    let body = text
    for (const { fileName, pos } of CODE.test(path) ? specifiersIn(text).toReversed() : []) {
      const found = resolveIn(before, aliases, path, fileName)
      if (found.external || found.byName) continue
      const target = found.path ?? posix.join(posix.dirname(path), fileName)
      if (!moves.has(path) && !moves.has(target)) continue
      let next = posix.relative(posix.dirname(to), moves.get(target) ?? target)
      if (CODE.test(next)) next = next.replace(CODE, '').replace(/\.(web|native|ios|android)$/, '')
      if (!next.startsWith('.')) next = `./${next}`
      body = `${body.slice(0, pos + 1)}${next}${body.slice(pos + 1 + fileName.length)}`
    }
    after[to] = body
  }
  for (const [from, to] of moves) assert.ok(from in before, `${from} is not a file, it cannot move to ${to}`)
  for (const [from, to] of moves) {
    mkdirSync(join(dir, dirname(to)), { recursive: true })
    renameSync(join(dir, from), join(dir, to))
  }
  for (const [path, body] of Object.entries(after)) writeFileSync(join(dir, path), body)
  assert.deepEqual(listed(dir), Object.keys(after).sort())
  assertResolves(read(dir), aliases)
  return { stdout, moves: Object.fromEntries(moves) }
}

const followed = (files, aliases) => {
  const dir = create(files)
  const { stdout, moves } = follow(dir, aliases)
  assert.deepEqual(run(dir), { status: 0, stdout: '' }, `second run after following:\n${stdout}`)
  return moves
}

test('following the reports on a Next.js app keeps every import and ends clean', () => {
  const moves = followed(
    {
      ...nextApp,
      'src/app/meals/page.tsx': `import { List } from '@/components/list'\n${nextApp['src/app/meals/page.tsx']}`,
      'src/app/settings/components/theme-toggle.tsx': `import { Chart } from '@/components/chart/chart'\n${nextApp['src/app/settings/components/theme-toggle.tsx']}`,
      'src/app/page.tsx': `import { List } from '@/components/list'\n${nextApp['src/app/page.tsx']}`,
      'src/components/list.tsx': component('List', use('Badge', './badge'), use('useMotion', '../utils/use-motion')),
      'src/components/badge.tsx': component('Badge'),
      'src/utils/use-motion.ts': 'export const useMotion = () => 1\n',
      'src/utils/use-motion.native.ts': 'export const useMotion = () => 2\n',
      'src/components/chart/chart.tsx': component('Chart', use('Axis', './components/axis'), "import './chart.css'"),
      'src/components/chart/chart.css': '.chart {}\n',
      'src/components/chart/components/axis.tsx': component('Axis'),
    },
    { '.': { '@/': 'src' } },
  )
  assert.equal(moves['src/components/badge.tsx'], 'src/components/list/components/badge.tsx')
  assert.equal(moves['src/components/list.tsx'], 'src/components/list/list.tsx')
  assert.equal(moves['src/utils/use-motion.native.ts'], 'src/components/list/use-motion/use-motion.native.ts')
  assert.equal(moves['src/components/chart/chart.css'], 'src/app/settings/components/theme-toggle/components/chart/chart.css')
})

const monorepo = {
  '.gitignore': 'node_modules\n',
  'package.json': JSON.stringify({ workspaces: ['apps/*', 'packages/*'] }),
  'apps/web/package.json': manifest({ name: 'web', dependencies: { react: '19.0.0', '@acme/ui': 'workspace:*' } }),
  'apps/web/src/main.tsx': component('App', use('Card', '@acme/ui/card'), use('theme', '@acme/ui/theme'), use('Panel', './panel'), use('Other', './other')),
  'apps/web/src/panel.tsx': component('Panel', use('format', './utils/format')),
  'apps/web/src/other.tsx': component('Other'),
  'apps/web/src/utils/format.ts': 'export const format = 1\n',
  'apps/web/src/utils/format.test.ts': use('format', './format'),
  'packages/ui/package.json': manifest({ name: '@acme/ui', exports: { './card': './src/card.tsx', './theme': './src/theme/theme.ts' } }),
  'packages/ui/src/card.tsx': component('Card', use('pad', './card/pad'), use('Title', './title')),
  'packages/ui/src/card/pad.ts': 'export const pad = 1\n',
  'packages/ui/src/title.tsx': component('Title'),
  'packages/ui/src/theme/theme.ts': 'export const theme = 1\n',
}

test('following the reports on a monorepo never moves a package entry', () => {
  const dir = create(monorepo, { 'node_modules/@acme/ui': 'packages/ui' })
  const { stdout, moves } = follow(dir, {})
  assert.equal(moves['packages/ui/src/card.tsx'], undefined)
  assert.equal(moves['packages/ui/src/theme/theme.ts'], undefined)
  assert.match(stdout, /^placement: not judged: packages\/ui\/src\/card\.tsx: .*public or app entry$/m)
  const second = run(dir)
  assert.equal(movesIn(second.stdout).length, 0, second.stdout)
})

test('following the reports on an Expo app with platform files keeps each unit whole', () => {
  const moves = followed({
    'package.json': manifest({ dependencies: { expo: '54.0.0', 'expo-router': '6.0.0', react: '19.0.0' } }),
    'app/index.tsx': component('Index', use('Map', '../components/map'), use('Row', './row')),
    'app/row.tsx': component('Row'),
    'app/two.tsx': component('Two'),
    'components/map.ios.tsx': component('Map', use('pin', '../utils/pin')),
    'components/map.android.tsx': component('Map', use('pin', '../utils/pin')),
    'components/map.test.tsx': use('Map', './map'),
    'utils/pin.ts': 'export const pin = 1\n',
  }, {})
  assert.equal(moves['components/map.android.tsx'], 'components/map/map.android.tsx')
  assert.equal(moves['utils/pin.ts'], 'components/map/pin.ts')
})

test('an import that does not resolve stops placement by use in that package, and the run is not clean', () => {
  for (const specifier of ['~/utils/x', '@/utils/x', 'shared/x', './missing']) {
    const dir = create({
      'package.json': manifest(),
      'src/a.tsx': component('A', use('x', './utils/x')),
      'src/b.tsx': component('B', use('x', specifier)),
      'src/utils/x.ts': 'export const x = 1\n',
    })
    const { status, stdout } = run(dir)
    assert.equal(status, 1)
    assert.equal(stdout, `placement: not judged: the repository root package: '${specifier}' in src/b.tsx does not resolve\n`)
  }
})

test('a file that something names by its path is not moved', () => {
  for (const extra of [
    { 'vitest.config.ts': "export default { test: { setupFiles: ['./src/utils/x.ts'] } }\n" },
    { 'src/w.ts': "export const w = new URL('./utils/x.ts', import.meta.url)\n" },
    { 'src/w.ts': 'export const w = (name) => import(`./utils/${name}`)\n' },
    { 'src/global.d.ts': '/// <reference path="./utils/x.ts" />\n' },
    { 'docs.mdx': "import { x } from './src/utils/x'\n", 'src/utils/x.test.ts': use('x', './x') },
  ]) {
    const { stdout } = run(create({ 'package.json': manifest(), 'src/a.tsx': component('A', use('x', './utils/x')), 'src/utils/x.ts': 'export const x = 1\n', ...extra }))
    assert.equal(movesIn(stdout).length, 0, stdout)
    assert.match(stdout, /^placement: not judged: src\/utils\/x\.ts: /m)
  }
})

const lone = { 'package.json': manifest(), 'src/a.tsx': component('A', use('x', './utils/x')), 'src/utils/x.ts': 'export const x = 1\n' }

test('a content glob in a config that still matches after the move does not block it', () => {
  const moves = followed({ ...lone, 'tailwind.config.ts': "export default { content: ['./src/**/*.{ts,tsx}'] }\n" }, {})
  assert.equal(moves['src/utils/x.ts'], 'src/a/x.ts')
  const { stdout } = run(create({ ...lone, 'tailwind.config.ts': "export default { content: ['./src/utils/**/*.ts'] }\n" }))
  assert.equal(movesIn(stdout).length, 0, stdout)
})

test('a stylesheet that refers to files by path keeps them and itself where they are', () => {
  const card = { 'package.json': manifest(), 'src/a.tsx': component('A', use('Card', './card')), 'src/card.tsx': component('Card', "import './card.css'"), 'src/card.css': '' }
  for (const extra of [{ 'src/app.css': "@import './card.css';\n" }, { 'src/card.css': ".a { background: url('logo.png') }\n", 'src/logo.png': 'png' }]) {
    const { stdout } = run(create({ ...card, ...extra }))
    assert.equal(movesIn(stdout).length, 0, stdout)
    assert.match(stdout, /^placement: not judged: src\/card\.tsx: /m)
  }
})
