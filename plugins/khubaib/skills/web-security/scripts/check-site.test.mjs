import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { addressProblem, headerProblems } from './check-site.mjs';

const script = fileURLToPath(new URL('./check-site.mjs', import.meta.url));
const CSP = "default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const good = {
  'content-security-policy': CSP,
  'strict-transport-security': 'max-age=63072000',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};
const without = (name) => Object.fromEntries(Object.entries(good).filter(([key]) => key !== name));
const problems = (headers, options = {}) => headerProblems(new Headers(headers), { https: true, ...options });

const site = async (t, { headers = good, page = 200, answer = () => 403 } = {}) => {
  const calls = [];
  const server = createServer((request, response) => {
    calls.push({ method: request.method, path: request.url, origin: request.headers.origin, site: request.headers['sec-fetch-site'], type: request.headers['content-type'] });
    response.writeHead(request.method === 'GET' ? page : answer(request), headers).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return { url: `http://127.0.0.1:${server.address().port}`, calls };
};
const check = async (...args) => {
  const child = spawn(process.execPath, [script, ...args]);
  let out = '';
  child.stdout.on('data', (part) => { out += part; });
  child.stderr.on('data', (part) => { out += part; });
  const [code] = await once(child, 'close');
  return { code, out };
};

test('a page with every header has no problem', () => {
  assert.deepEqual(problems(good), []);
});

test('each missing header is named', () => {
  for (const name of Object.keys(good)) assert.match(problems(without(name)).join('\n'), new RegExp(name), name);
  assert.deepEqual(problems(without('strict-transport-security'), { https: false }), []);
});

test('a policy that only reports passes when it is asked for', () => {
  const headers = { ...without('content-security-policy'), 'content-security-policy-report-only': CSP };
  assert.match(problems(headers).join('\n'), /only reports/);
  assert.deepEqual(problems(headers, { reportOnly: true }), []);
  const both = { ...headers, 'content-security-policy': "frame-ancestors 'none'" };
  assert.deepEqual(problems(both, { reportOnly: true }), []);
  assert.match(problems(both).join('\n'), /script-src/);
});

test('a weak policy is named', () => {
  const policy = (value) => problems({ ...good, 'content-security-policy': value }).join('\n');
  for (const name of ['object-src', 'base-uri', 'form-action', 'frame-ancestors']) {
    assert.match(policy(CSP.split('; ').filter((part) => !part.startsWith(name)).join('; ')), new RegExp(name), name);
  }
  assert.match(policy(CSP.replace("default-src 'self'; ", '')), /script-src/);
  assert.match(policy(`${CSP}; script-src 'self' 'unsafe-eval'`), /unsafe-eval/);
  assert.match(policy(`${CSP}; script-src *`), /any site/);
  assert.equal(policy(CSP.replace("default-src 'self'; object-src 'none'", "default-src 'none'")), '');
});

test('a policy that names a directive but opens it is weak', () => {
  const policy = (value) => problems({ ...good, 'content-security-policy': value }).join('\n');
  for (const name of ['base-uri', 'form-action', 'frame-ancestors']) {
    const open = CSP.replace(new RegExp(`${name} '\\w+'`), `${name} *`);
    assert.match(policy(open), new RegExp(`${name} .*any site`), name);
  }
  for (const source of ['data:', 'https:', 'https://*', '*.com', 'https://*.com']) assert.match(policy(`${CSP}; script-src 'self' ${source}`), /scripts from any site/, source);
  assert.match(policy(`${CSP}; script-src 'self'; script-src-elem *`), /scripts from any site/);
  assert.match(policy(`${CSP}; script-src *; script-src 'self'`), /scripts from any site/);
  assert.equal(policy(`${CSP}; script-src 'self' https://*.example.com`), '');
  assert.equal(policy(`${CSP}; script-src 'nonce-abc' 'strict-dynamic' https: 'unsafe-inline'`), '');
});

test('several policies are judged together, and one that allows eval is not saved by one that is silent', () => {
  const policy = (value) => problems({ ...good, 'content-security-policy': value }).join('\n');
  assert.equal(policy("default-src 'self', object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"), '');
  assert.match(policy(`${CSP}; script-src 'self' 'unsafe-eval', img-src 'self'`), /unsafe-eval/);
});

test('a switched-off transport rule is no rule, and a repeated nosniff still counts', () => {
  assert.match(problems({ ...good, 'strict-transport-security': 'max-age=0' }).join('\n'), /strict-transport-security/);
  assert.deepEqual(problems({ ...good, 'x-content-type-options': 'nosniff, nosniff' }), []);
});

test('it does not judge another site the page redirects to', async (t) => {
  const other = await site(t);
  const { url } = await site(t, { page: 302, headers: { location: other.url } });
  const { code, out } = await check('--url', url);
  assert.equal(code, 1);
  assert.match(out, /redirects to/);
});

test('a page that leaves this site, or its safe address, is named', () => {
  assert.match(addressProblem('https://a.example/login', 'http://a.example/login'), /not https/);
  assert.match(addressProblem('https://a.example/login', 'https://b.example/login'), /redirects to/);
  assert.equal(addressProblem('http://a.example/login', 'https://a.example/login'), null);
  assert.equal(addressProblem('https://a.example/', 'https://a.example/login'), null);
});

test('it passes a good site and sends a change as another site in both ways', async (t) => {
  const { url, calls } = await site(t);
  const { code, out } = await check('--url', url, '--change', '/v1/auth/logout');
  assert.equal(code, 0, out);
  assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.origin, c.site, c.type]), [
    ['/v1/auth/logout', 'https://other-site.invalid', 'cross-site', 'application/x-www-form-urlencoded'],
    ['/v1/auth/logout', 'https://other-site.invalid', undefined, 'application/x-www-form-urlencoded'],
  ]);
});

test('it fails when a change from another site is accepted in either way', async (t) => {
  const { url } = await site(t, { answer: (request) => (request.headers['sec-fetch-site'] ? 403 : 200) });
  const { code, out } = await check('--url', url, '--change', '/save');
  assert.equal(code, 1);
  assert.match(out, /\/save.*without Sec-Fetch-Site.*200/);
});

test('it fails on missing headers, a missing address and a site that does not answer', async (t) => {
  const { url } = await site(t, { headers: {} });
  const bare = await check('--url', url);
  assert.equal(bare.code, 1);
  assert.match(bare.out, /content-security-policy/);
  assert.equal((await check()).code, 1);
  const closed = createServer().listen(0, '127.0.0.1');
  await once(closed, 'listening');
  const { port } = closed.address();
  closed.close();
  await once(closed, 'close');
  const silent = await check('--url', `http://127.0.0.1:${port}`);
  assert.equal(silent.code, 1);
  assert.match(silent.out, /ECONNREFUSED/);
});
