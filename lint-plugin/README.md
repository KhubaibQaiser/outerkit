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
