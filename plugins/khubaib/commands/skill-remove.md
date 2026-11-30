---
description: Remove a skill, or one of its tags, from the trusted skill inventory through a PR
argument-hint: "<skill> [tag]"
---
Remove a skill from the skill inventory in the outerkit repo. Arguments: $ARGUMENTS

With a tag, only that tag is taken off the skill, and a skill left with no tag is removed. With no tag, the skill is removed. The inventory changes only through a PR. Never edit the installed plugin copy or any existing checkout, and never merge.

Work in a fresh temporary clone:

```bash
tmp=$(mktemp -d)
gh repo clone KhubaibQaiser/outerkit "$tmp/outerkit" -- --depth 1
git -C "$tmp/outerkit" switch -c chore/skill-inventory-remove-<skill with : written as ->
node "${CLAUDE_PLUGIN_ROOT}/skills/skill-router/scripts/inventory.mjs" remove --repo "$tmp/outerkit" --out "$tmp" <skill> [tag]
git -C "$tmp/outerkit" -c user.name=khubaibqaiser commit -a -F "$tmp/commit-message.txt"
git -C "$tmp/outerkit" push -u origin HEAD
gh pr create --repo KhubaibQaiser/outerkit --head <the branch> --title "$(head -1 "$tmp/commit-message.txt")" --body-file "$tmp/pr-body.md"
```

The script edits only the inventory file in the clone and writes the commit message and the PR body. Add no trailer or footer to either. Give the PR link, then remove the temporary folder you made. Say that the change is live only after the PR merges, the plugin updates and `/khubaib:skills-refresh` runs.

If any step fails, show the error, remove the temporary folder and stop. Do not retry another way.
