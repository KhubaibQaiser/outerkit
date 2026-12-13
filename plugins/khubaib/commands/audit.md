---
description: Recommend-only ship readiness audit (changes nothing, asks per finding)
argument-hint: "[focus area, optional]"
---
Load the `khubaib:ship-readiness-audit` skill and run the full audit on this project. This is read-only: make no edits, commits or settings changes.

Start the report with this project's QA level, from `node "${CLAUDE_PLUGIN_ROOT}/skills/pr-pipeline/scripts/qa-level.mjs"` (read-only; never pass a level or `--write`). Say whether it comes from the file or the default, and flag where the project's practice falls below it. If the file does not parse, report that as a finding.

Focus or extra context from me (may be empty): $ARGUMENTS
