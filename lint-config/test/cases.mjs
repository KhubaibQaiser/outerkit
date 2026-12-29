const hook = (body, imports = '') => `${imports}export function useFoo(props) { ${body} }\n`
const view = (body, imports = '') => `${imports}export function A(props) { ${body} }\n`
const state = "import { useState } from 'react'\n"
const effect = "import { useEffect, useState } from 'react'\n"
const memo = "import { useMemo } from 'react'\n"
const clean = view('return <p>{props.label}</p>')

export const tailwindCases = [
  ['outerkit/use-tw-merge', 'a.tsx', view('return <p className={"px-4 " + props.tone} />'), view('return <p className={props.tone} />')],
  ['better-tailwindcss/no-restricted-classes', 'a.tsx', view('return <p className="w-[3px]" />'), view('return <p className="w-1" />')],
]

const jsx = (markup) => view(`return ${markup}`)
const a11y = (rule, bad, good) => [`jsx-a11y-x/${rule}`, 'a.tsx', jsx(bad), jsx(good)]

export const a11yCases = [
  a11y('alt-text', '<img src={props.src} />', '<img src={props.src} alt="Team" />'),
  a11y('anchor-has-content', '<a href="/a" />', '<a href="/a">Docs</a>'),
  a11y('anchor-is-valid', '<a href="#">Docs</a>', '<a href="/docs">Docs</a>'),
  a11y('aria-activedescendant-has-tabindex', '<div aria-activedescendant={props.id} />', '<div aria-activedescendant={props.id} tabIndex={0} />'),
  a11y('aria-props', '<div aria-labeledby="a" />', '<div aria-labelledby="a" />'),
  a11y('aria-proptypes', '<div aria-hidden="yes" />', '<div aria-hidden="true" />'),
  a11y('aria-role', '<div role="datepicker" />', '<div role="dialog" />'),
  a11y('aria-unsupported-elements', '<meta aria-hidden="false" />', '<meta charSet="utf-8" />'),
  a11y('autocomplete-valid', '<input type="text" autoComplete="nope" />', '<input type="text" autoComplete="name" />'),
  a11y('click-events-have-key-events', '<div onClick={props.go} />', '<button type="button" onClick={props.go}>Go</button>'),
  a11y('heading-has-content', '<h1 />', '<h1>Title</h1>'),
  a11y('html-has-lang', '<html />', '<html lang="en" />'),
  a11y('iframe-has-title', '<iframe src={props.src} />', '<iframe src={props.src} title="Map" />'),
  a11y('img-redundant-alt', '<img src={props.src} alt="Photo of a cat" />', '<img src={props.src} alt="A cat" />'),
  a11y('interactive-supports-focus', '<div role="button" onClick={props.go} onKeyDown={props.go} />', '<div role="button" tabIndex={0} onClick={props.go} onKeyDown={props.go} />'),
  a11y('label-has-associated-control', '<label>Unit</label>', '<label htmlFor="unit">Unit</label>'),
  a11y('media-has-caption', '<video src={props.src} />', '<video src={props.src} muted />'),
  a11y('mouse-events-have-key-events', '<div onMouseOver={props.show} />', '<div onMouseOver={props.show} onFocus={props.show} />'),
  a11y('no-access-key', '<div accessKey="s" />', '<div />'),
  a11y('no-autofocus', '<input autoFocus />', '<input />'),
  a11y('no-distracting-elements', '<marquee />', '<div />'),
  a11y('no-interactive-element-to-noninteractive-role', '<button type="button" role="img">Go</button>', '<button type="button">Go</button>'),
  a11y('no-noninteractive-element-interactions', '<li onClick={props.go} onKeyDown={props.go} />', '<li />'),
  a11y('no-noninteractive-element-to-interactive-role', '<h1 role="button">Go</h1>', '<h1>Go</h1>'),
  a11y('no-noninteractive-tabindex', '<p tabIndex={0}>Text</p>', '<p tabIndex={-1}>Text</p>'),
  a11y('no-redundant-roles', '<button type="button" role="button">Go</button>', '<button type="button">Go</button>'),
  a11y('no-static-element-interactions', '<div onClick={props.go} onKeyDown={props.go} />', '<div role="button" tabIndex={0} onClick={props.go} onKeyDown={props.go} />'),
  a11y('role-has-required-aria-props', '<div role="checkbox" tabIndex={0} />', '<div role="checkbox" aria-checked={props.on} tabIndex={0} />'),
  a11y('role-supports-aria-props', '<a href="/a" aria-checked="true">Docs</a>', '<a href="/a" aria-current="page">Docs</a>'),
  a11y('scope', '<div scope="col" />', '<th scope="col">Name</th>'),
  a11y('tabindex-no-positive', '<div tabIndex={3} />', '<div tabIndex={-1} />'),
]

