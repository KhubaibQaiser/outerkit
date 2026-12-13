---
description: Take a PR or branch through fresh review, fixes, green CI, merge and cleanup
argument-hint: "[PR number or branch, defaults to current branch]"
---
Load the `khubaib:pr-pipeline` skill and take this through it from wherever it currently stands: open the PR if none exists, run a fresh independent review, fix real findings, wait for green CI, merge with a merge commit, confirm the main-branch deploy, then clean up.

Target (PR number or branch, empty means the current branch): $ARGUMENTS

Resolve the project's QA level first (`khubaib:pr-pipeline`, section 0) and obey it: review cycles, reviewer models, screenshots, local checks, non-blocker handling and PR grouping. State the level and any overrides in the PR body. If the level file does not parse, stop and tell me.

If I said "ask me first" for this PR earlier, stop before merging and ask.
