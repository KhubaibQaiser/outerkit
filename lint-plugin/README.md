# eslint-plugin-outerkit

Custom ESLint rules of outerkit. The shared config is in `../lint-config/`, and also turns on [accessibility rules](docs/adopting.md#accessibility-rules). Both packages are on npm as the pre-release `0.1.0-next.0`, under the tag `next`. To use them in a project, read [docs/adopting.md](docs/adopting.md).

[Copied code report](docs/copied-code.md): a CI step that lists blocks of code that exist twice.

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

The `lint-disable-hook.mjs` script of the plugin denies an agent's `Edit` or `Write` that adds such a comment, in JavaScript, TypeScript, JSON and `.vue` files. In an HTML comment only the disable and enable forms count. An edit that changes an old disable comment counts as adding one; removing the whole comment passes. It runs before every `Edit` and `Write`, and a fault in it blocks the edit. `lint-disable-edit` in `guardrails.json` switches it off.

Not covered:

- A rule set to `off`, or `noInlineConfig` set to `false`, in the project's own config file.
- A config file that `ignores` the folder.
- A file written by a shell command, which the hook never sees.
- In a `.vue` file, a tag or comment marker inside a template attribute's quotes is read as real.
- A file that takes longer than the hook's timeout is not checked. The time grows with the square of the number of unclosed tags, so a made-up `.vue` file can reach the timeout, and with `onFailure: "block"` the edit is then refused.
- A file of another type, Markdown (`.md`, `.mdx`) included. The hook does not read it, and the shared config lints none.
- The hook finds comments with a text scanner, not a parser. After a quote or a backtick that it takes as the start of a string, such as an apostrophe in JSX text (to the end of the line) or a backtick inside a regex (to the end of the file), it reads no comments. ESLint still ignores a disable there.

Test the config with `node --test lint-config/test/*.test.mjs`, after `npm ci --prefix lint-plugin`. It packs both packages and installs them into a throwaway project under the temporary folder, so it needs the npm registry. `OUTERKIT_ESLINT`, `OUTERKIT_TYPESCRIPT` and `OUTERKIT_TYPESCRIPT_ESLINT` pick the versions.

## Unused code

A project's CI can list its unused files, exports and packages with [knip](docs/unused-code.md).

## Release

Both packages are released together, with the same version number, and the config depends on the plugin with that exact version. A published version can't be published again, so every check comes first. No npm token goes in the repository.

For every release:

1. In one PR, set the new version in `lint-plugin/package.json` and `lint-config/package.json`, set `eslint-plugin-outerkit` in the config's `dependencies` to it, and run `npm install --package-lock-only --prefix lint-plugin`.
2. The `lint-plugin` workflow passes.
3. In each package folder, `npm pack --dry-run` lists only `package.json`, `README.md`, the entry file, and each package's runtime files (`imports.mjs` for the config and `rules/` for the plugin).

The first release, `0.1.0-next.0`, was published by hand by the owner, because [a trusted publisher can only be set up for a package that exists](https://docs.npmjs.com/cli/v11/commands/npm-trust/). The commands, in `lint-plugin/` and then in `lint-config/`:

```sh
npm publish --tag next
```

Later releases: a GitHub workflow only [stages](https://docs.npmjs.com/cli/v11/commands/npm-stage/) the two packages through [trusted publishing](https://docs.npmjs.com/trusted-publishers/), and the owner approves each one on npmjs.com with two-factor authentication. That workflow does not exist yet. Trusted publishing compares each package's `repository` field with this repository exactly.

After a release, check what was published: `npm view <name>@<version>`, then install both into an empty project and lint one file.
