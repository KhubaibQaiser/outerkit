# Unused code report

[knip](https://knip.dev) lists the files that no file imports, the exports that no other file uses and the packages that are unused or undeclared, for [rule 12 of the React skill](../../plugins/khubaib/skills/react-practices/SKILL.md). The list never fails a check, and nothing is deleted or changed.

## Install

```sh
npm install --save-dev --save-exact knip@6.58.0
```

knip needs Node.js 20.19 or later, or 22.12 or later.

## Run in CI

Run it at the project root, after the dependencies are installed:

```sh
npm exec --no -- knip --exports --include dependencies,unlisted,files --no-exit-code
```

- [`--exports`](https://knip.dev/reference/cli) reports unused exports and types, unused enum and namespace members, and duplicate exports.
- [`--include dependencies,unlisted,files`](https://knip.dev/reference/issue-types) adds the packages that a `package.json` lists and nothing uses, `devDependencies` included, the packages that are used and not listed, and the files that no file imports.
- [`--no-exit-code`](https://knip.dev/reference/cli) exits with 0 when something is listed. A config file that knip cannot load still exits with 2, and an unknown option with 1, so the step fails.
- [`--no`](https://docs.npmjs.com/cli/v11/commands/npm-exec) stops npm from downloading another copy of knip when the installed one is missing. Keep the `--`: without it npm reads the flags as its own.

## Entry files

knip does not report the exports of an [entry file](https://knip.dev/explanations/entry-files). The files that `main`, `exports` and the other entry fields of a `package.json` name are entry files, and knip's [plugins](https://knip.dev/explanations/plugins) add those of the frameworks and tools it knows, such as a Next.js page.

A file that a tool loads by itself is listed as unused until it is an entry file. Name any other entry file under [`entry`](https://knip.dev/reference/configuration) in `knip.json`. It replaces knip's default patterns, so keep them in the list:

```json
{
  "entry": ["{index,cli,main}.{js,ts}!", "src/{index,cli,main}.{js,ts}!", "scripts/*.js"]
}
```

In a monorepo, set `entry` for each package under [`workspaces`](https://knip.dev/features/monorepos-and-workspaces).

## Packages that no file imports

A framework can load a package that your code never imports, such as a native module that [Expo autolinking](https://docs.expo.dev/modules/autolinking/) connects. knip can list it as unused. Name it under [`ignoreDependencies`](https://knip.dev/reference/configuration#ignoredependencies) in `knip.json`:

```json
{
  "ignoreDependencies": ["expo-haptics"]
}
```

The list takes regular expressions too. A broad one also hides the packages that are really unused.

## What the list leaves out

- The exports of a file that no file imports. The file itself is listed. Its imports do not count: a package that only such a file imports is listed as unused.
- An export of an entry file, even when nothing imports it.
- A syntax error. knip does not report one and still exits with 0, so run this step after the type check or lint.
