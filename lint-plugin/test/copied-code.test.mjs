import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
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

const command = fence('sh', '--config')
const config = fence('json', 'ignore')
const parsed = JSON.parse(config)
const withConfig = (changes) => JSON.stringify({ ...parsed, ...changes })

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

const styles = `.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 24px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background-color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
}
`

const data = JSON.stringify(
  Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`dependency-${i}`, { version: '1.0.0' }])),
  null,
  2
)

function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'outerkit-copied-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

function run(t, files, { configText = config, line = command, git = false } = {}) {
  const root = project(t, { '.jscpd.json': configText, ...files })
  symlinkSync(join(packageDir, 'node_modules'), join(root, 'node_modules'))
  if (git) assert.equal(spawnSync('git', ['init', '-q'], { cwd: root }).status, 0)
  const result = spawnSync(line, { cwd: root, shell: true, encoding: 'utf8' })
  return { status: result.status, output: result.stdout + result.stderr }
}

const twice = (first, second = first) => ({ 'src/first.js': first, 'src/second.js': second })

function assertListed(output, paths) {
  for (const path of paths) assert.ok(output.includes(path), `${path} is not listed\n${output}`)
}

test('the doc installs the version the test runs', () => {
  const { devDependencies } = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  for (const manager of ['npm install', 'pnpm add']) {
    const line = fence('sh', manager)
      .split('\n')
      .find((text) => text.startsWith(manager))
    assert.ok(line.endsWith(`jscpd@${devDependencies.jscpd}`), line)
  }
})

test('a copied block is listed with both files and the run passes', (t) => {
  const { status, output } = run(t, twice(block))
  assert.equal(status, 0, output)
  assert.match(output, /Clone found/)
  assertListed(output, ['src/first.js', 'src/second.js'])
})

test('copies are listed in JavaScript, TypeScript and CSS, a native twin too', (t) => {
  const files = {
    'js/a.js': block,
    'js/b.mjs': block,
    'jsx/a.jsx': block,
    'jsx/b.jsx': block,
    'ts/a.ts': block,
    'ts/b.ts': block,
    'tsx/view.tsx': block,
    'tsx/view.native.tsx': block,
    'css/a.css': styles,
    'css/b.css': styles,
  }
  const { status, output } = run(t, files)
  assert.equal(status, 0, output)
  assertListed(output, Object.keys(files))
})

test('other languages are not read until the config names them', (t) => {
  const component = `<script>\n${block}</script>\n`
  const files = {
    'src/first.js': block,
    'a/data.json': data,
    'b/data.json': data,
    'a/View.vue': component,
    'b/View.vue': component,
  }
  assert.match(run(t, files).output, /Found 0 clones/)
  const { output } = run(t, files, { configText: withConfig({ format: [...parsed.format, 'vue'] }) })
  assertListed(output, ['a/View.vue', 'b/View.vue'])
})

test('a block copied from .ts into .tsx is not listed', (t) => {
  const { output } = run(t, { 'src/a.ts': block, 'src/b.tsx': block })
  assert.match(output, /Found 0 clones/)
})

test('a project without copies lists nothing', (t) => {
  const { status, output } = run(t, twice(block, other))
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
    'web/node_modules/library/index.js',
  ]
  const files = {
    'src/first.js': block,
    'src/model.ts': block,
    ...Object.fromEntries(leftOut.map((path) => [path, block])),
  }
  assertListed(run(t, files, { configText: withConfig({ ignore: [] }) }).output, leftOut)
  const { status, output } = run(t, files)
  assert.equal(status, 0, output)
  assert.match(output, /Found 0 clones/)
})

test('lock files stay out when a project adds their language', (t) => {
  const locks = ['package-lock.json', 'web/package-lock.json', 'pnpm-lock.yaml', 'web/pnpm-lock.yaml']
  const yaml = Array.from({ length: 30 }, (_, i) => `dependency-${i}:\n  version: 1.0.0\n`).join('')
  const files = {
    'src/first.js': block,
    ...Object.fromEntries(locks.map((path) => [path, path.endsWith('.json') ? data : yaml])),
  }
  const format = [...parsed.format, 'json', 'yaml']
  assertListed(run(t, files, { configText: withConfig({ format, ignore: [] }) }).output, locks)
  const { output } = run(t, files, { configText: withConfig({ format }) })
  assert.match(output, /Found 0 clones/)
})

