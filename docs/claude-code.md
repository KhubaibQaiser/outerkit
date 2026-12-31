# Use outerkit in Claude Code

Install it with the two commands in the [README](../README.md#get-started), then start a new session.
It works in the terminal and in the Claude desktop app's Code tab.

## Daily use

You don't have to call anything. When you ask for work, outerkit suggests the skills that fit, checks
each edit, and checks again before the agent commits. When a check blocks something, the agent gets
the reason and fixes it.

| You want to | Type |
|---|---|
| Know if a project is ready to ship | `/khubaib:audit` |
| Take a branch to a reviewed pull request | `/khubaib:ship-pr` |
| Check a UI change | `/khubaib:ui-check` |
| Clean up React code that breaks the rules | `/khubaib:react-cleanup` |
| See what this session and its agents did | `/khubaib:share-progress` |
| See the trusted skills | `/khubaib:skills` |

`/khubaib:ship-pr` also merges once the review is clean and CI is green. Say "don't merge" if you
want to merge yourself.

## New or existing project

Both work the same way: open the folder and start. The React rules apply only to React and Next.js
code, and the Postgres rules only to `.sql` files.

An older codebase may break many rules at first. Run `/khubaib:react-cleanup` on React projects, and
fix the rest as you touch it.

## Turn off what you don't want

Some checks reflect the author's taste: a summary block at the end of long replies, and a written
brief before each question. To switch these off for yourself, create
`~/.config/outerkit/personal/guardrails.json`:

```json
{ "version": 1, "switches": { "summary-block": "off", "ask-via-tool": "off", "ask-evidence": "off" } }
```

Outerkit also runs the project's own `lint` script, after an edit and before the agent commits. In a
project you don't trust, add `"lint-edit": "off"` and `"lint-commit": "off"` to the same list.

For one project, put the same file in its `.outerkit/` folder. If you plan to use the T3 Code
workflow there, [run its setup](t3-code.md#prepare-a-project) first: setup takes an `.outerkit/`
folder on the main branch to mean it already ran. The code quality guards always
stay on. All the switches are in the [reference](reference.md#backend-quality-bar).

## When Claude reaches its limit

Claude Code tells you that the limit is reached. **Outerkit cannot switch you to another provider
here**, because Claude Code runs Claude models only. You can wait for the reset, or work in
[T3 Code](t3-code.md), which can use several providers.

## Update or remove

```bash
claude plugin marketplace update outerkit
```

```bash
claude plugin update khubaib@outerkit
```

```bash
claude plugin uninstall khubaib@outerkit
```

```bash
claude plugin marketplace remove outerkit
```

The first two update, the last two remove. Start a new session after updating or removing.
