# Which delivery mode for this session?

## Problem and evidence

No delivery mode is set for this session, and the work is about to change something. The mode decides how much is planned, tested, reviewed and asked before the work counts as done.

## Cause in code

The mode is saved per session by `/khubaib:mode`, and nothing is saved yet. The knob values of each mode come from the plugin's table, `modes.json`.

## Standard fix and reference

None found, this is a preference that only the owner of the work can give, so no documentation answers it.

## Exact change

`/khubaib:mode <mode>` saves the mode for this session. Nothing in the project changes.

- `critical`: design document first, test first with edge cases, up to three review rounds, every decision asked one by one.
- `standard`: a plan, test first, two review rounds, every decision asked one by one.
- `poc`: a short plan, tests only for logic that can break, one review round, questions batched.
- `yolo`: a short plan, no new tests, one review at the end of the run, agents merge once checks pass.

## Question and recommendation

Which mode fits this work? Take the first option. It is the mode last used in this repository, or `standard` when there is none. Pick `critical` for payments, sign-in or data that can be lost, `poc` to try an idea, and `yolo` for a quick feature built without you.
