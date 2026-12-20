---
name: no-workarounds
description: Khubaib's "No workarounds, ever" rule for code. Use whenever fixing a bug, working around a limit in a library or framework, or reaching for an unstable or experimental API, a type cast such as `as any`, or a suppression such as `@ts-ignore` or `eslint-disable`, in any of his JavaScript or TypeScript projects. A guard runs after edits and before an agent's git commit, and blocks those lines.
---

# No workarounds, ever

The rule itself is in the global `CLAUDE.md` ("No workarounds, ever"). This skill is how it is enforced.

1. Read the official docs for the installed version of the library first, and use the documented way.
2. If no clean way exists, stop and ask Khubaib. Do not ship a workaround and mention it afterwards.
   No temporary patch either, and no exception for an upstream issue. Cite the docs or the issue you relied on with an http(s) link in the PR body.
3. In a question about it, the brief's "Standard fix and reference" section carries a docs link, or
   "none found" and why no clean way exists (`khubaib:adhd-replies`).

## How the guard enforces it

`scripts/no-workarounds.mjs` runs as a PostToolUse hook after `Edit` and `Write`, and as a PreToolUse
gate before an agent's `git commit`, the same way `khubaib:backend-quality-bar` does. It reads
JavaScript and TypeScript source files and blocks only the lines a change adds (rule `no-workaround`):

- `unstable_` names (an unstable API).
- `as any` and `as unknown as`.
- `@ts-ignore`, `@ts-nocheck` and `eslint-disable` (also `-line` and `-next-line`), when one starts a comment.
- `@ts-expect-error` with no reason after it.

One hit passes with a comment on its line or right above it:
`// allow no-workaround: <why> <docs URL>`. The comment must hold an http(s) link, or it does not count.
Never this way: an ESLint disable, `@ts-ignore` or `@ts-nocheck`. No comment waives those. An agent
never disables an ESLint rule, even for a temporary fix; it takes the correct fix, even if that is a
bigger change (Khubaib, 2026-12-20: "always the correct fix ... Don't shy away from doing a bigger
change if it is the right move").

Test and spec files, config files (`eslint.config.*`, `*.config.*`) and generated files (a `.generated.`
or `.gen.` name, a `generated` folder, or a header saying so) get the ESLint disable check only, so a
disable in a config or test file is blocked too. Type declarations, minified files and installed or
built code are skipped. Markdown, lockfiles and anything that is not JavaScript or TypeScript are never read.

Check files by hand:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/no-workarounds/scripts/no-workarounds.mjs" --files src/app.ts
```

## Limits

- It sees the suppression class only. A hand-written copy of a library feature, or app code that
  steers around a library bug, needs judgement: the reviewer in `khubaib:pr-pipeline` checks it.
- It reads text with patterns, not a parser. `unstable_` inside a string (an import path) is not seen.
  `as any` in JSX text is flagged. `unstable_` is also legitimate in some names (`unstable_cache`
  in Next.js has no stable name yet): that is what the allow comment, with its docs link, is for.
- A waiver is as honest as its link. Read them in review.
- The commit gate has the limits listed in `khubaib:react-practices`: it is a seatbelt for agents, not
  a git hook.
