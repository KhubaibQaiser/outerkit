---
name: backend-quality-bar
description: Khubaib's backend quality bar for writing or reviewing server code. Use whenever adding or changing an API endpoint, route handler, middleware, webhook, background job, queue worker, cron task, cache, rate limit or a call to another service, or reviewing such a change, even for a "small endpoint". Covers authorization, input validation, injection, N+1 queries, pagination, idempotency, transactions, timeouts and retries, limits, error handling and logging. A guard runs after edits and before an agent's git commit, and blocks string-built SQL and swallowed errors.
---

# Backend quality bar

Apply every must-have to each change, while writing and again while reviewing. Each line says what
it prevents. Read the project's own backend notes first: they map these rules onto its tools.

## Must-haves

1. **Authorize every object, field and action on the server.** Check that this caller may touch this
   record, these fields and this operation. Prevents one user reading or changing another's data.
   Prove it with a test that calls as a second user.
2. **Validate input at the boundary with a schema.** Allow-list the fields a client may write, and cap
   sizes and lengths. Prevents injection and mass assignment.
3. **Parameterised queries only.** No value ever goes into SQL text. Prevents SQL injection.
4. **No query in a loop.** Join or batch instead. Prevents N+1. Prove it with a test that counts the
   queries a list endpoint runs.
5. **Every list is paginated, with a maximum page size.** Use keyset paging for large lists. Prevents
   unbounded reads.
6. **A write that can be retried is idempotent.** Take an idempotency key and back it with a unique
   constraint. Prevents duplicates and double charges.
7. **Multi-step writes share one transaction, with no network call inside it.** Prevents partial
   writes and long-held locks.
8. **Every outbound call has a timeout.** Retry only idempotent calls, with capped backoff and jitter.
   Prevents hung requests and retry storms.
9. **Rate and size limits on every public or costly endpoint.** Answer `429` with `Retry-After`, and
   set spend limits on paid services. Prevents abuse and surprise bills.
10. **Errors are never swallowed.** Handle on purpose or rethrow with context. One error shape for
    clients, no stack traces or internals in it, and fail closed. Prevents silent data loss and leaks.
11. **Structured logs carry a request id, and no secrets, tokens or personal data.** Prevents
    undebuggable failures and leaked credentials.

## When it applies

- **Background jobs.** Delivery is at least once, so the handler is idempotent. Set a retry cap and a
  dead-letter path. Enqueue in the same transaction as the data change.
- **Caching.** Only for a measured need. Each entry has a lifetime and an invalidation path, and its
  key includes the user or tenant. A shared cache never stores a per-user response.
- **Calls to other services.** Allow-list destinations built from user input, don't follow redirects
  blindly, and validate what comes back like user input.
- **Scale.** Handlers hold no state between requests, config comes from the environment, database
  connections are pooled, and latency, traffic, errors and saturation are measured.
- **Edge cases.** Empty, maximum, duplicate, concurrent, unauthorised and dependency-down each get a test.

## When reviewing

List each finding as `file:line`, the must-have's number and the fix. Ask Khubaib when the fix is a
decision, and say which must-haves you could not check. Flag any workaround for a library limit too
(`CLAUDE.md`, "No workarounds, ever").

## Hand-offs

- Design at scale, tiers and trade-offs: `archladder`.
- Security review of a finished change: Claude Code's built-in `security-review`.
- Branch, review and merge: `khubaib:pr-pipeline`.
- Queries, schema and migrations on PostgreSQL: `khubaib:postgres-quality-bar`.

## How the guard enforces it

`scripts/backend-quality-bar.mjs` runs as a PostToolUse hook after `Edit` and `Write`, and as a
PreToolUse gate before an agent's `git commit`, the same way the `khubaib:react-practices` guard does.
It reads JavaScript and TypeScript source files (not tests, type declarations, config files or
installed code) and blocks only what the change adds:

- `sql-built-from-strings` (must-have 3): SQL text with a value interpolated or concatenated in. A
  tagged template that binds its values passes.
- `swallowed-error` (must-have 10): an empty `catch`, a `catch` that only returns a default, or
  `.catch(() => {})`. A comment inside the `catch` saying why it is safe passes.

A line that is safe as it stands passes with a comment on it or right above it:
`// allow <rule>: <why>`. If the edit hook itself fails it exits 1 and does not block. If the commit
gate fails, the commit is blocked.

Check files by hand:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/backend-quality-bar/scripts/backend-quality-bar.mjs" --files src/api/users.ts
```

## Limits

- The guard sees two of the eleven must-haves. Authorization, N+1, pagination, idempotency,
  transactions, timeouts and limits need judgement: the tests named above, run in the project's CI,
  are what holds them. Nothing checks that those tests exist.
- It reads text with patterns, not a parser. A quote or backtick inside a regex literal can mislead
  it. A sentence shaped like SQL with a value in it ("select a plan from ${list}") is flagged.
- It does not follow a query built across several statements, or SQL in other languages.
- A waiver is as honest as its reason. Read them in review.
- The commit gate has the limits listed in `khubaib:react-practices`: it is a seatbelt for agents, not
  a git hook.
