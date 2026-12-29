import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { after, describe, it } from 'node:test'

import { install, tailwindPackages } from './project.mjs'

const project = await install(tailwindPackages)
after(project.remove)

const doc = readFileSync(new URL('../../lint-plugin/docs/adopting.md', import.meta.url), 'utf8')
const snippet = /^## Configure\n[\s\S]*?^```js\n([\s\S]*?)^```$/m.exec(doc)[1]

describe('the snippet in adopting.md', () => {
  it('lints every TypeScript extension and reports Tailwind classes, run from the root', () => {
    const root = project.folderWith({
      'eslint.config.mjs': snippet,
      'apps/web/tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'preserve', noEmit: true }, include: ['**/*'] }),
      'apps/web/vitest.config.mts': 'export default {}\n',
      'apps/web/src/a.tsx': 'export const A = () => <p className="w-[3px]" />\n',
      'apps/web/src/b.cts': 'export const b = 1\n',
      'apps/web/src/app/c.ts': 'export const c = 1\n',
    })
    const run = spawnSync(process.execPath, [project.cli, '--max-warnings', '0', '--format', 'json', 'apps'], { cwd: root, encoding: 'utf8' })
    assert.equal(run.status, 1, run.stderr)
    const found = JSON.parse(run.stdout).flatMap(({ filePath, messages }) => messages.map((message) => [filePath.slice(root.length + 1), message.ruleId]))
    assert.deepEqual(found, [['apps/web/src/a.tsx', 'better-tailwindcss/no-restricted-classes']])
  })
})

describe('what the doc says about Reanimated', () => {
  const hook = (write) => `import { useEffect } from 'react'
import { useSharedValue } from 'react-native-reanimated'
export function useFade() {
  const opacity = useSharedValue(0)
  useEffect(function fade() { ${write} }, [opacity])
  return opacity
}
`

  it('react-hooks/immutability reports a write to value and passes set()', async () => {
    const config = project.outerkit({ tailwind: false })
    assert.ok((await project.ruleIds(config, 'use-fade.ts', hook('opacity.value = 1'))).includes('react-hooks/immutability'))
    assert.ok(!(await project.ruleIds(config, 'use-fade.ts', hook('opacity.set(1)'))).includes('react-hooks/immutability'))
  })
})
