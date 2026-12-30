import effectInHookFile from './rules/effect-in-hook-file.mjs'
import effectNeedsOutsideSystem from './rules/effect-needs-outside-system.mjs'
import noBarrelIndex from './rules/no-barrel-index.mjs'
import noUnnamedEffect from './rules/no-unnamed-effect.mjs'
import oneComponentPerFile from './rules/one-component-per-file.mjs'
import useTwMerge from './rules/use-tw-merge.mjs'

const rules = {
  'effect-in-hook-file': effectInHookFile,
  'effect-needs-outside-system': effectNeedsOutsideSystem,
  'no-barrel-index': noBarrelIndex,
  'no-unnamed-effect': noUnnamedEffect,
  'one-component-per-file': oneComponentPerFile,
  'use-tw-merge': useTwMerge,
}

export default { meta: { name: 'eslint-plugin-outerkit' }, rules }
