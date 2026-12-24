export type Answer = { question: string; answer: string }
export type Common = { work: string; statusFile: string | null; statusBoard: string | null; answers?: readonly Answer[] }
export type Chunk = { name: string; text: string }
export type BuiltChunk = Chunk & { summary: string; tests: readonly string[] }

export type AlignInput = Common & { request: string }
export type DesignInput = Common & { alignmentText: string; mockupFolder: string; remarks?: string }
export type PlanInput = Common & { alignmentText: string; mockup?: string; findings?: string }
export type TaskCreatorInput = Common & { planText: string; tracker: boolean }
export type BuilderInput = Common & { chunk: string; chunkText: string; mockup?: string; findings?: string; branch?: string }
export type PlanReviewInput = Common & { alignmentText: string; planText: string; mockup?: string }
export type CodeReviewInput = Common & { pr: string; chunks: readonly Chunk[] }
export type UiReviewInput = CodeReviewInput & { mockup?: string }
export type PrHandlerInput = Common & { branch: string } & (
  | { title: string; chunks?: readonly BuiltChunk[] }
  | { pr: string; review: { result: string; crossReviewed: boolean } }
)
export type TrackerInput = Common & { setting: { tracker: string; space: string; container: string }; items: readonly object[] }

export type Question = {
  question: string
  why: string
  choices: { value: string; description: string }[]
  recommended: string
}
type Asks = { questions: Question[] }
export type AlignResult = Asks & { done: boolean; ui: boolean; summary: string }
export type DesignResult = Asks & {
  done: boolean
  mockups: { name: string; idea: string; page: string; screenshots: string[] }[]
  recommended: { name: string; reason: string } | null
}
export type PlanResult = Asks & { done: boolean; summary: string }
export type TaskCreatorResult = Asks & {
  done: boolean
  summary: string
  pullRequests: { slug: string; title: string; steps: string[][] }[]
}
export type BuilderResult = Asks & { done: boolean; summary: string; tests: string[]; installs: string[] }
export type ReviewResult = Asks & {
  findings: { where: string; problem: string; example: string; fix: string }[]
  summary: string
}
export type PrHandlerResult = Asks & { done: boolean; url: string; summary: string }
export type TrackerResult = Asks & {
  items: {
    id: string
    title: string
    parent: string | null
    status: 'todo' | 'building' | 'in review' | 'done' | 'stopped'
    build: string | null
    review: string | null
    pr: string | null
    key: string
  }[]
  cannot: string[]
}

export function alignBrief(input: AlignInput): string {
  throw new Error(`alignBrief: wording not written yet for ${input.work}`)
}

export function designBrief(input: DesignInput): string {
  throw new Error(`designBrief: wording not written yet for ${input.work}`)
}

export function planBrief(input: PlanInput): string {
  throw new Error(`planBrief: wording not written yet for ${input.work}`)
}

export function taskCreatorBrief(input: TaskCreatorInput): string {
  throw new Error(`taskCreatorBrief: wording not written yet for ${input.work}`)
}

export function builderBrief(input: BuilderInput): string {
  throw new Error(`builderBrief: wording not written yet for ${input.work}`)
}

export function planReviewBrief(input: PlanReviewInput): string {
  throw new Error(`planReviewBrief: wording not written yet for ${input.work}`)
}

export function codeReviewBrief(input: CodeReviewInput): string {
  throw new Error(`codeReviewBrief: wording not written yet for ${input.work}`)
}

export function uiReviewBrief(input: UiReviewInput): string {
  throw new Error(`uiReviewBrief: wording not written yet for ${input.work}`)
}

export function prHandlerBrief(input: PrHandlerInput): string {
  throw new Error(`prHandlerBrief: wording not written yet for ${input.work}`)
}

export function trackerBrief(input: TrackerInput): string {
  throw new Error(`trackerBrief: wording not written yet for ${input.work}`)
}
