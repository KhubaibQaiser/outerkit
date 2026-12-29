---
name: react-practices
description: Khubaib's React and Next.js structure rules. Use when writing or changing React or Next.js code, in a repo that depends on react or next, or in a .tsx or .jsx file. Covers one React component per file, UI-only components with logic in use-*.ts hooks, native Tailwind classes only (no arbitrary values), a folder for anything with more than one related file, direct imports from the defining file and no barrel index files, named exports (default only where a framework or tool requires one), placing each file by who imports it, form building blocks in components/form, no import cycles, imports that run downhill, dead exports reported, shared hooks in the hooks folder, tailwind-merge for joining classes, and one motion engine per platform (Reanimated on native, CSS or the Web Animations API on web, split into .native files). A guard runs after edits and before an agent's git commit, and applies only to React or Next targets. Also covers cleaning up a codebase that already breaks the rules.
---

# react-practices

These rules keep components small and readable, and keep logic testable and out of the UI.

## When this applies

The rules apply when one of these is true:
- a `package.json` from the file's folder up to the git root depends on `react` or `next`, or that folder has a `next.config.*` file (so a monorepo root counts), or
- the file is `.tsx` or `.jsx`, or it imports from `react` or `next`.

Otherwise the rules don't apply. Say so and skip them. Test files, `.d.ts` files and `*.config.*` files are never checked.

## The rules

