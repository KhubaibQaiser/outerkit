import { isHeld } from './guardrail-registry.mjs';
import { isObject } from './layers.mjs';
import { SERVER_LIST_NOTICE, trustedPool } from './pool.mjs';

const STATES = ['on', 'off'];
const REASON_LIMIT = 160;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

const KINDS = {
  skill: { where: 'the pool', ids: ({ pool }) => pool.skills.map(({ id }) => id) },
  plugin: { where: 'the pool', ids: ({ pool }) => pool.plugins.map(({ id }) => id) },
  mcp: { where: 'the pool', ids: ({ pool }) => pool.mcp.map(({ id }) => id) },
  guardrail: { where: 'the registry', ids: ({ registry }) => registry.guardrails.map(({ id }) => id) },
  lint: { where: "the lint plugin's rules", ids: ({ registry }) => registry.lintRules },
};

function citeProblem(cites, profile) {
  if (!Array.isArray(cites) || cites.length === 0) return 'cites no topic';
  for (const cite of cites) {
    const topic = cite?.topic;
    if (!Object.hasOwn(profile.topics, topic)) return `cites ${JSON.stringify(topic)}, which the profile does not have`;
    if (profile.topics[topic].status !== 'confirmed') return `cites ${JSON.stringify(topic)}, which is not confirmed`;
  }
  return null;
}

function problemOf(proposal, known) {
  if (!isObject(proposal)) return 'not an object';
  const { kind, id, state, reason, cites } = proposal;
  if (!Object.hasOwn(KINDS, kind)) return `the kind must be one of ${Object.keys(KINDS).join(', ')}`;
  if (!STATES.includes(state)) return `the state must be ${STATES.join(' or ')}`;
  if (!KINDS[kind].ids(known).includes(id)) return `${JSON.stringify(id)} is not in ${KINDS[kind].where}`;
  if (kind === 'guardrail' && state === 'off' && isHeld(id)) return `${JSON.stringify(id)} is held and cannot be off`;
  if (typeof reason !== 'string' || reason.trim() === '' || LINE_BREAK.test(reason) || reason.length > REASON_LIMIT) {
    return `the reason must be one line of at most ${REASON_LIMIT} characters`;
  }
  return citeProblem(cites, known.profile);
}

const orderKey = ({ kind, id }) => JSON.stringify([kind, id]);

export async function gatherPool({ env, repoRoot, ask, deps }) {
  const listServers = await ask(SERVER_LIST_NOTICE);
  return trustedPool({ env, repoRoot, listServers, deps });
}

export function proposeAll({ profile, pool, registry, sources }) {
  const accepted = new Map();
  const rejected = [];
  const found = sources.flatMap((source) => {
    const list = source({ profile, pool });
    if (!Array.isArray(list)) throw new TypeError('a proposal source must return a list');
    return list;
  });
  for (const proposal of found) {
    const problem = problemOf(proposal, { profile, pool, registry }) ?? (accepted.has(orderKey(proposal)) ? 'proposed twice' : null);
    if (problem === null) accepted.set(orderKey(proposal), proposal);
    else rejected.push({ proposal, problem });
  }
  return { proposals: [...accepted.keys()].sort().map((key) => accepted.get(key)), rejected };
}
