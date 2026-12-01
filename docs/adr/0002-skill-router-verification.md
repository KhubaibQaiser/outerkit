# ADR 0002: Prove the skill router with three checks

Status: proposed (2026-12-01). Only Khubaib accepts an ADR.

## Context

The skill router suggests trusted skills by adding a note to each prompt. Its unit tests prove the
code, not that prompts get the right tag, nor that the agent follows the note. In its first live
session it tagged a design question as `review-pr` on the word "review". A note is context the model
reads ([hooks docs](https://code.claude.com/docs/en/hooks)); nothing in Claude Code makes the model
act on it.

Anthropic's guidance on evals says to start small from real failures, prefer scripted graders, and
run several trials because output varies
([Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)).
Claude Code ships `claude plugin eval`, which runs a plugin's cases with and without the plugin and
has a grader for "the Skill tool was used"
([plugins reference](https://code.claude.com/docs/en/plugins-reference)).

## Decision

Verify the router in three layers, cheapest first. The detail is in
[the spec](../skill-router-verification.md).

1. **Matching eval.** A labelled set of freshly written prompts, run through the routing script in
   CI with no model. Wrong tags and misses are counted apart, and a wrong tag is the worse error.
2. **Obedience guard.** A `Stop` hook checks that a reply which got a router note opens with the
   line naming its tag and skills, or that the owner was asked. It blocks once. The question to
   the owner is a tick-list of trusted skills with a free-text field, asked when the agent is
   unsure or when the line was missing.
3. **Behaviour eval.** A small suite for `claude plugin eval`, run by hand before a release.

## Alternatives

- **Unit tests only.** Free, but blind to matching quality and to whether the agent follows.
- **A model eval only.** Closest to real use, but it costs usage on every run, so it cannot gate
  each PR, and a model run is a slow way to find a bad trigger word.
- **Our own eval runner.** Claude Code already has one; building another would repeat it.
- **Ask the owner at every new arc of work.** Most control, but a question on most tasks. He chose
  to be asked only when the agent is unsure or the line is missing.
- **Real prompts as the eval set.** Most realistic, but the repo is public.

## Consequences

- A change to tags or trigger words must update the labelled set in the same PR.
- One more `Stop` hook runs on every reply. A wrong block costs one extra turn; it never loops.
- The interactive question takes at most four options, so the tick-list shows the top candidates
  and relies on the free-text field for the rest.
- The pass bars in the spec are estimates until the first runs; the owner confirms them then.
- The behaviour eval costs model usage and is always asked for first.
