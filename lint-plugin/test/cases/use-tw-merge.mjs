import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Linter } from 'eslint'
import useTwMerge from '../../rules/use-tw-merge.mjs'

const ok = (code, extra) => ({ filename: 'a.tsx', code, ...extra })
const bad = (code, hows, extra) => ({
  filename: 'a.tsx',
  code,
  errors: hows.map((how) => ({ messageId: 'join', data: { how } })),
  ...extra,
})

const concat = 'string concatenation'
const template = 'a template string'
const join = 'join()'

export const valid = [
  ok('<p className="px-4 py-2" />'),
  ok('<p className={`px-4 py-2`} />'),
  ok('<p className />'),
  ok('<p className={} />'),
  ok('<p className={twMerge("px-4", isActive && "bg-primary", className)} />'),
  ok('<p className={cn("px-4", isActive && "bg-primary")} />'),
  ok('<p className={utils.cn("px-4", props.className)} />'),
  ok('<p className={isActive ? "bg-primary" : "bg-muted"} />'),
  ok('<p className={(isActive && "bg-primary") || undefined} />'),
  ok('<p className={props.className ?? "px-4"} />'),
  ok('<p className={a + b > 1 ? "px-4" : "px-2"} />'),
  ok('<p className={count + 1 && "px-4"} />'),
  ok('<p className={buttonVariants({ size })} />'),
  ok('<p className={styles.root} />'),
  ok('<p className={missing} />'),
  ok('<p {...props} />'),
  ok('<p {...{ title: "a " + b }} />'),
  ok('<p title={"a " + b} data-class={`x-${y}`} />'),
  ok('const label = "a " + b; <p title={label} />'),
  ok('function A({ className }) { return <p className={className} /> }'),
  ok('const [first] = `a ${b}`; <p className={first} />'),
  ok('let c = "a"; c = c || "b"; <p className={c} />'),
  ok('<p className={cn({ "px-4": count + 1 > 2 })} />'),
  ok('export function cn(...inputs) { return twMerge(clsx(inputs)) }'),
  ok('import { clsx } from "clsx"; export const cn = (...inputs) => twMerge(clsx(inputs))'),
  ok('import clsx from "clsx"; <p className={clsx("a", b)} />', { options: [{ helpers: ['clsx'] }] }),
  ok('import { clsx } from "clsx"; const list = clsx("a", b)'),
  ok('<p className={({ isActive }) => cn("a", isActive && "b")} />'),
  ok('<p className={tv`px-4`} />'),
  { filename: 'a.test.tsx', code: '<p className={"a " + b} />' },
  { filename: 'a.spec.tsx', code: '<p className={"a " + b} />' },
  { filename: 'vite.config.ts', code: 'cn("a " + b)' },
  { filename: 'types.d.ts', code: 'declare const a: string' },
]

export const invalid = [
  bad('<p className={"px-4 " + (isActive ? "bg-primary" : "")} />', [concat]),
  bad('<p class={"px-4 " + extra} />', [concat]),
  bad('<p className={"px-4 " + "py-2"} />', [concat]),
  bad('<p className={`px-4 ${extra}`} />', [template]),
  bad('<p className={`px-4 ${extra}`.trim()} />', [template]),
  bad('<p className={css`px-4 ${extra}`} />', [template]),
  bad('<p className={cn("a " + b)} />', [concat]),
  bad('<p className={twMerge(`text-${color}`, "a " + b)} />', [template, concat]),
  bad('const x = utils.cn(`a ${b}`)', [template]),
  bad('const x = cn({ [`text-${color}`]: true })', [template]),
  bad('const x = cn(["a", on && "b " + c])', [concat]),
  bad('const x = cn(...["a " + b])', [concat]),
  bad('const x = cn({ ...{ [`a-${b}`]: true } })', [template]),
  bad('const x = join("a " + b)', [concat], { options: [{ helpers: ['join'] }] }),
  bad('<p className={on ? `a ${b}` : "c " + d} />', [template, concat]),
  bad('<p className={on && "a " + b} />', [concat]),
  bad('<p className={props.className || "a " + b} />', [concat]),
  bad('<p className={["a", b].join(" ")} />', [join]),
  bad('<p className={[a, b].filter(Boolean).join(" ")} />', [join]),
  bad('<p className={"a ".concat(b)} />', ['concat()']),
  bad('const c = "a " + b; <p className={c} />', [concat]),
  bad('const c = `a ${b}`; const x = cn(c); <p className={c} />', [template]),
  bad('let c = "a"; c += " b"; <p className={c} />', [concat]),
  bad('let c = "a"; if (on) c = c + " b"; <p className={c} />', [concat]),
  bad('const c = "a " + b; function A() { return <p className={c} /> }', [concat]),
  bad('<p className={"a " + b || "c"} />', [concat]),
  bad('function A() { const c = `a ${b}`; return <p className={c} /> }', [template]),
  bad('<p {...{ className: "a " + b }} />', [concat]),
  bad('<p {...(on && { "class": `a ${b}` })} />', [template]),
  bad('const rest = { className: "a " + b }; <p {...rest} />', [concat]),
  bad('<p className={("a " + b) as string} />', [concat]),
  bad('<p className={`a ${b}` satisfies string} />', [template]),
  bad('<p className={(`a ${b}`)!} />', [template]),
  bad('<p className={cn(("a " + b) as ClassValue)} />', [concat]),
  bad('<p className={({ isActive }) => `a ${isActive}`} />', [template]),
  bad('<p className={(state) => { return "a " + state }} />', [concat]),
  bad('import clsx from "clsx"; <p className={clsx("a", b)} />', ['clsx()']),
  bad('import cx from "classnames"; <p className={cx("a", b)} />', ['cx()']),
  bad('import { twJoin } from "tailwind-merge"; <p className={twJoin("a", b)} />', ['twJoin()']),
  bad('import { clsx } from "clsx"; const c = clsx("a", b); <p className={c} />', ['clsx()']),
  bad('import { clsx } from "clsx"; const x = cn(clsx(`a ${b}`))', [template]),
  bad('const x = cn("a " + b)', [concat], { filename: 'variants.ts', code: 'const x = cn("a " + b)' }),
  bad('<p className={"a " + b} />', [concat], { filename: 'button.stories.tsx' }),
]

test('use-tw-merge rejects an option its schema does not allow', () => {
  const run = (option) => () =>
    new Linter().verify('', {
      plugins: { outerkit: { rules: { 'use-tw-merge': useTwMerge } } },
      rules: { 'outerkit/use-tw-merge': ['error', option] },
    })
  for (const option of [{ helpers: 'cn' }, { helpers: [''] }, { helpers: [1] }, { helpers: ['a', 'a'] }, { helper: [] }]) {
    assert.throws(run(option), /use-tw-merge/)
  }
  assert.doesNotThrow(run({ helpers: ['a'] }))
})
