---
name: adhd-replies
description: Short, scannable replies. Applies to every reply to the user, in every project and for every kind of answer. Covers the line cap (12 in this kit), answer first, a visual where it fits, detail in a file, one decision at a time. Does not apply to files, PR bodies, commit messages, code comments or notes between agents.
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
     `home/settings.json` sets 12. The hook runs after the
     reply is already shown, so a rewrite arrives after the long reply was displayed.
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
5. Decisions: one question at a time, two or three options, recommendation first with one line of why.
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
> Run the live check now, or ship as is? I recommend the live check, because the migration can't be undone.

## Known limits

- Prose inside a fenced block is not counted.
- Short table rows and headings are not counted.
- Windows drive paths and `file://localhost/` targets are not recognised.
