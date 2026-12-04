# Placement, index files and cycles

Detail for rules 4 and 7 to 12 in `SKILL.md`. Apply it when you add, move or split files. These
rules decide where a file sits. The guard sees one file at a time, so only `export *` in an index is
checked by it.

## Words

- **Unit:** one component, page, hook or util, plus the files only that unit imports: its hook, types,
  constants, helpers and one-file child components.
- **Single:** a unit of one file. It stays a file, not a folder.
- **Shared file:** a file imported by two or more units in different features, or from `app/`.

## Folder shape (rule 4)

```text
contact-card/
  contact-card.tsx
  use-contact-card.ts
  types.ts
  index.ts      export { ContactCard } from "./contact-card";
                export type { ContactCardProps } from "./types";
```

- The `index.ts` holds only `export { Name } from "./file"` and `export type { Name } from "./file"`.
- Code outside the folder imports `@/components/contact-card`. A deep import into the folder is a
  bug in the importer. Don't fix a pull of heavy code by deep-importing: keep the file out of the
  index (rule 9).
- A child that is itself several files becomes its own sibling folder, so nesting stays one level.
- Framework-named files (`page`, `layout`, `loading`, `error`, `not-found`, `route`) keep their name
  and place and are never folded into a unit's index.

## Placement by usage (rule 7)

Ask the same question for every file: who imports it? Read the import graph or grep, not the name.

| Importers | Where it goes |
| --- | --- |
| Only one unit | In that unit's folder |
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
- No `components/form/index.ts` (rule 9).

## Index files and tree shaking (rule 9)

A bundler can't drop a re-exported module unless the package declares `sideEffects: false`, so what
an index re-exports ships to everyone who imports the index.

- No `export *` (the guard flags it in `index.*`). Named exports only, so a reader sees what ships.
- Export only names another unit imports.
- A file loaded with `dynamic()`, `React.lazy` or `import()` lives in its loader's folder and is not
  re-exported by an index that anything imports statically. If its loader is in another folder, its
  index may only be imported dynamically or with `import type`.
- When a lazy and an eager file export the same name, the index re-exports the lazy one, or rename
  the eager one so a wrong re-export can't happen.
- Skeletons, fallbacks and layout constants that a `loading` or error screen imports stay single
  files, so those screens don't pull a client component through an index.
- Don't re-export a `'use client'`, server-only or heavy module next to light ones.

The guard can't see bundle size. When an index or a move could change what a route loads, compare the
route sizes from the project's build before and after, and say so in the pull request.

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
