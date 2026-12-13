# QA levels: spec

Status: aligned with the owner on 2026-12-13 (interview in the outerkit session). Supersedes the
per-project design first opened in PR #41.

## Goal

Let the owner switch how much self-review agents do, to balance usage and cost, speed to merge and
UI defects caught, all three equally.

## Rulings (owner, 2026-12-13)

1. **Set by command, never inferred.** `/khubaib:qa <level>` sets it. Agents never pick a level from
   the wording of a prompt.
2. **Sticky for the session.** The level holds for every task, PR, builder and reviewer in the session
   until the command runs again. It is not stored in the project.
3. **Asked at session start.** Until a level is set in a session, the agent asks the owner which level
   to use before starting any work.
4. **One level for everything.** No per-domain levels.
5. **Three levels: `strict`, `standard`, `light`.**
6. **Code review scales with the level** (table below).
7. **UI evidence by level:**
   - `light`: no UI review. A PR that changes UI says so in its body ("UI not reviewed (light)").
   - `standard`: each changed screen, main state, at every supported viewport, light and dark theme,
     web only.
   - `strict`: every changed screen in all its states, at every supported viewport, light and dark,
     on every supported platform that is available here. Motion is checked with frame strips (several
     frames across each animated moment). A missing device, emulator or simulator is reported clearly
     to the owner, naming the platform.
8. **Checked before the PR opens.** A guard on `gh pr create` sends back a PR body that lacks the level
   line or the evidence the level requires.
9. **Images live on a separate evidence branch** (`qa-evidence`, an orphan branch in the same repo, a
   folder per PR branch), linked from the PR body. They never enter `main`.
10. **Rework PR #41 on its branch**, reusing its resolver, tests and command.

## Levels

| | light | standard | strict |
|---|---|---|---|
| Code review rounds | 1, fixes not re-reviewed | 2 (one re-check of the fixes) | up to 3, stops early when clean |
| Code reviewer model | sonnet | sonnet | opus |
| UI reviewer model | none | opus | opus |
| UI evidence | none; PR says "UI not reviewed (light)" | each changed screen, main state, every supported viewport, light and dark, web | every changed screen, all states, every supported viewport, light and dark, every available supported platform, frame strips for motion |

Supported viewports and platforms come from the project (its design docs, `AGENTS.md` or app
config). When a project states no viewports, use 390, 768 and 1440 px wide.

## Holds at every level

- Security findings go to the owner privately, never into a public issue.
- CI is green before merge; merge needs the owner's word unless the project says otherwise.
- The PR body states the level: a line `QA level: <level>`.
- Review findings are shared with the owner, including the ones not fixed.
- A project's own `AGENTS.md` or `CLAUDE.md` wins where it is stricter.

## Out of scope

- Per-domain levels (ruling 4) and a per-project level file (ruling 2).
- #41's other knobs (`localChecks`, `nonBlockers`, `prGrouping`) and per-knob overrides: they were not
  part of the alignment and are removed.
- A screenshot tool: agents use what the project has (Playwright, the browser pane, the iOS Simulator).
- Headless runs, where no one can be asked: they run at `standard` and say so in the PR body.

## Limits

The guard checks the shape of the evidence (the level line, an evidence section, image links, a
platforms line), never whether a screenshot shows the right thing. That stays the owner's review.
