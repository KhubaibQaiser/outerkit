const hook = (name, line) => ({ messageId: 'hook', data: { name }, ...(line && { line }) })

const holds = (code, names, filename = 'nav.tsx') => ({ filename, code, errors: names.map((name) => hook(name)) })

const logic = (calls, { lines = 41, imports = [], filename = 'nav.tsx' } = {}) => {
  const top = [...imports, 'export function Nav() {']
  const body = calls.map((call) => `  ${call}`)
  const tail = ['  return <nav />', '}']
  const pad = Array.from({ length: lines - top.length - body.length - tail.length }, (_, i) => `  // line ${i}`)
  return { filename, code: [...top, ...body, ...pad, ...tail, ''].join('\n') }
}

const flagged = (names, calls, options) => ({ ...logic(calls, options), errors: names.map((name) => hook(name)) })

const routing = ['const router = useRouter()', 'const path = usePathname()', 'const query = useSearchParams()']
const routerImport = "import { useRouter, usePathname, useSearchParams } from 'next/navigation'"
const guard = (count, lines) => logic(routing.slice(0, count), { lines, imports: [routerImport] })
const blankLines = (testCase) => ({ ...testCase, code: testCase.code.replace(/\n/g, '\n\n') })
const spacedLines = (testCase) => ({ ...testCase, code: testCase.code.replace(/\n/g, '\n  \t\n') })
const crlf = (testCase) => ({ ...testCase, code: testCase.code.replace(/\n/g, '\r\n') })

const extra = (name, line = 2) => ({ messageId: 'extra', data: { name }, line })

const second = (filename, name, source) => ({
  filename,
  code: `function First() {}\n${source}`,
  errors: [extra(name)],
})

const alone = (filename, code) => ({ filename, code })

const util = `export const Schema = (v) => v;
export const Config = (p) => p;
export function Pick() { useMemo(() => 1, []); }`

const pair = `function A() {}
function B() {}`

