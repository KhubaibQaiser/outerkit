# Managed Enforcement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make outerkit the main source on every machine where it's installed. One managed drop-in
force-enables the plugin and carries the guard hooks and CLAUDE.md, a lock keeps every machine on
one release with no sudo, and shared repos opt teammates in.

**Architecture:** Everything is in the bash `setup` script (bash 3.2, as today) and its
`tests/run.sh`, which run against a throwaway HOME and `OUTERKIT_MANAGED_DIR`. New code follows the
existing `managed_*` functions: build JSON with `jq`, validate it, back up, write.

**Tech Stack:** bash 3.2, jq, git, the `claude` CLI (stubbed in tests).

**Spec:** `docs/superpowers/specs/2026-12-04-managed-enforcement-design.md`

## Global Constraints

- macOS only for the managed layer, as `managed-install` is today.
- The drop-in name is `managed-settings.d/50-outerkit.json`. It replaces `50-outerkit-agent-guard.json`.
- The drop-in sets no `allowManagedHooksOnly` and no `strictKnownMarketplaces` (Khubaib, 2026-12-04).
- The drop-in's marketplace entry is unpinned. The release pin lives in the repo lock, so updates never need sudo.
- The plugin id is `khubaib@outerkit`. The marketplace is `outerkit`, with source `{"source":"github","repo":"KhubaibQaiser/outerkit"}`.
- Every write to the managed folder is validated with `jq` first and backed up, as `managed_write` does today.
- No secrets, local paths or usernames in the drop-in apart from the managed guard path it already uses.

## Review Focus

1. **A broken or half-written drop-in.** Claude Code refuses to start on a managed file that isn't
   valid JSON. Expect install to refuse to write invalid JSON and doctor to catch an unparsable file
   (tests in Tasks 2 and 3).
2. **Both drop-in names present after an upgrade.** That doubles the guard hooks. Expect install to
   remove the old file in the same run, with a backup (Task 2).
3. **`home/CLAUDE.md` holding quotes, backslashes or non-ASCII text.** Expect `claudeMd` to
   round-trip byte for byte through `jq --rawfile` (Task 2).
4. **`update` run offline, or with no tags on the remote.** Expect a non-zero exit with the cause,
   and the lock left untouched (Task 4).
5. **`repo-init` on a repo whose `.claude/settings.json` already has other plugins or broken JSON.**
   Expect a merge that keeps the other keys, and a refusal with the parse error on broken JSON (Task 5).

---

### Task 1: Docs first: ADR 0003 and SPEC updates

**Files:**
- Create: `docs/adr/0003-outerkit-main-source.md`
- Modify: `docs/SPEC.md` (the Decisions table rows Versions and Guard, the Commands table, and Three layers item 1)

**Interfaces:**
- Produces: the command names `./setup update`, `./setup repo-init <path>` and
  `./setup repo-init --check <path>`, and the lock file `outerkit.lock`. Later tasks use exactly these.

- [ ] **Step 1:** Write ADR 0003, status `proposed`. Cover the context (project settings can switch
  outerkit off), the decision (C: a managed drop-in plus repo opt-in, a lock checked by doctor, no
  hook lock, marketplaces open), the rejected options (server-managed needs a Team plan; per-repo
  copies drift) and the consequences (sudo once per Mac; repo hooks still run).
- [ ] **Step 2:** In SPEC:
  - Versions row: "`outerkit.lock` holds the release tag and its commit; `doctor` reports a mismatch."
  - Guard row: point at the new drop-in name.
  - Commands table: add rows for `update` and `repo-init`.
  - Three layers item 1: the drop-in also force-enables the plugin and carries `claudeMd`.
- [ ] **Step 3:** Run `bash tests/run.sh`. Expected: all pass. The "docs name only commands that
  exist" check still passes, because SPEC names `setup` subcommands, not `/khubaib:` commands.
- [ ] **Step 4:** Commit: `Propose ADR 0003: outerkit as the main source`.

### Task 2: One drop-in: force-enable the plugin, carry CLAUDE.md, cut over the old name

**Files:**
- Modify: `setup`: `DROPIN` (line 224), `managed_entries`, `cmd_managed_install`, `cmd_managed_uninstall`
- Test: `tests/run.sh`, the managed-install sections (from line 164)

