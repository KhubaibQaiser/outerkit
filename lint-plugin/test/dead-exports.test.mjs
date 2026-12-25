import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const doc = read('../docs/dead-exports.md')
const knipBin = fileURLToPath(new URL('../node_modules/knip/bin/knip.js', import.meta.url))

const blocks = (lang) => [...doc.matchAll(new RegExp(`\`\`\`${lang}\\n([\\s\\S]*?)\`\`\``, 'g'))].map(([, body]) => body.trim())
const command = blocks('sh').find((line) => line.startsWith('npm exec '))
const entryConfig = blocks('json')[0]

const run = (t, files, links = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'outerkit-knip-'))
  t.after(() => rmSync(dir, { recursive: true }))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), typeof content === 'string' ? content : JSON.stringify(content))
  }
  for (const [path, target] of Object.entries({ 'node_modules/.bin/knip': knipBin, ...links })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    symlinkSync(target.startsWith('/') ? target : join(dir, target), join(dir, path))
  }
  return spawnSync(command, { cwd: dir, shell: true, encoding: 'utf8' })
}

const app = (files) => ({ 'package.json': { name: 'app', private: true, type: 'module' }, ...files })
const lib = "export const used = () => {}\nexport const dead = () => {}\n"
const usesLib = "import { used } from './lib.js'\nused()\n"

const listed = ({ status, stdout, stderr }) => {
  assert.equal(status, 0, stderr)
  return [...stdout.matchAll(/^(\S+)\s.*?\S+:\d+:\d+$/gm)].map(([, name]) => name).sort()
}

test('the doc installs the version this package tests', () => {
  const { knip } = JSON.parse(read('../package.json')).devDependencies
  assert.ok(doc.includes(`npm install --save-dev --save-exact knip@${knip}`))
})

test('the documented command never fails on findings and the doc shows no fixing flag', () => {
  assert.ok(command.includes('--no-exit-code'))
  assert.ok(!doc.includes('--fix'))
})

test('a dead export is listed and the exit code is 0', (t) => {
  assert.deepEqual(listed(run(t, app({ 'index.js': usesLib, 'lib.js': lib }))), ['dead'])
})

test('a clean project lists nothing', (t) => {
  const result = run(t, app({ 'index.js': usesLib, 'lib.js': 'export const used = () => {}\n' }))
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
})

test("a Next.js page's default export is not listed", (t) => {
  const result = run(t, {
    'package.json': { name: 'site', private: true, dependencies: { next: '16.0.0' } },
    'app/page.jsx': "import { used } from '../lib'\nexport default function Page() {\n  return used()\n}\n",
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
  assert.deepEqual(listed(run(t, { ...files, 'knip.json': entryConfig })), ['dead'])
})

for (const [name, config] of [
  ['that does not parse', '{ "entry": '],
  ['with an unknown key', '{ "entries": [] }'],
]) {
  test(`a knip config ${name} fails the run`, (t) => {
    const result = run(t, app({ 'index.js': usesLib, 'lib.js': lib, 'knip.json': config }))
    assert.equal(result.status, 2)
    assert.match(result.stderr, /ERROR/)
  })
}
