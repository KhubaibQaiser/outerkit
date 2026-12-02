# Spec: proving the skill router works

Status: spec only (2026-12-01). Nothing here is built yet. Decision record:
[ADR 0002](adr/0002-skill-router-verification.md), proposed.

## The problem

The skill router (`plugins/khubaib/skills/skill-router/`) adds a short note to each prompt: a tag,
the trusted skills to load, and the rule "open with one line naming the tag and skills, ask the
owner when unsure". Its 47 tests prove the code does what it was written to do. They do not prove
three things that decide whether the router is useful:

1. **Matching.** Does a prompt get the right tag? On 2026-12-01, in its first live session, the
   prompt "review this skill router … suggest me the best possible way … evals" was tagged
   `review-pr`, because the trigger word "review" matched. The task was a design question.
2. **Obedience.** The note is text added to the conversation. Claude Code's hook reference lists
   `additionalContext` as context the model reads; nothing makes the model act on it. An agent can
   skip the line, skip the skill, or guess instead of asking.
3. **Behaviour.** When the note is followed, do the named skills really load, and does the agent
   ask when it is unsure?

## Goals

- A number for matching quality that a pull request cannot make worse without someone seeing it.
- The "say which skills you use, ask when unsure" rule enforced by the harness, not left to the
  agent's memory.
- A repeatable run that shows skills loading in a real session, using Claude Code's own eval
  command.

## Non-goals

- Judging whether a skill is good. This is about the router choosing and the agent following.
- A dashboard, telemetry server or new dependency.
- Replacing Claude Code's own skill matching by description. The router sits on top of it.

## The owner's rulings (2026-12-01)

| Question | His pick |
| --- | --- |
| Where the example prompts come from | "Written fresh, modelled on yours". Nothing from his sessions goes into this public repo. |
| Which mistake is worse | "Wrong skills is worse". A miss falls back to asking him. |
| When to ask him | "Unsure, or line missing". |
| How to ask him | His words: "The router asks the user in an interactive question presenting available added skills to check (multiple allowed) with an input field to allow custom input". |
| When the model eval runs | "By hand before a release". |

Earlier rulings this builds on: "there must be visibility into what skills are currently being used
when starting a new arc of work or when skills are chosen. when undecisive dont assume or guess
always confirm".

## Three checks

| # | Check | Proves | Runs | Cost |
| --- | --- | --- | --- | --- |
| 1 | Matching eval | The right tag for a prompt | Every PR, in CI | None, no model |
| 2 | Obedience guard | The reply names its skills, or the owner was asked | Every reply | None |
| 3 | Behaviour eval | Skills load and the agent asks when unsure | By hand before a release | Model usage |

### Check 1: matching eval

A labelled set of prompts, run through `route.mjs` with no model.

- **File:** `plugins/khubaib/skills/skill-router/evals/matching.json`. Each case has `prompt`,
  `expect` (a tag name, or `none`), `set` (`must` or `tracked`) and a one-line `why`.
- **Size:** start with about 50 cases, grow to about 100. Every tag gets at least four cases that
  should match and two near misses that should not. About a fifth of the set is `none`: questions,
  small talk, and tasks outside every tag.
- **Source:** written fresh, in the style of his prompts (loose, dictated, several asks in one
  message). Every wrong match seen in real use is added as a case in the PR that fixes it. The
  first case is the 2026-12-01 one.
- **Two error kinds, counted apart,** because he ruled a wrong tag worse than no tag:
  - *wrong tag*: the script named a tag and it is not the expected one (including a tag on a
    `none` case);
  - *miss*: the script named no tag where one was expected.
- **Pass bar:**
  - `must` set: zero wrong tags and zero misses. These are regression cases; one failure fails CI.
  - `tracked` set: wrong-tag rate at most 5%, miss rate at most 20%. The run prints both rates and
    lists every failing case.
  - The 5% and 20% figures are a starting estimate, not measured. The first run on the real
    inventory sets the baseline, and the owner confirms the bars then.
- **Runner:** a node test beside the existing ones, so `node --test` and CI pick it up. It also
  prints a per-tag table.
- **What changes in the router to pass it** is out of scope here. Likely candidates: phrase
  triggers instead of single words, and negative triggers per tag. Each is its own PR, judged by
  this eval.

### Check 2: obedience guard

Two parts. The first is a harness check; the second is how the agent asks.

**2a. A `Stop` hook on the first line.**

- When the router gave a note this turn, the reply must open with the visible line (tag, skills
  used, why any was skipped), or the turn must contain a question to the owner about which skills
  to use.
- The router hook records what it suggested for the turn in a small state file in the plugin's
  data folder, keyed by session. The `Stop` hook reads it. No note this turn means no check.
- On a miss the hook blocks once and tells the agent to do 2b. If it is already continuing from a
  block (`stop_hook_active`), it lets the reply through and prints one visible line, so there is no
  loop.
- It checks the line's shape and that the named skills are in the inventory. It does not judge
  whether they were the right skills; that is check 1 and check 3.
