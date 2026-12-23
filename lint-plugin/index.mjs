import oneComponentPerFile from './rules/one-component-per-file.mjs'

const rules = {
  'one-component-per-file': oneComponentPerFile,
}

export default { meta: { name: 'eslint-plugin-outerkit' }, rules }
