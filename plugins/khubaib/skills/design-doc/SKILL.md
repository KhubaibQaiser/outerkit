---
name: design-doc
description: Khubaib's rules for writing a per-screen design doc that a builder can implement pixel for pixel, motion included. Use whenever writing, reviewing or updating a design doc, screen spec or handoff doc for one screen or flow, or folding a ruling or a build-log gap back into one, in any project.
---

# Per-screen design doc

A screen's design doc is the only thing a builder reads. If a value is not in the doc, the builder
guesses, and a guess costs a review round. Write the doc so nobody needs the prototype file open.

The full list, with why each item exists, is in `references/checklist.md`. Read it before writing or
reviewing a doc. This page is the short version.

## What a doc must contain

1. **Authority.** Which file wins when the doc and the prototype disagree. A legend for where a value
   came from: read from a file, computed, measured, proposed default, or not specified. What exists in
   code today, and what must keep working.
2. **Layout.** A measured-box table per breakpoint (part, x, y, width, height). Every breakpoint where
   something changes, or "none". What scrolls, what shrinks, safe areas.
3. **Parts.** Size, spacing, radius, colour tokens for both themes, and type with line height and
   tracking. Icon and asset data inside the doc. Fonts and weights per platform.
4. **States and copy.** Populated, loading, empty, error, offline, long text, and any state the screen
   adds, each with its exact words. What shows when data is missing. Skeleton blocks at final size.
5. **Motion.** One row per moment: trigger, order, duration, curve (or a spring with every parameter),
   delay, stagger, from and end state, what happens if interrupted. A reduced-motion line for every
   moment. Haptics and sound per moment, or "none". Page-to-page hand-offs.
6. **Behaviour.** Gesture thresholds, key map and focus order, soft keyboard, right-to-left, system
   text size, and an accessibility table (name, role, state, live regions, touch targets, contrast).
7. **Data and platform.** Which field feeds each element, or "no data yet". Native equivalents in one
   place. Platform differences. Prototype defects the builder must not copy.
8. **Closing.** Rulings recorded next to the value they changed. Numbered open points. An acceptance
   statement. A truth-check line.

## Rules

- **Shared parts are written once.** Anything two screens use goes in one shared doc. A screen doc
  says "shared 9.x" and states only what is its own. If the screen's prototype truly differs, write
  both values and do not choose.
- **No guessed values.** Where the source is silent, write "not specified" and add a numbered open
  point for it. Every "not specified" in the text has one.
- **A value says where it came from** (the legend). A proposed default is allowed and is not unfinished
  work, but it is marked as a default.
- **A section that does not apply says so** ("no haptics", "no gestures"). An empty section reads as a
  forgotten one.
- **Rulings are folded back the same day.** A later decision that changes a value edits that value and
  keeps a one-line record of the ruling. A stale sentence is worse than a gap.
- **The builder does not edit the design doc.** Gaps and contradictions found while building go to the
  doc's owner, who folds them back.

## What a doc may do

Section numbers and titles differ between docs, and that is fine. A doc may give a cell as "same",
"as above", "none" or "n/a", name a curve by token, define a spring once elsewhere, describe breakpoints
in a paragraph, or give a range. Judge a doc by whether a builder could implement it without a question.

## Limits

This skill sets what to write. Nothing here checks the doc yet, and whether a value is right is always
a person's check against the prototype: every number, colour, curve and word.