**Interfaces:**
- Consumes: the existing `managed_start`, `managed_write`, `managed_command`.
- Produces: `managed_policy()`, which prints the drop-in's non-hook keys as one JSON object:
  `enabledPlugins`, `extraKnownMarketplaces`, and `claudeMd` (the text of `$REPO/home/CLAUDE.md`).
  Also `OLD_DROPIN=managed-settings.d/50-outerkit-agent-guard.json`.

- [ ] **Step 1: Write the failing checks** in `tests/run.sh` under a new
  `echo "managed-install writes the outerkit policy"`:
  - `check "the drop-in is 50-outerkit.json" '[ -f "$M/managed-settings.d/50-outerkit.json" ]'`
  - `check "it force-enables the plugin" 'jq -e ".enabledPlugins[\"khubaib@outerkit\"] == true" "$M/managed-settings.d/50-outerkit.json"'`
  - `check "it names the marketplace, unpinned" 'jq -e ".extraKnownMarketplaces.outerkit.source == {\"source\":\"github\",\"repo\":\"KhubaibQaiser/outerkit\"}" ...'`
  - `check "claudeMd is home/CLAUDE.md byte for byte" '[ "$(jq -j .claudeMd ...)" = "$(cat "$REPO/home/CLAUDE.md")" ]'`
    Before installing, append a line with `"`, `\` and `é` to the copy's CLAUDE.md.
  - `check "no hook lock and no marketplace lock" 'jq -e "has(\"allowManagedHooksOnly\") or has(\"strictKnownMarketplaces\") | not" ...'`
  - **Cutover:** seed `$M/managed-settings.d/50-outerkit-agent-guard.json` with today's content, run
    install, then check the old file is gone, a backup of it exists, and the guard hook appears
    exactly once across the folder.
  - **Uninstall:** after install, `managed-uninstall` removes `50-outerkit.json`. With only the old
    name present, uninstall removes that too.
- [ ] **Step 2:** Run `bash tests/run.sh`. Expected: the new checks FAIL. Existing checks that name
  the old drop-in also fail; update those to the new name in this step.
- [ ] **Step 3: Implement.**
  - `managed_policy` builds the object with `jq -n --rawfile md "$REPO/home/CLAUDE.md"`.
  - `cmd_managed_install` merges it with the existing hook entries, so other keys in the file
    survive, as today.
  - It validates the result, backs up both names, writes `50-outerkit.json` and removes the old one.
  - `cmd_managed_uninstall` removes only outerkit's entries from either name, and deletes a file left empty.
- [ ] **Step 4:** Run `bash tests/run.sh` and `shellcheck setup tests/run.sh`. Expected: all pass,
  no findings.
- [ ] **Step 5:** Commit: `managed-install: one drop-in that force-enables khubaib@outerkit and carries CLAUDE.md`.

### Task 3: doctor checks the drop-in

**Files:**
- Modify: `setup`: `check_managed`
- Test: `tests/run.sh`

**Interfaces:**
- Consumes: `DROPIN`, `OLD_DROPIN`, and `managed_policy` from Task 2.

- [ ] **Step 1: Write the failing checks.** `doctor` prints `FAIL` with a fix line in each of these cases:
  - the drop-in doesn't parse (fix: `sudo /bin/bash ./setup managed-install`)
  - `enabledPlugins["khubaib@outerkit"]` isn't `true`
  - `claudeMd` differs from `home/CLAUDE.md` (fix: rerun managed-install)
  - the old name still exists

  It prints `ok` for a fresh install. Seed each case by editing `$M` directly.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement in `check_managed` with `jq -e`, one `problem` call per case.
- [ ] **Step 4:** Run the tests and shellcheck. Expected: pass.
- [ ] **Step 5:** Commit: `doctor: check the outerkit drop-in`.

### Task 4: `outerkit.lock`, `./setup update`, and the drift check

**Files:**
- Create: `outerkit.lock`, JSON: `{"tag": "<vX.Y.Z>", "commit": "<40-hex sha>"}`, seeded with the first tag Khubaib cuts
- Modify: `setup`: new `cmd_update`, new `check_lock` (called from `cmd_doctor`), and the dispatch case at line 681
- Test: `tests/run.sh`, with a stub `claude` that logs its arguments, and a fake
  `$HOME/.claude/plugins/installed_plugins.json`

**Interfaces:**
- Produces:
  - `./setup update`: exit 0 after writing the lock and refreshing the plugin.
  - `check_lock`: reads `.plugins["khubaib@outerkit"][0].gitCommitSha` from
    `$HOME/.claude/plugins/installed_plugins.json`.

- [ ] **Step 1: Write the failing checks.**
  - **update:** `OUTERKIT_REMOTE` points at a local bare repo with tags `v1.0.0` and `v1.2.0`. Expect:
    - the lock holds `v1.2.0` and its commit
    - the stub log shows `plugin marketplace update outerkit`, then `plugin update khubaib@outerkit`
    - no sudo is used
  - **update, failure cases:** with no tags, or an unreachable remote, update exits non-zero, prints
    the cause and leaves the lock byte for byte.
  - **doctor:** an installed commit equal to the lock prints `ok`. A different one prints `FAIL` with
    the fix `./setup update`. A missing installed entry prints `FAIL` with
    `claude plugin install khubaib@outerkit`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The latest tag comes from `git ls-remote --tags --refs "$REMOTE"`, keeping only `vX.Y.Z` names.
    Strip the `v` and sort with `sort -t. -k1,1n -k2,2n -k3,3n`; macOS `sort` has no `-V`.
  - `REMOTE` defaults to `https://github.com/KhubaibQaiser/outerkit.git`. `OUTERKIT_REMOTE` is a test
    hook, named like the existing `OUTERKIT_*` ones.
  - Write the lock through a temp file and `mv`.
