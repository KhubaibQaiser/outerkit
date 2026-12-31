const rule = (number, text, ids, enforcedBy) => Object.freeze({ rule: number, text, ids: Object.freeze(ids), enforcedBy });

export const HELD = Object.freeze([
  rule(1, 'The safety guard, and the secrets rules.', ['safety-guard', 'secrets-rules'], 'A hook, with a fixed id'),
  rule(2, 'Security findings go to Khubaib privately, never into a public issue.', ['security-findings-private'], 'Text only'),
  rule(3, 'The quality guards on edit and on commit.', [
    'react-practices-edit', 'react-practices-commit',
    'backend-quality-edit', 'backend-quality-commit',
    'postgres-quality-edit', 'postgres-quality-commit',
    'no-workarounds-edit', 'no-workarounds-commit',
    'web-security-edit', 'web-security-commit',
    'lint-disable-edit',
  ], 'A hook after the edit (it reports, it cannot prevent), and the commit hook and CI (they block)'),
  rule(4, 'Existing tests pass and CI is green before merge.', ['tests-and-ci-green-before-merge'], "The repository's branch protection (required CI checks), and the workflow's wait for checks"),
  rule(5, 'Merge needs his word, in every mode except `yolo`.', ['merge-needs-his-word'], "The workflow's question, answered in the app. GitHub cannot prove the answer. In `yolo` the workflow merges each slice PR when CI is green, and the one review runs at the end of the run"),
  rule(6, 'No claim without a check. What was not checked is stated.', ['no-claim-without-check'], 'Text only. No script can check it'),
  rule(7, 'Review findings are shared with him, including the ones not fixed.', ['review-findings-shared'], "Text, and the review step's typed result reaching his question"),
  rule(8, 'A workflow agent returns its questions as data.', ['workflow-ask', 'workflow-permission'], 'A hook on each prompt and subagent start (it instructs, it cannot prevent), and one that refuses a permission request'),
]);
