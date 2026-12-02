---
description: List the trusted skill inventory by tag (read-only)
---
Run this and show its output as it is, in a code block:

```bash
CLAUDE_PLUGIN_DATA="${CLAUDE_PLUGIN_DATA}" node "${CLAUDE_PLUGIN_ROOT}/skills/skill-router/scripts/inventory.mjs" list
```

Change nothing. Skills are listed in priority order under each tag, and a skill marked as not installed is never suggested by the router. The installed check is kept for a day: say that `/khubaib:skills-refresh` should be run after a plugin is installed, enabled, disabled or removed, and after an inventory PR merges and the plugin updates. If the command fails, show its error and stop.
