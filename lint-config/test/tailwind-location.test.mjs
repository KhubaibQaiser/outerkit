import assert from 'node:assert/strict'
import { cpSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import { install, tailwindPackages } from './project.mjs'

const project = await install(tailwindPackages)
after(project.remove)

const kept = join(project.root, 'kept-tailwindcss')
renameSync(join(project.root, 'node_modules/tailwindcss'), kept)

const restricted = 'better-tailwindcss/no-restricted-classes'
const config = project.outerkit({ tailwind: true })

const monorepo = () => {
  const root = project.folderWith({ 'apps/web/src/a.jsx': 'export const A = () => <p className="w-[3px]" />\n' })
  mkdirSync(join(root, 'apps/web/node_modules'), { recursive: true })
  cpSync(kept, join(root, 'apps/web/node_modules/tailwindcss'), { recursive: true })
  return root
}

const reported = async (cwd, extra = []) => {
  const eslint = new project.ESLint({ cwd, overrideConfigFile: true, overrideConfig: [...config, ...extra] })
  const results = await eslint.lintFiles(['**/*.jsx'])
  return results.flatMap(({ messages }) => messages.map((message) => message.ruleId))
}

const plugin = (key, cwd) => [{ settings: { [key]: { cwd } } }]

describe('Tailwind CSS installed in one package of a monorepo', () => {
  it('stops a run from the root that was not told where it is', async () => {
    await assert.rejects(reported(monorepo()), /outerkit: tailwind: true, but tailwindcss is not installed.*settings\['better-tailwindcss'\]\.cwd/s)
  })

  for (const key of ['better-tailwindcss', 'eslint-plugin-better-tailwindcss']) {
    it(`reports from the root with settings['${key}'].cwd`, async () => {
      const root = monorepo()
      assert.ok((await reported(root, plugin(key, './apps/web'))).includes(restricted))
      assert.ok((await reported(root, plugin(key, join(root, 'apps/web')))).includes(restricted))
    })
  }

  it('reports from the package itself', async () => {
    assert.ok((await reported(join(monorepo(), 'apps/web'))).includes(restricted))
  })
})

describe('Tailwind CSS installed nowhere', () => {
  it('stops the run', async () => {
    const root = project.folderWith({ 'a.jsx': 'export const A = () => <p className="w-[3px]" />\n' })
    rmSync(join(root, 'node_modules'), { recursive: true, force: true })
    await assert.rejects(reported(root), /outerkit: tailwind: true, but tailwindcss is not installed/)
  })
})
