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
  alone('react-memo.tsx', 'function A() {}\nconst B = React.memo(A)'),
  alone('declared.tsx', 'function A() {}\ndeclare const B: () => null'),
  alone('button.stories.tsx', pair),
  alone('button.stories.jsx', pair),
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
  second('stories.tsx', 'B', 'function B() {}'),
  second('a.test.helpers.tsx', 'B', 'function B() {}'),
  second('use-thing.tsx', 'B', 'function B() {}'),
  { filename: 'three.tsx', code: `${pair}\nfunction C() {}`, errors: [extra('B'), extra('C', 3)] },
]
