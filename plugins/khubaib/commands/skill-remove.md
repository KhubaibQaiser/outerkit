---
description: Remove a skill, or one of its tags, from the trusted skill inventory through a PR (asks before any change)
argument-hint: "<skill> [tag]"
---
Remove a skill from the skill inventory in the outerkit repo. Arguments: $ARGUMENTS

With a tag, only that tag is taken off the skill, and a skill left with no tag is removed. With no tag, the skill is removed. The inventory changes only through a PR. Never edit the installed plugin copy or any existing checkout, and never merge.

1. Check the arguments before you compose any shell command. The skill must match `^[a-z0-9][a-z0-9-]*(:[a-z0-9][a-z0-9-]*)?$` and the tag, if given, `^[a-z0-9][a-z0-9-]*$`. There are no options. Names with capitals, underscores, dots, spaces or any other character are refused: say so and stop. In every command below, write each argument inside single quotes.
2. Stop and ask for an explicit go-ahead. Name the skill, and the tag if one was given, and say what will be removed. Without a clear yes, change nothing: no clone, no push, no PR.
3. On a yes, make a temporary folder and note the exact path it prints. Shell variables do not last between commands, so write that path out in full wherever `<tmp>` appears below:

   ```bash
   mktemp -d
   gh repo clone KhubaibQaiser/outerkit '<tmp>/outerkit' -- --depth 1
   git -C '<tmp>/outerkit' switch -c 'chore/skill-inventory-remove-<skill with : written as ->'
   node "${CLAUDE_PLUGIN_ROOT}/skills/skill-router/scripts/inventory.mjs" remove --repo '<tmp>/outerkit' --out '<tmp>' '<skill>' ['<tag>']
   git -C '<tmp>/outerkit' -c user.name=khubaibqaiser commit -a -F '<tmp>/commit-message.txt'
   git -C '<tmp>/outerkit' push -u origin HEAD
   gh pr create --repo KhubaibQaiser/outerkit --head '<the branch>' --title '<first line of commit-message.txt>' --body-file '<tmp>/pr-body.md'
   ```

   The script edits only the inventory file in the clone and writes the commit message and the PR body. Add no trailer or footer to either.
4. Give the PR link. Say that the change is live only after the PR merges, the plugin updates and `/khubaib:skills-refresh` runs.
5. Clean up. Remove only the folder `mktemp -d` printed in step 3: check that the path is that exact one, is not empty, is not `/`, your home or a project folder, and holds `outerkit/`. Then run `rm -rf -- '<tmp>'` with the path written out in full, never through a variable or a wildcard. If you are not sure of the path, leave the folder and give its path instead.

If any step fails, show the error, clean up as in step 5 and stop. Do not retry another way. If the branch was pushed but no PR was opened, say so and name the branch, so it can be opened or deleted by hand.
