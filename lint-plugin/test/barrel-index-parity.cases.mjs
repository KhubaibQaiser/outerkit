const json = (value) => JSON.stringify(value)
const star = "export * from './x';\n"

const tree = (name, files, verdicts) => ({ name, files, verdicts })
const pkg = (name, manifest, file, reported) =>
  tree(name, { 'p/package.json': json(manifest), [`p/${file}`]: star }, { [`p/${file}`]: reported })

export const agree = [
  tree(
    'named, star and type re-exports in an app folder',
    {
      'src/card/index.ts': "export { Card } from './card';\n",
      'src/card/index.tsx': "export * from './card';\n",
      'src/types/index.ts': "export type * from './a';\n",
      'src/card/card.tsx': 'export function Card() { return null; }\n',
    },
    { 'src/card/index.ts': true, 'src/card/index.tsx': true, 'src/types/index.ts': true, 'src/card/card.tsx': false },
  ),
  tree(
    'a route and an app entry that re-export nothing',
    {
      'pages/index.tsx': 'export default function Home() { return <main />; }\n',
      'src/index.tsx': "import { createRoot } from 'react-dom/client';\ncreateRoot(document.body).render(null);\n",
    },
    { 'pages/index.tsx': false, 'src/index.tsx': false },
  ),
  tree(
    'an index that imports and then exports the name',
    { 'src/index.ts': "import { a } from './a';\nexport { a };\n" },
    { 'src/index.ts': false },
  ),
  pkg('main', { main: './src/index.ts' }, 'src/index.ts', false),
  pkg('module', { module: './index.js' }, 'index.js', false),
  pkg('types', { types: './index.d.ts' }, 'index.ts', false),
  pkg('typings', { typings: './index.d.ts' }, 'index.ts', false),
  pkg('browser as text', { browser: './index.js' }, 'index.js', false),
  pkg('browser as a map', { browser: { './a.js': './index.js' } }, 'index.js', false),
  pkg('browser map with false', { browser: { './a.js': false } }, 'index.js', true),
  pkg('exports as text', { exports: './index.ts' }, 'index.ts', false),
  pkg('exports with a condition', { exports: { '.': { import: './index.ts' } } }, 'index.ts', false),
  pkg('exports with nested conditions', { exports: { '.': { node: { require: './index.js' } } } }, 'index.js', false),
  pkg('exports as an array', { exports: { '.': [{ import: './a.js' }, './index.ts'] } }, 'index.ts', false),
  pkg('a null target alone', { exports: { './index': null } }, 'index.ts', true),
  pkg('a null target beside the entry', { exports: { './x': null, '.': './index.ts' } }, 'index.ts', false),
  pkg('a wildcard export', { exports: { './*': './src/*/index.ts' } }, 'src/button/index.ts', false),
  pkg('a wildcard export naming folders', { exports: { './*': './src/*' } }, 'src/button/index.ts', false),
  pkg('a wildcard crosses folders', { exports: { './*': './src/*/index.ts' } }, 'src/a/b/index.ts', false),
  pkg('a repeated wildcard names the file', { exports: { './*': './src/*/*/index.ts' } }, 'src/a/a/index.ts', false),
  pkg('a repeated wildcard may hold folders', { exports: { './*': './src/*/x/*/index.ts' } }, 'src/a/b/x/a/b/index.ts', false),
  pkg('a digit after a repeated wildcard', { exports: { './*': './*/*2/index.js' } }, 'a/a2/index.js', false),
  pkg('a repeated wildcard cannot stand for two texts', { exports: { './*': './src/*/*/index.ts' } }, 'src/a/b/index.ts', true),
  pkg('a wildcard stands for at least one character', { exports: { './*': './*index.ts' } }, 'index.ts', true),
  pkg('a wildcard entry is matched to its end', { exports: { './*': './src/*/card' } }, 'src/x/cards/index.ts', true),
  pkg('a wildcard with a dot in its path', { exports: { './*': './a.b/*/index.ts' } }, 'axb/c/index.ts', true),
  ...['dist', 'lib', 'build', 'out', 'esm', 'cjs'].map((folder) =>
    pkg(`${folder}/ maps to src/`, { main: `${folder}/index.js` }, 'src/index.ts', false),
  ),
  ...['esm', 'cjs', 'types'].map((folder) =>
    pkg(`dist/${folder}/ maps to src/`, { main: `dist/${folder}/index.js` }, 'src/index.ts', false),
  ),
  pkg('a folder that is not a build folder', { main: 'output/index.js' }, 'src/index.ts', true),
  pkg('main and types in dist/', { main: 'dist/index.js', types: 'dist/index.d.ts' }, 'src/index.ts', false),
  pkg('main naming a folder', { main: './src' }, 'src/index.ts', false),
  pkg('main without an extension', { main: './src/index' }, 'src/index.ts', false),
  pkg('a nested barrel in a package', { main: 'dist/index.js' }, 'src/card/index.ts', true),
  pkg('main in another module format', { main: './index.cjs' }, 'index.js', false),
  pkg('a wildcard also matches a nested index', { exports: { './*': './src/*' } }, 'src/a/b/index.ts', false),
  tree(
    'a package folder whose name ends like a file',
    { 'chart.js/package.json': json({ main: 'index.js' }), 'chart.js/index.ts': star },
    { 'chart.js/index.ts': false },
  ),
  ...['pages', 'app'].map((folder) =>
    tree(
      `a route in ${folder}/ that only passes on a page`,
      { [`${folder}/index.tsx`]: "export { default } from '../features/home';\n" },
      { [`${folder}/index.tsx`]: true },
    ),
  ),
  pkg('no entry field', { name: 'p' }, 'index.ts', true),
  tree(
    'no package.json',
    { 'src/index.ts': star },
    { 'src/index.ts': true },
  ),
  tree(
    'the nearest package.json decides',
    {
      'package.json': json({ main: './p/index.ts' }),
      'p/package.json': json({ name: 'p' }),
      'p/index.ts': star,
    },
    { 'p/index.ts': true },
  ),
  tree(
    'a nested package',
    {
      'package.json': json({ name: 'root' }),
      'packages/ui/package.json': json({ name: '@acme/ui', main: './src/index.ts' }),
      'packages/ui/src/index.ts': star,
    },
    { 'packages/ui/src/index.ts': false },
  ),
  tree(
    'the search stops at the git root',
    { 'package.json': json({ main: './repo/index.ts' }), 'repo/.git/HEAD': '', 'repo/index.ts': star },
    { 'repo/index.ts': true },
  ),
]

