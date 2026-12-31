---
name: adhd-replies
description: Scannable replies for a reader with ADHD. Use for every reply to the user, in every project, and every question that needs his input (asked with the question tool, never plain text). One-line lead, full answer, and an "At a glance" summary or visual over 6 prose lines. Not for files, PR bodies, commit messages, code comments or agent notes.
---

# adhd-replies

Replies to Khubaib are easy to scan and easy to act on. The response is as long as the work needs, and a long one ends with a short summary and, where it fits, a visual he can take in at a glance. Precision still matters: this is not broken grammar.

## Scope

- Binds every reply that reaches him.
- Does not bind files, PR bodies, commit messages, code comments, or briefs and notes between
  agents. Those stay complete.

## The rules

1. Lead with the answer in one line.
2. The response after it is as long as the work needs. There is no line cap (his call, 2026-12-06).
   Put the detail in the order he needs it, with tables and short lists where they help.
3. **A reply over 6 prose lines ends with an "At a glance" block, and the block comes last.** It
   restates the response and adds nothing new.
   - The label `**At a glance**` stands on its own line. A heading (`### At a glance`), a bare
     `At a glance` line, or `At a glance:` followed by the first summary line also work, and so do
     other emphasis, a trailing full stop, and a list or quote marker in front. A sentence that
     merely starts with the words ("At a glance, the tests pass.") is not a label.
   - Under it: up to 3 short lines (what happened, what is risky or open, what comes next), each a
     statement, because a question goes through `AskUserQuestion`. Then one visual when one fits
     (rule 4). No visual is better than a forced one.
   - Nothing follows the block. The hook allows up to 5 prose lines under the label and no heading;
     fences, table rows of any width and link-only lines under it are free, so a visual never counts
     against it.
   - What counts as a prose line:
     - Counts: every non-blank line of text, including bullets, numbered lists, blockquotes and
       HTML lines. A line over 100 characters counts as one line per 100 characters, rounded up.
     - Doesn't count: the block's label, fenced code blocks, headings (`#` to `######` then a space)
       and table rows (a line that starts and ends with `|`) up to 100 characters, and lines that
       hold only a link or an image up to 200. Longer ones count, as one line per 100 characters. A
       fence that never closes doesn't exempt what follows: those lines count.
   - A reply of 6 prose lines or fewer has no block, and neither does one that only asks through
     `AskUserQuestion`.
   - A Stop hook checks this (`scripts/summary-block.mjs`). If a longer reply has no block, a label
     with nothing under it, a heading after the label, or more than 5 prose lines under it (a summary
     placed first has the body under it), the hook sends it back as Stop hook feedback, once per turn,
     and shows him a warning naming what was wrong, so the rule can be tuned in the script. A second reply in
     the same turn that still breaks the rule stands, with a warning that names it. The send-back asks for the
     block alone, so the summary arrives as a short message after the response. The hook leaves threads of an
     outerkit workflow alone, because the workflow reads their replies, not him. It also leaves headless runs alone
     (`CLAUDE_CODE_ENTRYPOINT` starts with `sdk`, as `claude -p` sets). If it fails itself, it warns
     and lets the reply stand.
