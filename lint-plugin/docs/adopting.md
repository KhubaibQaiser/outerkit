# Adopting outerkit's lint rules

Two packages: `eslint-config-outerkit` (the config) and `eslint-plugin-outerkit` (outerkit's own rules). Neither is published yet, and neither has a licence. The first release will be a pre-release under the tag `next`.

## Install

Needs Node 20.19, 22.13 or 24 and later, and ESLint 9.15 or later, or 10. With ESLint 10:

```sh
npm install --save-dev eslint typescript@~6.0.3 typescript-eslint \
  eslint-config-outerkit@next \
  eslint-plugin-import-x eslint-plugin-react-hooks @eslint-react/eslint-plugin
```

With Tailwind CSS, add `eslint-plugin-better-tailwindcss`.

The config brings `eslint-plugin-outerkit` with it. The other plugins are peer dependencies, so your project and the config load one copy of each.

## Configure

`eslint.config.mjs`:

```js
import outerkit from 'eslint-config-outerkit'

export default [
  ...outerkit({ tailwind: true, framework: 'next', files: ['apps/web/**'] }),
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
]
```

| Option | Values |
|---|---|
| `tailwind` | Required: `true` or `false` |
| `framework` | `'next'`, or left out. `'next'` allows the default exports Next.js requires |
| `files` | Left out for the whole project, or patterns such as `['apps/web/**']`. Nothing outside them changes, disable comments included |

Run it with `eslint --max-warnings 0`.

## Type information

One rule reads TypeScript's types, so TypeScript files need [`projectService` or `project`](https://typescript-eslint.io/getting-started/typed-linting), as above. Without it the run stops and says that the rule requires type information. Every linted TypeScript file must belong to a `tsconfig.json`. JavaScript files need none.

## Turn a rule off

Your own config wins when it comes after outerkit's:

```js
export default [
  ...outerkit({ tailwind: false }),
  { files: ['app/**'], rules: { 'import-x/no-default-export': 'off' } },
]
```

Expo Router's route files need a default export, so an Expo project needs an entry like this one for its `app` folder.

## React hooks rules

The config turns on the rules of `eslint-plugin-react-hooks`' recommended set, all as errors, except `react-hooks/refs` and `react-hooks/set-state-in-effect`.

## Disable comments

There are none. In the folders outerkit covers, ESLint ignores every configuration comment and warns about it, which fails the run.

## Existing code

Every violation is reported, old and new. There is no baseline and no suppression list: when you adopt the config, have the violations fixed.

## Not checked yet

Import cycles, the direction of imports, and an effect written outside a `use-*.ts` hook.

`@eslint-react/no-forward-ref` reads the React version installed where ESLint runs, and reports on React 19 and later.