test('.gitignore counts only inside a git repository', (t) => {
  const files = { 'src/first.js': block, 'out/second.js': block, '.gitignore': 'out/\n' }
  assertListed(run(t, files).output, ['out/second.js'])
  assert.match(run(t, files, { git: true }).output, /Found 0 clones/)
})

test('a file over 1 MB is skipped with a warning until maxSize allows it', (t) => {
  const large = `${block}${`// ${'x'.repeat(1000)}\n`.repeat(1100)}`
  const skipped = run(t, { 'src/first.js': block, 'src/large.js': large })
  assert.equal(skipped.status, 0, skipped.output)
  assert.match(skipped.output, /skipped 1 file.*large\.js/)
  const read = run(
    t,
    { 'src/first.js': block, 'src/large.js': large },
    { configText: withConfig({ maxSize: '2mb' }) }
  )
  assert.match(read.output, /Clone found/)
})

test('runs that cannot work exit as the doc says', async (t) => {
  const cases = [
    ['config file is missing', 1, /config file missing\.json/, { line: command.replace('.jscpd.json', 'missing.json') }],
    ['config is not JSON', 1, /config file \.jscpd\.json/, { configText: '{ nope' }],
    ['config value has the wrong type', 1, /invalid type/, { configText: withConfig({ minTokens: 'x' }) }],
    ['config is a top-level number', 1, /invalid type/, { configText: '5' }],
    ['format is not supported', 1, /not a supported format/, { configText: withConfig({ format: ['nope'] }) }],
    ['scan path is missing', 1, /path does not exist/, { line: command.replace(/\.$/, 'missing') }],
    ['flag is unknown', 2, /unexpected argument/, { line: `${command} --nope` }],
    ['config key is misspelled', 0, /unknown field 'ignor'/, { configText: withConfig({ ignor: [] }) }],
    ['mode is wrong', 0, /invalid value for 'mode'/, { configText: withConfig({ mode: 'nope' }) }],
    ['ignorePattern is not a regex', 0, /invalid regex/, { configText: withConfig({ ignorePattern: ['('] }) }],
    ['ignore glob is broken', 0, /Clone found/, { configText: withConfig({ ignore: ['[['] }) }],
    ['config is an empty list', 0, /Clone found/, { configText: '[]' }],
    ['threshold is not exceeded', 0, /Clone found/, { configText: withConfig({ threshold: 50 }) }],
    ['threshold is exceeded', 1, /over threshold/, { configText: withConfig({ threshold: 49 }) }],
    ['exitCode is set', 1, /Clone found/, { configText: withConfig({ exitCode: 1 }) }],
  ]
  for (const [name, expected, message, options] of cases) {
    await t.test(name, (t) => {
      const { status, output } = run(t, twice(block), options)
      assert.equal(status, expected, output)
      assert.match(output, message)
    })
  }
})

test('a run that reads no file fails', async (t) => {
  for (const [name, files] of [
    ['everything is left out', { 'test/first.js': block }],
    ['every file is under 50 tokens', { 'src/first.js': 'export const one = 1;\n' }],
  ]) {
    await t.test(name, (t) => {
      const { status, output } = run(t, files)
      assert.equal(status, 1, output)
      assert.match(output, /analyzed no files/)
    })
  }
})

test('the step downloads nothing when jscpd is not installed', async (t) => {
  const requests = []
  const server = createServer((request, response) => {
    requests.push(request.url)
    if (request.url !== '/jscpd') return response.writeHead(404).end()
    const tarball = `http://127.0.0.1:${server.address().port}/jscpd.tgz`
    const version = { name: 'jscpd', version: '1.0.0', bin: { jscpd: 'a.js' }, dist: { tarball } }
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ name: 'jscpd', 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': version } }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const root = project(t, { '.jscpd.json': config })
  const child = spawn(command, {
    cwd: root,
    shell: true,
    env: {
      ...process.env,
      npm_config_cache: join(root, 'cache'),
      npm_config_registry: `http://127.0.0.1:${server.address().port}/`,
    },
  })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (output += chunk))
  const status = await new Promise((resolve) => child.on('close', resolve))
  assert.notEqual(status, 0, output)
  assert.match(output, /canceled due to missing packages/)
  assert.ok(!requests.includes('/jscpd.tgz'), requests.join())
})
