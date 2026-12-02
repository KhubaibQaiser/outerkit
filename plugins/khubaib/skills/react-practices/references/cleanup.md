# Cleaning up an existing codebase

How to take a repo that already breaks the rules to zero. `/khubaib:react-cleanup` starts here.
Written from a Caseflow session on 2026-11-30 that took 200 recorded exceptions towards zero: 67
bracket Tailwind values, 43 extra components in a file and 90 hook calls in component files.

## How to fix each kind

- **A value with no scale step.** Try these in order: a native class that compiles to the same
  CSS; a named token in the theme; a named utility in the stylesheet, when the value is a keyword, a
  function or several declarations that belong together. One stylesheet holds raw values. Name a
  token for what it is, not for its value.
- **Heights that are really line boxes** come from the type scale (one line height of the
  element's own text size), not a pixel number. A panel built from its parts gets no fixed height.
- **A hook must be a real unit:** what it does fits in its name. Don't squeeze a file under the
  small-component limit to keep a hook call in it.
- **Server components stay server components**, and lazily loaded code stays lazy: a new file is
  imported only from inside the lazy chunk.

## Procedure

1. **Scan** the whole repo and count by kind and by folder:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/skills/react-practices/scripts/react-practices.mjs" --all
   ```
   Show Khubaib the summary and ask how far to go. Change nothing before he answers.
2. **Order of work.** Bracket values first, as a change to class names and the stylesheet only.
   Then small shared repeats. Then structure, one pull request per area.
3. **Areas** are sets of files that don't overlap, so several agents can work at once. A file
   outside an area that imports something that moved keeps working through a re-export. List the
   re-exports and remove them at the end.
4. **Every pull request is a pure refactor:** same DOM, same class names, same copy, existing tests
   unchanged. For a class change, compare the compiled CSS before and after, and check which rule
   wins where two classes set the same property.
5. **Proof:** a fresh review per pull request, and the project's CI as the judge. Check the bundle
   size before and after.
6. **Run unit tests only through the project's unit-test command.** In Caseflow a bare test-runner
   command also ran integration tests against a local database and deleted its data.

The commit gate keeps new violations out while this runs: it blocks only what a commit adds. A file
renamed or moved (with `git mv`, or `mv` then `git add -A`) keeps its old violations and passes.
Moving a line that breaks a rule into a new file counts as new there, so fix that line in the same
pull request.
