import modes from './modes.json' with { type: 'json' };

type Mode = keyof typeof modes.stages;
export type StagePlan = {
  align: 'full' | 'short';
  plan: 'design-doc' | 'plan' | 'short';
  planReviewed: boolean;
  tasks: true;
  prSize: 'task' | 'slice';
  tests: 'test-first-edges' | 'test-first' | 'breakable-logic' | 'none';
  reviewRounds: 1 | 2 | 3;
  reviewers: { ui: boolean; code: true };
  reviewAt: 'each-pr' | 'end';
  answerEach: boolean;
};

function read<T>(cell: string, meanings: readonly (readonly [RegExp, T])[]): T {
  const found = meanings.find(([pattern]) => pattern.test(cell));
  if (!found) throw new Error(`modes.json: the stage cell ${JSON.stringify(cell)} is not understood`);
  return found[1];
}

export function stagePlan(mode: Mode): StagePlan {
  if (!Object.hasOwn(modes.stages, mode)) throw new Error(`unknown mode: ${mode}`);
  const stages = modes.stages[mode];
  const preset = modes.presets[mode];
  return {
    align: read(stages.Align, [[/^Full$/, 'full'], [/^Short$/, 'short']]),
    plan: preset.plan as StagePlan['plan'],
    planReviewed: read(stages.Plan, [[/not reviewed/, false], [/reviewed/, true]]),
    tasks: read(stages.Tasks, [[/^Yes$/, true]]),
    prSize: preset.prSize as StagePlan['prSize'],
    tests: preset.tests as StagePlan['tests'],
    reviewRounds: preset.reviews as StagePlan['reviewRounds'],
    reviewers: { ui: read(stages.Review, [[/^UI and code/, true], [/^Code only/, false]]), code: true },
    reviewAt: preset.reviewAt as StagePlan['reviewAt'],
    answerEach: read(stages['His answer'], [[/^Each PR/, true], [/^None/, false]]),
  };
}