- [ ] **Step 4:** Run the tests and shellcheck. Expected: pass.
- [ ] **Step 5:** Commit: `Add outerkit.lock, setup update and the plugin drift check`.

### Task 5: `./setup repo-init` for shared repos

**Files:**
- Modify: `setup`: new `cmd_repo_init`, and the dispatch case
- Test: `tests/run.sh`

**Interfaces:**
- Produces: `./setup repo-init <path>` merges
  `{"extraKnownMarketplaces":{"outerkit":{"source":{"source":"github","repo":"KhubaibQaiser/outerkit"}}},"enabledPlugins":{"khubaib@outerkit":true}}`
  into `<path>/.claude/settings.json`. `./setup repo-init --check <path>` exits 0 when the entries are
  present, and 1 with the fix otherwise.

- [ ] **Step 1: Write the failing checks.**
  - **Fresh repo:** the file is created with exactly those keys.
  - **Existing file:** a file with `hooks` and another plugin keeps both, and gains the outerkit entries.
  - **Twice:** running it twice gives no diff.
  - **Broken JSON:** exits non-zero, names the file and doesn't write.
  - **`--check`:** passes after init, and fails on a bare repo.
  - **Not a repo:** a path that isn't a git repo is refused.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement with `jq -s '.[0] * .[1]'`, then validate, back up and write.
- [ ] **Step 4:** Run the tests and shellcheck. Expected: pass.
- [ ] **Step 5:** Commit: `Add setup repo-init to opt shared repos into outerkit`.

### Task 6: README usage, and the live check

**Files:**
- Modify: `README.md`: a new "Keeping every machine and repo on outerkit" section, and the Commands table
- Modify: `docs/superpowers/specs/2026-12-04-managed-enforcement-design.md`: record the live-check result

- [ ] **Step 1: README** (Khubaib asked for clear usage, 2026-12-04). Cover:
  - the one-time `sudo /bin/bash ./setup managed-install` per Mac, and what it locks
  - `./setup update` after each release, and that it needs no sudo
  - what each `doctor` line means and its fix
  - `./setup repo-init <path>` for shared repos
  - cutting a release by hand: `git tag vX.Y.Z && git push origin vX.Y.Z`
  - that cloud sessions still need repo-init, because they don't read local managed settings
- [ ] **Step 2: Live check.** Khubaib runs managed-install with sudo, then, in a scratch repo, commits
  `.claude/settings.json` with `{"disableAllHooks": true, "enabledPlugins": {"khubaib@outerkit": false}}`.
  In a new session there, ask for a reply over 12 lines. Expected: the reply-length hook still sends
  it back, so the force-enabled plugin and its hooks survive the project. Record pass or fail, with
  the date and Claude Code version, in the design doc's builder section.
- [ ] **Step 3:** Run `bash tests/run.sh`, `node --test` on all test files, and `shellcheck`. Expected: all pass.
- [ ] **Step 4:** Commit: `README: how outerkit stays the main source on every machine and repo`.
