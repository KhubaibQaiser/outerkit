#!/bin/sh
# Codex ignores hooks.json's `if`, so this runs on every shell command: it starts node only for one that may commit.
set -u
limit=$1
gate=$2
root=${0%/*}/..
input=$(cat)
case $input in
  *commit*) ;;
  "{"*"}") exit 0 ;;
esac
printf '%s' "$input" | node "$root/lib/gate-watch.mjs" "$limit" "$root/$gate" --tool codex --commit-hook
status=$?
case $status in 0 | 2) exit "$status" ;; esac
echo "outerkit: the commit check $gate could not run (exit $status), so the commit is blocked. Run ./setup doctor in outerkit, or stop and ask the user to commit from their own terminal." >&2
exit 2
