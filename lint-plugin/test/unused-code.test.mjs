import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const doc = read('../docs/unused-code.md')
const knipBin = fileURLToPath(new URL('../node_modules/knip/bin/knip.js', import.meta.url))

const blocks = (lang) => [...doc.matchAll(new RegExp(`\`\`\`${lang}\\n([\\s\\S]*?)\`\`\``, 'g'))].map(([, body]) => body.trim())
const command = blocks('sh').find((line) => line.startsWith('npm exec '))
const config = (key) => blocks('json').find((block) => block.includes(`"${key}"`))

const project = (t, files, links = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'outerkit-knip-'))
  t.after(() => rmSync(dir, { recursive: true }))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), typeof content === 'string' ? content : JSON.stringify(content))
  }
  for (const [path, target] of Object.entries(links)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    symlinkSync(target.startsWith('/') ? target : join(dir, target), join(dir, path))
  }
  return dir
}

const run = (t, files, links = {}) => {
  const cwd = project(t, files, { 'node_modules/.bin/knip': knipBin, ...links })
  return spawnSync(command, { cwd, shell: true, encoding: 'utf8' })
}

const app = (files) => ({ 'package.json': { name: 'app', private: true, type: 'module' }, ...files })
const lib = "export const used = () => {}\nexport const dead = () => {}\n"
const usesLib = "import { used } from './lib.js'\nused()\n"

const listed = ({ status, stdout, stderr }) => {
  assert.equal(status, 0, stderr)
  return [...stdout.matchAll(/^(\S+)(?:\s.*?\S+:\d+:\d+)?[ \t]*$/gm)].map(([, name]) => name).sort()
}

test('the doc installs the version this package tests', () => {
  const { knip } = JSON.parse(read('../package.json')).devDependencies
  assert.ok(doc.includes(`npm install --save-dev --save-exact knip@${knip}`))
  assert.ok(doc.includes(`pnpm add -D -E knip@${knip}`))
})

test('the documented command never fails on findings and the doc shows no fixing flag', () => {
  assert.ok(command.includes('--no-exit-code'))
  assert.ok(!doc.includes('--fix'))
})

test('a dead export is listed and the exit code is 0', (t) => {
  assert.deepEqual(listed(run(t, app({ 'index.js': usesLib, 'lib.js': lib }))), ['dead'])
})

test('an exported type nobody imports is listed', (t) => {
  const files = app({
    'index.ts': "import { used } from './lib.ts'\nused()\n",
    'lib.ts': 'export const used = () => {}\nexport type Shape = { side: number }\n',
  })
  assert.deepEqual(listed(run(t, files)), ['Shape'])
})

test('the documented command downloads nothing when knip is not installed', async (t) => {
  const registry = createServer((request, response) => {
    const tarball = `http://127.0.0.1:${registry.address().port}/knip.tgz`
    const version = { name: 'knip', version: '0.0.0', bin: { knip: 'knip.js' }, dist: { tarball } }
    response.end(JSON.stringify({ name: 'knip', 'dist-tags': { latest: '0.0.0' }, versions: { '0.0.0': version } }))
  })
  await once(registry.listen(0, '127.0.0.1'), 'listening')
  t.after(() => registry.close())

  const cwd = project(t, app({ 'index.js': '' }))
  const env = {
    ...process.env,
    npm_config_registry: `http://127.0.0.1:${registry.address().port}/`,
    npm_config_cache: join(cwd, '.npm-cache'),
    npm_config_prefix: join(cwd, '.npm-prefix'),
  }
  const child = spawn(command, { cwd, env, shell: true, stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk))
  const [status] = await once(child, 'close')

  assert.notEqual(status, 0)
  assert.match(stderr, /canceled due to missing packages/)
})

test('a file nobody imports is listed and the exit code is 0', (t) => {
  const result = run(t, app({ 'index.js': '', 'old-chart.js': 'export const chart = 1\n' }))
  assert.deepEqual(listed(result), ['old-chart.js'])
})

