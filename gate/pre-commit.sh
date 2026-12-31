#!/bin/sh
# outerkit's pre-commit check (task 3.8). Whatever goes wrong here blocks the commit (O-3-7).
here=$(dirname "$0")
blocked() {
  echo "gate fault: $1 Every commit in this repository is blocked until this is repaired. $2" >&2
  exit 2
}
[ -f "$here/pre-commit.mjs" ] || blocked "the check is missing next to $0." "Call gate/pre-commit.sh by its path in the outerkit clone (no link or copy), or update the outerkit clone."
command -v node >/dev/null 2>&1 || blocked "Node is not on the PATH." "Install Node, or commit from a shell that finds it."
exec node "$here/pre-commit.mjs"
