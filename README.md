# outerkit

**Outerkit makes AI coding agents work to a standard.** It gives an agent quality rules to follow,
checks its code as it writes, blocks bad commits, and can take a feature from an idea to reviewed
pull requests while you make the decisions.

Coding agents are fast, but they skip tests, hide errors, guess when unsure and review their own
work. Outerkit is the layer around the agent that catches this.

> **Early version.** The Claude Code plugin is in daily use. The full feature workflow is built
> and its parts are tested, but it has not yet completed a real feature from start to finish. Some messages
> still name the author. There is no licence yet, so terms for reuse are not set.

## What you get

| | What it does | Example |
|---|---|---|
| **Skills** | Rules the agent loads when the task needs them: frontend, backend, Postgres, React, web security, pull requests | You ask for a sign-up form; it also handles CSRF, loading and error states |
| **Guards** | Checks JavaScript, TypeScript and `.sql` files after each edit and before each commit the agent makes | A commit with a swallowed error or string-built SQL is blocked, with the reason |
| **Commands** | Common jobs in one line | `/khubaib:ship-pr` takes a branch through review, fixes and green CI, then merges it |
| **Feature workflow** | Interview, mockups, plan, build, review by another company's model, pull requests. You approve the plan and merge | "Let users save cities" becomes a plan PR, then small reviewed PRs |

## Which tools work today

| Tool | Skills, commands, guards | Feature workflow |
|---|---|---|
| [Claude Code](docs/claude-code.md) | Yes | No, it needs T3 Code |
| [T3 Code](docs/t3-code.md) with Claude | Yes, through the Claude Code plugin | Yes, early |
| [T3 Code](docs/t3-code.md) with Grok Build | Not supported yet | Yes, as a role in the workflow |
| [Codex](docs/other-tools.md) | Commit checks only, not yet tested with a signed-in Codex | Not tested yet |
| [Gemini, OpenCode and others](docs/other-tools.md) | Not supported yet | Not supported yet |

## Get started

You need [Claude Code](https://code.claude.com/docs/en/setup) 2.1.345 or later, signed in,
[Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24.

**1. Install the plugin**, once per computer:

```bash
claude plugin marketplace add KhubaibQaiser/outerkit
```

```bash
claude plugin install khubaib@outerkit
```

The safety guard, which blocks risky agent commands such as a push to `main`, is **not** part of the
plugin. `./setup install` from a clone adds it, and also replaces your Claude `CLAUDE.md` and
`settings.json` with the author's, keeping a backup. Read [the author's setup](docs/owner-setup.md)
before you run it.

**2. Open your project** in a new Claude Code session, new or existing. There is nothing to add to
the project itself.

Outerkit runs your project's own `lint` script, so use it only in projects you trust, or switch
`lint-commit` and `lint-edit` off ([how](docs/claude-code.md#turn-off-what-you-dont-want)).

**3. Try it:**

```text
/khubaib:audit
```

It reports what is not ready to ship and changes nothing. From here, work as usual: the skills and
guards run by themselves.

**4. Want the full feature workflow?** Follow the [T3 Code guide](docs/t3-code.md). It covers a new
project and an existing one.

## Learn more

- [Use it in Claude Code](docs/claude-code.md): daily use, turning checks off, updating, removing
- [Use it in T3 Code](docs/t3-code.md): the feature workflow, models per role, what happens at a limit
- [Codex, Grok Build and other tools](docs/other-tools.md): what works and what doesn't yet
- [Reference](docs/reference.md): every check, command and setting
- [Roadmap](docs/plans/roadmap.md) and [design decisions](docs/SPEC.md)
- [The author's own machine setup](docs/owner-setup.md): not needed to use outerkit

Found a problem? [Open an issue](https://github.com/KhubaibQaiser/outerkit/issues).
