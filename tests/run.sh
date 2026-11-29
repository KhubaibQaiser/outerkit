#!/usr/bin/env bash
# Runs ./setup against a throwaway HOME and a throwaway copy of the repo.
# check() evals its single-quoted condition later, so variables expand and get used there.
# Backup folder names are plain timestamps, so ls is safe here.
# shellcheck disable=SC2016,SC2034,SC2012
set -euo pipefail

SRC=$(cd "$(dirname "$0")/.." && pwd)
pass=0
fail=0

ok() { pass=$((pass + 1)); echo "  ok   $1"; }
bad() { fail=$((fail + 1)); echo "  FAIL $1"; }
check() { if eval "$2"; then ok "$1"; else bad "$1"; fi; }

# Fake tools so doctor's tool checks pass without installing anything.
# jq and git are real, because setup's own logic runs them.
JQ=$(command -v jq) || { echo "tests need jq" >&2; exit 1; }
GIT=$(command -v git) || { echo "tests need git" >&2; exit 1; }
NODE=$(command -v node) || { echo "tests need node" >&2; exit 1; }
NODE_BIN=$(dirname "$NODE")
stub_tools() {
  mkdir -p "$1"
  ln -sf "$JQ" "$1/jq"
  ln -sf "$GIT" "$1/git"
  for t in gh rg gitleaks claude pnpm; do
    printf '#!/bin/sh\nexit 0\n' >"$1/$t"
    chmod +x "$1/$t"
  done
  printf '#!/bin/sh\necho v24.11.0\n' >"$1/node"
  chmod +x "$1/node"
}

# Each case gets a fresh HOME, repo copy and PATH.
fresh() {
  T=$(mktemp -d)
  export HOME="$T/home"
  mkdir -p "$HOME"
  REPO="$T/repo"
  rsync -a --exclude .git "$SRC/" "$REPO/"
  stub_tools "$T/bin"
  export PATH="$T/bin:/usr/bin:/bin"
  S="$REPO/setup"
  # The managed install goes to a temp folder, never the system one. The space matches macOS.
  export OUTERKIT_MANAGED_DIR="$T/system dir/ClaudeCode"
  M=$OUTERKIT_MANAGED_DIR
  MF="$M/managed-settings.d/50-outerkit-agent-guard.json"
}
ours() { jq '[.hooks.PreToolUse[]? | select(any(.hooks[]; .command | contains("agent-guard/run.sh")))] | length' "$MF"; }
baks() { find "$M/managed-settings.d" -name '*.bak' | wc -l | tr -d ' '; }
mode() { if [ "$(uname -s)" = Darwin ]; then stat -f '%Lp' "$1"; else stat -c '%a' "$1"; fi; }

echo "install on an empty HOME"
fresh
"$S" install >/dev/null
check "CLAUDE.md is linked" '[ "$(readlink "$HOME/.claude/CLAUDE.md")" = "$REPO/home/CLAUDE.md" ]'
check "settings.json is linked" '[ "$(readlink "$HOME/.claude/settings.json")" = "$REPO/home/settings.json" ]'
check "commands is linked" '[ "$(readlink "$HOME/.claude/commands")" = "$REPO/home/commands" ]'
check "each own skill is linked" '[ "$(readlink "$HOME/.claude/skills/pr-pipeline")" = "$REPO/home/skills/pr-pipeline" ]'
check "agent-guard is linked" '[ "$(readlink "$HOME/.agent-guard")" = "$REPO/agent-guard" ]'
check "doctor passes" '"$S" doctor >/dev/null'

