# Copied code report

A project's CI lists blocks of JavaScript, TypeScript and CSS that exist twice. A fix made in one copy misses the other. The list does not fail the check.

The list comes from [jscpd](https://jscpd.dev) ([options](https://github.com/kucherenko/jscpd/blob/v5.4.4/docs/rust.md)). It is not an ESLint rule. A copy is listed from 50 tokens and 5 lines, the defaults of `minTokens` and `minLines`.

## Install

```sh
npm install --save-dev --save-exact jscpd@5.4.4
```

With pnpm, add [`--workspace-root`](https://pnpm.io/cli/add) in a monorepo:

```sh
pnpm add --save-dev --save-exact jscpd@5.4.4
```

## Config

Save as `.jscpd.json` in the project root. In a monorepo, keep one config there and run the step from the root.

```json
{
  "failOnEmpty": true,
  "format": ["javascript", "jsx", "typescript", "tsx", "css"],
  "ignore": [
    "**/node_modules/**",
    "**/*.generated.*",
    "**/*.gen.*",
    "**/generated/**",
    "**/__generated__/**",
    "**/*.d.ts",
    "**/package-lock.json",
    "**/pnpm-lock.yaml",
    "**/__snapshots__/**",
    "**/*.test.*",
    "**/*.spec.*",
    "**/test/**",
    "**/tests/**",
    "**/__tests__/**",
    "**/e2e/**"
  ]
}
```

- To add a language, add its name to `format`, such as `vue`. `jscpd --list` prints the names. The lock file lines matter once you add `json` or `yaml`.
- Inside a git repository, jscpd also leaves out what `.gitignore` lists.
- A file over 1 MB is skipped with a warning. Raise [`maxSize`](https://github.com/kucherenko/jscpd/blob/v5.4.4/docs/rust.md#options), such as `"maxSize": "2mb"`, to read it.

## CI step

```sh
node_modules/.bin/jscpd --config .jscpd.json .
```

It fails when jscpd is not installed, and never downloads it. In Windows `cmd`, write the path as `node_modules\.bin\jscpd`.

## Exit codes

These exit 1, or 2 for an unknown flag:

- The `--config` file is missing, is not valid JSON, is a top-level number or string, or has a value of the wrong type.
- A scan path does not exist, or `format` names an unsupported language.
- No file was read (`failOnEmpty`): everything was left out, or every file is under 50 tokens. In a new project that small, remove `failOnEmpty` until one file has more than 50 tokens.

**These exit 0, so read the step's log after changing the config:**

- A misspelled key prints `unknown field`, and that setting is not applied.
- A wrong `mode` or an invalid `ignorePattern` prints a warning.
- A misspelled reporter, such as `"reporters": ["consol"]`, prints a warning and no list.
- An invalid `ignore` glob prints nothing. An invalid `pattern` glob prints nothing either and is not applied, so every file is read.
- A config that is a top-level `[]` prints nothing and applies no setting.

Name the file with `--config`: without it, jscpd passes over a broken `.jscpd.json` for another config it finds.

Copies alone exit 0. Do not add `threshold`, which fails the run when duplication is above it, or `exitCode`, which fails it on any copy.

## What the list holds

- A web file and its native twin, such as `x.tsx` and `x.native.tsx`, may be listed although they match on purpose.
- A block copied between two languages, such as from `.ts` into `.tsx`, is not listed.
