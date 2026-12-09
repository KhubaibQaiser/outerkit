# Design doc checklist

Thirty items, in the order a doc should hold them. Each has the reason a builder needs it. "Not
specified" with a numbered open point is a valid answer for any item the source does not settle.

## Authority

1. **Source of truth and tie-break.** Which file wins when doc and prototype disagree, and that
   controls found only in the prototype (review tooling, debug toggles) are not part of the design.
   Why: builders otherwise copy the tooling or trust a stale sentence.
2. **Value provenance legend.** Read from a file, computed, measured, proposed default, not specified.
   Why: it says how far to trust a number and forbids filling a gap with an estimate.
3. **Purpose and the real current flow.** What exists in code today, with file references. Why: it
   separates what is new from what must keep working, and surfaces behaviour the design never mentions.

## Layout

4. **Measured-box table per breakpoint.** Part, x, y, width, height, notes, at each design size, plus
   the layout rules in CSS-like form. Why: a pixel match needs the boxes.
5. **Every breakpoint where something changes**, including in-between widths and short windows, or an
   explicit "none". Why: an unlisted width gets guessed.
6. **Fit and overflow.** What scrolls, what shrinks, safe areas, floors. Why: a tall state, such as a
   screen full of errors, pushes content off screen.

## Parts

7. **Parts table.** Every part with size, spacing, radius, colour tokens for both themes, shadow, blur,
   and type with line height and tracking. Why: a text box only matches with its line height.
8. **Icon and asset data in the doc.** Path data, stroke and size for icons; textures and images, or
   an exact recipe to regenerate them. Why: the builder must not need the prototype file.
9. **Fonts and weights per platform.** Packaging, which cuts exist, and what to use when a weight does
   not exist natively. Why: a weight with no file cannot be drawn.

## States and copy

10. **State table.** Every state with what it shows and its words: populated, loading, empty, error,
    offline, long text, large numbers, success, locked or limited, and any state the screen adds.
11. **Behaviour when data is missing.** Whether the section is drawn at all, hidden, or a placeholder.
12. **Copy table.** Every sentence, per outcome and per field rule: the condition, the sentence, where
    it appears. Why: copy is part of the pixel match and of what a screen reader announces.
13. **Skeleton and loading blocks** at final sizes, plus the timing rule: when it shows, the minimum
    time, and the hand-over.

## Motion

14. **Motion rows.** Moment, trigger, order, duration, curve or spring (every parameter, including
    mass), delay, stagger, from state, end state, interruption. Why: a spring missing one parameter
    runs differently on a library with another default.
15. **Named default curve**, and whether a keyframe curve applies per segment or to the whole animation.
16. **Reduced-motion line for every moment.** One rule for the whole screen plus listed exceptions is
    acceptable.
17. **Haptics and sound per moment**, or "none". Why: a haptic can fire under reduced motion when the doc
    covered only the animation.
18. **Page-to-page transitions.** What is measured, from what clock zero, what "ready" means, what
    happens if data or the route is late, and what happens on cancel.

## Behaviour

19. **Gesture rules and thresholds.** Distance, speed, commit versus snap back.
20. **Key map and focus order.** Focus ring offsets, first focus on arrival, z-order.
21. **Soft keyboard, right-to-left, safe areas, system text size.** A ruling or "not specified" each.
22. **Accessibility table.** Name, role and state per element; live regions and their sentences; touch
    targets; contrast pairs with ratios.

## Data and platform

23. **Data mapping.** Which field feeds each element, what the API must change, and "no data yet"
    where nothing backs an element.
24. **Native equivalents in one place**, and the stand-in wherever a web technique has none.
25. **Platform differences**, or "not specified".
26. **Prototype defects not to copy**, listed. Why: a builder copying the file reproduces them.
27. **Rulings and the owner's words**, each tied to the value it changed.

## Closing

28. **Open points.** Numbered, each with the prototype's current choice. Every "not specified" in the
    text has one. A list with nothing in it says "none".
29. **Acceptance statement.** The sizes to compare at, motion compared against recordings, and what is
    judged by eye.
30. **Truth-check line.** A sample of values compared with the prototype line by line before merge.

## Shared parts

- One shared doc holds every part used by two or more screens: tokens for both themes, surface
  recipes, type roles, spacing, radii, icons with path data, each component (recipe, states, hover,
  press, focus, disabled), the motion system (springs with parameters, durations and curves, press,
  reduced motion, haptics), breakpoints, accessibility, and one numbered open-points list.
- A screen doc opens with a "Shared parts" line naming each shared section it uses, then states only
  what is its own, pointing ("shared 9.x") instead of restating values.
- When a screen is approved, the parts it introduced move into the shared doc in the same change.
- Old references to ruled open points stay numbered so links keep working.

## Worth tolerating in review

Cells that say "same" or point to another cell; ranges and "and up"; units mixed (px, ms, em, %);
`240ms` and `240 ms`; provenance written inline instead of as a column; several states in one row;
quoted owner words with their typos; platform sections written as code-like prose; file:line
references that go stale.
