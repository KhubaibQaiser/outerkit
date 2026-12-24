import oneComponentPerFile from './rules/one-component-per-file.mjs'
import useTwMerge from './rules/use-tw-merge.mjs'

const rules = {
  'one-component-per-file': oneComponentPerFile,
  'use-tw-merge': useTwMerge,
}

export default { meta: { name: 'eslint-plugin-outerkit' }, rules }
