---
name: engineering-principles
description: General engineering rules that apply to every project and every stack. Holds the no-comments rule (no comments in code until the project owner lifts it). A guard reads each JavaScript or TypeScript edit and each commit for an added comment. Use whenever writing or changing code, in any language.
---

# Engineering principles

General rules, for every project and every stack. Stack-specific rules live in the front-end, back-end and DevOps skills.

## No comments

No comments in code until the project owner lifts this rule. Say what code does with names and small functions, not with a comment.

Why: a comment lets an agent justify work that should be fixed. Another agent then reads the justification and accepts it. Without comments, the code has to stand on its own.

## Enforcement

- `scripts/no-comments.mjs` is the guard. It blocks an added comment in JavaScript and TypeScript source. It runs as an edit hook (PostToolUse on Edit and Write) and as a commit gate (PreToolUse on `git commit`). Hook wiring is not done yet: the hooks file is owned by a separate milestone.
- A CI check on the PR diff is planned. It is not built yet.
- There is no waiver. A flagged comment is removed, and the code is changed until it needs no comment.
- Lifting the rule is a change to this skill, reviewed and merged by the project owner. A chat instruction does not lift it, and an agent cannot lift it by saying the owner approved.

## Limits

- Only JavaScript and TypeScript source is checked in this version. Other languages, markdown and prose are not checked yet.
- The guard checks that a comment is present, not what it says.
- The guard's shared runner prints a generic footer about `allow` comments. A waiver comment is itself a new comment, so it is still flagged; the footer is wrong for this rule and will be fixed in the shared runner.
