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

function oneOf<const T>(value: unknown, allowed: readonly T[], cell: string): T {
  const found = allowed.find((one) => one === value);
  if (found === undefined) throw new Error(`modes.json: ${cell} is ${JSON.stringify(value)}, not one of ${allowed.join(', ')}`);
  return found;
}

function read<T>(value: unknown, meanings: readonly (readonly [RegExp, T])[], cell: string): T {
  const found = typeof value === 'string' ? meanings.find(([pattern]) => pattern.test(value)) : undefined;
  if (!found) throw new Error(`modes.json: ${cell} is ${JSON.stringify(value)}, which is not understood`);
  return found[1];
}

export function stagePlan(mode: Mode): StagePlan {
  if (!Object.hasOwn(modes.stages, mode) && !Object.hasOwn(modes.presets, mode)) throw new Error(`unknown mode: ${mode}`);
  const stages = modes.stages[mode];
  const preset = modes.presets[mode];
  for (const [table, row] of Object.entries({ stages, presets: preset })) {
    if (!row) throw new Error(`modes.json: ${table}.${mode} is missing`);
  }
  const stage = <T>(column: keyof typeof stages, meanings: readonly (readonly [RegExp, T])[]) =>
    read(stages[column], meanings, `stages.${mode}.${column}`);
  const knob = <const T>(column: keyof typeof preset, allowed: readonly T[]) => oneOf(preset[column], allowed, `presets.${mode}.${column}`);
  return {
    align: stage('Align', [[/^Full$/, 'full'], [/^Short$/, 'short']]),
    plan: knob('plan', ['design-doc', 'plan', 'short']),
    planReviewed: stage('Plan', [[/; not reviewed$/, false], [/; reviewed( by the other provider)?$/, true]]),
    tasks: stage('Tasks', [[/^Yes$/, true]]),
    prSize: knob('prSize', ['task', 'slice']),
    tests: knob('tests', ['test-first-edges', 'test-first', 'breakable-logic', 'none']),
    reviewRounds: knob('reviews', [1, 2, 3]),
    reviewers: { ui: stage('Review', [[/^UI and code,/, true], [/^Code only,/, false]]), code: true },
    reviewAt: knob('reviewAt', ['each-pr', 'end']),
    answerEach: stage('His answer', [[/^Each PR($| \()/, true], [/^None:/, false]]),
  };
}
