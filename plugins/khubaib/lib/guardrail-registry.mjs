import { HELD } from './held.mjs';

const heldIds = new Set(HELD.flatMap(({ ids }) => ids));

export const isHeld = (id) => heldIds.has(id);

const guardrail = (id, kind, about, hook) => Object.freeze({ id, held: isHeld(id), kind, ...(hook && { hook }), about });

export const GUARDRAILS = Object.freeze([
  guardrail('safety-guard', 'hook', 'Refuses dangerous tool calls'),
  guardrail('secrets-rules', 'hook', 'Keeps secrets from being read or written'),
  guardrail('react-practices-edit', 'hook', 'React rules after an edit', 'react-practices:hook'),
  guardrail('react-practices-commit', 'hook', 'React rules before a commit', 'react-practices:commit-hook'),
  guardrail('backend-quality-edit', 'hook', 'Backend rules after an edit', 'backend-quality-bar:hook'),
  guardrail('backend-quality-commit', 'hook', 'Backend rules before a commit', 'backend-quality-bar:commit-hook'),
  guardrail('postgres-quality-edit', 'hook', 'Postgres rules after an edit', 'postgres-quality-bar:hook'),
  guardrail('postgres-quality-commit', 'hook', 'Postgres rules before a commit', 'postgres-quality-bar:commit-hook'),
  guardrail('no-workarounds-edit', 'hook', 'No workarounds after an edit', 'no-workarounds:hook'),
  guardrail('no-workarounds-commit', 'hook', 'No workarounds before a commit', 'no-workarounds:commit-hook'),
  guardrail('web-security-edit', 'hook', 'Web security rules after an edit', 'web-security:hook'),
  guardrail('web-security-commit', 'hook', 'Web security rules before a commit', 'web-security:commit-hook'),
  guardrail('lint-edit', 'hook', 'The project\'s lint after an edit', 'lint-edit-hook:hook'),
  guardrail('lint-commit', 'hook', 'The project\'s lint before a commit', 'lint-commit-hook:commit-hook'),
  guardrail('lint-disable-edit', 'hook', 'No lint disables before an edit', 'lint-disable-hook'),
  guardrail('ask-evidence', 'hook', 'A question needs its brief first', 'ask-evidence'),
  guardrail('ask-via-tool', 'hook', 'Questions go through the question tool', 'ask-via-tool'),
  guardrail('summary-block', 'hook', 'A long reply ends with a summary', 'summary-block'),
  guardrail('skill-router', 'hook', 'Suggests the skills to load', 'route'),
  guardrail('workflow-ask', 'hook', 'A workflow agent returns questions as data', 'workflow-ask'),
  guardrail('workflow-permission', 'hook', 'A workflow agent is refused a permission request', 'workflow-permission'),
  guardrail('folder-hierarchy', 'ci', 'Subcomponents sit in components/ under their component'),
  guardrail('security-findings-private', 'text', 'Security findings stay private'),
  guardrail('tests-and-ci-green-before-merge', 'branch', 'Tests and CI pass before a merge'),
  guardrail('merge-needs-his-word', 'text', 'A merge waits for the owner outside yolo'),
  guardrail('no-claim-without-check', 'text', 'Claims are checked, gaps are stated'),
  guardrail('review-findings-shared', 'text', 'Every review finding reaches the owner'),
]);

const knownIds = new Set(GUARDRAILS.map(({ id }) => id));

export const knownGuardrail = (id) => knownIds.has(id);
