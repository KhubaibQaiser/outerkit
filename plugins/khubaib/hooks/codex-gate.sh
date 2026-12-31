#!/bin/sh
# Codex ignores hooks.json's `if`, so this runs on every shell command: a commit gate starts node only
# for one that may commit. The safety guard judges every call.
set -u
limit=$1
gate=$2
root=${0%/*}/..
input=$(cat)
case $gate in
  */guard.mjs)
    flag=''
    check="the safety guard"
    blocked="the call"
    instead="do it themselves in"
    ;;
  *)
    case $input in
      *commit*) ;;
      "{"*"}") exit 0 ;;
    esac
    flag=--commit-hook
    check="the commit check $gate"
    blocked="the commit"
    instead="commit from"
    ;;
esac
printf '%s' "$input" | node "$root/lib/gate-watch.mjs" "$limit" "$root/$gate" --tool codex ${flag:+"$flag"}
status=$?
case $status in 0 | 2) exit "$status" ;; esac
echo "outerkit: $check could not run (exit $status), so $blocked is blocked. Run ./setup doctor in outerkit, or stop and ask the user to $instead their own terminal." >&2
exit 2
