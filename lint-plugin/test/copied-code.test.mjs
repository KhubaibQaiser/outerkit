import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const packageDir = fileURLToPath(new URL('../', import.meta.url))
const doc = readFileSync(join(packageDir, 'docs', 'copied-code.md'), 'utf8')

function fence(language, containing) {
  const blocks = [...doc.matchAll(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``, 'g'))]
  const found = blocks.map((block) => block[1].trim()).find((body) => body.includes(containing))
  assert.ok(found, `no ${language} block with ${containing} in the doc`)
  return found
}

const install = fence('sh', 'npm install')
const command = fence('sh', '--config')
const config = fence('json', 'ignore')

const block = `export function summarize(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({ id: item.id, label: item.name.trim(), total: item.price * item.count });
  }
  return out.sort((a, b) => a.total - b.total);
}
`

const other = `export async function load(url, signal) {
  const response = await fetch(url, { signal, headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(\`request failed: \${response.status}\`);
  }
  const body = await response.json();
  return Array.isArray(body) ? body : [body];
}
`

function run(t, files, configText = config) {
  const root = mkdtempSync(join(tmpdir(), 'outerkit-copied-'))
  t.after(() => rmSync(root, { recursive: true }))
  symlinkSync(join(packageDir, 'node_modules'), join(root, 'node_modules'))
  for (const [path, text] of Object.entries({ '.jscpd.json': configText, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const result = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8' })
  return { status: result.status, output: result.stdout + result.stderr }
}

test('the doc installs the version the test runs', () => {
  const { devDependencies } = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  assert.ok(install.endsWith(`jscpd@${devDependencies.jscpd}`), install)
})

test('a copied block is listed with both files and the run passes', (t) => {
  const { status, output } = run(t, { 'src/first.js': block, 'src/second.js': block })
  assert.equal(status, 0, output)
  assert.match(output, /Clone found/)
  assert.match(output, /src\/first\.js/)
  assert.match(output, /src\/second\.js/)
})

test('a project without copies lists nothing', (t) => {
  const { status, output } = run(t, { 'src/first.js': block, 'src/second.js': other })
  assert.equal(status, 0, output)
  assert.match(output, /Found 0 clones/)
})

test('left out files are not listed', (t) => {
  const leftOut = [
    'src/api.generated.js',
    'src/api.gen.js',
    'generated/api.js',
    'src/__generated__/api.js',
    'src/types.d.ts',
    'src/__snapshots__/view.js',
    'src/first.test.js',
    'src/first.spec.js',
    'test/first.js',
    'tests/first.js',
    'src/__tests__/first.js',
    'e2e/first.js',
    'src/view.native.js',
  ]
  const lock = JSON.stringify(
    Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`dependency-${i}`, { version: '1.0.0' }])),
    null,
    2
  )
  const files = {
    'src/first.js': block,
    'src/model.ts': block,
    'package-lock.json': lock,
    'web/package-lock.json': lock,
    ...Object.fromEntries(leftOut.map((path) => [path, block])),
  }
  const unfiltered = run(t, files, '{}').output
  for (const path of Object.keys(files)) {
    assert.ok(unfiltered.includes(path), `${path} is not a copy, so leaving it out proves nothing`)
  }
  const { status, output } = run(t, files)
  assert.equal(status, 0, output)
  assert.match(output, /Found 0 clones/)
})

test('a config that cannot be read fails the run', (t) => {
  const { status, output } = run(t, { 'src/first.js': block }, '{ nope')
  assert.equal(status, 1, output)
  assert.match(output, /config file \.jscpd\.json/)
})

test('a misspelled config key only warns, naming the key', (t) => {
  const { status, output } = run(t, { 'src/first.js': block }, '{ "ignor": [] }')
  assert.equal(status, 0, output)
  assert.match(output, /unknown field 'ignor'/)
})

test('a run that reads no file fails', (t) => {
  const { status, output } = run(t, { 'test/first.js': block })
  assert.equal(status, 1, output)
  assert.match(output, /analyzed no files/)
})