export const broken = [
  ...[
    ['null', 'null'],
    ['a string', '"x"'],
    ['a list', '[]'],
    ['a number', '1'],
  ].map(([name, text]) => ({
    name: `a package.json that holds ${name}`,
    files: { 'package.json': text, 'index.ts': star },
    message: /package\.json does not hold an object/,
    guard: name === 'null' ? /package\.json does not hold an object/ : null,
  })),
  { name: 'an empty package.json', files: { 'package.json': '', 'index.ts': star }, message: /package\.json is not valid JSON/ },
  { name: 'a broken package.json', files: { 'package.json': '{', 'index.ts': star }, message: /package\.json is not valid JSON/ },
  { name: 'a package.json that is a folder', files: { 'package.json/a': '', 'index.ts': star }, message: /cannot read .*package\.json/ },
]

const differs = (name, code, guard, lint, why) => ({ name, code, guard, lint, why })
const spacing = 'The guard needs a space after export and nothing but export at the start of the line.'
const textual = 'The guard reads text, so words in a string count.'

export const differ = [
  differs('a re-export after other code on its line', "const b = 1; export * from './a';\n", false, true, spacing),
  differs('a re-export with no spaces', "export*from'./a';\n", false, true, spacing),
  differs('a re-export under a string name', "export * as 'a b' from './a';\n", false, true, 'The guard reads only a word after "as".'),
  differs('a re-export named $', "export * as $ from './a';\n", false, true, 'The guard reads only a word after "as".'),
  differs('a re-export named with a non-ASCII letter', "export * as é from './a';\n", false, true, 'The guard reads only a word after "as".'),
  differs('a re-export with a brace in a name', "export { '}' as a } from './a';\n", false, true, 'The guard ends the list at the first brace.'),
  differs('a re-export after a regex holding /*', "const r = /\\/*/;\nexport * from './a';\n", false, true, 'The guard reads the regex as the start of a comment.'),
  differs('a re-export inside a template string', "export const sample = `\nexport * from './a';\n`;\n", true, false, textual),
]
