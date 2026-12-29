# eslint-config-outerkit

Outerkit's shared ESLint flat config: outerkit's own rules, plus rules of maintained plugins for React, TypeScript, [accessibility](https://github.com/KhubaibQaiser/outerkit/blob/main/lint-plugin/docs/adopting.md#accessibility-rules), imports and Tailwind CSS.

```js
import outerkit from 'eslint-config-outerkit'

export default [...outerkit({ tailwind: false, root: import.meta.dirname })]
```

TypeScript files also need type information. Install, options and examples are in [the adoption guide](https://github.com/KhubaibQaiser/outerkit/blob/main/lint-plugin/docs/adopting.md).

No licence yet.

## Import rules

Pass `root: import.meta.dirname` to `outerkit()` to report import cycles, upward imports and one feature importing another. With no root, these checks are off. `chain` lists the layer folders, highest first; without it the chain is `app -> features -> components -> hooks -> lib -> utils`. Use `files` to limit where violations are reported. The resolver scans the whole root.

A `tsconfig.json` or `jsconfig.json` that the resolver cannot read stops the run, and the message shows what TypeScript's `getParsedCommandLineOfConfigFile` reports, with file, line and column. `typescript` is a peer dependency.

Folders are listed when ESLint loads its config, so restart ESLint in an editor after adding a layer folder, a feature or a `tsconfig.json`.

When the selected root has no `tsconfig.json` or `jsconfig.json`, the resolver can pick one up from the directory where ESLint starts. For a project without either file, run ESLint from that project root.

### What is not checked

- Direction inside a package folder named after a layer (for example `packages/app`), including between its features.
- Direction of files under `tests/`, `test/`, `__tests__/`, `e2e/` and `scripts/`, and of `*.test.*` and `*.spec.*` files.
- `step_definitions` and `support` of a Cucumber `features` folder, as features.
- With the default chain, a layer that no folder has. A stated chain stops the run instead.

### What is not reported

- A cycle that passes through `require()` or `import x = require()` in an imported file. Only the `require` of the file being linted is read, so in a cycle of any length each other step has to be an `import` or `export ... from`.
- An import written with a template literal, such as ``import(`./name`)``.
- A type written as `import('./name').Type`.
- An import that does not resolve.
- A cycle through `name.native.ts` when `name.ts` exists, and through `name.web.ts` when only platform files exist and `name.native.ts` is one of them. An import is followed to one file.
- A path alias set in a file other than `tsconfig.json`, `jsconfig.json` or a file they reference.