export const cases = [
  ['outerkit/one-component-per-file', 'a.tsx', 'export function A() { return <p /> }\nexport function B() { return <p /> }\n', clean],
  [
    'outerkit/effect-in-hook-file',
    'screen.tsx',
    `${effect}export function Screen() { useEffect(function syncTitle() { document.title = 'Screen' }, []); return null }\n`,
    'export function Screen() { return null }\n',
  ],
  [
    'outerkit/no-unnamed-effect',
    'use-a.ts',
    "import { useEffect } from 'react'\nexport function useA() { useEffect(() => { document.title = 'a' }, []) }\n",
    "import { useEffect } from 'react'\nconst sync = () => { document.title = 'a' }\nexport function useA() { useEffect(sync, []) }\n",
  ],
  [
    'outerkit/effect-needs-outside-system',
    'use-a.ts',
    `${effect}export function useA(props: { a: number }) { const [n, setN] = useState(0); useEffect(function copy() { setN(props.a) }, [props.a]); return n }\n`,
    `${effect}export function useA() { const [n, setN] = useState(0); useEffect(function read() { setN(window.innerWidth) }, []); return n }\n`,
  ],
  ['outerkit/no-barrel-index', 'index.ts', "export * from './a'\n", 'export const a = 1\n'],
  ['import-x/no-default-export', 'a.ts', 'export default 1\n', 'export const a = 1\n'],
  [
    '@typescript-eslint/no-unsafe-type-assertion',
    'a.ts',
    "declare const text: string\nexport const a = text as 'x'\n",
    "declare const text: 'x'\nexport const a = text as string\n",
  ],
  ['@typescript-eslint/ban-ts-comment', 'a.ts', '// @ts-expect-error with a description\nexport const a: number = 1\n', 'export const a: number = 1\n'],
  ['@typescript-eslint/ban-ts-comment', 'a.ts', '// @ts-ignore with a description\nexport const a: number = 1\n', 'export const a: number = 1\n'],
  ['@typescript-eslint/ban-ts-comment', 'a.js', '// @ts-nocheck with a description\nexport const a = 1\n', 'export const a = 1\n'],
  [
    '@eslint-react/no-forward-ref',
    'a.tsx',
    "import { forwardRef } from 'react'\nexport const A = forwardRef(function A(props, ref) { return <p ref={ref} /> })\n",
    view('return <p ref={props.ref} />'),
  ],
  ['react-hooks/rules-of-hooks', 'a.tsx', view('if (props.on) { useState(1) } return <p />', state), view('useState(1); return <p />', state)],
  [
    'react-hooks/exhaustive-deps',
    'use-a.ts',
    hook('useEffect(function sync() { send(props.id) }, [])', effect),
    hook('useEffect(function sync() { send(props.id) }, [props.id])', effect),
  ],
  ['react-hooks/static-components', 'a.tsx', view('const Inner = () => <p />; return <Inner />'), clean],
  [
    'react-hooks/use-memo',
    'a.tsx',
    view('const x = useMemo((value) => value, []); return <p>{x}</p>', memo),
    view('const x = useMemo(() => 1, []); return <p>{x}</p>', memo),
  ],
  [
    'react-hooks/preserve-manual-memoization',
    'use-a.ts',
    hook('return useMemo(() => { const x = []; x.push(props?.items); if (props.cond) { x.push(props?.items) } return x }, [props?.items, props.cond])', memo),
    hook('return useMemo(() => [props.items], [props.items])', memo),
  ],
  [
    'react-hooks/incompatible-library',
    'a.tsx',
    view('const table = useReactTable(props); return <p>{table.x}</p>', "import { useReactTable } from '@tanstack/react-table'\n"),
    view('const table = useTable(props); return <p>{table.x}</p>', "import { useTable } from './use-table'\n"),
  ],
  ['react-hooks/immutability', 'a.tsx', view('props.x = 1; return <p />'), clean],
  ['react-hooks/globals', 'a.tsx', `let n = 0\n${view('n = n + 1; return <p />')}`, clean],
  ['react-hooks/error-boundaries', 'a.tsx', view('try { return <Child /> } catch { return <p /> }'), clean],
  ['react-hooks/purity', 'a.tsx', view('return <p>{Math.random()}</p>'), clean],
  ['react-hooks/set-state-in-render', 'a.tsx', view('const [n, setN] = useState(0); setN(n + 1); return <p>{n}</p>', state), clean],
  ['react-hooks/unsupported-syntax', 'a.tsx', view('eval(props.code); return <p />'), clean],
  ...a11yCases,
]

export const leftOff = [
  ['react-hooks/refs', 'a.tsx', view('const r = useRef(1); return <p>{r.current}</p>', "import { useRef } from 'react'\n")],
  ['react-hooks/set-state-in-effect', 'use-a.ts', hook('const [n, setN] = useState(0); useEffect(function sync() { setN(1) }, []); return n', effect)],
]

export const compilerOptionRules = ['react-hooks/config', 'react-hooks/gating']
