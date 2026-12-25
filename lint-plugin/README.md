# eslint-plugin-outerkit

Custom ESLint rules of outerkit. The shared config is in `../lint-config/`. Neither package is published yet.

## Test

```sh
npm ci --prefix lint-plugin
node --test lint-plugin/test/*.test.mjs
```

## Add a rule

1. Write `test/cases/<rule>.mjs`, exporting `valid` and `invalid` ESLint `RuleTester` cases (TypeScript and JSX parse).
2. Add the rule to `rules` in `index.mjs`, with `meta.docs.description` and `meta.messages`.

The tests fail for a rule that is missing any of these.

## No lint disables

Nobody may disable a lint rule. The shared config sets [`linterOptions.noInlineConfig`](https://eslint.org/docs/latest/use/configure/rules), so ESLint ignores every configuration comment and warns about it. Run lint with `--max-warnings 0`, so that the warning fails the run.

The `lint-disable-hook.mjs` script of the plugin denies an agent's `Edit` or `Write` that adds such a comment, in JavaScript, TypeScript, JSON and `.vue` files. In an HTML comment only the disable and enable forms count. An edit that changes an old disable comment counts as adding one; removing the whole comment passes. It is not wired into `hooks.json` yet.

Not covered:

- A rule set to `off`, or `noInlineConfig` set to `false`, in the project's own config file.
- A config file that `ignores` the folder.
- A file written by a shell command, which the hook never sees.
- In a `.vue` file, a tag or comment marker inside a template attribute's quotes is read as real.
- A file that takes longer than the hook's timeout is not checked. The time grows with the square of the number of unclosed tags, so a made-up `.vue` file can reach the timeout, and with `onFailure: "block"` the edit is then refused.
- A file of another type, Markdown (`.md`, `.mdx`) included. The hook does not read it, and the shared config lints none.
- The hook finds comments with a text scanner, not a parser. After a quote or a backtick that it takes as the start of a string, such as an apostrophe in JSX text (to the end of the line) or a backtick inside a regex (to the end of the file), it reads no comments. ESLint still ignores a disable there.

Test the config with `node --test lint-config/test/*.test.mjs`, after `npm ci --prefix lint-plugin`.

## Unused code

A project's CI can list its unused files, exports and packages with [knip](docs/unused-code.md).
