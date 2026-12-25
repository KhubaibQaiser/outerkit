#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const TIMEOUT_MS = 10_000;
const REFUSED = 403;
const OTHER_SITE = 'https://other-site.invalid';
const OWN_DIRECTIVES = ['base-uri', 'form-action', 'frame-ancestors'];
const USAGE = 'usage: check-site.mjs --url <address> [--change <path>]... [--report-only]';

const OPEN_SOURCE = /^(?:https?:|data:|(?:https?:\/\/)?\*(?:\.[a-z]+)?(?::\S+)?)$/;

const directivesOf = (policy) =>
  new Map(
    policy
      .toLowerCase()
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources])
      .reverse(),
  );
const isOpen = (sources) => sources.some((source) => OPEN_SOURCE.test(source));

function scriptProblem(directives) {
  const scripts = directives.get('script-src') ?? directives.get('default-src');
  if (!scripts) return 'the policy has no script-src or default-src';
  const lists = [scripts, directives.get('script-src-elem') ?? scripts];
  if (lists.some((list) => list.includes("'unsafe-eval'"))) return "the policy allows 'unsafe-eval'";
  if (lists.some((list) => !list.includes("'strict-dynamic'") && isOpen(list))) return 'the policy allows scripts from any site';
  return null;
}

function objectProblem(directives) {
  const objects = directives.get('object-src') ?? directives.get('default-src');
  return objects?.join(' ') === "'none'" ? null : "the policy does not set object-src to 'none'";
}

const ownProblem = (name) => (directives) => {
  if (!directives.has(name)) return `the policy has no ${name}`;
  return isOpen(directives.get(name)) ? `${name} in the policy allows any site` : null;
};

const POLICY_CHECKS = [...OWN_DIRECTIVES.map(ownProblem), objectProblem, scriptProblem];

function policyProblems(header) {
  const policies = header.split(',').map(directivesOf);
  return POLICY_CHECKS.flatMap((check) => {
    const found = policies.map(check);
    return found.includes(null) ? [] : [found[0]];
  });
}

export function headerProblems(headers, { https, reportOnly = false }) {
  const problems = [];
  const enforced = headers.get('content-security-policy');
  const reported = headers.get('content-security-policy-report-only');
  const policy = reportOnly ? (reported ?? enforced) : (enforced ?? reported);
  if (!policy) problems.push('no content-security-policy');
  else problems.push(...policyProblems(policy));
  if (!enforced && reported && !reportOnly) problems.push('the content-security-policy only reports, it does not block');
  if (https && !/max-age\s*=\s*"?0*[1-9]/i.test(headers.get('strict-transport-security') ?? '')) problems.push('no strict-transport-security with a max-age above 0');
  if (headers.get('x-content-type-options')?.split(',')[0].trim().toLowerCase() !== 'nosniff') problems.push('x-content-type-options is not nosniff');
  if (!headers.get('referrer-policy')) problems.push('no referrer-policy');
  return problems;
}

const WAYS = [
  ['with Sec-Fetch-Site: cross-site', { 'sec-fetch-site': 'cross-site' }],
  ['without Sec-Fetch-Site', {}],
];

async function changeProblems(address) {
  const problems = [];
  for (const [way, extra] of WAYS) {
    const response = await fetch(address, {
      method: 'POST',
      headers: { origin: OTHER_SITE, 'content-type': 'application/x-www-form-urlencoded', ...extra },
      body: '',
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status !== REFUSED) problems.push(`${address.pathname}: a change from another site ${way} got ${response.status}, not ${REFUSED}`);
  }
  return problems;
}

export function addressProblem(asked, answered) {
  const from = new URL(asked);
  const to = new URL(answered);
  if (to.host !== from.host) return `the page redirects to ${to.origin}: check a page that stays on this site`;
  return from.protocol === 'https:' && to.protocol !== 'https:' ? `the page redirects to ${to.origin}, which is not https` : null;
}

async function check({ url, change = [], 'report-only': reportOnly = false }) {
  const page = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const address = addressProblem(url, page.url);
  if (address) return [address];
  const problems = page.ok ? [] : [`the page answered ${page.status}`];
  problems.push(...headerProblems(page.headers, { https: new URL(page.url).protocol === 'https:', reportOnly }));
  for (const path of change) problems.push(...(await changeProblems(new URL(path, url))));
  return problems;
}

async function main() {
  try {
    const { values } = parseArgs({
      options: { url: { type: 'string' }, change: { type: 'string', multiple: true }, 'report-only': { type: 'boolean' } },
    });
    if (!values.url) throw new Error(USAGE);
    const problems = await check(values);
    for (const problem of problems) console.error(`- ${problem}`);
    if (problems.length > 0) process.exitCode = 1;
    else console.log('The headers and the cross-site answers are as expected.');
  } catch (error) {
    console.error(`check-site failed: ${error.message}${error.cause ? ` (${error.cause.message ?? error.cause.code})` : ''}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