export const valid = [
  alone('a.tsx', 'export function A(p) { return helper(p); }\nfunction helper(n) { return n; }'),
  alone('card.tsx', 'export const Card = memo(function Card() { return null; });'),
  alone('page.tsx', 'export default async function Page() {}'),
  alone('row.tsx', 'export const Row = props => <tr />;'),
  alone('field.tsx', 'export const Field = forwardRef<HTMLInputElement, Props>((p, ref) => null);'),
  alone('async-page.tsx', 'export const Page = async () => null;'),
  alone('list.tsx', 'export const List = <T,>(p: Props<T>) => null;'),
  alone('constants.tsx', 'function A() {}\nexport const MAX = (1 + 2) * 3;\nexport const API_URL = (x) => x;'),
  alone('route.js', 'function A() {}\nexport const GET = () => null;'),
  alone('re-exports.js', "function A() {}\nexport { A };\nexport * from './b';"),
  alone('lib/schemas.ts', util),
  alone('a.test.tsx', pair),
  alone('a.spec.jsx', pair),
  alone('types.d.ts', 'declare function A(): void;\ndeclare function B(): void;'),
  alone('vite.config.js', pair),
  alone('email.config.tsx', pair),
  alone('script.mjs', pair),
  alone('unnamed.tsx', 'function A() {}\nexport default () => null;'),
  alone('unnamed-function.tsx', 'function A() {}\nexport default function () { return null }'),
  alone('unnamed-memo.tsx', 'function A() {}\nexport default memo(function B() { return null })'),
  alone('nested.tsx', 'function A() {\n  function B() {}\n  const C = () => null\n  return null\n}'),
  alone('class.tsx', 'function A() {}\nclass B {}'),
  alone('generator.tsx', 'function A() {}\nfunction* B() {}'),
  alone('values.tsx', 'function A() {}\nconst Context = createContext(null)\nconst Theme = { dark: true }\nlet B = () => null'),
  alone('observer.tsx', 'function A() {}\nconst B = observer(A)'),
  alone('react-observer.tsx', 'function A() {}\nconst B = React.observer(A)'),
  alone('other-member.tsx', "import * as mobx from 'mobx'\nfunction A() {}\nconst B = mobx.memo(A)"),
  alone('computed-member.tsx', 'function A() {}\nconst B = React[memo](A)'),
  alone('other-alias.tsx', "import { memo as keep } from 'micro-memo'\nfunction A() {}\nconst B = keep(A)"),
  alone('react-other-alias.tsx', "import { lazy as keep } from 'react'\nfunction A() {}\nconst B = keep(A)"),
  alone('declared.tsx', 'function A() {}\ndeclare const B: () => null'),
  alone('button.stories.tsx', pair),
  alone('button.stories.jsx', pair),
  guard(2, 40),
  blankLines(guard(2, 40)),
  spacedLines(guard(2, 40)),
  crlf(guard(2, 40)),
  alone('lib/schemas.ts', 'export const Schema = (v) => v;\nexport function Pick() { useQuery(); useRouter(); useMemo(); return null; }'),
  alone('effect.tsx', "import { useEffect } from 'react';\nexport function A() { useEffect(() => {}); }"),
  alone('react-effect.tsx', 'export function A() { React.useEffect(() => {}); }'),
  logic(['useEffect(() => {})', 'useLayoutEffect(() => {})', 'React.useEffect(() => {})']),
  logic(['const [x] = useState<number>(0)', 'useCards()'], { imports: ["import { useState } from 'react'", "import { useCards } from './use-cards'"] }),
  logic(['useState(0)', 'useId()', 'useContext(C)', 'useRef(null)', 'React.useState(0)', 'React.useRef(null)']),
  logic(['useFoo()', 'useBaz()', 'useQux()', 'useQuux()'], {
    imports: [
      "import useFoo from './use-foo'",
      "import { useBar as useBaz } from './use-bar'",
      "import useQux, { useQuux } from '@/features/x/use-qux'",
    ],
  }),
  logic(['useX()', 'useY()', 'useZ()', 'useW()', 'useV()'], {
    imports: [
      "import { useX } from './use-x.ts'",
      "import { useY } from 'use-something'",
      "import { useZ } from '@scope/use-z'",
      "import useW from '../hooks/use-w.js'",
      "import { useV } from '@/hooks/use-x'",
    ],
  }),
  logic(['load()'], { imports: ["import { useCards as load } from './use-cards'"] }),
  logic(['useS(0)', 'useT(null)'], { imports: ["import { useState as useS, useRef as useT } from 'react'"] }),
  logic(['useStore()'], { imports: ["import { createStore as useStore } from 'zustand'"] }),
  logic(['useMemo(() => 1)'], { imports: ["import { \"useState\" as useMemo } from 'react'"] }),
  logic(['use(promise)', 'React.use(promise)', 'read(promise)'], { imports: ["import { use as read } from 'react'"] }),
  logic(['api.useQuery()', 'store.use.count()', 'window.React.useMemo()', 'React["useMemo"]()', 'React[useMemo]()', 'misuseThing()', 'getHook()()', 'user()', 'used()']),
  logic(['cart.useCart()'], { imports: ["import * as cart from './use-cart'"] }),
  logic(['const text = "call useMemo() first"', 'const jsx = <p>useMemo()</p>', '// useMemo()', 'const fn = useMemo', 'new useMemo()']),
  alone('no-component.jsx', 'export function helper() { useQuery(); useRouter(); useMemo() }'),
  alone('unnamed.tsx', 'export default () => { useQuery(); useRouter(); useMemo(); return null }'),
  logic(['useMemo()'], { filename: 'a.test.tsx' }),
  logic(['useMemo()'], { filename: 'a.spec.jsx' }),
  logic(['useMemo()'], { filename: 'a.config.js' }),
  alone('factory.ts', 'export function Nav() { useQuery(); useRouter(); useMemo(); return null }'),
  logic(['useMemo()', 'useCallback()'], { lines: 40 }),
]

