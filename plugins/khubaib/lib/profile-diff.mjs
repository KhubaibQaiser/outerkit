import { isDeepStrictEqual } from 'node:util';

import { TOPICS } from './interview.mjs';

const DECLINED_NOTE = 'you declined this earlier';

function topicOf(profile, key, which) {
  const topic = profile.topics[key];
  if (topic === undefined) throw new Error(`the ${which} profile has no topic ${JSON.stringify(key)}`);
  return topic;
}

export function diffProfile(oldProfile, newProfile) {
  const pairs = TOPICS.map(({ key }) => ({ key, before: topicOf(oldProfile, key, 'old'), after: topicOf(newProfile, key, 'new') }));
  const changed = pairs.filter(({ before, after }) => before.status !== after.status || !isDeepStrictEqual(before.answer, after.answer)).map(({ key }) => key);
  const reopened = changed.length === 0 ? [] : pairs.filter(({ before }) => before.status === 'not-decided').map(({ key }) => key);
  return { changed, reopened };
}

export function affectedProposals(proposals, changed, declined = []) {
  return proposals
    .filter(({ cites }) => cites.some(({ topic }) => changed.includes(topic)))
    .map((proposal) => (declined.some(({ kind, id }) => kind === proposal.kind && id === proposal.id) ? { ...proposal, note: DECLINED_NOTE } : proposal));
}
