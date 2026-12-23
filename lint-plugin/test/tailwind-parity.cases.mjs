const attribute = (classes) => `<p className="${classes}" />`
const same = (classes, flagged = []) => ({ code: attribute(classes), flagged })
const all = (classes) => same(classes, classes.split(' '))

const modifier = 'The guard reads a bracket only right after the utility name; the pattern flags any bracket group with no ":" after it.'
const container = 'The guard does not read a utility that starts with "@"; the pattern flags its bracket.'
const elsewhere = 'The guard reads every string and text in the file; the lint rule reads only the places its default selectors name.'
const nested = 'The pattern reads the innermost bracket group and passes it when a ":" follows; the guard flags the class whatever follows.'
const notAClass = 'The guard needs the shape of a class; the pattern flags any bracket group inside a class list.'
const interpolated = 'The guard keeps the interpolation inside the bracket; the lint rule reads the template as separate pieces.'

export const agree = [
  same('text-[11px] font-bold', ['text-[11px]']),
  all('md:h-[190.6px]'),
  all('h-[98px]'),
  same('[content-visibility:auto] p-2', ['[content-visibility:auto]']),
  all('grid-cols-[minmax(0,1fr)_auto]'),
  all('grid-cols-[1fr_auto]'),
  all('hover:!-mt-[2px] max-md:[transform:translateY(1px)]'),
  same('grid gap-3 text-13 gap-y-0.75 w-1/2 bg-black/50'),
  all('forced-colors:text-[HighlightText] data-[state=open]:w-[1px]'),
  same('[&>svg]:text-[11px] [&>*]:p-[3px] [&>svg]:[transform:none] [&>p]:mt-2', [
    '[&>svg]:text-[11px]',
    '[&>*]:p-[3px]',
    '[&>svg]:[transform:none]',
  ]),
  same('data-[state=open]:border-accent aria-[current=page]:text-accent min-[400px]:p-2 [&>p]:mt-2'),
  same('group-[.is-open]:block group-data-[state=open]:flex peer-[.is-dirty]:block'),
  same('supports-[display:grid]:flex @[400px]:p-2 not-[.a]:p-2 nth-[3]:p-2'),
  same('data-[size=lg]:p-2 data-disabled:opacity-50'),
  same('has-[[aria-invalid=true]]:border-overdue min-[400px]:p-2 [&>p]:mt-2'),
  same('group-data-[state=open]/item:block group-[.x]/item:p-2 [&:hover]:p-2'),
  all('has-[[aria-invalid=true]]:w-[1px] group-[.x]/item:[mask-type:luminance]'),
  all('bg-[#fff]/50 text-[11px]/5'),
  all('w-[1px]! !w-[1px] ![mask:none] [mask-type:luminance]!'),
  all('[--gap:4px] w-[var(--sidebar-width)] w-[calc(100%-var(--x))] bg-[url(/a.png)]'),
  same('w-(--sidebar-width) bg-(--brand)/50 text-(length:--size) p-(--a)!'),
  all('*:p-[3px] -top-[1px]'),
  { code: `<p className="before:content-['·'] p-2" />`, flagged: [`before:content-['·']`] },
  { code: `<p className='after:content-["x"]' />`, flagged: [`after:content-["x"]`] },
  { code: '<p class="w-[1px]" />', flagged: ['w-[1px]'] },
  { code: '<p className={twMerge("p-2 w-[1px]", on && "h-[2px]")} />', flagged: ['w-[1px]', 'h-[2px]'] },
  { code: '<p className={cn("w-[1px]", { "h-[2px]": on })} />', flagged: ['w-[1px]', 'h-[2px]'] },
  { code: 'const x = twMerge("w-[1px]")', flagged: ['w-[1px]'] },
  { code: 'const x = cn("w-[1px]")', flagged: ['w-[1px]'] },
  { code: 'const v = cva("w-[1px]", { variants: { s: { a: "h-[2px]" } } })', flagged: ['w-[1px]', 'h-[2px]'] },
  { code: 'const className = "w-[1px]";', flagged: ['w-[1px]'] },
  { code: '<p className={`w-[1px] ${x}`} />', flagged: ['w-[1px]'] },
  { code: '// see src/*.ts\nexport function P() { return <p className="gap-[3px]" />; }\n/** doc */\n', flagged: ['gap-[3px]'] },
  { code: '// was text-[11px] before the token\nconst a = 1;', flagged: [] },
  { code: '/* old: w-[1px] */ const a = 1;', flagged: [] },
  { code: 'const ok = /a-[0-9]+/.test(s) && s.replace(/x-[a-z]/g, "");', flagged: [] },
  { code: 'const first = items[0];', flagged: [] },
  { code: `const v = items['a'] + map["b"];`, flagged: [] },
  { code: 'throw new Error("Row [index] is missing")', flagged: [] },
  { code: '<p title="Row [index] is missing" />', flagged: [] },
]

export const differ = [
  { code: attribute('bg-red-500/[0.3]'), guard: [], lint: ['bg-red-500/[0.3]'], why: modifier },
  { code: attribute('text-sm/[17px]'), guard: [], lint: ['text-sm/[17px]'], why: modifier },
  { code: attribute('@container-[size] p-2'), guard: [], lint: ['@container-[size]'], why: container },
  { code: attribute('Row [index] is missing'), guard: [], lint: ['[index]'], why: notAClass },
  { code: attribute("content-['[x]:']"), guard: ["content-['[x]:"], lint: [], why: nested },
  { code: 'const c = "w-[1px]";', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: 'const s = { a: "w-[1px]" }', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: 'const s = "a-[0-9]"', guard: ['a-[0-9]'], lint: [], why: elsewhere },
  { code: 'type T = "[k:string]"', guard: ['[k:string]'], lint: [], why: elsewhere },
  { code: '<p>Use text-[11px] here</p>', guard: ['text-[11px]'], lint: [], why: elsewhere },
  { code: '<p inputClassName="w-[1px]" />', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: '<p contentClassName="w-[1px]" />', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: '<p {...{ className: "w-[1px]" }} />', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: '<Calendar classNames={{ day: "w-[1px]" }} />', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: 'const a = "x /* "; const c = "w-[1px]"; /* h-[2px] */', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: 'const url = "https://example.com"; const c = "w-[1px]";', guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: "<p>Don't</p>\nconst c = 'w-[1px]'; // h-[2px]\n", guard: ['w-[1px]'], lint: [], why: elsewhere },
  { code: '<p className={`w-[${x}px]`} />', guard: ['w-[${x}px]'], lint: [], why: interpolated },
]
