export type Builder = 'builder' | 'builderUp';
export type Attempt = { outcome: 'failed' | 'limit' };
export type Roles = { builder: object; builderUp?: object };

const triesPerChunk = 2;

export function nextAttempt(history: readonly Attempt[], roles: Roles, start: Builder): Builder | 'ask' | 'limit' {
  if (!roles.builder) throw new Error('nextAttempt: no builder role');
  if (start !== 'builder' && start !== 'builderUp') throw new Error(`nextAttempt: unknown builder line: ${start}`);
  if (start === 'builderUp' && !roles.builderUp) throw new Error('nextAttempt: chunk marked builderUp, no builderUp role');
  const unknown = history.find(({ outcome }) => outcome !== 'failed' && outcome !== 'limit');
  if (unknown) throw new Error(`nextAttempt: unknown outcome: ${unknown.outcome}`);

  if (history.at(-1)?.outcome === 'limit') return 'limit';
  const failed = history.filter(({ outcome }) => outcome === 'failed').length;
  if (failed < triesPerChunk) return start;
  const levelUp = start === 'builder' && failed === triesPerChunk && roles.builderUp;
  return levelUp ? 'builderUp' : 'ask';
}
