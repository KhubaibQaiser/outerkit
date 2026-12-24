import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../fixtures/barrel-entry/src/index.ts', import.meta.url))
const barrel = (filename, code, line = 1) => ({ filename, code, errors: [{ messageId: 'barrel', line }] })

export const valid = [
  { filename: 'card/index.ts', code: 'export function Card() { return null }\nexport const a = 1\nexport type A = string' },
  { filename: 'card/index.ts', code: "import { a } from './a'\nexport { a }" },
  { filename: 'card/index.ts', code: "import A from './a'\nexport default A" },
  { filename: 'card/index.ts', code: "import * as a from './a'\nexport const b = a" },
  { filename: 'pages/index.tsx', code: 'export default function Home() { return <main /> }' },
  { filename: 'card/card.ts', code: "export * from './a'" },
  { filename: 'card/index.mts', code: "export * from './a'" },
  { filename: 'card/index.mjs', code: "export * from './a'" },
  { filename: 'card/index.d.ts', code: "export * from './a'" },
  { filename: 'card/index.test.ts', code: "export * from './a'" },
  { filename: 'card/my-index.ts', code: "export * from './a'" },
  { filename: 'card/index.js.flow', code: "export * from './a'" },
  { filename: 'card/Index.ts', code: "export * from './a'" },
  { filename: 'card/index.ts/card.ts', code: "export * from './a'" },
  { code: "export * from './a'" },
  { filename: entry, code: "export * from './x'" },
]

export const invalid = [
  barrel('card/index.ts', "export * from './a'"),
  barrel('card/index.tsx', "export * from './a'"),
  barrel('card/index.js', "export * from './a'"),
  barrel('card/index.jsx', "export * from './a'"),
  barrel('card/index.ts', "export * as a from './a'"),
  barrel('card/index.ts', "export { a } from './a'"),
  barrel('card/index.ts', "export { default } from './a'"),
  barrel('card/index.ts', "export type { A } from './a'"),
  barrel('card/index.ts', "export type * from './a'"),
  barrel('card/index.ts', "export {} from './a'"),
  barrel('card/index.ts', "export * as default from './a'"),
  barrel('card/index.ts', "const b = 1; export * from './a'"),
  barrel('card/index.ts', "export*from'./a'"),
  barrel('card/index.ts', "declare module 'x' {\n  export * from './a'\n}", 2),
  barrel('card/index.ts', "const a = 1\nexport * from './a'\nexport * from './b'", 2),
]
