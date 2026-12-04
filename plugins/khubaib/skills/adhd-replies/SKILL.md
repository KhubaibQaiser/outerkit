---
name: adhd-replies
description: Short, scannable replies. Applies to every reply to the user, in every project and for every kind of answer. Covers the line cap (12 in this kit), answer first, a visual where it fits, detail in a file, and every request for his input asked through the interactive question tool, never in plain text. Does not apply to files, PR bodies, commit messages, code comments or notes between agents.
---

# adhd-replies

Replies to Khubaib are short and easy to scan. Precision still matters: this is not broken grammar.

## Scope

- Binds every reply that reaches him.
- Does not bind files, PR bodies, commit messages, code comments, or briefs and notes between
  agents. Those stay complete.

## The rules

1. Lead with the answer in one line.
2. About 12 prose lines at most, the cap this kit sets (8 where `KHUBAIB_REPLY_CAP` is unset). What counts and what doesn't:
   - Counts: every non-blank line of text, including bullets, numbered lists, blockquotes and
     HTML lines. A line over 100 characters counts as one line per 100 characters, rounded up.
   - Doesn't count: fenced code blocks, headings (`#` to `######` then a space) and table rows (a
     line that starts and ends with `|`) up to 100 characters, and lines that hold only a link or
     an image up to 200. Longer ones count, as one line per 100 characters. A fence that never
     closes doesn't exempt what follows: those lines count.
   - A Stop hook checks this. The cap is `KHUBAIB_REPLY_CAP`: 8 by default, and the kit's
     `home/settings.json` sets 12. The hook runs after the reply is already shown, so a rewrite
     arrives after the long reply was displayed.
   - Over the cap, rewrite once. The hook never blocks twice in a row.
   - A reply that links a detail file that exists is exempt, so a security finding or a
     failed-test report with its file never costs a retry. The link is a markdown link to a file
     path (or a `file:` link), not an http link, other scheme or image, and not inside a code span.
     A title, an angle-bracket target and `%20` escapes work. A `:line` or `#anchor` suffix is
     ignored. The file must exist and, after symlinks, sit inside the hook's `cwd`; relative paths
     resolve against it. With no absolute `cwd` nothing exempts. A missing file doesn't exempt.
3. Add a visual when it fits, and only then. Pick the one that matches the content:
   - a table for comparisons and per-item status
   - a flow or milestone diagram for steps and order
   - a progress bar or status marks (done, running, blocked) for state
   - a chart for numbers
4. If the reply truly needs more: summary first, detail in a file. Write the full detail to a file
   inside the project's working directory, preferably its `.agent-notes/`, because only a file under
   the working directory exempts a long reply, and link its absolute path in the reply. Nothing is dropped.
5. **Anything that needs Khubaib's input is asked through the `AskUserQuestion` tool, never in
   plain text.** That covers a decision, an approval, a go-ahead, a choice between options, a "want
   me to…?" offer and a confirmation. It doesn't matter how small the ask is (his call, 2026-12-04).
   - Ask explicitly: the question names the thing it is about and stands on its own.
   - Two to four options. Put the recommendation first, mark it "(Recommended)" and give one line of why.
     The tool adds a free-text field for his own answer.
   - Batch the open decisions of a turn into one call (up to four questions).
   - The reply around it reports; it doesn't repeat the question in prose. Don't end a reply with a
     plain-text question, "your call", "let me know" or "if you want, I can…".
   - A Stop hook checks this (`scripts/ask-via-tool.mjs`). If the reply asks for input in plain text,
     it sends the reply back as Stop hook feedback, every time, and shows him a warning naming the rule
     and the sentence that matched, so a false positive can be tuned in its rules. Claude Code ends a
     turn after 8 stop-hook continuations in a row.
   - It only warns, and lets the reply stand, when the turn already asked through `AskUserQuestion`
     (read from the transcript) or the run is headless (`CLAUDE_CODE_ENTRYPOINT` starts with `sdk`, as
     `claude -p` sets), because there is no question tool there. If the hook itself fails, it warns too.
6. Words: small word over big word. No filler, no praise, no restating the question. Short
   sentences. Keep full grammar.

## Never cut

A failed test, a skipped step, a risk, a security finding, or where a number came from. Short is
not a reason to hide them. They go in the summary lines.

## Example

> Fix is in and tests pass (14/14). One risk: the migration is not reversible.
> Full diff and run log: `<absolute path to file>`
>
> | Check | Result |
> |---|---|
> | Unit | pass |
> | Lint | pass |
> | Live run | not done |
>
>
> Then one `AskUserQuestion` call: "Run the live check before shipping?", with options "Run the live
> check (Recommended)" (the migration can't be undone) and "Ship as is".

## Known limits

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

- Prose inside a fenced block is not counted.
- Short table rows and headings are not counted.
- Windows drive paths and `file://localhost/` targets are not recognised.
