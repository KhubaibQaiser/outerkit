import { basename, resolve } from 'node:path'
import { isPackageEntry } from './package-entry.mjs'

const INDEX_FILE = /^index\.[jt]sx?$/

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow an index file that re-exports, unless package.json names it as an entry' },
    messages: {
      barrel: 'No barrel index files: import from the file that defines each name, or name this file as an entry in package.json. A route file holds a small component of its own that renders the page.',
    },
    schema: [],
  },
  create(context) {
    if (!INDEX_FILE.test(basename(context.physicalFilename))) return {}
    let first
    const found = (node) => {
      first ??= node
    }
    return {
      ExportAllDeclaration: found,
      'ExportNamedDeclaration[source]': found,
      'Program:exit'() {
        if (first && !isPackageEntry(resolve(context.cwd, context.physicalFilename))) {
          context.report({ node: first, messageId: 'barrel' })
        }
      },
    }
  },
}
