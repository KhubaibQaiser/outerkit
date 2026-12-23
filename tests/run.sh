#!/usr/bin/env bash
# Runs ./setup against a throwaway HOME and a throwaway copy of the repo.
# check() evals its single-quoted condition later, so variables expand and get used there.
# Backup folder names are plain timestamps, so ls is safe here.
# shellcheck disable=SC2016,SC2034,SC2012
set -euo pipefail
# The Stop hooks leave a headless run (CLAUDE_CODE_ENTRYPOINT=sdk-*) alone, so the tests must not run as one.
export CLAUDE_CODE_ENTRYPOINT=cli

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
  # claude logs its arguments and, for plugin list, prints $PLUGIN_LIST when set.
  printf '#!/bin/sh\necho "$*" >>"${CLAUDE_LOG:-/dev/null}"\nif [ "$1 $2" = "plugin list" ] && [ -n "${PLUGIN_LIST:-}" ]; then cat "$PLUGIN_LIST"; fi\nexit 0\n' >"$1/claude"
  chmod +x "$1/claude"
  for t in gh rg gitleaks pnpm; do
    printf '#!/bin/sh\nexit 0\n' >"$1/$t"
    chmod +x "$1/$t"
  done
  printf '#!/bin/sh\necho v24.11.0\n' >"$1/node"
  chmod +x "$1/node"
}

# Every case folder lives in one folder this run made, removed when the run ends.
# Some cases take write access away, so it is given back first.
RUNTMP=$(mktemp -d)
trap 'chmod -R u+rwx "$RUNTMP" && rm -rf "$RUNTMP"' EXIT

# Each case gets a fresh HOME, repo copy and PATH.
fresh() {
  T=$(mktemp -d "$RUNTMP/case-XXXXXX")
  export HOME="$T/home"
  mkdir -p "$HOME"
  REPO="$T/repo"
  rsync -a --exclude .git "$SRC/" "$REPO/"
  # managed-install copies only committed files, so the copy is a repo with one commit.
  git -C "$REPO" -c init.defaultBranch=main init -q
  git -C "$REPO" add -A
  commit_repo
  stub_tools "$T/bin"
  export PATH="$T/bin:/usr/bin:/bin"
  # The state folder goes under the throwaway HOME, never a real one.
  unset OUTERKIT_STATE_DIR XDG_STATE_HOME
  S="$REPO/setup"
  # The managed install goes to a temp folder, never the system one. The space matches macOS.
  export OUTERKIT_MANAGED_DIR="$T/system dir/ClaudeCode"
  M=$OUTERKIT_MANAGED_DIR
  MF="$M/managed-settings.d/50-outerkit.json"
  OLDMF="$M/managed-settings.d/50-outerkit-agent-guard.json"
}
commit_repo() { git -C "$REPO" -c user.name=test -c user.email=test@example.invalid commit -qam "test" --allow-empty; }
ours() { jq '[.hooks.PreToolUse[]? | select(any(.hooks[]; .command | contains("agent-guard/run.sh")))] | length' "$MF"; }
baks() { find "$M/managed-settings.d" -name '*.bak' | wc -l | tr -d ' '; }
mode() { if [ "$(uname -s)" = Darwin ]; then stat -f '%Lp' "$1"; else stat -c '%a' "$1"; fi; }

echo "install on an empty HOME"
fresh
"$S" install >/dev/null
check "CLAUDE.md is linked" '[ "$(readlink "$HOME/.claude/CLAUDE.md")" = "$REPO/home/CLAUDE.md" ]'
check "settings.json is linked" '[ "$(readlink "$HOME/.claude/settings.json")" = "$REPO/home/settings.json" ]'
check "skills and commands are not linked, the plugin carries them" '[ ! -e "$HOME/.claude/commands" ] && [ ! -e "$HOME/.claude/skills" ]'
check "agent-guard is linked" '[ "$(readlink "$HOME/.agent-guard")" = "$REPO/agent-guard" ]'
check "doctor passes" '"$S" doctor >/dev/null'

