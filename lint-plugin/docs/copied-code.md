# Copied code report

A project's CI lists blocks of code that exist twice. A fix made in one copy misses the other. The list never fails the check; a run that cannot work does.

The list comes from [jscpd](https://jscpd.dev) ([options](https://github.com/kucherenko/jscpd/blob/v5.4.4/docs/rust.md)). It is not an ESLint rule.

## Install

```sh
npm install --save-dev --save-exact jscpd@5.4.4
```

## Config

Save as `.jscpd.json` in the project root. jscpd also leaves out what `.gitignore` lists.

```json
{
  "failOnEmpty": true,
  "ignore": [
    "**/node_modules/**",
    "**/*.generated.*",
    "**/*.gen.*",
    "**/generated/**",
    "**/__generated__/**",
    "**/*.d.ts",
    "**/package-lock.json",
    "**/pnpm-lock.yaml",
    "**/*.lock",
    "**/*.snap",
    "**/__snapshots__/**",
    "**/*.test.*",
    "**/*.spec.*",
    "**/test/**",
    "**/tests/**",
    "**/__tests__/**",
    "**/e2e/**",
    "**/*.native.*"
  ]
}
```

## CI step

```sh
npx --no -- jscpd --config .jscpd.json .
```

[`--no`](https://docs.npmjs.com/cli/v11/commands/npm-exec) stops `npx` from downloading a jscpd that is not installed.

## Exit codes

| Run | Exit code |
| --- | --- |
| Copies found, or none | 0 |
| The `--config` file is missing, is not valid JSON or has a value of the wrong type | 1 |
| No file was read (`failOnEmpty`) | 1 |
| Unknown command line flag | 2 |

Do not add `threshold` or `exitCode`: either one makes copies fail the check.

A misspelled config key only prints `unknown field`, and the run passes without that setting. Read the step's log after changing the config. Name the file with `--config`: without it, jscpd passes over a broken `.jscpd.json` for another config it finds.

## Platform pairs

jscpd cannot leave out a match between two named files. The config above leaves out `*.native.*`, so that `x.tsx` and `x.native.tsx` may match. The cost: a block copied from a `.native` file into any other file is not listed. Remove that line in a project where the pairs share nothing on purpose.
