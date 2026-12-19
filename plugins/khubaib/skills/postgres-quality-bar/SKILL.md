---
name: postgres-quality-bar
description: Khubaib's quality bar for PostgreSQL work. Use whenever writing or reviewing a query, a schema change, a migration, an index, a transaction, row-level security policies or database connection handling on PostgreSQL, even for a "one-line migration". Covers parameters, constraints, indexes, EXPLAIN, concurrency and locking, timeouts, row security, safe migrations on live tables, pooling and pagination. A guard runs after edits and before an agent's git commit, and blocks unsafe migration statements, discouraged column types and new tables without row security in .sql files.
---

# Postgres quality bar

Apply every must-have to each query, schema change and migration, while writing and again while
reviewing. Each line says what it prevents. It names no vendor or tool: read the project's own
database notes for how its query builder and migration tool map onto these rules.

## Must-haves

1. **Parameters, never string-built SQL.** In a function, dynamic names go through `format()` with
   `%I`, and values through `USING`. Prevents SQL injection.
2. **Rules live in the database.** `NOT NULL`, `UNIQUE`, foreign keys and `CHECK` hold what must
   always be true. Prevents races that slip past checks in application code.
3. **Index every foreign-key column, and each hot `WHERE`, `JOIN` and `ORDER BY`.** A foreign key
   makes no index on its own column. In a multicolumn index the columns you filter on lead. Prevents
   full scans and slow deletes on the referenced table.
4. **Run `EXPLAIN (ANALYZE, BUFFERS)` on each new or changed query, against realistic data.** It
   executes the statement, so wrap a write in `BEGIN` and `ROLLBACK`. Prevents slow queries found in
   production.
5. **Read-modify-write is atomic.** One `UPDATE`, `SELECT ... FOR UPDATE`, or `INSERT ... ON CONFLICT`.
   The default level is Read Committed; code at Repeatable Read or Serializable retries on SQLSTATE
   `40001`. Lock rows in one consistent order. Prevents lost updates and deadlocks.
6. **Transactions are short.** No network call or user wait inside one. Set `statement_timeout`,
   `lock_timeout` and `idle_in_transaction_session_timeout` for the application's role or session.
   Prevents blocked writers and table bloat.
7. **Row security on every tenant table.** Enable it and write the policies in the same migration; a
   table with none denies all rows. The owner, superusers and `BYPASSRLS` roles skip it, so the
   application connects as none of those, or the table uses `FORCE ROW LEVEL SECURITY`. Give policies
   both `USING` and `WITH CHECK`. Set the tenant with `SET LOCAL` inside the transaction. Views need
   `security_invoker`. Prevents cross-tenant leaks. Prove it with a test that reads and writes as a
   second tenant.
8. **Migrations are safe on a table that holds rows.** `CREATE INDEX CONCURRENTLY` (outside a
   transaction; drop an `INVALID` leftover and retry). Add a foreign key or `CHECK` as `NOT VALID`,
   then `VALIDATE CONSTRAINT`. No volatile `DEFAULT` on a new column. Set `lock_timeout` first.
   Prevents writes blocked during a deploy.
9. **Connections are pooled.** Each one is a server process, and the default cap is about 100. Code
   that scales out per request goes through a pooler. Prevents connection exhaustion.
10. **Page with `ORDER BY` on a unique order, by keyset.** A large `OFFSET` still computes the rows it
    skips. Prevents slow, unstable pages.

## Notes

- Types: `timestamptz`, `numeric` for money, an identity column in place of `serial`, `text`.
- A table used as a queue: `SELECT ... FOR UPDATE SKIP LOCKED`.
- Find slow queries with `pg_stat_statements`.
- Name the columns a query needs, not `SELECT *` (common practice, no manual page behind it).
- Change a column the running code uses in two deploys: add the new shape, move the code, then
  remove the old one.

## When reviewing

List each finding as `file:line`, the must-have's number and the fix. Ask Khubaib when the fix is a
decision, and say which must-haves you could not check. Flag any workaround for a database or driver
limit too (`CLAUDE.md`, "No workarounds, ever").

## Hand-offs

- API-side rules (authorization, N+1, idempotency, limits): `khubaib:backend-quality-bar`.
- Data model and scale design: `archladder`.
- Security review of a finished change: Claude Code's built-in `security-review`.
- Branch, review and merge: `khubaib:pr-pipeline`.

## How the guard enforces it

`scripts/postgres-quality-bar.mjs` runs as a PostToolUse hook after `Edit` and `Write`, and as a
PreToolUse gate before an agent's `git commit`, the same way the `khubaib:react-practices` guard does.
It reads `.sql` files and blocks only what the change adds:

- `index-not-concurrent`, `constraint-without-not-valid`, `volatile-default` (must-have 8), on a
  table the same file did not create.
- `timestamp-without-time-zone`, `serial-column`, `money-type` (Notes), as column types.
- `table-without-row-security` (must-have 7): a new table with no `ENABLE ROW LEVEL SECURITY` in the
  same file, when this file or another `.sql` file beside it already enables row security.

A statement that is safe as it stands passes with a comment in it or right above it:
`-- allow <rule>: <why>`. Use it when a table is new and empty, when the migration tool must run in
one transaction, or for a table that holds no tenant data. If the edit hook itself fails it exits 1
and does not block. If the commit gate fails, the commit is blocked.

Check files by hand:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/postgres-quality-bar/scripts/postgres-quality-bar.mjs" --files migrations/0007_orders.sql
```

## Limits

- The guard sees must-haves 7 and 8 in part, and the type notes. Indexes, `EXPLAIN`, concurrency,
  timeouts, policy contents, pooling and pagination need judgement and the tests named above.
- It treats every `.sql` file as PostgreSQL. In a repo on another database it will misfire: tell Khubaib.
- It reads `.sql` only. A schema written in application code, or a migration built by code, is not
  checked. SQL that a tool generated is checked like any other, so expect waivers there.
- It reads text with patterns, not a parser. It skips comments, strings and function bodies. A column
  named like a type (`timestamp`, unquoted) can be flagged. A foreign key written inline on a new
  column, and constraint or index statements inside a `DO` block, are not seen.
- "Uses row security" is judged from `.sql` files in the same folder and, inside a git repository,
  the folders beside it. Policies are not checked for being correct or even present.
- A waiver is as honest as its reason. Read them in review.
- The commit gate has the limits listed in `khubaib:react-practices`: it is a seatbelt for agents, not
  a git hook.