test('a clean project lists nothing', (t) => {
  const result = run(t, app({ 'index.js': usesLib, 'lib.js': 'export const used = () => {}\n' }))
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
})

test("a Next.js page's default export is not listed", (t) => {
  const result = run(t, {
    'package.json': { name: 'site', private: true, dependencies: { next: '16.0.0' } },
    'app/page.jsx': "import { notFound } from 'next/navigation'\nimport { used } from '../lib'\nexport default function Page() {\n  return used() ?? notFound()\n}\n",
    'lib.js': lib,
  })
  assert.deepEqual(listed(result), ['dead'])
})

test('an export another package of a monorepo uses is not listed', (t) => {
  const result = run(
    t,
    {
      'package.json': { name: 'mono', private: true, workspaces: ['packages/*'] },
      'packages/app/package.json': { name: '@mono/app', private: true, type: 'module', dependencies: { '@mono/ui': '*' } },
      'packages/app/index.js': "import { used } from '@mono/ui/lib.js'\nused()\n",
      'packages/ui/package.json': { name: '@mono/ui', private: true, type: 'module' },
      'packages/ui/lib.js': lib,
    },
    { 'node_modules/@mono/ui': 'packages/ui' },
  )
  assert.deepEqual(listed(result), ['dead'])
})

test("an export of a package's public entry is not listed", (t) => {
  const result = run(t, {
    'package.json': { name: 'ui', private: true, type: 'module', exports: './button.js' },
    'button.js': 'export const button = () => {}\n',
  })
  assert.deepEqual(listed(result), [])
})

test('the documented config keeps the exports of an extra entry file out of the list', (t) => {
  const files = app({
    'index.js': usesLib,
    'lib.js': lib,
    'scripts/seed.js': "import { used } from '../lib.js'\nexport const seed = () => used()\n",
  })
  assert.deepEqual(listed(run(t, { ...files, 'knip.json': config('entry') })), ['dead'])
})

const withPackages = (dependencies, index, files = {}) => ({
  'package.json': { name: 'app', private: true, type: 'module', dependencies },
  'index.js': index,
  ...files,
})

test('an unused dependency is listed and the exit code is 0', (t) => {
  const result = run(t, withPackages({ 'left-over': '1.0.0', used: '1.0.0' }, "import 'used'\n"))
  assert.deepEqual(listed(result), ['left-over'])
})

test('an imported package that is not declared is listed and the exit code is 0', (t) => {
  assert.deepEqual(listed(run(t, withPackages({}, "import 'undeclared'\n"))), ['undeclared'])
})

test('the documented config keeps a package that no file imports out of the list', (t) => {
  const dependencies = { 'expo-haptics': '1.0.0', 'left-over': '1.0.0' }
  const files = { 'knip.json': config('ignoreDependencies') }
  assert.deepEqual(listed(run(t, withPackages(dependencies, '', files))), ['left-over'])
})

test('the documented config keeps the default entry files of every extension', (t) => {
  const files = app({
    'src/main.tsx': "import 'used'\nimport { used } from '../lib.js'\nused()\n",
    'src/index.mjs': "import { used } from '../lib.js'\nused()\n",
    'cli.cjs': '',
    'lib.js': lib,
    'knip.json': config('entry'),
  })
  files['package.json'] = { ...files['package.json'], dependencies: { used: '1.0.0' } }
  assert.deepEqual(listed(run(t, files)), ['dead'])
})

for (const [name, broken] of [
  ['that does not parse', '{ "entry": '],
  ['with an unknown key', '{ "entries": [] }'],
]) {
  test(`a knip config ${name} fails the run`, (t) => {
    const result = run(t, app({ 'index.js': usesLib, 'lib.js': lib, 'knip.json': broken }))
    assert.equal(result.status, 2)
    assert.match(result.stderr, /ERROR/)
  })
}
