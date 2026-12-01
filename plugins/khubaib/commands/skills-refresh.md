---
description: Clear the one-day cache of installed plugins that the skill router uses
---
Run this and show its output:

```bash
CLAUDE_PLUGIN_DATA="${CLAUDE_PLUGIN_DATA}" node "${CLAUDE_PLUGIN_ROOT}/skills/skill-router/scripts/inventory.mjs" refresh
```

It deletes every cache file in the plugin's data folder (there is one per working folder) and asks `claude plugin list --json` again. Run it after a plugin is installed, enabled, disabled or removed, and after an inventory PR merges and the plugin updates. It changes nothing else. If the command fails, show its error and stop: the next prompt will try again.
