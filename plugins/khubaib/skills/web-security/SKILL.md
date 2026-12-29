---
name: web-security
description: Khubaib's security standard for web frontends. Use whenever starting, building or changing a web app, or touching its security headers or Content-Security-Policy, cookies or sign-in tokens, a public form (sign-up, sign-in, forgot password, contact), HTML built from data, or a third-party script, even for a "small form". Covers headers and CSP, XSS, CSRF, token storage, captcha and third-party scripts. A guard runs after edits and before an agent's git commit, and a script checks a running site's headers and cross-site answers.
---

# Web security

Security is part of a web app's first release, not a later pass (Khubaib, 2026-12-25: "This is
something that should be standard specially for frontends to have security in place"). What a script
can check, a script checks.

## Must-haves

1. **Security headers on every page.** A Content-Security-Policy, `Strict-Transport-Security`,
   `X-Content-Type-Options: nosniff` and a `Referrer-Policy`. The policy names `script-src` or
   `default-src`, sets `object-src 'none'`, and names `base-uri`, `form-action` and
   `frame-ancestors`. Start it in report-only, walk every page, then enforce it. Limits what an
   injected script can do, and stops framing.
2. **No HTML or code from data.** Text goes through the framework's escaping, and nothing calls `eval`.
   Prevents cross-site scripting. The policy is the second wall, never the only one.
3. **Changes from another site are refused.** With cookie sign-in, the server checks `Sec-Fetch-Site`
   on every request that changes something, and `Origin` when that header is missing. Use the
   framework's own protection where it has one. Prevents cross-site request forgery.
4. **Session tokens in cookies only.** `HttpOnly`, `Secure` and `SameSite`. Never in `localStorage` or
   `sessionStorage`, which any script on the page can read.
5. **Public forms are limited.** Sign-up, forgot password, and any form that sends mail or costs money
   have a rate limit and a captcha the server verifies before it does the work. Sign-in asks for one
   after repeated failures. Prevents abuse and surprise bills.
6. **Each third-party script is a decision.** Ask Khubaib first, load it only where it is needed, and
   give it its own entry in the policy.

## How each one is checked

| Must-have | Checked by |
|---|---|
| 1 Headers | `check-site.mjs` in the project's CI |
| 2 HTML and code from data | the guard, on edit and on commit |
| 3 Changes from another site | `check-site.mjs --change`, and a server test |
| 4 Tokens | the guard, by the key's name, and a server test of the cookie's flags |
| 5 Public forms | a server test: no captcha answer, no mail |
| 6 Third-party scripts | an enforced policy blocks a script it does not name |

A project that has no such CI step or test yet gets one in the same PR. If that is out of scope, say
which must-haves nothing checks.

## The guard

`scripts/web-security.mjs` runs as a `PostToolUse` hook after `Edit` and `Write`, and as a
`PreToolUse` gate before an agent's `git commit`, the same way the `khubaib:backend-quality-bar` guard
does. It reads JavaScript and TypeScript source files and blocks only what the change adds:

- `html-from-data`: `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `srcdoc`,
  `insertAdjacentHTML`, `document.write`, `setHTMLUnsafe` and `createContextualFragment`, unless the value is a fixed string.
- `token-in-storage`: writing to `localStorage` or `sessionStorage` under a key that names a token,
  JWT, password or secret.
- `code-from-text`: `eval(...)` and `new Function(...)`.

There is no waiver, and no project can switch it off (Khubaib, 2026-12-25: "Lock it on"). Correct uses exist, such as a theme script in the page head or JSON-LD in a Next.js
page: stop and ask Khubaib, who can commit it.

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/web-security/scripts/web-security.mjs" --files src/app.tsx
```

## The site check

`scripts/check-site.mjs` loads one page of a running site and fails when a header of must-have 1 is
missing or weak, or when the page redirects to another host. With `--change <path>` it also sends that
path a form post as if from another site, once with `Sec-Fetch-Site` and once without, and fails unless
both get a 403. Without `--change`, nothing tests must-have 3.

```bash
node check-site.mjs --url http://localhost:3000/login --change /v1/auth/logout
```

- It has no dependencies. Copy it into the project's `scripts/` folder, because CI has no plugin.
- `--report-only` judges the policy that only reports, even when another one is enforced. Remove the
  flag when the full policy is enforced.
- Run `--change` on a local or preview build, with a path that does no harm: an unprotected server
  carries the request out.

## Limits

- The guard reads text with patterns, not a parser, and shares the scanner of
  `khubaib:backend-quality-bar`. A quote, a backtick, `//` or `/*` inside JSX text or a regex can hide
  the rest of the line, or of the file. An `innerHTML = value` written as JSX text is flagged.
- It does not follow a value: HTML passed through a helper, or a storage key kept in a variable whose
  name says nothing, is not seen. `el['innerHTML']`, `Function(...)` without
  `new`, and text given to `setTimeout` are not seen. Templates, `.html`, `.vue`, `.svelte` and `.astro`
  files are not read.
- It judges a storage key by name, so a harmless key such as `pushToken` or `showPassword` is blocked too.
- The site check reads one page. It can't tell whether the policy fits every page: walk them. It does
  not judge `'unsafe-inline'`, which a static Next.js page needs, because a nonce makes the page dynamic.
- The change it sends has no cookie. A path that answers 403 to everyone who is not signed in passes
  without any protection, so give it a path that works signed out, such as sign-out.
- Nothing checks that a project runs the site check, or that a form has a captcha. That is review.
- The commit gate has the limits listed in `khubaib:react-practices`: it is a seatbelt for agents, not
  a git hook.

## Hand-offs

- Security review of a finished change: Claude Code's built-in `security-review`.
- Server rules (authorization, validation, limits): `khubaib:backend-quality-bar`.
- The live site before a release: `khubaib:ship-readiness-audit`.

## References

- [OWASP: Content Security Policy](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)
- [OWASP: Cross-Site Request Forgery Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP: HTML5 Security, on browser storage](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html)
- [Next.js: Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy)
- [Cloudflare: verify a Turnstile answer on the server](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