export const invalid = [
  { filename: 'a.tsx', code: 'export function A() {}\nfunction B() {}', errors: [extra('B')] },
  second('card.tsx', 'Card', 'export const Card = memo(function Card() { return null; });'),
  second('page.tsx', 'Page', 'export default async function Page() {}'),
  second('row.tsx', 'Row', 'export const Row = props => <tr />;'),
  second('field.tsx', 'Field', 'export const Field = forwardRef<HTMLInputElement, Props>((p, ref) => null);'),
  second('async-page.tsx', 'Page', 'export const Page = async () => null;'),
  second('list.tsx', 'List', 'export const List = <T,>(p: Props<T>) => null;'),
  {
    filename: 'lib/schemas.tsx',
    code: util,
    errors: [extra('Config', 2), extra('Pick', 3)],
  },
  second('a.jsx', 'B', 'const B = function () { return null }'),
  second('a.js', 'B', 'const B = () => null'),
  second('satisfies.tsx', 'B', 'const B = (() => null) satisfies FC'),
  second('typed.tsx', 'B', 'const B: React.FC<Props> = () => null'),
  second('cast.tsx', 'B', 'const B = memo(First) as typeof First'),
  second('non-null.tsx', 'B', 'const B = (() => null)!'),
  second('react-memo.tsx', 'B', 'const B = React.memo(First)'),
  second('react-memo-typed.tsx', 'B', 'const B = React.memo<Props>(First)'),
  second('react-forward.tsx', 'B', 'const B = React.forwardRef<HTMLInputElement, Props>((p, ref) => null)'),
  second('react-export.tsx', 'B', 'export const B = React.forwardRef((p, ref) => null)'),
  second('react-cast.tsx', 'B', 'const B = React.memo(First) as typeof First'),
  { filename: 'react-line.tsx', code: 'function First() {}\nconst B =\n  React.memo(First)', errors: [extra('B')] },
  { filename: 'namespace.tsx', code: "import * as R from 'react'\nfunction First() {}\nconst B = R.memo(First)", errors: [extra('B', 3)] },
  { filename: 'default-import.tsx', code: "import R from 'react'\nfunction First() {}\nconst B = R.forwardRef((p, ref) => null)", errors: [extra('B', 3)] },
  { filename: 'alias.tsx', code: "import { memo as keep } from 'react'\nfunction First() {}\nconst B = keep(First)", errors: [extra('B', 3)] },
  { filename: 'other-memo.tsx', code: "import { memo } from 'micro-memo'\nfunction First() {}\nconst B = memo(First)", errors: [extra('B', 3)] },
  {
    filename: 'memo-hooks.tsx',
    code: 'export const Nav = React.memo(() => {\n  useA()\n  useB()\n  useC()\n  return null\n})',
    errors: [hook('useA', 2), hook('useB', 3), hook('useC', 4)],
  },
  second('stories.tsx', 'B', 'function B() {}'),
  second('a.test.helpers.tsx', 'B', 'function B() {}'),
  second('use-thing.tsx', 'B', 'function B() {}'),
  { ...guard(3, 40), errors: [hook('useRouter', 3), hook('usePathname', 4), hook('useSearchParams', 5)] },
  { ...guard(1, 41), errors: [hook('useRouter', 3)] },
  { ...guard(2, 41), errors: [hook('useRouter'), hook('usePathname')] },
  { ...crlf(guard(1, 41)), errors: [hook('useRouter')] },
  flagged(['useThing'], ['useThing()'], { imports: ["import { useThing } from './things'"] }),
  flagged(['useTicker'], ['const t = useTicker()'], { imports: ['function useTicker() { return 1 }'] }),
  flagged(['useMemo'], ['React.useEffect(() => {})', 'React.useMemo(() => 1)']),
  holds('export function A() {}\nexport function B() { useQuery(); useRouter(); useMemo(); return null; }', ['useQuery', 'useRouter', 'useMemo'], 'a.stories.tsx'),
  holds('function A() { useEffect(() => {}); useRouter(); usePathname(); return null }', ['useRouter', 'usePathname']),
  holds('function A() { useLayoutEffect(() => {}); useEffect(() => {}); useRouter(); return null }', ['useRouter']),
  flagged(['useReducer', 'useReducer'], ['React.useReducer(r, 0)', 'R.useReducer(r, 0)'], { imports: ["import * as R from 'react'"] }),
  flagged(['useMemo'], ['R.useMemo()'], { imports: ["import R from 'react'"] }),
  flagged(['useReducer'], ['reduce(r, 0)'], { imports: ["import { useReducer as reduce } from 'react'"] }),
  flagged(['useMemo'], ['memo()'], { imports: ["import { \"useMemo\" as memo } from 'react'"] }),
  flagged(['useData'], ['useData()'], { imports: ["import useData from 'swr'"] }),
  flagged(['useData'], ['useData()'], { imports: ["import { default as useData } from 'swr'"] }),
  flagged(['useX'], ['useX()'], { imports: ["import { useX } from './use-x/index'"] }),
  flagged(['useX'], ['useX()'], { imports: ["import { useX } from './user-x'"] }),
  flagged(['useX'], ['useX()'], { imports: ["import { useX } from './misuse-x'"] }),
  flagged(['useX'], ['useX()'], { imports: ["import useX = require('./use-x')"] }),
  flagged(['useX'], ['const useX = () => 1', 'useX?.()'], { imports: ["import { useX } from './use-x'"] }),
  flagged(['useX'], ['useX()'], { imports: ["import { useCards } from './use-cards'", "import { useX } from './x'"] }),
  flagged(['useMemo', 'useCallback'], ['function inner() { useMemo() }', 'const onClick = () => useCallback()']),
  holds('function useLocal() { useMemo() }\nfunction A() { useLocal(); return null }\nfunction helper() { useQuery() }', ['useMemo', 'useLocal', 'useQuery']),
  flagged(['useMemo'], ['useMemo<number>()'], { filename: 'generic.tsx' }),
  flagged(['useMemo'], ['useMemo()'], { filename: 'a.jsx' }),
  flagged(['useMemo'], ['useMemo()'], { filename: 'a.js' }),
  flagged(['useMemo'], ['useMemo()'], { filename: 'use-thing.tsx' }),
  flagged(['useMemo', 'useCallback', 'useTransition'], ['useMemo()', 'useCallback()', 'useTransition()'], { lines: 10 }),
  {
    filename: 'two.tsx',
    code: 'function A() { useA(); useB(); useC(); return null }\nfunction B() {}',
    errors: [hook('useA', 1), hook('useB', 1), hook('useC', 1), extra('B')],
  },
  { filename: 'three.tsx', code: `${pair}\nfunction C() {}`, errors: [extra('B'), extra('C', 3)] },
]