4. **Visuals.** Pick the one that matches the content:
   - a table for comparisons, per-item status, and options with their trade-offs
   - an ASCII flow or tree in a code fence for steps and order, structure, and what depends on what
   - a progress bar or done/running/blocked marks for state, such as `[####----] 4/8`
   - a Mermaid diagram in a code fence for flows or sequences too wide for ASCII. It shows as plain
     code where the app doesn't render it, so keep it short enough to read as code too.
   - a chart for numbers over time or across categories: an inline chart tool where the session has
     one (the desktop app's visualize widget), otherwise a table
5. **Anything that needs Khubaib's input is asked through the `AskUserQuestion` tool, never in
   plain text.** That covers a decision, an approval, a go-ahead, a choice between options, a "want
   me to…?" offer and a confirmation. It doesn't matter how small the ask is (his call, 2026-12-04).
   - Ask explicitly: the question names the thing it is about and stands on its own.
   - Two to four options. Put the recommendation first, mark it "(Recommended)" and give one line of why.
     The tool adds a free-text field for his own answer.
   - Batch the open decisions of a turn into one call (up to four questions).
   - **A brief comes first** (his ruling, 2026-12-13). Before asking, write a brief file and send it
     to him with `SendUserFile`, so he can read it in the side pane or on his phone while the dialog is
     open. Put it in the project's `.agent-notes/ask-<YYYY-MM-DD>-<topic>.md` (kept out of git as the
     working agreement describes), or in the session's scratchpad when the project isn't a git repo.
     Where `SendUserFile` isn't available, print the brief's full path in the reply instead.
     It has these five headed sections, each with real content. "n/a" is not allowed:
     1. `## Problem and evidence`: what is wrong or undecided, with the evidence (a log line, a test
        result, a measurement, a quote), not a guess.
     2. `## Cause in code`: the cause traced to `file:line`, or where in the code the decision lands.
     3. `## Standard fix and reference`: the standard fix with a quoted official reference and its
        http(s) link to the library's official docs, or "none found, <reason>" saying why no clean
        way exists (at least three words). A repo file path alone is not enough, and a bare "none
        found" does not pass. Never ship a workaround to fill this section:
        see `khubaib:no-workarounds`.
     4. `## Exact change`: the exact change, with sample code or the exact text.
     5. `## Question and recommendation`: the question, with the recommendation first and why.
   - Each question names the brief's path, and its first option ends in "(Recommended)".
   - Never assume. When unsure, stop and report in this same format instead of guessing.
   - A `PreToolUse` guard checks this before he sees the dialog (`scripts/ask-evidence.mjs`). It sends
     the question back when a question names no brief, the brief doesn't exist, a section is missing
     or empty or a one-line "n/a", "none", "TBD" or "-" (with or without a reason after it), or the standard fix has no http(s) link and no "none found" with a reason, or the
     first option doesn't end in "(Recommended)". If the guard itself fails, it prints one line and
     lets the question through.
   - The reply around it reports; it doesn't repeat the question in prose. Don't end a reply with a
     plain-text question, "your call", "let me know" or "if you want, I can…".
   - A Stop hook checks this (`scripts/ask-via-tool.mjs`). If the reply asks for input in plain text,
     it sends the reply back as Stop hook feedback, once per turn, and shows him a warning naming the rule
     and the sentence that matched, so a false positive can be tuned in its rules. A second match in the
     same turn lets the reply stand, with the same warning.
   - It only warns, and lets the reply stand, when the turn already asked through `AskUserQuestion`
     (read from the transcript) or the run is headless (`CLAUDE_CODE_ENTRYPOINT` starts with `sdk`, as
     `claude -p` sets), because there is no question tool there. If the hook itself fails, it warns too.
6. Words: small word over big word. No filler, no praise, no restating the question. Short
   sentences. Keep full grammar.

## Never cut

A failed test, a skipped step, a risk, a security finding, or where a number came from. A long
response is not a reason to bury them: they go near the top of the body and again in the block.

## Example

A reply over 6 prose lines, so it ends with the block:

````markdown
Fix is in and tests pass (14/14). One risk: the migration is not reversible.

What changed, why, and the run log, in as many lines as the work needs…

**At a glance**
Fixed and tested. Risk: the migration can't be undone. Next: run the live check.

| Check    | Result  |
|----------|---------|
| Unit     | pass    |
| Lint     | pass    |
| Live run | not run |
````

Then a brief file sent with `SendUserFile`, and one `AskUserQuestion` call: "Run the live check before
shipping? Brief: .agent-notes/ask-2026-12-13-live-check.md", with options "Run the live
check (Recommended)" (the migration can't be undone) and "Ship as is".

## Known limits

- Each reply check keeps its own marker for the turn, under `sendback/` in outerkit's state folder.
  When the marker can't be used (no session or prompt id, a broken file, a folder that can't be
  written), the check follows the tool's `stop_hook_active` instead, which is one send-back a turn
  for all stop hooks together, and its warning says why. A broken marker is renamed to
  `<name>.bad-<time>`, so the next turn has a working one.
- A broken workflow marker file does not switch the reply checks off: they check the reply and add
  a warning that names the file.
- The brief guard checks that the brief exists and has the five sections filled. Any `.md` path the
  question names may be the brief. Only the five section headings start a section, so sub-headings
  and headings inside code blocks stay inside theirs. It doesn't check where the brief lives, how old
  it is, or that it was sent. It cannot check that the evidence is true, the cause really
  traced, or the reference real and quoted right. That stays his review.
- The block check reads the label, that something follows it, that no heading follows it and that at
  most 5 prose lines do. It can't judge whether the summary is accurate or the visual fits. It checks
  the last message of the turn only, so a long report written before a tool call isn't checked.
- Prose inside a fenced block is not counted, and neither are short table rows and headings.
- Mermaid is allowed, but I haven't verified that the desktop app renders it. Where it doesn't, the
  reader sees the diagram's source.
- The ask check reads the reply's own prose. It skips fenced code, code spans, blockquotes, table
  rows, link text, double-quoted text and single-quoted text of three words or more, so an ask hidden
  in one of those isn't caught. A question answered by the next sentence ("Is it ready? Not yet.") is
  read as rhetorical, unless the next sentence gives a recommendation ("I recommend…").
- A sentence after a label like "The reviewer wrote:" or "Error:" is read as someone else's words.
- A question followed by plain context ("Do you want A? It is cheaper.") reads as self-answered and
  isn't caught. Short asks such as "Thoughts?" or "Your preference?" are caught either way.
- Headless is detected from `CLAUDE_CODE_ENTRYPOINT`, which the hooks reference doesn't document. A
  `claude -p` started from inside another session inherits that session's value, so it isn't seen as
  headless.