1. **One React component per file.** Name the file after the component, in kebab-case: `contact-card.tsx` holds `ContactCard`. Plain helper functions may sit beside it. A Storybook file (`*.stories.*`) may hold several components; every other rule still applies to it.
2. **A component file holds UI only.** Business logic, effects, data fetching and derived state go in a `use-*.ts` hook beside the feature. Shared hooks follow rule 5. Plain state may stay in the component: `useState`, `useId`, `useContext` and `useRef`. A component may call a hook imported from a `use-*` module. A very small component may call up to two other hooks itself: 40 non-blank lines or fewer in the file, effects included. Past that, the logic moves to a hook.
3. **Native Tailwind classes only.** Use the theme's scale steps, breakpoint variants and tokens. No arbitrary values or properties such as `text-[11px]`, `h-[98px]` or `[content-visibility:auto]`. Pick the closest scale step or variant. If none fits, add a token to the theme. Don't add a bracket value. Arbitrary variants are fine (`data-[state=open]:`, `aria-[current=page]:`, `has-[[aria-invalid=true]]:`), because Radix and ARIA states often have no built-in variant. The utility after them still follows the rule.
4. **A unit with more than one file is a folder, with no `index.ts`.** A unit is one component, page, hook or util plus the files only it uses (its hook, types, helpers, subcomponents). Two or more files make a folder named after the unit. The main component sits at the folder's root, in a file named after it. Its subcomponents go in `components/` there, and a subcomponent with several files gets its own folder inside. If the repo's docs or its existing folders follow another layout, or its docs turn this one off, the repo wins. Say which one you applied. Other code imports each named symbol directly from the file that defines it. One file is a single and stays a single file. Files a framework names (Next's `page.tsx`, `layout.tsx` and `loading.tsx`, an Expo Router route such as `index.tsx` or `[id].tsx`) keep their names and place. In Expo Router only route files go under `app/`; a route's components live outside it. Detail: [references/placement.md](references/placement.md).
5. **A hook lives with its users.** A hook used by one unit sits in that unit. A hook used by more than one feature goes in the repo's top-level `hooks` folder (`src/hooks` where the code sits under `src`), not beside one of the features.
6. **Join classes with `tailwind-merge`.** Build a class list with `twMerge` (or the repo's `cn` helper where one wraps it), never with string concatenation or template strings. Pass conditions as arguments: `twMerge("px-4", isActive && "bg-primary", className)`. Later classes win a clash, so a caller's `className` goes last. If the repo doesn't have `tailwind-merge` yet, ask Khubaib before adding it.
7. **Place a file by who uses it.** One rule for every file. Only one unit imports it: it goes in that unit's folder. Two or more features or units import it: it sits at the shared level, as a single file. One consumer and no siblings: it stays single. A file in the shared `components/ui/`, `components/form/` or `lib/` folders may stay there with one user.
8. **Form building blocks go in `components/form/` at the shared level.** A piece is form-related when it takes user input inside a field, wraps a field, shows a field or form error, or exists only for forms, judged by who imports it. Generic pieces move. A form that imports a feature's domain logic stays in its feature, because the shared layer can't import upward.
9. **No barrel `index` files, and lazy code stays apart.** Don't add an `index.ts` (or `.tsx`, `.js`, `.jsx`) that re-exports a folder. The guard blocks a new one. The exception is a package's public entry: the file its `package.json` names in `main`, `module`, `types`, `typings`, `browser` or `exports` (an entry in `dist/`, `lib/`, `build/`, `out/`, `esm/` or `cjs/` maps to `src/`, also through `dist/esm/` and `dist/cjs/`, a folder means its index, and a `*` wildcard matches, `/` too). A file loaded with `dynamic()`, `React.lazy` or `import()` is imported only by its loader. Skeletons and layout constants that `loading` or error screens import stay single files.
10. **No import cycles between units.** A cycle that only imports types counts too. Break it by moving the shared type into a `types.ts` in the folder.
11. **Imports run downhill.** The default chain is `app -> features -> components -> hooks -> lib -> utils`, nothing imports upward, and one feature doesn't import another. A repo states its own chain in its docs, and that wins. A package folder named after a layer (`packages/app`) counts as one layer: its direction is not checked inside, its cycles are. Test, end-to-end and script files are not checked for direction. What the lint does not see is listed in `lint-config/README.md` of outerkit.
12. **Report dead exports, don't delete them.** An export with no importer outside its own file is listed in the report. Khubaib decides whether it goes. A project's CI lists them with knip: [unused code report](https://github.com/KhubaibQaiser/outerkit/blob/main/lint-plugin/docs/unused-code.md).
13. **No default exports, except where a framework or tool requires one.** Use a named export always. Required defaults include Next's `page`, `layout`, `loading`, `error`, `not-found`, `forbidden`, `unauthorized`, `global-error`, `template` and `default`, its metadata files (`opengraph-image`, `twitter-image`, `icon`, `apple-icon`, `sitemap`, `robots`, `manifest`), `middleware` where it uses one, config files (`next.config`, `tailwind.config`, `postcss.config`, `eslint.config`, `vite.config`, `vitest.config`, `playwright.config`) and Storybook stories (`export default meta`). Lazy loading maps the named export: `dynamic(() => import("./chart").then((m) => m.Chart))`, and `lazy(() => import("./chart").then((m) => ({ default: m.Chart })))`. Detail: [references/placement.md](references/placement.md).
14. **One motion engine per platform.** Native (iOS and Android) animates with Reanimated. Web animates with the browser's own engine: CSS transitions and animations, or the Web Animations API. Never Reanimated on web. Split by platform at the smallest unit that differs: put the motion in a hook, `use-x.ts` for web and `use-x.native.ts` for native, and keep one component file when the element can be the same. Add `x.native.tsx` only when the element itself must differ. Durations, curves and distances live once in shared code, and both platforms read them. No `Platform.OS` branch for motion. A platform split for generic motion belongs in a shared part, not in a feature folder. Why: `transform` and `opacity` run on the browser's compositor and stay smooth while JavaScript is busy, and web then moves with the same engine as an HTML prototype, so the two can be compared frame for frame.

## Examples

Several related files (rule 4):

```text
contact-card/
  contact-card.tsx
  use-contact-card.ts
  types.ts
  components/
    contact-badge.tsx
```

Other code writes `import { ContactCard } from "@/components/contact-card/contact-card"`, from the file that defines it. More examples, and how to check rules 9 and 10 by hand, are in [references/placement.md](references/placement.md).

Logic in a component (breaks rule 2):

```tsx
export function ContactList({ rows }: Props) {
  const [sorted, setSorted] = useState<Row[]>([]);
  useEffect(() => setSorted(sortByUrgency(rows)), [rows]);
  return <ul>{sorted.map(...)}</ul>;
}
```

Fixed: the sort lives in `use-contact-list.ts`, and the component only renders.

```tsx
export function ContactList({ rows }: Props) {
  const sorted = useContactList(rows);
  return <ul>{sorted.map(...)}</ul>;
}
```

Motion split (rule 14): one component, two hooks.

```text
icon-swap/
  icon-swap.tsx            the element, the same on both platforms
  use-icon-swap.ts         web: the Web Animations API on the node
  use-icon-swap.native.ts  native: a Reanimated style
```

String concatenation (breaks rule 6): `className={"px-4 " + (isActive ? "bg-primary" : "")}` becomes `className={twMerge("px-4", isActive && "bg-primary")}`.

Arbitrary value (breaks rule 3): `text-[11px]` becomes `text-xs`, or the nearest scale step. `gap-[3px]` becomes `gap-0.75`.

## How the guard enforces it

A Claude Code PostToolUse hook runs `scripts/react-practices.mjs --hook` after `Edit` and `Write`. On a React target, it compares the file before the call (Claude Code sends it as `tool_response.originalFile`) with the file after it, and blocks only the violations the call adds. Violations the file already had don't block, so older files stay editable, and a Write that creates a file owns every violation in it. A block exits 2 and lists each violation as `file:line rule: token`, with the fix.

If the guard itself fails (bad hook input, a broken `package.json`, a Claude Code that doesn't send `originalFile`), it prints one line and exits 1. Claude Code shows that to you without blocking the edit.

A second hook gates commits. Before an agent's Bash call that runs `git commit` (also with `git -C`, after `cd`, or after `git add` in the same command), `--commit-hook` compares what the commit would hold with the last commit, the parent for `--amend`, and denies the call if it adds a violation. A plain commit is judged on what is staged. A command that also stages, `commit -a`, or a commit that names paths is judged on the working tree, untracked files included. A merge, cherry-pick or revert in progress passes, because the incoming side isn't the agent's change. There is no override: fix the lines, or stop and ask Khubaib, who can commit from his own terminal. If the gate itself fails, the commit is blocked (Khubaib's call, 2026-12-02).

Run it by hand on any files, or on the whole repo:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/react-practices/scripts/react-practices.mjs" --files app/page.tsx components/card.tsx
node "${CLAUDE_PLUGIN_ROOT}/skills/react-practices/scripts/react-practices.mjs" --all
```

To clean up a codebase that already breaks the rules, follow [references/cleanup.md](references/cleanup.md), or run `/khubaib:react-cleanup`.

## Workflow

- Before you write a component, decide which hook holds its logic, and name the files.
- When the guard blocks an edit or a commit, fix each reported line. Don't work around it with an arbitrary value or by adding a component to the same file.
- If a design really needs a value the scale lacks, ask Khubaib before you add a bracket value.
- No workarounds for a React, Next or library limit (`unstable_*` APIs, hand-written library features, `as any`, `@ts-ignore`). Use the documented pattern, cite the docs, or ask (`CLAUDE.md`, "No workarounds, ever").

## Limits

- The guard enforces rules 1 to 3, the barrel part of rule 9 and the import part of rule 14 (below): a new file named `index.ts`, `index.tsx`, `index.js` or `index.jsx` that re-exports (`export … from`) and isn't a package entry. A route or app entry named `index` that re-exports nothing passes, and an existing index stays editable. Rules 4, 5, 7, 8, 10 to 12 and 13 are about where files sit and who imports whom, which a check of one edited file can't see. Rule 6 has no check yet. Follow them by hand.
- Rule 14's check (`reanimated-on-web`): a runtime import of `react-native-reanimated` (`import`, `export … from`, `require()` or `import()`) in a file that is not `.native`, `.ios` or `.android`. `import type` passes. It applies only where the web can load the file: a `package.json` from the file's folder up to the git root depends on `react-native-web`. The files of an Expo app itself (the nearest `package.json` depends on `expo`) are native screens and are not checked, and a native-only project never is. The rest of rule 14 (one component file, shared values, where the split lives) is by hand. It doesn't see Reanimated reached through a wrapper module or another animation library.
- The commit gate is a best-effort seatbelt for agents, not a git hook: `--no-verify` doesn't skip it, and commits from your own terminal never hit it. It reads the command with a small shell parser. It sees `git commit` in compound commands, after `cd`, `-C` or `--work-tree`, behind `VAR=value`, `env`, `sudo`, `xargs`, `timeout`, `nice`, `then`, `do` or `{`, after `pushd`, inside `$(...)` (also in double quotes), backticks, `<(...)` and `>(...)`, `eval` and `bash -c`. It skips redirections, heredoc bodies, `#` comments and arithmetic. A `case` pattern's `)` inside `$(...)` or `( ... )` ends it early, so what follows can be misread, and an unquoted `(` in a `[[ =~ ]]` regex blocks the commit as unreadable. It doesn't see a commit made by a script, an alias or a function, it ignores `GIT_DIR` and `--git-dir`, and it doesn't gate commits git makes without `git commit` (`git merge` without `--no-commit`, `cherry-pick`, `rebase`). The hook's `if: "Bash(git *)"` filter is best-effort too: whether Claude Code runs the hook for a commit hidden in `bash -c` or `eval` is not verified.
- A commit it can't place blocks: a quote, bracket or backtick that never closes, or a commit in a folder it can't know (`cd $DIR`, `cd -`, `git -C "$(pwd)"`). Use a literal path, as in `git -C /path/to/repo commit`. A `cd $DIR` with no commit after it is fine.
- A variable is followed only in a narrow case, as in `W=/path/to/repo; git -C "$W" commit`: the command starts by setting it to a plain absolute path (only comments and `set -e`, `-u`, `-x` or `-o pipefail` before it), and everything after is a form the gate knows leaves it alone: `git`, `cd`, common programs, a program named by its path, and assignments to other names. Any other command word (`eval`, `source`, `export`, `read`, `[`, `if`, `for` and so on), arithmetic, `$$` before a quote, a bracket right after a variable, or a `${...}` other than `${NAME}` leaves it unknown, and so does a command run through `eval` or `bash -c`.
- A commit whose folder doesn't exist when the gate runs blocks. So does one in a folder that isn't a repository yet, when something earlier in the command could make it one and the commit does not name its repository with `--git-dir` or `GIT_DIR=`. Create it first, then commit in a second command.
- A renamed file is judged by the rules of its new path. Its old lines count as already there only if the old path was checked too, by the `package.json` files of the commit before.
- A `git add`, `checkout`, `switch`, `reset` or similar earlier in the same command makes the commit judged on the working tree. `git checkout -b <name>` and `git switch -c <name>` don't, because they change neither the index nor the tree.
- A broken `package.json` between a changed `.js` or `.ts` file and the repo root blocks the commit, because the gate can't tell whether the file is React. An unreadable file blocks a commit that stages the working tree. Fix the file or ask Khubaib.
- For a commit that stages the working tree, the gate runs `git add -A` into a throwaway index. That writes loose objects into the repo (unreferenced, removed by `git gc`) and runs any clean filter the repo configures. It judges every changed and untracked file, so it can block on a file the commit wouldn't include. The message names the file.
- `--amend` is judged against the parent, so amending only the message of a commit that already added a violation is blocked too.
- The guard checks structure, not design. Use `khubaib:fe-quality-bar` for states, accessibility and visual checks.
- It reads text with patterns, not a parser. It skips comments. Bracket text that isn't shaped like a class (`items[0]`, a regex literal such as `/a-[0-9]/`) is ignored, but a bracket value in a plain string (`"a-[0-9]"`) still counts, and so does a tight tuple type such as `[k:string]`.
- Outside a small component, rule 2 is strict: any hook other than the four plain-state ones, or one imported from a `use-*` module, counts as logic. That includes `useMemo`, `useCallback`, `useTransition` and Next's `useRouter`, `usePathname` and `useSearchParams`. Wrap them in the feature's `use-*.ts` hook.
- "Small" counts the whole file's non-blank lines, comments included. An edit that takes a small file past 40 lines, or adds a third hook, makes all its hook calls count as new.
- Components are counted in `.tsx`, `.jsx` and `.js` files. A `.ts` file can't hold JSX, so it never has a component.
- An unnamed default export (`export default () => ...`) is not counted as a component.
- A repo can run the same checks in its own lint, as Caseflow does with `scripts/check-frontend-structure.mjs`. Its class tokens and hook counting match this guard. Its component detection is simpler. Keep the two in step when a rule changes.