- It runs in the main session only. A subagent cannot ask the owner, so its rule stays "say so in
  the first line and tell the parent".
- Failures of the hook itself exit non-zero without blocking, as the other plugin hooks do.

**2b. The question.**

- Asked when the agent is unsure (no tag fits, two fit, or skills clash outside the priority
  order), and as the recovery step when 2a blocks.
- Form: one interactive question with several answers allowed. The options are trusted skills from
  the inventory, the router's best candidates first, and a free-text field for anything else.
- Known limit: the interactive question tool takes at most four options. So the question shows
  the top four candidates, and the free-text field accepts any other skill name or tag. `/khubaib:skills`
  shows the whole list. If a longer tick-list is needed, that is a new decision.
- The note text and `SKILL.md` are updated to describe this form.

### Check 3: behaviour eval

Real sessions, scored, using `claude plugin eval`. Claude Code already ships this, so nothing of our
own is built for it.

- **Where:** `plugins/khubaib/evals/`, the default the command looks for.
- **Cases:** about 15. Each is a prompt plus graders:
  - a clear match: the named skill is loaded (the command has a `tool_used: Skill` grader) and the
    first line names it;
  - no match on a task-shaped prompt: the agent asks instead of starting;
  - two tags fit: the agent asks;
  - a prompt outside every tag: no skill is forced and the agent says none fits;
  - a clash inside one tag: the earlier skill wins and the reply says which rule won.
- **Graders:** scripted checks first (tool used, first-line pattern). A model grader only where the
  answer is a judgement, such as "did it ask before starting".
- **Runs:** three per case, the command's default, because output varies between runs.
- **Baseline:** the command runs a second arm without the plugin and reports the difference, which
  shows what the router adds over Claude Code's own matching.
- **Pass bar:** every case passes in at least two of three runs. This is an estimate until the
  first run; the owner confirms it then.
- **When:** by hand before a release, or when the note text, the inventory's tags or the hooks
  change. The result file is linked in the PR. Each run costs model usage, so it is never in CI
  and always asked for first.
- **Open point:** the dedicated documentation page for the command has not been read yet, only its
  help text and the plugin reference. Read it before writing the cases.

## Build order

1. Check 1, with the first 50 cases. It is free and catches the error already seen.
2. Check 2a and 2b together, in one PR.
3. Check 3, after reading the eval command's documentation.

Each is a small PR off `main` with its own tests, and a mutation proof for every guard.

## Edge cases

- **Slash commands and one-word replies** get no note today. They need `none` cases so that stays
  true.
- **A prompt with two tasks** ("fix the bug and open a PR"). Expected today: the first matching tag.
  The eval records these as `tracked` with the tag he would expect, so the rate shows the cost.
- **A skill in the inventory that is not installed** is not suggested. Check 2a must use the same
  installed list, or it would demand a skill that cannot load.
- **Compaction or resume** mid-turn: the state file may be stale. It carries the turn's prompt hash;
  a mismatch means no check.
- **Several sessions at once:** the state file is per session, so they do not collide.
- **The owner answers the question with free text** that is not a skill or tag: the agent says so
  and asks once more; it does not guess.

## Risks

- **A blocking hook that is wrong is worse than no hook.** 2a blocks once only, and its own failure
  never blocks.
- **Eval sets go stale.** A change to tags or trigger words must touch `matching.json` in the same
  PR; a test fails when a tag has fewer than six cases.
- **Model evals cost usage.** By hand only, with the command's cost ceiling set on every run.

## Sources

- Claude Code hooks reference, <https://code.claude.com/docs/en/hooks>: a `Stop` hook receives
  `last_assistant_message`, and "exit code 2 on these events sends Claude back to keep working".
- Claude Code plugins reference, <https://code.claude.com/docs/en/plugins-reference>: the
  `experimental.evals` field is the "Directory that holds the plugin's eval cases when it isn't the
  default `evals/`". It links the eval page, <https://code.claude.com/docs/en/plugin-evals.md> (not
  read yet).
- `claude plugin eval --help`, Claude Code 2.1.331, read 2026-12-01: cases are `case.yaml` or
  `prompt.md` with `graders/*.md`; `--runs` defaults to 3; `--ablation with-without` adds a
  no-plugin arm; `tool_used: Skill` is a grader; `--max-cost-usd` sets a ceiling; a passing suite
  "is not a security vetting".
- Anthropic, "Demystifying evals for AI agents",
  <https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents>: "20-50 simple tasks
  drawn from real failures is a great start"; "We recommend choosing deterministic graders where
  possible"; "Because model outputs vary between runs, we run multiple trials".
- Anthropic, "Create strong empirical evaluations",
  <https://platform.claude.com/docs/en/test-and-evaluate/develop-tests>: "Design evals that mirror
  your real-world task distribution."

Not confirmed from the page text, only from a summary of it: the exact wording on how
`additionalContext` reaches the model, and the limit on repeated `Stop` blocks. Confirm both before
building check 2a.
