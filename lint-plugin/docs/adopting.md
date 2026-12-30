# Adopting outerkit's lint rules

Two packages: `eslint-config-outerkit` (the config) and `eslint-plugin-outerkit` (outerkit's own rules). Both are on npm as the pre-release `0.1.0-next.0`: install with the tag `next`, as below. Both `package.json` files say `UNLICENSED`. The [accessibility rules](#accessibility-rules) are not in `0.1.0-next.0`; they come with the next release.

## Install

Needs Node 20.19, 22.13 or 24 and later, ESLint 9.15 or later or 10, and TypeScript below 6.1. These commands keep the TypeScript your project has. If it has none, add `typescript@~6.0.3`.

With ESLint 10, npm:

```sh
npm install --save-dev eslint@^10 typescript-eslint eslint-config-outerkit@next \
  eslint-plugin-import-x eslint-plugin-react-hooks @eslint-react/eslint-plugin eslint-plugin-jsx-a11y-x
```

With ESLint 10, pnpm (in a workspace's root, add `-w`):

```sh
pnpm add --save-dev eslint@^10 typescript-eslint eslint-config-outerkit@next \
  eslint-plugin-import-x eslint-plugin-react-hooks @eslint-react/eslint-plugin eslint-plugin-jsx-a11y-x
```

To stay on ESLint 9, write `eslint@^9.15.0` in place of `eslint@^10`.

With Tailwind CSS, add `eslint-plugin-better-tailwindcss` in the same command, and install `tailwindcss` in the package whose classes are linted, if it is not there already.

The config brings `eslint-plugin-outerkit` with it. The other plugins are peer dependencies, so your project and the config load one copy of each.

## Configure

`eslint.config.mjs`:

```js
import outerkit from 'eslint-config-outerkit'

export default [
  ...outerkit({ tailwind: true, framework: 'next', root: import.meta.dirname, files: ['apps/web/**'] }),
  {
    files: ['apps/web/**/*.{ts,tsx,mts,cts}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
  { settings: { 'better-tailwindcss': { cwd: `${import.meta.dirname}/apps/web` } } },
]
```

Order matters, because a later entry replaces a rule's severity, and its options [only when it passes some](https://eslint.org/docs/latest/use/configure/rules): first any presets (such as `typescript-eslint`'s), then outerkit, then your own overrides. A preset after outerkit that passes its own options for `@typescript-eslint/ban-ts-comment` drops outerkit's. Outerkit after your own entry always replaces the severity; your options stay where outerkit sets only a severity, and are replaced where it passes its own: `@typescript-eslint/ban-ts-comment`, `better-tailwindcss/no-restricted-classes` and the `jsx-a11y-x` rules that come with options.

The `settings` entry says where `tailwindcss` is installed. It is needed when you lint from a folder that cannot see it, such as the root of a pnpm workspace. The run stops when `tailwindcss` cannot be found in a `node_modules` folder there or above, which is the case under Yarn's Plug'n'Play. A project without Tailwind leaves the entry out. See [the plugin's `cwd` setting](https://github.com/schoero/eslint-plugin-better-tailwindcss/blob/main/docs/settings/settings.md#cwd).

| Option | Values |
|---|---|
| `tailwind` | Required: `true` or `false` |
| `framework` | `'next'`, `'expo'`, or left out. Allows the default exports required by the chosen framework, and sets the [accessibility rules](#accessibility-rules) for it |
| `root` | Pass `import.meta.dirname` to enable the import cycle and direction rules. The resolver scans the whole root |
| `chain` | With `root`, list layers from highest to lowest. The default is `app -> features -> components -> hooks -> lib -> utils` |
| `files` | Left out for the whole project, or patterns such as `['apps/web/**']`. Nothing outside them changes, disable comments included |

Run it with `eslint --max-warnings 0`. With ESLint 9.34 or later, try `--concurrency=auto` if the repo takes a long time to lint. See [ESLint's concurrency option](https://eslint.org/docs/latest/use/command-line-interface#--concurrency).

See the [shared config README](../../lint-config/README.md#import-rules) for import rules and the cases they cover.

## Type information

One rule reads TypeScript's types, so TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`) need [`projectService` or `project`](https://typescript-eslint.io/getting-started/typed-linting), as above. Without it the run stops and says that the rule requires type information. Every linted TypeScript file must be included by a `tsconfig.json`, config files such as `vitest.config.mts` too; one that isn't stops the run. JavaScript files need none.

## Turn a rule off

Your own config wins when it comes after outerkit's:

```js
export default [
  ...outerkit({ tailwind: false }),
  { files: ['app/**'], rules: { 'import-x/no-default-export': 'off' } },
]
```

For [Expo Router](https://docs.expo.dev/router/basics/core-concepts/), use `framework: 'expo'` in the Expo app’s ESLint config. It allows default exports in `src/app/` if that directory exists, otherwise in `app/`. Run ESLint from the Expo app root, or pass `root: import.meta.dirname` to identify it explicitly.

## Accessibility rules

The config turns on the recommended set of [`eslint-plugin-jsx-a11y-x`](https://github.com/eslint-community/eslint-plugin-jsx-a11y-x), all as errors:

`alt-text`, `anchor-has-content`, `anchor-is-valid`, `aria-activedescendant-has-tabindex`, `aria-props`, `aria-proptypes`, `aria-role`, `aria-unsupported-elements`, `autocomplete-valid`, `click-events-have-key-events`, `heading-has-content`, `html-has-lang`, `iframe-has-title`, `img-redundant-alt`, `interactive-supports-focus`, `label-has-associated-control`, `media-has-caption`, `mouse-events-have-key-events`, `no-access-key`, `no-autofocus`, `no-distracting-elements`, `no-interactive-element-to-noninteractive-role`, `no-noninteractive-element-interactions`, `no-noninteractive-element-to-interactive-role`, `no-noninteractive-tabindex`, `no-redundant-roles`, `no-static-element-interactions`, `role-has-required-aria-props`, `role-supports-aria-props`, `scope`, `tabindex-no-positive`.

Most of them read only DOM elements in JSX. `aria-props`, `aria-proptypes`, `role-supports-aria-props`, `no-access-key`, `tabindex-no-positive`, `no-autofocus` outside `framework: 'expo'`, and `alt-text` with `framework: 'next'` (for `<Image>`) also read your own components. `aria-role` skips your own components, which may use `role` for something else.

With `framework: 'expo'`, `role-supports-aria-props` is off except in `*.web.*` files, because [React Native allows `aria-selected`](https://reactnative.dev/docs/accessibility#aria-selected) with any role and the rule takes no options.

With `framework: 'expo'`, `no-autofocus` skips your own components too, so `<TextInput autoFocus />` passes. Web files in the same app, with `<input>` or `<img>`, are checked like any web code. Without that option, `no-autofocus` reports `autoFocus` on any component, so set it for React Native code.

With `framework: 'next'`, `alt-text` also checks `<Image>`, as `eslint-config-next` does.

### With `eslint-plugin-jsx-a11y` or `eslint-config-next`

Put outerkit after them. For each rule above, outerkit turns off the `jsx-a11y/` rule of the same name in the files it covers, so a problem is reported once. Your options for those `jsx-a11y/` rules then have no effect, and `settings['jsx-a11y']` is not read: write component mappings under [`settings['jsx-a11y-x']`](https://github.com/eslint-community/eslint-plugin-jsx-a11y-x#component-mapping). Other `jsx-a11y/` rules you switched on stay on. A preset that comes after outerkit turns its rules back on, and you see each of those problems twice.

## React hooks rules

Put React's `useEffect` and `useLayoutEffect` calls in `use-*.ts` files, including platform variants such as `use-screen.native.ts`. The placement rule checks direct calls, including React imports with aliases and calls like `React.useEffect()`. Local aliases and computed property calls are outside the rule’s coverage.

The config turns on the rules of `eslint-plugin-react-hooks`' recommended set, all as errors, except `react-hooks/refs` and `react-hooks/set-state-in-effect`.

`react-hooks/immutability` reports a write to a Reanimated shared value's `value`. Write `shared.set(x)` instead, as [Reanimated's React Compiler notes](https://docs.swmansion.com/react-native-reanimated/docs/core/useSharedValue/#react-compiler-support) say.

## Disable comments

There are none. In the folders outerkit covers, ESLint ignores every configuration comment and warns about it, which fails the run.

## Existing code

Every violation is reported, old and new. There is no baseline and no suppression list: when you adopt the config, have the violations fixed.

`@eslint-react/no-forward-ref` reads the React version installed where ESLint runs, and reports on React 19 and later.
