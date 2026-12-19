# Outerkit: the intended direction, in Khubaib's words

**What this file is.** Khubaib's own description of where outerkit is going, saved on his
instruction of 2026-12-19: "save below questions as my intended direction/roadmap for the outerkit
and the plan needs to match it."

**How to use it.** This is the source the design and every plan are checked against. The text
below is his, word for word, as he gave it on 2026-12-19 in two messages. It was dictated, so
"AutoKit" in it means outerkit. "Anthropic" in it is the model provider, as in "if the builder ... is from Anthropic". Nothing in it has been corrected or reworded. Where
he later answered a question that settles a detail of it, the answer is in
`product-direction.md` and the design follows the answer.

**Checked against it:** `guided-flow-design.md`, section "Coverage of the intended direction".

---

## Part one and part two, his first message

> Okay, before reviewing this PR, I need you to answer whether this current plan supports all these features that I previously asked, like starting from the very beginning, setting AutoKit in a new repository, and it interviews aggressively to find out the intent, the problem, what the product is about, what is the direction, what is the short-term scope versus the long-term scope versus what tech stack is going to be used. Is it going to be monorepo or a single repo? What the backend does it have a backend? What the backend is going to look like? What is the tech stack for the backend and for the front end? And what is going to be the CI/CD pipeline? So each and everything at the start to be determined, because that basically determines what skills and hooks are going to be used, right? So that needs to be evaluated. And in an already set up repository, you would already know what tech stack it is. Review the tech stack, log files, documents, and major flows. So just assess the repository overall and then develop the understanding, and then don't assume that your understanding is correct. Go to the user, explain this is the understanding, get corrections from the user, interview aggressively again, and once the understanding has been developed and is in alignment with the user, only then proceed with the suggestions and installing the skills and setting up the right workflow. That is part one.

> The second part is the workflows, right? AI native workflows. So whenever a new feature is presented by the user, first of all, using the varied skill, because there are some skills that are global, for example, superpower, brainstorming. Those are like general skills that apply irrespective of what kind of project is it, what kind of language is used, what tech stack it is. Those are general engineering principles. So those apply everywhere in every engineering product, right? So brainstorming session is done, context is gathered, alignment is made to make sure that your understanding or agent's understanding is exactly as what user's intention is. So that needs to be aligned.

> Once that is done, if there is any new dependencies need to be installed, you need to go find the right dependencies, and not just one option, but present 2-3 options to the user and suggest why each one is preferred over the other. So explain the trade-offs, let the user decide which one to use.

> Once that is done, write down the plan with the brief, the problem, and the overall scope, functional, non-functional requirements, like in the general engineering principles, following the standard engineering principles, and then what is the end result going to look like, which is going to be more or less the acceptance criteria for the overall plan. Once the plan has been written, it gets reviewed by the user, and use visuals or graphs wherever they fit in. So use that as much as possible to easily explain the overall architecture or flow, user journeys, use class diagrams, use wherever they fit. We'll use user journey diagrams, flow diagrams. So use the diagrams aggressively where they fit.

> Once the plan has been agreed, then it gets passed to another agent, which basically you can say kind of like creates tickets, small tickets. And for that, either we can use an external tool like Linear or something, or it can be written down inside the repository as well, in the document, right? In that plan folder. So that can be like a plan folder. Inside that there is a complete plan. Then there is a breakdown of that plan into smaller chunks that are like independently deliverable smaller chunks of that bigger plan.

> And then once that plan has been divided into smaller chunks, independent smaller chunks, then that gets handed over to the builder. What that builder does is it picks up the tickets or the smaller chunks of work and then assign it to sub-agents. That sub-agent can be mid-level model, for example, Sonnet, or the equivalent of Sonnet in other providers. So that can be that. No hard coding what model is going to be used. I'll come back to what model to use, what flow to use, what provider to use later at the end. So once that builder assigns it to different agents, the agents go and start their work. Each agent or each task should have its acceptance criteria clearly written, right? So each agent go get their work done, match against the acceptance criteria. If it's not met, goes back, tries to complete it again.

> Once that is done, put up the PR, hand it over to a reviewer, and that is these cross providers. So if the builder or the sub-agent is from Anthropic, the reviewer would be OpenAI or Gemini or any other provider, basically, that is configurable. I'll come back to it later. So once that is done, it goes into a loop, but the intensity or the depth of the review is going to be that depends on what mode is currently that session is working in. And I'll explain the modes as well at the end.

> So once that is done, review is done, acceptance criteria is met, then PR is pushed, and that PR follows the predefined template. And that template needs to be evolved as well, but I'll come back to it later. So that template, that PR gets put up, the agent waits for the PR or the CI to be green. Once it is green, it is notified to the user that it is up for review, and then allow the user to review it. And the user either gives the signal that the PR is good or not, if things need to change or not. And then the agent takes over and either merges it or fixes the issues. And that's how the work keep on working.

> And since the bigger plan is going to be divided into smaller chunks, there are going to be obviously probably tens of subtasks. There needs to be a concurrency because we don't want to waste tokens as well. So there needs to be a concurrency. The coordinator can like spin up 3 or 4. That is also going to be configurable per mode, right? Chunks or the sub-agents, and those sub-agents can perform their work and then do the review and come back.

> Now, this is like the general workflow. What agent to use, at what stage, who is going to design or who is going to plan first, that is going to be a frontier model from any of the providers. That is going to be configurable inside AutoKit. What if that particular feature needs a design, then who is going to be the designer? That is again going to be a frontier model. Again, depending on the mode as well. So there are like 2 layers. One, if let's say mode is critical, then it is going to be a frontier model working on the design. But if the mode is standard or sprint, I would also replace the wording sprint with YOLO. Okay, so if it is YOLO, then the mocks can be designed by a low-end model as well, because it's just for mocks. It's an experiment or something that don't need very deliberate or carefully designed UI UX.

## Part three, his second message

> Other than that, this needs to be this AutoKit needs to have an internal dashboard inside the project that is going to present the overall state of that project, what modes are there, what tools are going to be used, what um, for each mode, what model is going to be used at each step. Because as explained, there are different steps: planner, task creation step, subtasks, then builder, then reviewers. Reviewers, there are two types of reviewers: UI reviewer and then code reviewer. And then there is PR handling stuff, which needs to create PRs, listen to CI fixes and everything.

> And then there is going to be memory or the self-learning phase, where we can use either Notion or Google Doc to track that and keep on learning as we go. So learning from the previous mistakes, not doing that mistakes again.

> And then having enforcement, and also inside AutoKit having evals to test whether all of these flows are being tested, because obviously for this we might need telemetry or events being tracked to make sure that these workflows are enforced, the modes are enforced, the precedence order of the rules are enforced. So all of this needs to have some visibility either inside AutoKit or it's CI or something. But all of this matters for the future direction of AutoKit. And if you still have any confusion, go ahead and interview me.

## Part four, added on 2026-12-19 while the plans were being started

> One more thing to ensure is that code quality and avoiding code antipatterns e.g. not using useEffect in React and avoid as much as possible and any other thing related to codebase quality to avoid slop must go through linters wherever possible

---

## Earlier statements of direction

His description of 2026-12-17 (per-project setup, his own skills on top, modes, two mock levels,
QA scored against acceptance criteria, build by one provider and review by another, him deciding
at every key step) is recorded as requirements PD1 to PD15 in `product-direction.md`, with his
quoted goal: outerkit "is there just to help the user with its own research and recommendations.
But the final call is on the user to choose."