echo "install backs up existing files"
fresh
mkdir -p "$HOME/.claude/skills/pr-pipeline"
echo "old rules" >"$HOME/.claude/CLAUDE.md"
echo "old skill" >"$HOME/.claude/skills/pr-pipeline/SKILL.md"
"$S" install >/dev/null
b=$(ls -d "$HOME"/.claude-setup-backup/* | head -1)
check "old CLAUDE.md is in the backup" '[ "$(cat "$b/.claude/CLAUDE.md")" = "old rules" ]'
check "old skill is in the backup" '[ "$(cat "$b/.claude/skills/pr-pipeline/SKILL.md")" = "old skill" ]'

echo "install twice is safe"
"$S" install >/dev/null
check "no second backup when nothing changed" '[ "$(ls "$HOME/.claude-setup-backup" | wc -l | tr -d " ")" = 1 ]'

echo "doctor finds a link replaced by a file"
fresh
"$S" install >/dev/null
rm "$HOME/.claude/settings.json"
echo '{"theme":"dark"}' >"$HOME/.claude/settings.json"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails" '[ "$code" -ne 0 ]'
check "doctor names adopt" 'echo "$out" | grep -q "setup adopt"'

echo "adopt copies the file into the repo and relinks"
"$S" adopt "$HOME/.claude/settings.json" >/dev/null
check "repo has the new content" 'grep -q dark "$REPO/home/settings.json"'
check "settings.json is a link again" '[ -L "$HOME/.claude/settings.json" ]'

echo "doctor finds problems"
fresh
"$S" install >/dev/null
rm "$T/bin/gitleaks"
check "a missing tool fails" '! "$S" doctor >/dev/null 2>&1'
stub_tools "$T/bin"
jq '.model = "$HOME/x"' "$REPO/home/settings.json" >"$T/s.json" && cp "$T/s.json" "$REPO/home/settings.json"
check "\$HOME outside a hook command fails" '! "$S" doctor >/dev/null 2>&1'
fresh
"$S" install >/dev/null
echo "{" >"$REPO/home/settings.json"
check "invalid settings.json fails" '! "$S" doctor >/dev/null 2>&1'
fresh
"$S" install >/dev/null
rm "$REPO/agent-guard/run.sh"
check "a hook command that doesn't exist fails" '! "$S" doctor >/dev/null 2>&1'

echo "uninstall restores the state before setup"
fresh
mkdir -p "$HOME/.claude"
echo "old rules" >"$HOME/.claude/CLAUDE.md"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "CLAUDE.md is the original file" '[ ! -L "$HOME/.claude/CLAUDE.md" ] && [ "$(cat "$HOME/.claude/CLAUDE.md")" = "old rules" ]'
check "links with no original are removed" '[ ! -e "$HOME/.claude/settings.json" ] && [ ! -L "$HOME/.agent-guard" ]'

echo "uninstall restores each path from the earliest backup that has it"
fresh
mkdir -p "$HOME/.claude"
echo "old rules" >"$HOME/.claude/CLAUDE.md"
"$S" install >/dev/null
mkdir -p "$REPO/home/skills/new-skill" "$HOME/.claude/skills/new-skill"
echo "repo" >"$REPO/home/skills/new-skill/SKILL.md"
echo "mine" >"$HOME/.claude/skills/new-skill/SKILL.md"
sleep 1
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "CLAUDE.md comes from the first backup" '[ "$(cat "$HOME/.claude/CLAUDE.md")" = "old rules" ]'
check "the skill comes from the later backup" '[ "$(cat "$HOME/.claude/skills/new-skill/SKILL.md")" = "mine" ]'

echo "adopt a directory keeps the repo copy if the move fails"
fresh
"$S" install >/dev/null
rm "$HOME/.claude/commands"
mkdir "$HOME/.claude/commands"
echo "new" >"$HOME/.claude/commands/new.md"
"$S" adopt "$HOME/.claude/commands" >/dev/null
check "the repo directory is the adopted one" '[ -f "$REPO/home/commands/new.md" ] && [ ! -e "$REPO/home/commands/khubaib-audit.md" ]'
check "no leftover copy in the repo" '[ ! -e "$REPO/home/commands.adopt-old" ]'

echo "doctor checks every path in a hook command"
fresh
"$S" install >/dev/null
jq '.hooks.PreToolUse[0].hooks[0].command = "node \"$HOME/missing.mjs\""' "$REPO/home/settings.json" >"$T/s.json" && cp "$T/s.json" "$REPO/home/settings.json"
check "a missing script after the interpreter fails" '! "$S" doctor >/dev/null 2>&1'

echo "a HOME with a space works"
fresh
export HOME="$T/my home"
mkdir -p "$HOME"
"$S" install >/dev/null
check "doctor passes" '"$S" doctor >/dev/null'
"$S" uninstall >/dev/null
check "uninstall removes the links" '[ ! -L "$HOME/.claude/CLAUDE.md" ]'

echo "managed-install on a machine with no managed settings"
fresh
"$S" install >/dev/null
"$S" managed-install >/dev/null
check "the guard is copied" 'cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs" && cmp -s "$REPO/agent-guard/run.sh" "$M/agent-guard/run.sh"'
check "both guard hooks are in the drop-in file" '[ "$(ours)" = 2 ]'
check "matchers come from home/settings.json" '[ "$(jq -c "[.hooks.PreToolUse[].matcher]" "$MF")" = "$(jq -c "[.hooks.PreToolUse[] | select(.hooks[0].command | contains(\"agent-guard\")) | .matcher]" "$REPO/home/settings.json")" ]'
check "a hook that fails blocks the call" '[ "$(jq -r "[.hooks.PreToolUse[].hooks[].onFailure] | unique | join(\",\")" "$MF")" = block ]'
check "modes: run.sh 755, guard.mjs 644, settings 644" '[ "$(mode "$M/agent-guard/run.sh") $(mode "$M/agent-guard/guard.mjs") $(mode "$MF")" = "755 644 644" ]'
check "managed-settings.json is not created" '[ ! -e "$M/managed-settings.json" ]'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor passes" '[ "$code" -eq 0 ]'
check "doctor reports the managed guard" 'echo "$out" | grep -q "ok   managed settings run the guard (2 hook entries)"'

echo "the managed hook command"
cmd=$(jq -r '.hooks.PreToolUse[0].hooks[0].command' "$MF")
deny='{"tool_name":"Bash","tool_input":{"command":"git push origin main"},"cwd":"/"}'
check "runs the copy, which denies a push to main" '[ "$(echo "$deny" | PATH="$NODE_BIN:$PATH" sh -c "$cmd" | jq -r .hookSpecificOutput.permissionDecision)" = deny ]'
mv "$M/agent-guard" "$T/aside"
check "answers ask when the copy is missing" '[ "$(echo "$deny" | sh -c "$cmd" | jq -r .hookSpecificOutput.permissionDecision)" = ask ]'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails when the copy is missing" '[ "$code" -ne 0 ] && echo "$out" | grep -q "differs from the repo or is missing"'
mv "$T/aside" "$M/agent-guard"

echo "managed-install twice is safe"
"$S" managed-install >/dev/null
check "still one set of guard hooks" '[ "$(ours)" = 2 ]'
check "no backup when nothing changed" '[ "$(baks)" = 0 ]'

echo "managed-install after a guard update"
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails on a stale copy" '[ "$code" -ne 0 ] && echo "$out" | grep -q "guard.mjs differs from the repo"'
"$S" managed-install >/dev/null
check "the copy is updated" 'cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs"'
check "doctor passes again" '"$S" doctor >/dev/null'
check "no leftover temp copies" '[ -z "$(find "$M" -name ".agent-guard.*")" ]'

echo "doctor checks owner and mode"
chmod 666 "$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a settings file others can write fails" '[ "$code" -ne 0 ] && echo "$out" | grep -q "writable only by its owner"'
chmod 644 "$MF"
chmod 775 "$M/agent-guard"
check "a guard folder the group can write fails" '! "$S" doctor >/dev/null 2>&1'
chmod 755 "$M/agent-guard"
echo '{"theme":"dark"}' >"$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a drop-in file without the guard hooks fails" '[ "$code" -ne 0 ] && echo "$out" | grep -q "has no agent-guard hook entries"'
echo "{" >"$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "an invalid drop-in file fails" '[ "$code" -ne 0 ] && echo "$out" | grep -q "not valid settings JSON"'

echo "doctor when the managed guard isn't installed"
fresh
"$S" install >/dev/null
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor passes" '[ "$code" -eq 0 ]'
check "doctor says how to install" 'echo "$out" | grep -q "warn not installed. To install: sudo .*setup managed-install"'

echo "managed-install merges into an existing file"
fresh
mkdir -p "$M/managed-settings.d"
echo '{"theme":"dark"}' >"$M/managed-settings.json"
cat >"$MF" <<'JSON'
{"permissions":{"deny":["Read(./secret)"]},"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"/usr/bin/true"}]}],"Stop":[{"hooks":[{"type":"command","command":"/usr/bin/true"}]}]}}
JSON
cp "$MF" "$T/original.json"
"$S" managed-install >/dev/null
check "other keys stay" '[ "$(jq -r ".permissions.deny[0]" "$MF")" = "Read(./secret)" ]'
check "other hooks stay" '[ "$(jq "[.hooks.PreToolUse[].hooks[] | select(.command == \"/usr/bin/true\")] | length" "$MF")" = 1 ] && [ "$(jq ".hooks.Stop | length" "$MF")" = 1 ]'
check "the guard hooks are added" '[ "$(ours)" = 2 ]'
check "the old file is backed up" '[ "$(baks)" = 1 ] && cmp -s "$T/original.json" "$(find "$M/managed-settings.d" -name "*.bak")"'
check "the backup is not a .json file Claude Code would read" '[ -z "$(find "$M/managed-settings.d" -name "*.json" ! -name "50-outerkit-agent-guard.json")" ]'
check "managed-settings.json is untouched" '[ "$(cat "$M/managed-settings.json")" = "{\"theme\":\"dark\"}" ]'
"$S" managed-install >/dev/null
check "a second install adds no second set" '[ "$(ours)" = 2 ] && [ "$(baks)" = 1 ]'

echo "managed-uninstall keeps everything it didn't add"
"$S" managed-uninstall >/dev/null
check "the guard hooks are gone" '[ "$(ours)" = 0 ]'
check "other keys and hooks stay" '[ "$(jq -S . "$MF")" = "$(jq -S . "$T/original.json")" ]'
check "the guard copy is gone" '[ ! -e "$M/agent-guard" ]'
check "the folders it didn't create stay" '[ -d "$M/managed-settings.d" ] && [ -f "$M/managed-settings.json" ]'

echo "managed-uninstall after a fresh install removes all of it"
fresh
"$S" managed-install >/dev/null
"$S" managed-uninstall >/dev/null
check "nothing is left" '[ ! -e "$M" ]'
out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
check "a second uninstall is a no-op" '[ "$code" -eq 0 ] && echo "$out" | grep -q "isn.t installed"'

echo "managed-uninstall leaves folders that gained other files"
fresh
"$S" managed-install >/dev/null
echo '{}' >"$M/managed-settings.d/10-other.json"
"$S" managed-uninstall >/dev/null
check "the drop-in file it created is removed" '[ ! -e "$MF" ]'
check "the other drop-in file and its folder stay" '[ -f "$M/managed-settings.d/10-other.json" ]'

echo "managed-uninstall keeps keys added to the file it created"
fresh
"$S" managed-install >/dev/null
jq '.permissions.deny = ["Read(./x)"]' "$MF" >"$T/s.json" && cp "$T/s.json" "$MF"
"$S" managed-uninstall >/dev/null
check "the file stays with the added key" '[ "$(jq -c . "$MF")" = "{\"permissions\":{\"deny\":[\"Read(./x)\"]}}" ]'

echo "managed-uninstall keeps a drop-in file that existed before"
fresh
mkdir -p "$M/managed-settings.d"
echo '{}' >"$MF"
"$S" managed-install >/dev/null
"$S" managed-uninstall >/dev/null
check "the file stays, back to empty" '[ "$(jq -c . "$MF")" = "{}" ]'

echo "managed-install refuses what it can't merge"
fresh
mkdir -p "$M/managed-settings.d"
echo '{"hooks": ' >"$MF"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "invalid JSON stops it" '[ "$code" -ne 0 ] && echo "$out" | grep -q "not a JSON object"'
check "the invalid file is unchanged" '[ "$(cat "$MF")" = "{\"hooks\": " ]'
check "no guard copy is made" '[ ! -e "$M/agent-guard" ]'
echo '{"hooks": []}' >"$MF"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a hooks block of the wrong type stops it" '[ "$code" -ne 0 ] && echo "$out" | grep -q "can.t merge into" && [ "$(cat "$MF")" = "{\"hooks\": []}" ]'
echo '{"hooks": {"PreToolUse": {}}}' >"$MF"
check "a PreToolUse that isn't a list stops it" '! "$S" managed-install >/dev/null 2>&1 && [ "$(jq -c . "$MF")" = "{\"hooks\":{\"PreToolUse\":{}}}" ]'
rm "$MF"
mkdir -p "$M/agent-guard"
echo mine >"$M/agent-guard/note"
check "an agent-guard folder it didn't make stops install" '! "$S" managed-install >/dev/null 2>&1 && [ "$(cat "$M/agent-guard/note")" = mine ]'
out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
check "and stops uninstall" '[ "$code" -ne 0 ] && echo "$out" | grep -q "wasn.t made by this setup" && [ -f "$M/agent-guard/note" ]'
check "a path with a single quote stops it" '! OUTERKIT_MANAGED_DIR="$T/it'"'"'s" "$S" managed-install >/dev/null 2>&1 && [ ! -e "$T/it'"'"'s" ]'
check "a relative path stops it" '! (cd "$T" && OUTERKIT_MANAGED_DIR=rel "$S" managed-install >/dev/null 2>&1) && [ ! -e "$T/rel" ]'

echo "managed-install without root"
fresh
unset OUTERKIT_MANAGED_DIR
if [ "$(id -u)" -eq 0 ]; then
  echo "  skip running as root, so this would write to the real system folder"
else
  out=$("$S" managed-install 2>&1) && code=0 || code=$?
  if [ "$(uname -s)" = Darwin ]; then
    check "refuses and names sudo" '[ "$code" -ne 0 ] && echo "$out" | grep -q "needs root. Run: sudo "'
  else
    check "refuses, macOS only" '[ "$code" -ne 0 ] && echo "$out" | grep -q "supports macOS only"'
  fi
  out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
  check "uninstall refuses too" '[ "$code" -ne 0 ]'
fi

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
