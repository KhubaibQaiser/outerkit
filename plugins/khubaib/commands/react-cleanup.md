---
description: Scan the repo for React practice violations, then clean them up area by area (asks before any change)
argument-hint: "[focus: a folder or a kind of violation, defaults to the whole repo]"
---
Load the `khubaib:react-practices` skill and follow its clean-up procedure in `references/cleanup.md`.

Focus (empty means the whole repo): $ARGUMENTS

1. Run the full scan from the repo root:
   `node "${CLAUDE_PLUGIN_ROOT}/skills/react-practices/scripts/react-practices.mjs" --all`
2. Show me the summary by kind and by folder, propose the areas and the order of work, and ask how
   far to go. Change nothing until I answer.
3. Then work one area per pull request, each a pure refactor, through `khubaib:pr-pipeline`.
