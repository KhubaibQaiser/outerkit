# Placement, index files and cycles

Detail for rules 4 and 7 to 13 in `SKILL.md`. Apply it when you add, move or split files. These
rules decide where a file sits. The guard sees one file at a time, so of these it only blocks a new
barrel index file.

## Words

- **Unit:** one component, page, hook or util, plus the files only that unit imports: its hook, types,
  constants, helpers and subcomponents.
- **Single:** a unit of one file. It stays a file, not a folder.
- **Shared file:** a file imported by two or more units in different features, or from `app/`,
  other than a route's own components.

## Folder shape (rule 4)

```text
meal-instructions/
  meal-instructions.tsx              the main component
  meal-instructions.test.tsx
  copy.ts                            used by two subcomponents, so it stays at the root
  components/
    meal-instructions-skeleton.tsx   one file, so no folder
    markdown-preview/                several files, so its own folder
      markdown-preview.tsx
      markdown-subset.ts
```

- It covers React, Next.js and React Native.
- The main component sits at the folder's root. Its file has the component's name, never `index.tsx`.
- Subcomponents go in `components/`. One file stays a file. Several files get a folder there, which
  follows this same shape.
- Hooks, types, copy and helpers that the main component or several subcomponents use stay at the root.
  A component that several subcomponents use stays in the same `components/`.
- **The repo's own layout wins.** If its docs (AGENTS.md or similar) or its existing folders follow
  another layout, use that one and say so. A line in the docs such as `folder-hierarchy: off` turns
  this layout off.
- No `index.ts`. Code outside the folder imports each symbol from the file that defines it, for
  example `@/components/meal-instructions/meal-instructions`.
- Framework-named files (`page`, `layout`, `loading`, `error`, `not-found`, `route`, a file router's
  `index`, `_layout` or `[id]`) keep their name and place.
- **A route's components.** In the Next.js App Router they may sit in `components/` beside the page,
  because [only `page` and `route` files make a route public](https://nextjs.org/docs/app/getting-started/project-structure).
  In Expo Router they may not: [`app/` is only for routes](https://docs.expo.dev/router/basics/core-concepts/),
  and any other file there is treated as one. Give the screen its own folder outside `app/`, such as
  `components/meals/`, and have the route file render it.

## Placement by usage (rule 7)

Ask the same question for every file: who imports it? Read the import graph or grep, not the name.

| Importers | Where it goes |
| --- | --- |
| Only one unit | In that unit's folder, a subcomponent in its `components/` |
| Two or more features or units | At the shared level, as a single file (or its own unit if it has private helpers) |
| One consumer, no siblings | Stays a single file |

Judge by today's importers. When usage changes, move the file.

## Form building blocks (rule 8)

Judge "form-related" by usage, not by name: the piece takes input and joins a field (it reads the
field's control or invalid state), wraps a field, shows a field, group or form error, is a form-only
picker or submit-status banner, or is a hook that exists only for forms. A generic button, overlay
or display component is not form-related even when a form uses it.

- Generic pieces go in `components/form/`, one unit per folder.
- A form that imports a feature's domain types, copy or server code stays in its feature. The shared
  layer may not import a feature, so moving it would break the layering (rule 11).
- No `components/form/index.ts` (rule 9): import `components/form/date-picker`.

## No barrel files (rules 4 and 9)

A bundler can't drop a re-exported module unless the package declares `sideEffects: false`. So what
a barrel re-exports can ship to every route whose graph still contains it, and a reader can't see
from an import what it pulls in. Import from the defining file instead.

- Don't add an `index.ts`, `index.tsx`, `index.js` or `index.jsx` that re-exports a folder. The guard
  blocks a new one. To remove an existing barrel, rewrite its importers to direct imports, then
  delete it.
- The exception is a package's public entry: the file its `package.json` names in `main`, `module`, `types`, `typings`, `browser` or `exports` (an entry in `dist/`, `lib/`, `build/`, `out/`, `esm/` or `cjs/` maps to `src/`, also through `dist/esm/` and `dist/cjs/`, a folder means its index, and a `*` wildcard matches). That file is the package's import path, and the guard lets it pass.
- A file loaded with `dynamic()`, `React.lazy` or `import()` is imported only by its loader, so it
  stays out of the eager graph.
- Skeletons, fallbacks and layout constants that a `loading` or error screen imports stay single
  files, so those screens don't pull a client component in with them.

The evidence: removing barrels from a production graph cut the per-route bundle in the Caseflow repo
(2026-12-04). That is one repo, so treat it as evidence, not a law. When a move could change what a
route loads, compare the route sizes from the project's build before and after, and say so in the
pull request.

## Default exports (rule 13)

Use a named export everywhere. A default export is allowed only where a framework or tool requires one:

- Next.js route files: `page`, `layout`, `loading`, `error`, `not-found`, `forbidden`, `unauthorized`,
  `global-error`, `template` and `default`, and `middleware` where it uses a default
- Next.js metadata files: `opengraph-image`, `twitter-image`, `icon`, `apple-icon`, `sitemap`,
  `robots` and `manifest`
- config files: `next.config`, `tailwind.config`, `postcss.config`, `eslint.config`, `vite.config`,
  `vitest.config`, `playwright.config`
- Storybook stories: `export default meta`

Lazy loading maps the named export:
`dynamic(() => import("./chart").then((m) => m.Chart))` for `next/dynamic`, and
`lazy(() => import("./chart").then((m) => ({ default: m.Chart })))` for `React.lazy`, which needs a
module with a default. The guard doesn't check this rule.

## Import cycles (rule 10)

No cycle between units, and an `import type` cycle is a cycle. Break one by moving the type both
sides need into `types.ts` in the folder that owns it. To check, use the repo's tool (`madge
--circular`, an ESLint `import/no-cycle`) if it has one. Don't add one without asking Khubaib.

## Layering (rule 11)

Default chain, top to bottom: `app -> features -> components -> hooks -> lib -> utils`. A layer
imports only from layers to its right. The repo's docs (AGENTS.md or similar) may state a different
chain, such as one without `hooks`, and that chain wins. Say which one you applied.

## Dead code (rule 12)

An export with no importer outside its own file (tests and a dev gallery count as importers only if
the repo says so) goes in the report, with `file:line`. Don't delete it and don't open an issue
yourself: Khubaib decides.
