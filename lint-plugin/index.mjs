import noBarrelIndex from './rules/no-barrel-index.mjs'
import oneComponentPerFile from './rules/one-component-per-file.mjs'
import useTwMerge from './rules/use-tw-merge.mjs'

const rules = {
  'no-barrel-index': noBarrelIndex,
  'one-component-per-file': oneComponentPerFile,
  'use-tw-merge': useTwMerge,
}

export default { meta: { name: 'eslint-plugin-outerkit' }, rules }
