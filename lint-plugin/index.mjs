import componentFileName from './rules/component-file-name.mjs'
import oneComponentPerFile from './rules/one-component-per-file.mjs'

const rules = {
  'component-file-name': componentFileName,
  'one-component-per-file': oneComponentPerFile,
}

export default { meta: { name: 'eslint-plugin-outerkit' }, rules }
