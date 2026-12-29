const code = "import { useEffect } from 'react'\nuseEffect(function syncTitle() { document.title = 'Screen' }, [])"

export const valid = [
  { filename: 'hooks/use-screen.ts', code },
  { filename: 'hooks/use-screen.native.ts', code },
  { filename: 'screen.tsx', code: "import { useEffect } from './store'\nuseEffect()" },
  { filename: 'screen.tsx', code: 'const useEffect = () => {}; useEffect()' },
]

export const invalid = [
  ...['screen.ts', 'screen.tsx', 'use-screen.tsx', 'screen.jsx', 'screen.test.ts'].map((filename) => ({
    filename,
    code,
    errors: [{ messageId: 'hookFile', line: 2, column: 1 }],
  })),
  {
    filename: 'screen.tsx',
    code: "import { useLayoutEffect as layout } from 'react'\nlayout(() => {})",
    errors: [{ messageId: 'hookFile', line: 2, column: 1 }],
  },
  {
    filename: 'screen.tsx',
    code: "import * as React from 'react'\nReact.useEffect(() => {})",
    errors: [{ messageId: 'hookFile', line: 2, column: 1 }],
  },
]