echo "install backs up existing files"
fresh
mkdir -p "$HOME/.claude"
echo "old rules" >"$HOME/.claude/CLAUDE.md"
"$S" install >/dev/null
b=$(ls -d "$HOME"/.claude-setup-backup/* | head -1)
check "old CLAUDE.md is in the backup" '[ "$(cat "$b/.claude/CLAUDE.md")" = "old rules" ]'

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
check "doctor names adopt" '<<<"$out" grep -q "setup adopt"'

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
rm "$HOME/.claude/settings.json"
echo "mine" >"$HOME/.claude/settings.json"
sleep 1
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "CLAUDE.md comes from the first backup" '[ "$(cat "$HOME/.claude/CLAUDE.md")" = "old rules" ]'
check "settings.json comes from the later backup" '[ "$(cat "$HOME/.claude/settings.json")" = "mine" ]'

echo "uninstall removes the state folder only when it holds the marker"
fresh
export OUTERKIT_STATE_DIR="$T/state"
mkdir -p "$OUTERKIT_STATE_DIR"
: >"$OUTERKIT_STATE_DIR/.outerkit-state"
echo "{}" >"$OUTERKIT_STATE_DIR/some-state.json"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "a state folder with the marker is gone" '[ ! -e "$OUTERKIT_STATE_DIR" ]'
fresh
export OUTERKIT_STATE_DIR="$T/not-ours"
mkdir -p "$OUTERKIT_STATE_DIR"
echo "keep" >"$OUTERKIT_STATE_DIR/file"
"$S" install >/dev/null
out=$("$S" uninstall)
check "a folder with no marker keeps its files" '[ "$(cat "$OUTERKIT_STATE_DIR/file")" = keep ]'
check "one line names the folder left" '[ "$(grep -c "left $OUTERKIT_STATE_DIR, it has no outerkit marker" <<<"$out")" = 1 ]'
fresh
# install ends with doctor, which reports the home folder as a refused state folder, so it runs first.
"$S" install >/dev/null
export OUTERKIT_STATE_DIR="$HOME"
: >"$HOME/.outerkit-state"
"$S" uninstall >/dev/null
check "the home folder is never removed, even with the marker" '[ -d "$HOME" ] && [ -f "$HOME/.outerkit-state" ]'
fresh
# install ends with doctor, which reports a relative value, so the value is set after it.
"$S" install >/dev/null
export OUTERKIT_STATE_DIR="relative/state"
check "a relative OUTERKIT_STATE_DIR fails uninstall" '! "$S" uninstall >/dev/null 2>&1'
check "and fails before removing any link" '[ -L "$HOME/.claude/CLAUDE.md" ]'
fresh
export OUTERKIT_STATE_DIR="$T/home-parent"
mkdir -p "$OUTERKIT_STATE_DIR"
: >"$OUTERKIT_STATE_DIR/.outerkit-state"
export HOME="$OUTERKIT_STATE_DIR/me"
mkdir -p "$HOME"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "a folder above the home folder is never removed" '[ -d "$HOME" ] && [ -f "$OUTERKIT_STATE_DIR/.outerkit-state" ]'
fresh
export OUTERKIT_STATE_DIR="$T/link"
mkdir -p "$T/target"
: >"$T/target/.outerkit-state"
ln -s "$T/target" "$OUTERKIT_STATE_DIR"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "a linked state folder is removed with its link" '[ ! -e "$T/target" ] && [ ! -L "$OUTERKIT_STATE_DIR" ]'
unset OUTERKIT_STATE_DIR
fresh
export XDG_STATE_HOME="relative/xdg"
mkdir -p "$HOME/.local/state/outerkit"
: >"$HOME/.local/state/outerkit/.outerkit-state"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "a relative XDG_STATE_HOME is ignored" '[ ! -e "$HOME/.local/state/outerkit" ]'
fresh
export XDG_STATE_HOME="$T/xdg"
mkdir -p "$XDG_STATE_HOME/outerkit"
: >"$XDG_STATE_HOME/outerkit/.outerkit-state"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "XDG_STATE_HOME/outerkit is removed" '[ ! -e "$XDG_STATE_HOME/outerkit" ] && [ -d "$XDG_STATE_HOME" ]'
fresh
mkdir -p "$HOME/.local/state/outerkit"
: >"$HOME/.local/state/outerkit/.outerkit-state"
"$S" install >/dev/null
"$S" uninstall >/dev/null
check "the default ~/.local/state/outerkit is removed" '[ ! -e "$HOME/.local/state/outerkit" ]'
unset OUTERKIT_STATE_DIR XDG_STATE_HOME

echo "adopt a directory keeps the repo copy if the move fails"
fresh
"$S" install >/dev/null
rm "$HOME/.agent-guard"
mkdir "$HOME/.agent-guard"
echo "new" >"$HOME/.agent-guard/new.md"
"$S" adopt "$HOME/.agent-guard" >/dev/null
check "the repo directory is the adopted one" '[ -f "$REPO/agent-guard/new.md" ] && [ ! -e "$REPO/agent-guard/guard.mjs" ]'
check "no leftover copy in the repo" '[ ! -e "$REPO/agent-guard.adopt-old" ]'

echo "doctor shows when each plugin hook last fired"
fresh
"$S" install >/dev/null
export OUTERKIT_STATE_DIR="$T/state"
mkdir -p "$OUTERKIT_STATE_DIR"
now=$(jq -rn 'now | todate')
old=$(jq -rn 'now - 31 * 86400 | todate')
{
  printf '{"ts":"%s","tool":"claude","hook":"summary-block","decision":"allow","launcher":"t3-code","toolVersion":"2.1.345"}\n' "$now"
  printf '{"ts":"%s","tool":"claude","hook":"route","decision":"allow","launcher":"t3-code"}\n' "$old"
  printf '{"ts":"%s","tool":"claude","hook":"ask-evidence","decision":"deny","launcher":"cli"}\n' "$now"
} >"$OUTERKIT_STATE_DIR/events.jsonl"
out=$("$S" doctor 2>&1) && code=0 || code=$?
hooks=$(jq -r '.hooks[][].hooks[].command' "$REPO/plugins/khubaib/hooks/hooks.json" | sed -n 's|.*/\([^/]*\)\.mjs" --tool claude\( --\([a-z-]*\)\)\{0,1\}$|\1:\3|p' | sed 's/:$//' | sort -u)
check "doctor prints a last seen firing row for each plugin hook" '[ -n "$hooks" ] && for h in $hooks; do grep -q "^  $h: last seen firing " <<<"$out" || exit 1; done'
check "a hook that never fired reads never" 'grep -q "^  react-practices:hook: last seen firing never$" <<<"$out"'
check "a hook's date shows its version, or that none was recorded" 'grep -q "^  summary-block: last seen firing ${now:0:10} (claude 2.1.345)$" <<<"$out" && grep -q "^  ask-evidence: last seen firing ${now:0:10} (version not recorded)$" <<<"$out"'
check "the T3 Code line is a date inside 30 days" '[ "$(grep -A1 "^  summary-block: " <<<"$out" | tail -1)" = "       claude under T3 Code, last 30 days: ${now:0:10}" ]'
check "the T3 Code line reads never for a line 31 days old or from another launcher" '[ "$(grep -A1 "^  route: " <<<"$out" | tail -1)" = "       claude under T3 Code, last 30 days: never" ] && [ "$(grep -A1 "^  ask-evidence: " <<<"$out" | tail -1)" = "       claude under T3 Code, last 30 days: never" ]'
check "the log rows are not problems" '[ "$code" = 0 ]'
chmod 500 "$OUTERKIT_STATE_DIR"
out=$("$S" doctor 2>&1) && code=0 || code=$?
chmod 700 "$OUTERKIT_STATE_DIR"
check "a log folder that can't be written is one problem row" '[ "$code" = 1 ] && [ "$(grep -c "FAIL the log folder .* can.t be written" <<<"$out")" = 1 ]'
echo "{bad" >>"$OUTERKIT_STATE_DIR/events.jsonl"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a log line that does not parse is a problem, not a silent never" '[ "$code" = 1 ] && grep -q "has a line that isn.t a decision log line" <<<"$out"'
printf '{"ts":5,"hook":"route"}\n' >"$OUTERKIT_STATE_DIR/events.jsonl"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a line without a string ts is the same problem" '[ "$code" = 1 ] && grep -q "has a line that isn.t a decision log line" <<<"$out"'
: >"$OUTERKIT_STATE_DIR/events.jsonl"
chmod 400 "$OUTERKIT_STATE_DIR/events.jsonl"
out=$("$S" doctor 2>&1) && code=0 || code=$?
chmod 600 "$OUTERKIT_STATE_DIR/events.jsonl"
check "a read-only log file in a writable folder is a problem" '[ "$code" = 1 ] && grep -q "FAIL the log .*events.jsonl can.t be written" <<<"$out"'
export OUTERKIT_STATE_DIR="$HOME"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a state folder outerkit refuses is a problem" '[ "$code" = 1 ] && grep -q "which outerkit refuses" <<<"$out"'
export OUTERKIT_STATE_DIR="$T/a-file"
: >"$OUTERKIT_STATE_DIR"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a state folder that is a file is a problem" '[ "$code" = 1 ] && grep -q "is not a folder" <<<"$out"'
jq '.hooks.Stop[0].hooks[0].command = "node \"${CLAUDE_PLUGIN_ROOT}/skills/adhd-replies/scripts/summary-block.mjs\""' "$REPO/plugins/khubaib/hooks/hooks.json" >"$T/h.json" && cp "$T/h.json" "$REPO/plugins/khubaib/hooks/hooks.json"
export OUTERKIT_STATE_DIR="$T/state"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a hook command without --tool is a problem, not a missing row" '[ "$code" = 1 ] && grep -q "doesn.t name its script and --tool as expected" <<<"$out"'
unset OUTERKIT_STATE_DIR

echo "a HOME that is not an absolute path"
fresh
advice="set the variable named above to an absolute path (OUTERKIT_STATE_DIR can also be unset)"
for h in "" relative-home; do
  want="HOME must be an absolute path, got '$h'"
  out=$(cd "$T" && HOME="$h" "$S" doctor 2>&1) && code=0 || code=$?
  check "doctor with HOME='$h' reports a problem that names HOME" '[ "$code" = 1 ] && grep -qF "FAIL $want" <<<"$out"'
  check "and promises no log" '! grep -q "no log yet" <<<"$out"'
  check "and says how to fix it" 'grep -qF "fix: $advice" <<<"$out"'
  out=$(cd "$T" && HOME="$h" "$S" uninstall 2>&1) && code=0 || code=$?
  check "uninstall with HOME='$h' stops and names HOME" '[ "$code" = 1 ] && [ "$out" = "setup: $want" ]'
  out=$(cd "$T" && HOME="$h" OUTERKIT_STATE_DIR="$T/state" "$S" doctor 2>&1) || true
  check "an absolute OUTERKIT_STATE_DIR still works with HOME='$h'" 'grep -q "no log yet" <<<"$out" && ! grep -qF "$want" <<<"$out"'
  out=$(cd "$T" && HOME="$h" XDG_STATE_HOME="$T/xdg" "$S" doctor 2>&1) || true
  check "an absolute XDG_STATE_HOME still works with HOME='$h'" 'grep -q "no log yet" <<<"$out" && ! grep -qF "$want" <<<"$out"'
done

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
check "doctor reports the managed guard" '<<<"$out" grep -q "ok   managed settings run the guard (2 hook entries)"'

echo "the managed hook command"
cmd=$(jq -r '.hooks.PreToolUse[0].hooks[0].command' "$MF")
deny='{"tool_name":"Bash","tool_input":{"command":"git push origin main"},"cwd":"/"}'
check "runs the copy, which denies a push to main" '[ "$(echo "$deny" | PATH="$NODE_BIN:$PATH" sh -c "$cmd" | jq -r .hookSpecificOutput.permissionDecision)" = deny ]'
mv "$M/agent-guard" "$T/aside"
check "answers ask when the copy is missing" '[ "$(echo "$deny" | sh -c "$cmd" | jq -r .hookSpecificOutput.permissionDecision)" = ask ]'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails when the copy is missing" '[ "$code" -ne 0 ] && <<<"$out" grep -q "differs from the repo or is missing"'
mv "$T/aside" "$M/agent-guard"

echo "managed-install twice is safe"
"$S" managed-install >/dev/null
check "still one set of guard hooks" '[ "$(ours)" = 2 ]'
check "no backup when nothing changed" '[ "$(baks)" = 0 ]'

echo "managed-install after a guard update"
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
commit_repo
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails on a stale copy" '[ "$code" -ne 0 ] && <<<"$out" grep -q "guard.mjs differs from the repo"'
"$S" managed-install >/dev/null
check "the copy is updated" 'cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs"'
check "doctor passes again" '"$S" doctor >/dev/null'
check "no leftover temp copies" '[ -z "$(find "$M" -name ".agent-guard.*")" ]'

echo "doctor checks owner and mode"
chmod 666 "$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a settings file others can write fails" '[ "$code" -ne 0 ] && <<<"$out" grep -q "writable by group or others"'
chmod 644 "$MF"
chmod 775 "$M/agent-guard"
check "a guard folder the group can write fails" '! "$S" doctor >/dev/null 2>&1'
chmod 755 "$M/agent-guard"
echo '{"theme":"dark"}' >"$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a drop-in file without the guard hooks fails" '[ "$code" -ne 0 ] && <<<"$out" grep -q "has no agent-guard hook entries"'
echo "{" >"$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "an invalid drop-in file fails" '[ "$code" -ne 0 ] && <<<"$out" grep -q "not valid settings JSON"'

echo "doctor when the managed guard isn't installed"
fresh
"$S" install >/dev/null
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor passes" '[ "$code" -eq 0 ]'
check "doctor says how to install" '<<<"$out" grep -q "warn not installed. To install: sudo .*setup managed-install"'

echo "managed-install writes the outerkit policy"
fresh
printf '%s\n' 'Quote " backslash \\ accent é.' >>"$REPO/home/CLAUDE.md"
commit_repo
"$S" managed-install >/dev/null
check "the drop-in is 50-outerkit.json" '[ -f "$MF" ]'
check "it force-enables the plugin" 'jq -e ".enabledPlugins[\"khubaib@outerkit\"] == true" "$MF" >/dev/null'
check "it names the marketplace, unpinned" 'jq -e ".extraKnownMarketplaces.outerkit.source == {\"source\":\"github\",\"repo\":\"KhubaibQaiser/outerkit\"}" "$MF" >/dev/null'
check "claudeMd is home/CLAUDE.md byte for byte" '[ "$(jq -j .claudeMd "$MF")" = "$(cat "$REPO/home/CLAUDE.md")" ]'
check "no hook lock and no marketplace lock" 'jq -e "(has(\"allowManagedHooksOnly\") or has(\"strictKnownMarketplaces\")) | not" "$MF" >/dev/null'
"$S" managed-uninstall >/dev/null
check "uninstall removes the drop-in" '[ ! -e "$MF" ]'

echo "managed-install cuts over from the old drop-in name"
fresh
mkdir -p "$M/managed-settings.d"
"$S" managed-install >/dev/null
mv "$MF" "$OLDMF"
jq '. + {"otherKey": 1} | del(.enabledPlugins, .extraKnownMarketplaces, .claudeMd)' "$OLDMF" >"$T/old.json" && cp "$T/old.json" "$OLDMF"
"$S" managed-install >/dev/null
check "the old file is gone" '[ ! -e "$OLDMF" ]'
check "a backup of the old file exists" '[ -n "$(find "$M/managed-settings.d" -name "50-outerkit-agent-guard.json.*.bak")" ]'
check "its other keys moved to the new file" 'jq -e ".otherKey == 1" "$MF" >/dev/null'
check "the guard hooks appear once across the folder" '[ "$(cat "$M"/managed-settings.d/*.json | jq -s "[.[].hooks.PreToolUse[]? | select(any(.hooks[]; .command | contains(\"agent-guard/run.sh\")))] | length")" = 2 ]'
mv "$MF" "$OLDMF"
"$S" managed-uninstall >/dev/null
check "uninstall cleans the old name too" '! jq -e ".enabledPlugins // .hooks // empty" "$OLDMF" >/dev/null 2>&1'

echo "doctor checks the outerkit drop-in"
fresh
"$S" install >/dev/null
"$S" managed-install >/dev/null
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a fresh install passes" '[ "$code" -eq 0 ] && echo "$out" | grep -q "ok   managed settings force-enable khubaib@outerkit and carry CLAUDE.md"'
jq '.enabledPlugins["khubaib@outerkit"] = false' "$MF" >"$T/x.json" && cp "$T/x.json" "$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a plugin not force-enabled fails" '[ "$code" -ne 0 ] && echo "$out" | grep -q "does not force-enable khubaib@outerkit"'
"$S" managed-install >/dev/null
echo "new line" >>"$REPO/home/CLAUDE.md"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a stale claudeMd fails" '[ "$code" -ne 0 ] && echo "$out" | grep -q "claudeMd differs from home/CLAUDE.md"'
git -C "$REPO" checkout -q -- home/CLAUDE.md
cp "$MF" "$OLDMF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "the old drop-in name fails" '[ "$code" -ne 0 ] && echo "$out" | grep -q "50-outerkit-agent-guard.json is still there"'
rm "$OLDMF"
printf '{ broken' >"$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "an unparsable drop-in fails with the fix" '[ "$code" -ne 0 ] && echo "$out" | grep -q "not valid settings JSON"'

echo "update moves outerkit.lock to the latest release"
fresh
R="$T/remote.git"
git clone -q --bare "$REPO" "$R"
c1=$(git -C "$REPO" rev-parse HEAD)
git -C "$REPO" tag v1.0.0 && commit_repo && git -C "$REPO" tag -a v1.10.0 -m r && commit_repo && git -C "$REPO" tag v1.2.0
git -C "$REPO" push -q "$R" --tags
c10=$(git -C "$REPO" rev-parse "v1.10.0^{commit}")
export CLAUDE_LOG="$T/claude.log"
OUTERKIT_REMOTE="$R" "$S" update >/dev/null
check "the lock holds the highest version, not the last one sorted as text" '[ "$(jq -r .tag "$REPO/outerkit.lock")" = v1.10.0 ]'
check "an annotated tag locks its commit, not the tag object" '[ "$(jq -r .commit "$REPO/outerkit.lock")" = "$c10" ]'
check "it refreshes the marketplace, then the plugin" '[ "$(cat "$CLAUDE_LOG")" = "$(printf "plugin marketplace update outerkit\nplugin update khubaib@outerkit")" ]'
cp "$REPO/outerkit.lock" "$T/lock.before"
E="$T/empty.git"; git init -q --bare "$E"
out=$(OUTERKIT_REMOTE="$E" "$S" update 2>&1) && code=0 || code=$?
check "no tags: non-zero, says so, lock untouched" '[ "$code" -ne 0 ] && echo "$out" | grep -q "no vX.Y.Z tag" && cmp -s "$T/lock.before" "$REPO/outerkit.lock"'
out=$(OUTERKIT_REMOTE="$T/missing.git" "$S" update 2>&1) && code=0 || code=$?
check "unreachable remote: non-zero, lock untouched" '[ "$code" -ne 0 ] && echo "$out" | grep -q "couldn.t list tags" && cmp -s "$T/lock.before" "$REPO/outerkit.lock"'
unset CLAUDE_LOG

echo "doctor compares the installed plugin with outerkit.lock"
row() { printf '[{"id":"khubaib@outerkit","version":"%s","scope":"user","enabled":true}]' "$(echo "$1" | cut -c1-12)" >"$T/list.json"; }
export PLUGIN_LIST="$T/list.json"
row "$c10"
out=$("$S" doctor 2>&1) || true
check "on the lock: ok" 'echo "$out" | grep -q "ok   plugin khubaib@outerkit is on the locked release v1.10.0"'
row "$c1"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "behind the lock: FAIL with the fix" '[ "$code" -ne 0 ] && echo "$out" | grep -q "behind the locked release v1.10.0" && echo "$out" | grep -q "fix: .*setup update"'
row "$(git -C "$REPO" rev-parse HEAD)"
out=$("$S" doctor 2>&1) || true
check "ahead of the lock: a warning" 'echo "$out" | grep -q "warn plugin khubaib@outerkit is ahead of the locked release v1.10.0"'
rm "$REPO/outerkit.lock"
out=$("$S" doctor 2>&1) || true
check "no lock yet: a warning naming update" 'echo "$out" | grep -q "warn no outerkit.lock yet"'
unset PLUGIN_LIST

echo "repo-init opts a shared repo into outerkit"
fresh
W="$T/work"; git init -q "$W"
OPT='{"extraKnownMarketplaces":{"outerkit":{"source":{"source":"github","repo":"KhubaibQaiser/outerkit"}}},"enabledPlugins":{"khubaib@outerkit":true}}'
"$S" repo-init "$W" >/dev/null
check "a fresh repo gets exactly the opt-in" '[ "$(jq -S . "$W/.claude/settings.json")" = "$(echo "$OPT" | jq -S .)" ]'
cp "$W/.claude/settings.json" "$T/once.json"
"$S" repo-init "$W" >/dev/null
check "twice gives no diff" 'cmp -s "$T/once.json" "$W/.claude/settings.json"'
check "--check passes after init" '"$S" repo-init --check "$W" >/dev/null'
W2="$T/work2"; git init -q "$W2"; mkdir -p "$W2/.claude"
echo '{"hooks":{"Stop":[]},"enabledPlugins":{"other@market":true}}' >"$W2/.claude/settings.json"
out=$("$S" repo-init --check "$W2" 2>&1) && code=0 || code=$?
check "--check fails on a repo without it, naming the fix" '[ "$code" -ne 0 ] && echo "$out" | grep -q "setup repo-init"'
"$S" repo-init "$W2" >/dev/null
check "an existing file keeps its keys and gains the opt-in" 'jq -e ".hooks.Stop == [] and .enabledPlugins[\"other@market\"] == true and .enabledPlugins[\"khubaib@outerkit\"] == true" "$W2/.claude/settings.json" >/dev/null'
W3="$T/work3"; git init -q "$W3"; mkdir -p "$W3/.claude"; printf '{ broken' >"$W3/.claude/settings.json"
out=$("$S" repo-init "$W3" 2>&1) && code=0 || code=$?
check "broken JSON: refused, file untouched" '[ "$code" -ne 0 ] && echo "$out" | grep -q "settings.json is not valid JSON" && [ "$(cat "$W3/.claude/settings.json")" = "{ broken" ]'
mkdir -p "$T/plain"
out=$("$S" repo-init "$T/plain" 2>&1) && code=0 || code=$?
check "not a git repo: refused" '[ "$code" -ne 0 ] && echo "$out" | grep -q "not a git repo"'

echo "final review fixes"
fresh
W="$T/fix"; git init -q "$W"; mkdir -p "$W/.claude" "$W/sub"
printf '{ "a": ' >"$W/.claude/settings.json"
out=$("$S" repo-init "$W" 2>&1) || true
check "repo-init keeps jq's parse error" 'echo "$out" | grep -qi "parse error\|unfinished\|end of file"'
rm "$W/.claude/settings.json"
"$S" repo-init "$W/sub" >/dev/null
check "repo-init on a subfolder writes the repo root's file" '[ -f "$W/.claude/settings.json" ] && [ ! -e "$W/sub/.claude" ]'
check "repo-init writes mode 644" '[ "$(mode "$W/.claude/settings.json")" = 644 ]'
R="$T/remote.git"; git clone -q --bare "$REPO" "$R"; git -C "$REPO" tag v1.0.0; git -C "$REPO" push -q "$R" --tags
printf '#!/bin/sh\nexit 3\n' >"$T/bin/claude"
out=$(OUTERKIT_REMOTE="$R" "$S" update 2>&1) && code=0 || code=$?
check "update leaves no lock when the plugin refresh fails" '[ "$code" -ne 0 ] && [ ! -e "$REPO/outerkit.lock" ]'
stub_tools "$T/bin"
OUTERKIT_REMOTE="$R" "$S" update >/dev/null
check "the lock is mode 644" '[ "$(mode "$REPO/outerkit.lock")" = 644 ]'
printf '[{"id":"khubaib@outerkit","version":"abcdef123456","scope":"user","enabled":true}]' >"$T/list.json"
out=$(PLUGIN_LIST="$T/list.json" "$S" doctor 2>&1) || true
check "a commit this clone lacks warns to fetch, not FAIL" 'echo "$out" | grep -q "warn plugin khubaib@outerkit is on .*abcdef123456.* this clone doesn.t have. Run git -C"'
printf '[{"id":"khubaib@outerkit","version":"1.0.0","scope":"user","enabled":true}]' >"$T/list.json"
out=$(PLUGIN_LIST="$T/list.json" "$S" doctor 2>&1) || true
check "a non-hex version warns that it can't compare" 'echo "$out" | grep -q "warn .*version 1.0.0 is not a commit"'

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
check "the backup is not a .json file Claude Code would read" '[ -z "$(find "$M/managed-settings.d" -name "*.json" ! -name "50-outerkit.json")" ]'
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
check "a second uninstall is a no-op" '[ "$code" -eq 0 ] && <<<"$out" grep -q "isn.t installed"'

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
check "invalid JSON stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "not a JSON object"'
check "the invalid file is unchanged" '[ "$(cat "$MF")" = "{\"hooks\": " ]'
check "no guard copy is made" '[ ! -e "$M/agent-guard" ]'
echo '{"hooks": []}' >"$MF"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a hooks block of the wrong type stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "can.t merge into" && [ "$(cat "$MF")" = "{\"hooks\": []}" ]'
echo '{"hooks": {"PreToolUse": {}}}' >"$MF"
check "a PreToolUse that isn't a list stops it" '! "$S" managed-install >/dev/null 2>&1 && [ "$(jq -c . "$MF")" = "{\"hooks\":{\"PreToolUse\":{}}}" ]'
rm "$MF"
mkdir -p "$M/agent-guard"
echo mine >"$M/agent-guard/note"
check "an agent-guard folder it didn't make stops install" '! "$S" managed-install >/dev/null 2>&1 && [ "$(cat "$M/agent-guard/note")" = mine ]'
out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
check "and stops uninstall" '[ "$code" -ne 0 ] && <<<"$out" grep -q "wasn.t made by this setup" && [ -f "$M/agent-guard/note" ]'
check "a path with a single quote stops it" '! OUTERKIT_MANAGED_DIR="$T/it'"'"'s" "$S" managed-install >/dev/null 2>&1 && [ ! -e "$T/it'"'"'s" ]'
check "a relative path stops it" '! (cd "$T" && OUTERKIT_MANAGED_DIR=rel "$S" managed-install >/dev/null 2>&1) && [ ! -e "$T/rel" ]'

echo "managed-install uses only the system PATH"
fresh
mkdir -p "$T/evil"
printf '#!/bin/sh\ntouch "%s"\nexec %s "$@"\n' "$T/evil-ran" "$JQ" >"$T/evil/jq"
chmod +x "$T/evil/jq"
PATH="$T/evil:$PATH" "$S" managed-install >/dev/null
check "a jq earlier on the caller's PATH is not run" '[ ! -e "$T/evil-ran" ] && [ "$(ours)" = 2 ]'
fresh
mkdir -p "$T/nojq"
ln -s "$(command -v id)" "$T/nojq/id"
out=$(OUTERKIT_SYSTEM_PATH="$T/nojq" "$S" managed-install 2>&1) && code=0 || code=$?
check "no jq in the system PATH stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "jq not found in $T/nojq" && [ ! -e "$M" ]'

echo "managed-install copies only committed regular files"
fresh
out=$("$S" managed-install 2>&1)
check "names the commit and a clean tree" '<<<"$out" grep -q "installing agent-guard from commit $(git -C "$REPO" rev-parse HEAD) (working tree clean)"'
fresh
echo "note" >>"$REPO/README.md"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "other uncommitted changes are named but allowed" '[ "$code" -eq 0 ] && <<<"$out" grep -q "working tree has other uncommitted changes"'
fresh
echo "// local" >>"$REPO/agent-guard/guard.mjs"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "an uncommitted guard change stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "differs from commit .* Commit or stash" && [ ! -e "$M" ]'
fresh
git -C "$REPO" rm -q --cached agent-guard/run.sh
commit_repo
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "an untracked guard file stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "agent-guard/run.sh is not committed" && [ ! -e "$M" ]'
fresh
mv "$REPO/agent-guard/guard.mjs" "$T/guard.mjs"
ln -s "$T/guard.mjs" "$REPO/agent-guard/guard.mjs"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a symlinked guard file stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "agent-guard/guard.mjs is not a regular file" && [ ! -e "$M" ]'
fresh
rm -rf "$REPO/.git"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a folder that isn't a git checkout stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "is not a git checkout" && [ ! -e "$M" ]'

echo "managed-install checks folders that already exist"
fresh
mkdir -p "$M" "$T/elsewhere"
ln -s "$T/elsewhere" "$M/managed-settings.d"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a symlinked managed-settings.d stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "managed-settings.d is a symbolic link" && [ -z "$(ls -A "$T/elsewhere")" ]'
fresh
mkdir -p "$T/elsewhere" "$(dirname "$M")"
ln -s "$T/elsewhere" "$M"
check "a symlinked managed folder stops it" '! "$S" managed-install >/dev/null 2>&1 && [ -z "$(ls -A "$T/elsewhere")" ]'
fresh
mkdir -p "$M"
chmod 775 "$M"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a group-writable managed folder stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "writable by group or others" && [ ! -e "$M/managed-settings.d" ]'
fresh
mkdir -p "$M/managed-settings.d"
out=$(OUTERKIT_MANAGED_OWNER=4242 "$S" managed-install 2>&1) && code=0 || code=$?
check "a folder with another owner stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "is owned by uid $(id -u), not 4242" && [ ! -e "$M/agent-guard" ]'
fresh
mkdir -p "$M/managed-settings.d"
echo '{}' >"$T/target.json"
ln -s "$T/target.json" "$MF"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a symlinked drop-in file stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "is not a regular file" && [ "$(cat "$T/target.json")" = "{}" ]'
fresh
mkdir -p "$M" "$T/g"
ln -s "$T/g" "$M/agent-guard"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a symlinked agent-guard folder stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "agent-guard is a symbolic link" && [ -z "$(ls -A "$T/g")" ]'
fresh
mkdir -p "$(dirname "$M")"
echo "not a folder" >"$M"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a managed path that is a file stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "is not a directory" && [ "$(cat "$M")" = "not a folder" ]'

echo "managed-install sets the owner only on what it creates"
fresh
printf '#!/bin/sh\necho "$*" >>"%s"\n' "$T/chown.log" >"$T/rec-chown"
chmod +x "$T/rec-chown"
OUTERKIT_CHOWN="$T/rec-chown" "$S" managed-install >/dev/null
check "the new folders get it" 'grep -qx "0:0 $M" "$T/chown.log" && grep -qx "0:0 $M/managed-settings.d" "$T/chown.log"'
check "the guard copy gets it, file by file" 'grep -q "^0:0 $M/.agent-guard.new-[^ /]* .*/run.sh .*/guard.mjs .*/installed-by-outerkit$" "$T/chown.log"'
check "the drop-in file gets it" 'grep -q "^0:0 $M/managed-settings.d/.50-outerkit.json.tmp-" "$T/chown.log"'
check "never recursively" '! grep -qE -- "(^| )-R( |$)" "$T/chown.log"'
echo '{}' >"$M/managed-settings.d/10-other.json"
chmod 600 "$M/managed-settings.d/10-other.json"
: >"$T/chown.log"
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
commit_repo
OUTERKIT_CHOWN="$T/rec-chown" "$S" managed-install >/dev/null
check "a re-install leaves folders it didn't create in this run" '! grep -qx "0:0 $M" "$T/chown.log" && ! grep -qx "0:0 $M/managed-settings.d" "$T/chown.log"'
check "a re-install leaves other files alone" '! grep -q "10-other" "$T/chown.log" && [ "$(mode "$M/managed-settings.d/10-other.json")" = 600 ]'

echo "managed-install puts the old copy back when the swap fails"
fresh
"$S" managed-install >/dev/null
cp "$M/agent-guard/guard.mjs" "$T/old-guard.mjs"
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
commit_repo
mkdir -p "$T/fakemv"
printf '#!/bin/sh\ncase "$1" in *.agent-guard.new-*) exit 1 ;; esac\nexec /bin/mv "$@"\n' >"$T/fakemv/mv"
chmod +x "$T/fakemv/mv"
out=$(OUTERKIT_SYSTEM_PATH="$T/fakemv:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install 2>&1) && code=0 || code=$?
check "it stops and says the old copy is back" '[ "$code" -ne 0 ] && <<<"$out" grep -q "The old copy is back"'
check "the old copy is in place" 'cmp -s "$T/old-guard.mjs" "$M/agent-guard/guard.mjs" && [ -f "$M/agent-guard/installed-by-outerkit" ]'
check "no temp copy is left" '[ -z "$(find "$M" -name ".agent-guard.*")" ]'

echo "managed errors name their step once"
fresh
mkdir -p "$M/managed-settings.d"
echo '{' >"$MF"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "invalid JSON gives one message" '[ "$code" -ne 0 ] && [ "$(echo "$out" | grep -c "^setup:")" = 1 ]'
echo '{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":5}]}]}}' >"$MF"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a command that isn't a string is named" '[ "$code" -ne 0 ] && <<<"$out" grep -q "command is not a string" && [ "$(echo "$out" | grep -c "^setup:")" = 1 ]'
if [ "$(id -u)" -ne 0 ]; then
  fresh
  "$S" managed-install >/dev/null
  chmod 000 "$M/agent-guard/installed-by-outerkit"
  out=$("$S" managed-install 2>&1) && code=0 || code=$?
  check "an unreadable marker stops install with its step" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step marker: couldn.t read"'
  out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
  check "and stops uninstall" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step marker" && [ -e "$MF" ]'
  chmod 644 "$M/agent-guard/installed-by-outerkit"
fi

echo "doctor compares the entries and checks owner, links and node"
fresh
"$S" install >/dev/null
"$S" managed-install >/dev/null
jq '.hooks.PreToolUse[0].hooks[0].timeout = 99' "$MF" >"$T/s.json" && cp "$T/s.json" "$MF"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a changed timeout is stale" '[ "$code" -ne 0 ] && <<<"$out" grep -q "differ from what this version writes"'
jq 'del(.hooks.PreToolUse[1].hooks[0].onFailure) | .hooks.PreToolUse[0].hooks[0].timeout = 10' "$MF" >"$T/s.json" && cp "$T/s.json" "$MF"
check "a missing onFailure is stale" '! "$S" doctor >/dev/null 2>&1'
"$S" managed-install >/dev/null
check "a re-install fixes it" '"$S" doctor >/dev/null'
out=$(OUTERKIT_MANAGED_OWNER=4242 "$S" doctor 2>&1) && code=0 || code=$?
check "another owner fails" '[ "$code" -ne 0 ] && <<<"$out" grep -q "is owned by uid $(id -u), not 4242"'
rm "$M/agent-guard/run.sh"
ln -s "$REPO/agent-guard/run.sh" "$M/agent-guard/run.sh"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a symlink in the copy fails" '[ "$code" -ne 0 ] && <<<"$out" grep -q "run.sh is a symbolic link"'
check "a node this user can change is a warning" '<<<"$out" grep -q "warn the guard runs node at $T/bin/node, which this user can change"'
if [ "$(id -u)" -ne 0 ]; then
  chmod 555 "$T/bin/node" "$T/bin"
  out=$("$S" doctor 2>&1) || true # only the node line matters here
  check "a node this user can't change is ok" '<<<"$out" grep -q "ok   the guard runs node at $T/bin/node"'
  chmod 755 "$T/bin"
fi

echo "managed-uninstall keeps folders that existed before"
fresh
mkdir -p "$M/managed-settings.d"
"$S" managed-install >/dev/null
"$S" managed-uninstall >/dev/null
check "the empty folders stay" '[ -d "$M/managed-settings.d" ] && [ -z "$(ls -A "$M/managed-settings.d")" ]'

echo "the marker is kept across a re-install"
fresh
"$S" managed-install >/dev/null
cp "$M/agent-guard/installed-by-outerkit" "$T/marker"
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
commit_repo
"$S" managed-install >/dev/null
check "same created lines after the copy is replaced" 'cmp -s "$T/marker" "$M/agent-guard/installed-by-outerkit" && grep -qx "created ." "$T/marker"'
"$S" managed-uninstall >/dev/null
check "so uninstall still removes the folders it made" '[ ! -e "$M" ]'

echo "managed-install runs no program the repo's git config names"
fresh
printf '#!/bin/sh\ntouch "%s"\nexit 1\n' "$T/fsmon-ran" >"$T/fsmon"
chmod +x "$T/fsmon"
git -C "$REPO" config core.fsmonitor "$T/fsmon"
git -C "$REPO" config core.hooksPath "$T/hooks"
mkdir -p "$T/hooks"
cp "$T/fsmon" "$T/hooks/post-index-change"
# An old mtime makes git status refresh the index, which runs the post-index-change hook.
touch -t 202001010000 "$REPO/agent-guard/run.sh"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "the filesystem monitor and hooks don't run" '[ "$code" -eq 0 ] && [ ! -e "$T/fsmon-ran" ]'

echo "managed-install checks the bytes against the commit"
fresh
echo "// local" >>"$REPO/agent-guard/guard.mjs"
git -C "$REPO" update-index --assume-unchanged agent-guard/guard.mjs
check "git itself reports the file unchanged" '[ -z "$(git -C "$REPO" status --porcelain)" ]'
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a changed file marked assume-unchanged stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "guard.mjs differs from commit" && [ ! -e "$M" ]'
fresh
git -C "$REPO" config filter.swap.clean "sed s/a/b/"
git -C "$REPO" config filter.swap.smudge "sed s/b/a/"
echo "agent-guard/* filter=swap" >"$REPO/.gitattributes"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a filter in the repo config doesn't change what is copied" '[ "$code" -eq 0 ] && cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs"'

echo "managed commands use the fixed PATH from the start"
fresh
mkdir -p "$T/fk"
for t in id uname dirname; do
  printf '#!/bin/sh\ntouch "%s"\nexec /usr/bin/env -i PATH=/usr/bin:/bin %s "$@"\n' "$T/fk-$t-ran" "$t" >"$T/fk/$t"
  chmod +x "$T/fk/$t"
done
PATH="$T/fk:$PATH" "$S" managed-install >/dev/null
PATH="$T/fk:$PATH" "$S" managed-uninstall >/dev/null
check "id, uname and dirname from the caller's PATH never run" '[ -z "$(find "$T" -maxdepth 1 -name "fk-*-ran")" ]'

echo "the test-only settings need the test folder"
fresh
"$S" install >/dev/null
mkdir -p "$T/rec"
printf '#!/bin/sh\nenv | grep "^OUTERKIT_" >"%s" || :\necho Darwin\n' "$T/rec-env" >"$T/rec/uname"
chmod +x "$T/rec/uname"
unset OUTERKIT_MANAGED_DIR
out=$(PATH="$T/rec:$PATH" OUTERKIT_MANAGED_OWNER=4242 OUTERKIT_SYSTEM_PATH="$T/rec" OUTERKIT_CHOWN=/bin/echo "$S" doctor 2>&1) || : # only the lines below matter
check "doctor uses the real folder and owner" '<<<"$out" grep -q "Managed guard (/Library/Application Support/ClaudeCode, owner uid 0)"'
check "and drops the test-only settings" '[ -f "$T/rec-env" ] && [ ! -s "$T/rec-env" ]'
mkdir -p "$T/sp"
printf '#!/bin/sh\ntouch "%s"\nexit 1\n' "$T/sp-ran" >"$T/sp/uname"
cp "$T/sp/uname" "$T/sp/id"
chmod +x "$T/sp/uname" "$T/sp/id"
OUTERKIT_SYSTEM_PATH="$T/sp" "$S" managed-install >/dev/null 2>&1 || : # it refuses either way; only sp-ran matters
check "the system PATH setting is ignored" '[ ! -e "$T/sp-ran" ]'
fresh
mkdir -p "$T/root"
printf '#!/bin/sh\necho 0\n' >"$T/root/id"
chmod +x "$T/root/id"
out=$(OUTERKIT_SYSTEM_PATH="$T/root:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install 2>&1) && code=0 || code=$?
check "the test folder is refused when running as root" '[ "$code" -ne 0 ] && <<<"$out" grep -q "refused when running as root" && [ ! -e "$M" ]'

echo "managed steps stop on a failed call"
fresh
mkdir -p "$T/nochmod"
printf '#!/bin/sh\nexit 1\n' >"$T/nochmod/chmod"
chmod +x "$T/nochmod/chmod"
out=$(OUTERKIT_SYSTEM_PATH="$T/nochmod:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install 2>&1) && code=0 || code=$?
check "a failed chmod on a new managed folder stops install" '[ "$code" -ne 0 ] && <<<"$out" grep -qx "setup: step folders: couldn.t set the mode of $M" && [ ! -e "$MF" ]'
NOCHMOD="$T/nochmod:/usr/bin:/bin:/usr/sbin:/sbin"
fresh
mkdir -p "$M"
out=$(OUTERKIT_SYSTEM_PATH="$NOCHMOD" "$S" managed-install 2>&1) && code=0 || code=$?
check "on a new managed-settings.d" '[ "$code" -ne 0 ] && <<<"$out" grep -qx "setup: step folders: couldn.t set the mode of $M/managed-settings.d"'
fresh
mkdir -p "$M/managed-settings.d"
out=$(OUTERKIT_SYSTEM_PATH="$NOCHMOD" "$S" managed-install 2>&1) && code=0 || code=$?
check "on the guard copy folder" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step copy: couldn.t set the mode of .* and run.sh" && [ ! -e "$M/agent-guard" ]'
mkdir -p "$T/no644"
printf '#!/bin/sh
[ "$1" = 644 ] && exit 1
exec /bin/chmod "$@"
' >"$T/no644/chmod"
chmod +x "$T/no644/chmod"
out=$(OUTERKIT_SYSTEM_PATH="$T/no644:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install 2>&1) && code=0 || code=$?
check "on the guard files" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step copy: couldn.t set the mode of guard.mjs and the marker" && [ ! -e "$M/agent-guard" ]'
"$S" managed-install >/dev/null
jq '.hooks.PreToolUse[0].hooks[0].timeout = 99' "$MF" >"$T/s.json" && cp "$T/s.json" "$MF"
out=$(OUTERKIT_SYSTEM_PATH="$NOCHMOD" "$S" managed-install 2>&1) && code=0 || code=$?
check "on the drop-in file" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step write: couldn.t set the mode" && [ "$(jq ".hooks.PreToolUse[0].hooks[0].timeout" "$MF")" = 99 ]'
fresh
"$S" managed-install >/dev/null
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
commit_repo
mkdir -p "$M/.agent-guard.old-$$" "$M/.agent-guard.new-$$" "$M/.agent-guard.old-1" "$M/.agent-guard.new-1"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "folders left by an earlier run don't receive the copy" '[ "$code" -eq 0 ] && [ -d "$M/.agent-guard.old-1" ] && [ -d "$M/.agent-guard.new-1" ] && cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs" && [ -z "$(find "$M/.agent-guard.old-1" "$M/.agent-guard.new-1" "$M/.agent-guard.old-$$" "$M/.agent-guard.new-$$" -mindepth 1)" ]'
chmod 775 "$M/agent-guard"
echo "// again" >>"$REPO/agent-guard/guard.mjs"
commit_repo
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "an agent-guard folder others can write is not replaced" '[ "$code" -ne 0 ] && <<<"$out" grep -q "agent-guard is writable by group or others" && ! cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs"'
fresh
"$S" managed-install >/dev/null
rm -rf "$M/managed-settings.d"
out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
check "uninstall copes with a vanished managed-settings.d" '[ "$code" -eq 0 ] && [ ! -e "$M" ]'

echo "doctor reports a managed path that is not a regular file"
fresh
"$S" install >/dev/null
"$S" managed-install >/dev/null
rm "$M/agent-guard/guard.mjs"
mkdir "$M/agent-guard/guard.mjs"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "a folder in place of guard.mjs fails" '[ "$code" -ne 0 ] && <<<"$out" grep -q "guard.mjs is not a regular file"'

echo "managed-install repairs a copy with the right bytes but the wrong mode"
fresh
"$S" install >/dev/null
"$S" managed-install >/dev/null
chmod 666 "$M/agent-guard/guard.mjs"
check "doctor fails on it" '! "$S" doctor >/dev/null 2>&1'
"$S" managed-install >/dev/null
check "a re-run repairs guard.mjs" '[ "$(mode "$M/agent-guard/guard.mjs")" = 644 ] && "$S" doctor >/dev/null'
chmod 644 "$M/agent-guard/run.sh"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails on a run.sh that isn't executable" '[ "$code" -ne 0 ] && <<<"$out" grep -q "run.sh is not executable"'
"$S" managed-install >/dev/null
check "a re-run repairs run.sh" '[ "$(mode "$M/agent-guard/run.sh")" = 755 ] && "$S" doctor >/dev/null'
chmod 600 "$M/agent-guard/guard.mjs"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails on a guard.mjs others can't read" '[ "$code" -ne 0 ] && <<<"$out" grep -q "guard.mjs has mode 600, not 644"'
"$S" managed-install >/dev/null
check "a re-run repairs it" '[ "$(mode "$M/agent-guard/guard.mjs")" = 644 ] && "$S" doctor >/dev/null'
chmod 700 "$M/agent-guard"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails on a guard folder others can't enter" '[ "$code" -ne 0 ] && <<<"$out" grep -q "agent-guard has mode 700, not 755"'
"$S" managed-install >/dev/null
check "a re-run repairs the folder" '[ "$(mode "$M/agent-guard")" = 755 ] && "$S" doctor >/dev/null'

echo "managed-install reads the hook entries from the commit"
fresh
jq '.hooks.PreToolUse[0].hooks[0].timeout = 99' "$REPO/home/settings.json" >"$T/s.json" && cp "$T/s.json" "$REPO/home/settings.json"
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "an uncommitted home/settings.json edit stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step source: home/settings.json differs from commit" && [ ! -e "$M" ]'
jq '.hooks.PreToolUse[0].hooks[0].timeout = "10"' "$REPO/home/settings.json" >"$T/s.json" && cp "$T/s.json" "$REPO/home/settings.json"
commit_repo
out=$("$S" managed-install 2>&1) && code=0 || code=$?
check "a timeout that isn't a number stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step entries: .* timeout that isn.t a number" && [ ! -e "$MF" ]'

echo "managed-install stops when git status fails"
fresh
mkdir -p "$T/gitfail"
printf '#!/bin/sh\nfor a; do [ "$a" = status ] && exit 1; done\nexec %s "$@"\n' "$GIT" >"$T/gitfail/git"
chmod +x "$T/gitfail/git"
out=$(OUTERKIT_SYSTEM_PATH="$T/gitfail:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install 2>&1) && code=0 || code=$?
check "it names the step" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step source: git status failed" && [ ! -e "$M" ]'
printf '#!/bin/sh\nfor a; do [ "$a" = rev-parse ] && { echo "HEAD:x"; exit 0; }; done\nexec %s "$@"\n' "$GIT" >"$T/gitfail/git"
out=$(OUTERKIT_SYSTEM_PATH="$T/gitfail:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install 2>&1) && code=0 || code=$?
check "a commit id that isn't hex stops it" '[ "$code" -ne 0 ] && <<<"$out" grep -q "isn.t hex" && [ ! -e "$M" ]'

echo "managed-install stops when chown fails"
fresh
out=$(OUTERKIT_CHOWN=/usr/bin/false "$S" managed-install 2>&1) && code=0 || code=$?
check "it names the step and writes no settings" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step owner: couldn.t set the owner" && [ ! -e "$MF" ]'

echo "a failed rmdir is reported"
fresh
"$S" managed-install >/dev/null
echo "// changed" >>"$REPO/agent-guard/guard.mjs"
commit_repo
mkdir -p "$T/fk2"
printf '#!/bin/sh\ncase "$1" in *.agent-guard.new-*) exit 1 ;; esac\nexec /bin/mv "$@"\n' >"$T/fk2/mv"
printf '#!/bin/sh\nexit 1\n' >"$T/fk2/rmdir"
chmod +x "$T/fk2/mv" "$T/fk2/rmdir"
FK2="$T/fk2:/usr/bin:/bin:/usr/sbin:/sbin"
out=$(OUTERKIT_SYSTEM_PATH="$FK2" "$S" managed-install 2>&1) && code=0 || code=$?
check "after putting the old copy back" '[ "$code" -ne 0 ] && <<<"$out" grep -q "step copy: couldn.t remove .*agent-guard.old-"'
fresh
"$S" managed-install >/dev/null
out=$(OUTERKIT_SYSTEM_PATH="$FK2" "$S" managed-uninstall 2>&1) && code=0 || code=$?
check "on managed-settings.d" '[ "$code" -ne 0 ] && <<<"$out" grep -qx "setup: step remove: couldn.t remove $M/managed-settings.d"'
fresh
"$S" managed-install >/dev/null
mkdir -p "$T/fk3"
printf '#!/bin/sh\ncase "$1" in *managed-settings.d) exec /bin/rmdir "$1" ;; esac\nexit 1\n' >"$T/fk3/rmdir"
chmod +x "$T/fk3/rmdir"
out=$(OUTERKIT_SYSTEM_PATH="$T/fk3:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-uninstall 2>&1) && code=0 || code=$?
check "on the managed folder" '[ "$code" -ne 0 ] && <<<"$out" grep -qx "setup: step remove: couldn.t remove $M"'

echo "managed-install removes its temp source folder"
fresh
mkdir -p "$T/mt"
printf '#!/bin/sh\nd=$(/usr/bin/mktemp "$@") || exit 1\necho "$d" >>"%s"\necho "$d"\n' "$T/mktemp.log" >"$T/mt/mktemp"
chmod +x "$T/mt/mktemp"
mkdir -p "$T/caller-tmp"
TMPDIR="$T/caller-tmp" OUTERKIT_SYSTEM_PATH="$T/mt:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install >/dev/null
gone() { [ -s "$T/mktemp.log" ] && while IFS= read -r d; do [ ! -e "$d" ] || return 1; done <"$T/mktemp.log"; }
check "on success" 'gone'
check "and not in the caller's TMPDIR" '[ -z "$(ls -A "$T/caller-tmp")" ] && ! grep -q caller-tmp "$T/mktemp.log"'
: >"$T/mktemp.log"
echo "// local" >>"$REPO/agent-guard/guard.mjs"
OUTERKIT_SYSTEM_PATH="$T/mt:/usr/bin:/bin:/usr/sbin:/sbin" "$S" managed-install >/dev/null 2>&1 && code=0 || code=$?
check "on failure" '[ "$code" -ne 0 ] && gone'

echo "managed-install runs git with a cleared environment"
fresh
mkdir -p "$T/other"
git -C "$T/other" -c init.defaultBranch=main init -q
mkdir -p "$T/other/agent-guard"
echo other >"$T/other/agent-guard/guard.mjs"
git -C "$T/other" add -A
git -C "$T/other" -c user.name=test -c user.email=test@example.invalid commit -qm other
out=$(GIT_DIR="$T/other/.git" GIT_WORK_TREE="$T/other" "$S" managed-install 2>&1) && code=0 || code=$?
check "a GIT_DIR in the caller's environment is ignored" '[ "$code" -eq 0 ] && cmp -s "$REPO/agent-guard/guard.mjs" "$M/agent-guard/guard.mjs"'

echo "managed-install reads git as the sudo caller"
fresh
mkdir -p "$T/fs"
printf '#!/bin/sh\necho "$*" >>"%s"\nwhile [ "$1" != -- ]; do shift; done\nshift\nexec "$@"\n' "$T/sudo.log" >"$T/fs/sudo"
chmod +x "$T/fs/sudo"
FS="$T/fs:/usr/bin:/bin:/usr/sbin:/sbin"
for u in "" 0 abc; do
  out=$(SUDO_UID=$u OUTERKIT_SUDO=1 OUTERKIT_SYSTEM_PATH="$FS" "$S" managed-install 2>&1) && code=0 || code=$?
  check "SUDO_UID '$u' is refused" '[ "$code" -ne 0 ] && <<<"$out" grep -q "run it with sudo from your own account" && [ ! -e "$M" ] && [ ! -e "$T/sudo.log" ]'
done
SUDO_UID=$(id -u) OUTERKIT_SUDO=1 OUTERKIT_SYSTEM_PATH="$FS" "$S" managed-install >/dev/null
check "git runs through sudo as that uid with a cleared environment" '[ "$(ours)" = 2 ] && [ -s "$T/sudo.log" ] && ! grep -v "^-n -u #$(id -u) -- env -i PATH=" "$T/sudo.log"'

echo "the root check comes before anything runs"
# No match leaves a line number empty, which the check below reports as a failure.
euid_line=$(grep -n '^if \[ "\$EUID" -eq 0 \]; then$' "$S" | head -1 | cut -d: -f1) || euid_line=""
path_line=$(grep -n '^ *PATH=' "$S" | head -1 | cut -d: -f1) || path_line=""
check "setup tests EUID before it sets PATH" '[ -n "$euid_line" ] && [ -n "$path_line" ] && [ "$euid_line" -lt "$path_line" ]'

echo "the managed command is shown as sudo /bin/bash"
check "setup starts with #!/bin/bash" '[ "$(head -1 "$S")" = "#!/bin/bash" ]'
fresh
"$S" install >/dev/null
out=$("$S" doctor 2>&1) || : # only the hint matters
check "doctor's install hint" '<<<"$out" grep -q "To install: sudo /bin/bash $REPO/setup managed-install"'
"$S" managed-install >/dev/null
rm "$MF"
out=$("$S" doctor 2>&1) || : # only the fix line matters
check "doctor's fix hint" '<<<"$out" grep -q "fix: sudo /bin/bash $REPO/setup managed-install"'

echo "managed-install without root"
fresh
unset OUTERKIT_MANAGED_DIR
if [ "$(id -u)" -eq 0 ]; then
  echo "  skip running as root, so this would write to the real system folder"
else
  out=$("$S" managed-install 2>&1) && code=0 || code=$?
  if [ "$(uname -s)" = Darwin ]; then
    check "refuses and names sudo /bin/bash" '[ "$code" -ne 0 ] && <<<"$out" grep -q "needs root. Run: sudo /bin/bash $REPO/setup managed-install"'
  else
    check "refuses, macOS only" '[ "$code" -ne 0 ] && <<<"$out" grep -q "supports macOS only"'
  fi
  out=$("$S" managed-uninstall 2>&1) && code=0 || code=$?
  check "uninstall refuses too" '[ "$code" -ne 0 ]'
fi

echo "the plugin and marketplace files"
PL="$SRC/plugins/khubaib"
MK="$SRC/.claude-plugin/marketplace.json"
check "marketplace.json has name, owner.name and one plugin entry with name and source" 'jq -e ".name == \"outerkit\" and (.owner.name | length > 0) and (.plugins | length == 1) and .plugins[0].name == \"khubaib\" and .plugins[0].source == \"./plugins/khubaib\"" "$MK" >/dev/null'
check "the entry has a category and tags" 'jq -e ".plugins[0] | (.category | type == \"string\") and (.tags | type == \"array\")" "$MK" >/dev/null'
check "plugin.json is valid and named khubaib, as in the entry" 'jq -e ".name == \"khubaib\"" "$PL/.claude-plugin/plugin.json" >/dev/null'
check "the entry source folder holds the manifest" '[ -d "$SRC/$(jq -r ".plugins[0].source" "$MK")/.claude-plugin" ]'
check "hooks.json wraps the events in a hooks key" 'jq -e ".hooks | keys == [\"PostToolUse\", \"PreToolUse\", \"Stop\", \"SubagentStart\", \"UserPromptSubmit\"]" "$PL/hooks/hooks.json" >/dev/null'
check "hooks.json names exactly fifteen commands, each through the quoted plugin root" '[ "$(jq -r ".hooks[][].hooks[].command" "$PL/hooks/hooks.json" | grep -c "\"\${CLAUDE_PLUGIN_ROOT}/\(skills\|lib\)/.*\.mjs\"")" = 15 ] && [ "$(jq "[.hooks[][].hooks[]] | length" "$PL/hooks/hooks.json")" = 15 ]'
check "the Stop hooks are summary-block then ask-via-tool, with no matcher" 'jq -e ".hooks.Stop | length == 1 and (.[0] | has(\"matcher\") | not) and ([.[0].hooks[].command | test(\"summary-block\\\\.mjs\") , test(\"ask-via-tool\\\\.mjs\")] | . == [true,false,false,true])" "$PL/hooks/hooks.json" >/dev/null'
check "each commit gate runs on git commands and blocks when it fails" 'jq -e ".hooks.PreToolUse | length == 2 and .[0].matcher == \"Bash\" and (.[0].hooks | all(.if == \"Bash(git *)\" and .onFailure == \"block\" and (.command | endswith(\"--commit-hook\"))))" "$PL/hooks/hooks.json" >/dev/null'
check "the ask-evidence guard runs before AskUserQuestion and does not block on its own failure" 'jq -e ".hooks.PreToolUse[1] | .matcher == \"AskUserQuestion\" and (.hooks | length == 1) and (.hooks[0].command | test(\"adhd-replies/scripts/ask-evidence\\\\.mjs\")) and (.hooks[0] | has(\"onFailure\") | not)" "$PL/hooks/hooks.json" >/dev/null'
check "the router hooks have no matcher and no blocking shape" 'jq -e "[.hooks.UserPromptSubmit, .hooks.SubagentStart] | all(length == 1 and (.[0] | has(\"matcher\") | not) and .[0].hooks[0].type == \"command\")" "$PL/hooks/hooks.json" >/dev/null'
check "the plugin carries the nine commands and twelve skills" '[ "$(cd "$PL" && ls commands | tr "\n" " ")" = "audit.md react-cleanup.md share-progress.md ship-pr.md skill-add.md skill-remove.md skills-refresh.md skills.md ui-check.md " ] && [ "$(cd "$PL" && ls skills | tr "\n" " ")" = "adhd-replies backend-quality-bar design-doc engineering-principles fe-quality-bar learn no-workarounds postgres-quality-bar pr-pipeline react-practices ship-readiness-audit skill-router " ]'
check "skill-add and skill-remove check arguments, quote them, ask first and name the clean-up" '( for f in skill-add skill-remove; do c="$PL/commands/$f.md"; grep -q "Check the arguments before you compose any shell command" "$c" && grep -qF "^[a-z0-9][a-z0-9-]*(:[a-z0-9][a-z0-9-]*)?\$" "$c" && grep -q "write each argument inside single quotes" "$c" && grep -q "Stop and ask for an explicit go-ahead" "$c" && grep -q "Without a clear yes, change nothing" "$c" && grep -q "rm -rf -- .<tmp>." "$c" && grep -q "never through a variable or a wildcard" "$c" && grep -q "pushed but no PR was opened" "$c" || { echo "missing in $f"; exit 1; }; done )'
check "the inventory names only khubaib skills that exist" '( for n in $(jq -r ".skills[].name | select(startswith(\"khubaib:\")) | sub(\"khubaib:\"; \"\")" "$PL/skill-inventory.json"); do [ -f "$PL/skills/$n/SKILL.md" ] || { echo "missing $n"; exit 1; }; done )'
check "workflow-ask runs on a prompt and on a subagent start" 'jq -e "[.hooks.UserPromptSubmit, .hooks.SubagentStart] | all(any(.[].hooks[]; .command | endswith(\"/lib/workflow-ask.mjs\\\" --tool claude\")))" "$PL/hooks/hooks.json" >/dev/null'
check "every hook script path names the plugin root and exists" '( for c in $(jq -r ".hooks[][].hooks[].command" "$PL/hooks/hooks.json" | grep -o "CLAUDE_PLUGIN_ROOT}/[^\"]*mjs"); do [ -f "$PL/${c#CLAUDE_PLUGIN_ROOT\}/}" ] || exit 1; done )'
check "the guard hooks stay in home/settings.json" 'jq -e ".hooks | keys == [\"PreToolUse\"]" "$SRC/home/settings.json" >/dev/null'

echo "the docs name only skills and commands that exist"
names=$(grep -rhoE "/khubaib:[a-z-]+" "$SRC/README.md" "$SRC/docs/SPEC.md" | sort -u | sed 's#/khubaib:##')
check "docs name at least one command" '[ -n "$names" ]'
check "each /khubaib:<name> is a command or a skill" '( for n in $names; do [ -f "$PL/commands/$n.md" ] || [ -f "$PL/skills/$n/SKILL.md" ] || { echo "missing $n"; exit 1; }; done )'
check "each skill folder holds a SKILL.md named like the folder" '( for d in "$PL"/skills/*/; do n=$(basename "$d"); [ "$(sed -n "s/^name: //p" "$d/SKILL.md" | head -1)" = "$n" ] || { echo "bad $n"; exit 1; }; done )'
check "each command and skill reference to a khubaib skill resolves" '( for n in $(grep -rhoE "khubaib:[a-z-]+" "$PL" | sort -u | sed "s/khubaib://"); do [ -f "$PL/skills/$n/SKILL.md" ] || [ -f "$PL/commands/$n.md" ] || { echo "missing $n"; exit 1; }; done )'
check "no bare skill or command name in a skill or command (use khubaib:<name>)" '( bare=$(for f in "$PL"/skills/*/SKILL.md "$PL"/commands/*.md; do
    sed -E "/^name: /d; /^# /d" "$f" | sed -E "s#khubaib:[a-z-]+##g; s#skills/[a-z-]+##g; s#[a-z-]+\.mjs##g" | grep -nwE "adhd-replies|backend-quality-bar|fe-quality-bar|no-workarounds|postgres-quality-bar|pr-pipeline|react-practices|ship-readiness-audit|share-progress|ship-pr|ui-check|skill-router|skill-add|skill-remove|skills-refresh" | sed "s#^#$f:#"
  done); [ -z "$bare" ] || { echo "$bare"; exit 1; } )'

echo "no file still uses an old khubaib- name"
# Allow-list: this file, and README.md and docs/SPEC.md on the lines that describe the move. setup
# names the old paths it cleans up. Add a line here if a history note must keep an old name.
old=$(cd "$SRC" && grep -rInE "khubaib-(audit|share-progress|ship-pr|ui-check|adhd-replies|react-practices)|home/(skills|commands)" . --exclude-dir=.git --exclude=run.sh --exclude=setup |
  grep -vE "^\./(README\.md|docs/SPEC\.md):[0-9]+:.*(stop working|home/skills|home/commands|old names)" || true)
check "no old name or old path in any file" '[ -z "$old" ] || { echo "$old"; false; }'

echo "the hook scripts run through a symlink and through a copy"
fresh
hookcmd() { jq -r ".hooks.$1[0].hooks[0].command" "$PL/hooks/hooks.json"; }
stop_in='{"stop_hook_active":false,"last_assistant_message":"1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12","cwd":"/"}'
# The folder names hold a space, so an unquoted ${CLAUDE_PLUGIN_ROOT} in hooks.json fails.
mkdir "$T/via copy"
cp -R "$PL" "$T/via copy/khubaib"
ln -s "$PL" "$T/via link"
for how in "via copy/khubaib" "via link"; do
  root="$T/$how"
  export CLAUDE_PLUGIN_ROOT="$root"
  out=$(echo "$stop_in" | PATH="$NODE_BIN:$PATH" sh -c "$(hookcmd Stop)") || out=FAILED
  check "summary-block sends a long reply back via $how" '[ "$(echo "$out" | jq -r .hookSpecificOutput.hookEventName 2>/dev/null)" = Stop ]'
  mkdir -p "$T/proj-$$"
  echo '{"dependencies":{"react":"1"}}' >"$T/proj-$$/package.json"
  printf 'export function A() { return <p className="w-[1px]" />; }\n' >"$T/proj-$$/a.tsx"
  call=$(jq -n --arg f "$T/proj-$$/a.tsx" --arg c "$T/proj-$$" '{cwd:$c,tool_name:"Write",tool_input:{file_path:$f},tool_response:{originalFile:null}}')
  echo "$call" | PATH="$NODE_BIN:$PATH" sh -c "$(hookcmd PostToolUse)" >/dev/null 2>"$T/rp.err" && code=0 || code=$?
  check "react-practices blocks an arbitrary value via $how" '[ "$code" -eq 2 ] && grep -q "tailwind-arbitrary" "$T/rp.err"'
  printf 'try { a(); } catch {}\n' >"$T/proj-$$/api.ts"
  call=$(jq -n --arg f "$T/proj-$$/api.ts" --arg c "$T/proj-$$" '{cwd:$c,tool_name:"Write",tool_input:{file_path:$f},tool_response:{originalFile:null}}')
  echo "$call" | PATH="$NODE_BIN:$PATH" sh -c "$(jq -r '.hooks.PostToolUse[0].hooks[] | select(.command | contains("backend-quality-bar")) | .command' "$PL/hooks/hooks.json")" >/dev/null 2>"$T/bq.err" && code=0 || code=$?
  check "backend-quality-bar blocks a swallowed error via $how" '[ "$code" -eq 2 ] && grep -q "swallowed-error" "$T/bq.err"'
  printf 'CREATE INDEX i ON users (email);\n' >"$T/proj-$$/0001.sql"
  call=$(jq -n --arg f "$T/proj-$$/0001.sql" --arg c "$T/proj-$$" '{cwd:$c,tool_name:"Write",tool_input:{file_path:$f},tool_response:{originalFile:null}}')
  echo "$call" | PATH="$NODE_BIN:$PATH" sh -c "$(jq -r '.hooks.PostToolUse[0].hooks[] | select(.command | contains("postgres-quality-bar")) | .command' "$PL/hooks/hooks.json")" >/dev/null 2>"$T/pq.err" && code=0 || code=$?
  check "postgres-quality-bar blocks an index built without CONCURRENTLY via $how" '[ "$code" -eq 2 ] && grep -q "index-not-concurrent" "$T/pq.err"'
  printf 'const a = x as any;\n' >"$T/proj-$$/nw.ts"
  call=$(jq -n --arg f "$T/proj-$$/nw.ts" --arg c "$T/proj-$$" '{cwd:$c,tool_name:"Write",tool_input:{file_path:$f},tool_response:{originalFile:null}}')
  echo "$call" | PATH="$NODE_BIN:$PATH" sh -c "$(jq -r '.hooks.PostToolUse[0].hooks[] | select(.command | contains("no-workarounds")) | .command' "$PL/hooks/hooks.json")" >/dev/null 2>"$T/nw.err" && code=0 || code=$?
  check "no-workarounds blocks an as any cast via $how" '[ "$code" -eq 2 ] && grep -q "no-workaround: as any" "$T/nw.err"'
  out=$(echo '{"hook_event_name":"PreToolUse","tool_name":"AskUserQuestion","cwd":"/","tool_input":{"questions":[{"question":"Merge it?","header":"Merge","options":[{"label":"Merge"},{"label":"Wait"}]}]}}' | PATH="$NODE_BIN:$PATH" sh -c "$(jq -r '.hooks.PreToolUse[] | select(.matcher == "AskUserQuestion") | .hooks[0].command' "$PL/hooks/hooks.json")") || out=FAILED
  check "ask-evidence sends back a question with no brief via $how" '[ "$(echo "$out" | jq -r .hookSpecificOutput.permissionDecision 2>/dev/null)" = deny ]'
  # The router: a stand-in claude lists this copy as the enabled khubaib plugin.
  export CLAUDE_PLUGIN_DATA="$T/data $how"
  mkdir -p "$T/r bin"
  jq -n --arg p "$root" '[{id:"khubaib@outerkit",version:"t",scope:"user",enabled:true,installPath:$p}]' >"$T/rows.json"
  printf '#!/bin/sh\ncat "%s"\n' "$T/rows.json" >"$T/r bin/claude"
  chmod +x "$T/r bin/claude"
  out=$(echo '{"hook_event_name":"UserPromptSubmit","prompt":"fix the react code"}' | PATH="$T/r bin:$NODE_BIN:$PATH" sh -c "$(hookcmd UserPromptSubmit)") || out=FAILED
  check "the router names the react skills on a prompt via $how" 'echo "$out" | jq -r .hookSpecificOutput.additionalContext 2>/dev/null | grep -q "^Skill router (react, coding): .*khubaib:react-practices, khubaib:fe-quality-bar, khubaib:no-workarounds, khubaib:engineering-principles\."'
  out=$(echo '{"hook_event_name":"SubagentStart","agent_id":"a","agent_type":"Explore"}' | PATH="$T/r bin:$NODE_BIN:$PATH" sh -c "$(hookcmd SubagentStart)") || out=FAILED
  check "the router gives a subagent the tags via $how" 'echo "$out" | jq -r .hookSpecificOutput.additionalContext 2>/dev/null | grep -q "Tags: ui: khubaib:fe-quality-bar; react: khubaib:react-practices, khubaib:fe-quality-bar; review-pr: khubaib:pr-pipeline"'
  unset CLAUDE_PLUGIN_DATA
done
unset CLAUDE_PLUGIN_ROOT

echo "install removes only its own old links"
fresh
mkdir -p "$HOME/.claude/skills/real-skill" "$HOME/.claude/skills/aaa-real" "$T/elsewhere/foreign" "$T/elsewhere/cmds"
echo mine >"$HOME/.claude/skills/real-skill/SKILL.md"
echo mine >"$HOME/.claude/skills/aaa-real/SKILL.md"
ln -s "$T/elsewhere/foreign" "$HOME/.claude/skills/foreign"
ln -s "$REPO/home/skills/pr-pipeline" "$HOME/.claude/skills/pr-pipeline"
ln -s "$REPO/home/skills/gone/../pr-pipeline" "$HOME/.claude/skills/tricky"
ln -s "$REPO/home/commands" "$HOME/.claude/commands"
out=$("$S" install 2>&1) || true
check "the old skill link is removed and printed" '[ ! -e "$HOME/.claude/skills/pr-pipeline" ] && [ ! -L "$HOME/.claude/skills/pr-pipeline" ] && <<<"$out" grep -q "removed old link ~/.claude/skills/pr-pipeline"'
check "the old commands link is removed and printed" '[ ! -L "$HOME/.claude/commands" ] && <<<"$out" grep -q "removed old link ~/.claude/commands"'
check "a real skill folder survives" '[ "$(cat "$HOME/.claude/skills/real-skill/SKILL.md")" = mine ]'
check "a real folder sorting before an old link doesn't stop the listing" '[ "$(cat "$HOME/.claude/skills/aaa-real/SKILL.md")" = mine ]'
check "a link pointing elsewhere survives" '[ "$(readlink "$HOME/.claude/skills/foreign")" = "$T/elsewhere/foreign" ]'
check "a link into the repo that is not a plain old link survives" '[ -L "$HOME/.claude/skills/tricky" ]'
check "the foreign folder it points to is untouched" '[ -d "$T/elsewhere/foreign" ]'
fresh
mkdir -p "$HOME/.claude/commands"
echo mine >"$HOME/.claude/commands/mine.md"
"$S" install >/dev/null 2>&1 || true
check "a real commands folder survives install" '[ "$(cat "$HOME/.claude/commands/mine.md")" = mine ]'
fresh
mkdir -p "$HOME/.claude" "$T/elsewhere/cmds"
ln -s "$T/elsewhere/cmds" "$HOME/.claude/commands"
"$S" install >/dev/null 2>&1 || true
check "a commands link pointing elsewhere survives install" '[ "$(readlink "$HOME/.claude/commands")" = "$T/elsewhere/cmds" ]'

echo "doctor and the plugin"
fresh
"$S" install >/dev/null
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor passes with the plugin unreadable and says how to check" '[ "$code" -eq 0 ] && <<<"$out" grep -q "claude plugin list" && <<<"$out" grep -q "claude plugin marketplace add KhubaibQaiser/outerkit"'
mkdir -p "$HOME/.claude/skills"
ln -s "$REPO/home/skills/pr-pipeline" "$HOME/.claude/skills/pr-pipeline"
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "doctor fails on an old link and names the fix" '[ "$code" -ne 0 ] && <<<"$out" grep -q "old link" && <<<"$out" grep -q "./setup install"'
rm "$HOME/.claude/skills/pr-pipeline"
claude_says() { printf '#!/bin/sh\ncat <<EOF\n%s\nEOF\n' "$1" >"$T/bin/claude"; chmod +x "$T/bin/claude"; }
claude_says '[]'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "not installed: a warning with the install commands, no failure" '[ "$code" -eq 0 ] && <<<"$out" grep -q "warn plugin khubaib@outerkit is not installed"'
claude_says '[{"id":"khubaib@outerkit","version":"abc","scope":"user","enabled":true,"installPath":"/x"}]'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "installed and enabled: ok" '[ "$code" -eq 0 ] && <<<"$out" grep -q "ok   plugin khubaib@outerkit is installed and enabled"'
claude_says '[{"id":"khubaib@outerkit","version":"abc","scope":"user","enabled":false,"installPath":"/x"}]'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "installed but disabled: fails with the enable command" '[ "$code" -ne 0 ] && <<<"$out" grep -q "claude plugin enable khubaib@outerkit"'
claude_says 'not json'
out=$("$S" doctor 2>&1) && code=0 || code=$?
check "unreadable output: warns, does not claim installed" '[ "$code" -eq 0 ] && <<<"$out" grep -q "couldn.t read the installed plugins"'
claude_says '[]'
rm "$REPO/plugins/khubaib/hooks/hooks.json"
check "doctor fails when the plugin hooks file is missing" '! "$S" doctor >/dev/null 2>&1'
fresh
"$S" install >/dev/null
rm "$REPO/.claude-plugin/marketplace.json"
check "doctor fails when the marketplace file is missing" '! "$S" doctor >/dev/null 2>&1'
echo '{"name":"outerkit","owner":{"name":"x"},"plugins":[]}' >"$REPO/.claude-plugin/marketplace.json"
check "doctor fails when the marketplace doesn't list khubaib" '! "$S" doctor >/dev/null 2>&1'

echo "uninstall also removes old links"
fresh
mkdir -p "$HOME/.claude"
ln -s "$REPO/home/commands" "$HOME/.claude/commands"
"$S" uninstall >/dev/null
check "the old commands link is gone" '[ ! -L "$HOME/.claude/commands" ]'

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
