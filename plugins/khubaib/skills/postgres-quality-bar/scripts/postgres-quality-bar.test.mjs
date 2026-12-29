// Tests for the Postgres quality bar guard. Run: node --test plugins/khubaib/skills/postgres-quality-bar/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { analyze, guard, mask, repoUsesRowSecurity } from './postgres-quality-bar.mjs';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const script = fileURLToPath(new URL('./postgres-quality-bar.mjs', import.meta.url));
const rules = (text, rls = false) => analyze(text, rls).map((v) => `${v.line} ${v.rule}`);

test('mask blanks comments, strings and function bodies, and keeps quoted names', () => {
  assert.equal(mask(`a 'x;''y' -- c;\nb /* ; */ "T;" $f$ d; $f$ e`), `a '     ' \nb         "T;" $f$    $f$ e`.replace(`' \n`, `'${' '.repeat(6)}\n`));
});

test('an index on a table the file did not create must be built concurrently', () => {
  assert.deepEqual(rules('CREATE INDEX users_email_idx ON users (email);'), ['1 index-not-concurrent']);
  assert.deepEqual(rules('create unique index if not exists i on only public."Users" using btree (a);'), ['1 index-not-concurrent']);
  assert.deepEqual(rules('CREATE INDEX CONCURRENTLY users_email_idx ON users (email);'), []);
  assert.deepEqual(rules('CREATE TABLE users (id bigint);\nCREATE INDEX users_id_idx ON users (id);'), []);
  assert.deepEqual(rules('CREATE TABLE "public"."Users" (id bigint);\nCREATE INDEX i ON public."Users" (id);'), []);
});

test('a foreign key or CHECK on an existing table is added NOT VALID first', () => {
  assert.deepEqual(rules('ALTER TABLE orders ADD CONSTRAINT orders_user_fk FOREIGN KEY (user_id) REFERENCES users (id);'), ['1 constraint-without-not-valid']);
  assert.deepEqual(rules('ALTER TABLE orders\n  ADD CHECK (total >= 0);'), ['1 constraint-without-not-valid']);
  assert.deepEqual(rules('ALTER TABLE orders ADD CONSTRAINT a CHECK (x > 0) NOT VALID, ADD CONSTRAINT b CHECK (y > 0);'), ['1 constraint-without-not-valid']);
  assert.deepEqual(rules('ALTER TABLE orders ADD CONSTRAINT orders_user_fk FOREIGN KEY (user_id) REFERENCES users (id) NOT VALID;\nALTER TABLE orders VALIDATE CONSTRAINT orders_user_fk;'), []);
  assert.deepEqual(rules('CREATE TABLE orders (id bigint, user_id bigint);\nALTER TABLE orders ADD FOREIGN KEY (user_id) REFERENCES users (id);'), []);
  assert.deepEqual(rules('ALTER TABLE orders ADD CONSTRAINT orders_ref_key UNIQUE USING INDEX orders_ref_idx;'), []);
});

test('a volatile default on an existing table is flagged, a constant or now() is not', () => {
  assert.deepEqual(rules('ALTER TABLE users ADD COLUMN token uuid DEFAULT gen_random_uuid();'), ['1 volatile-default']);
  assert.deepEqual(rules('ALTER TABLE users ADD seen timestamptz NOT NULL DEFAULT clock_timestamp();'), ['1 volatile-default']);
  assert.deepEqual(rules('ALTER TABLE users ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();'), []);
  assert.deepEqual(rules('ALTER TABLE users ADD COLUMN active boolean NOT NULL DEFAULT true;'), []);
  assert.deepEqual(rules('CREATE TABLE t (id uuid DEFAULT gen_random_uuid());'), []);
});

test('timestamp without time zone, serial and money are flagged as column types only', () => {
  assert.deepEqual(rules('CREATE TABLE t (\n  id serial PRIMARY KEY,\n  at timestamp NOT NULL,\n  price money\n);').sort(), ['1 timestamp-without-time-zone', '1 serial-column', '1 money-type'].sort());
  assert.deepEqual(rules('ALTER TABLE t ADD COLUMN at timestamp(3) without time zone;'), ['1 timestamp-without-time-zone']);
  assert.deepEqual(rules('ALTER TABLE t ALTER COLUMN at TYPE timestamp USING at::timestamp;'), ['1 timestamp-without-time-zone']);
  assert.deepEqual(rules('CREATE TABLE t (\n  id bigint GENERATED ALWAYS AS IDENTITY,\n  at timestamptz NOT NULL,\n  at2 timestamp with time zone,\n  at3 timestamp(3) with time zone,\n  "timestamp" timestamptz,\n  money numeric(12, 2),\n  note text DEFAULT \'serial money timestamp\'\n);'), []);
  assert.deepEqual(rules('SELECT now()::timestamp;'), [], 'only table definitions are read');
});

test('a new table needs row security where the repo uses it', () => {
  const table = 'CREATE TABLE notes (id bigint, owner bigint);';
  const secured = `${table}\nALTER TABLE notes ENABLE ROW LEVEL SECURITY;\nCREATE POLICY p ON notes USING (true);`;
  assert.deepEqual(rules(table, false), []);
  assert.deepEqual(rules(table, true), ['1 table-without-row-security']);
  assert.deepEqual(rules(secured, true), []);
  assert.deepEqual(rules(`${secured}\nCREATE TABLE tags (id bigint);`), ['4 table-without-row-security'], 'the file itself shows the repo uses it');
  assert.deepEqual(rules('CREATE TEMP TABLE scratch (id bigint);\nCREATE TABLE p1 PARTITION OF notes FOR VALUES IN (1);', true), []);
});

test('a waiver comment with a reason lets one statement pass', () => {
  assert.deepEqual(rules('-- allow index-not-concurrent: the migration tool runs in one transaction, table has 40 rows\nCREATE INDEX i ON users (email);'), []);
  assert.deepEqual(rules('CREATE INDEX i ON users (email) -- allow index-not-concurrent: tiny lookup table\n;'), []);
  assert.deepEqual(rules('-- allow table-without-row-security: public lookup data\nCREATE TABLE countries (code text);', true), []);
  assert.deepEqual(rules('-- allow index-not-concurrent:\nCREATE INDEX i ON users (email);'), ['2 index-not-concurrent']);
  assert.deepEqual(rules('-- allow money-type: no\nCREATE INDEX i ON users (email);'), ['2 index-not-concurrent']);
});

test('statements inside comments, strings and function bodies are not read', () => {
  assert.deepEqual(rules("-- CREATE INDEX i ON users (email);\nSELECT 'CREATE INDEX i ON users (email)';\nCREATE FUNCTION f() RETURNS void AS $$ BEGIN CREATE INDEX i ON users (email); END $$ LANGUAGE plpgsql;"), []);
});

test('row security in use is read from .sql files beside this one, or in the folders beside its folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'pqb-'));
  mkdirSync(join(root, '.git'));
  const put = (name, text) => {
    mkdirSync(join(root, name, '..'), { recursive: true });
    writeFileSync(join(root, name), text);
    return join(root, name);
  };
  const flat = put('flat/0002.sql', 'CREATE TABLE b (id bigint);');
  assert.equal(repoUsesRowSecurity(flat), false);
  put('flat/0001.sql', 'ALTER TABLE a ENABLE ROW LEVEL SECURITY;');
  assert.equal(repoUsesRowSecurity(flat), true);
  const nested = put('nested/0002_b/migration.sql', 'ALTER TABLE b ENABLE ROW LEVEL SECURITY;');
  assert.equal(repoUsesRowSecurity(nested), false, 'the file itself does not count here');
  put('nested/0001_a/migration.sql', '-- ENABLE ROW LEVEL SECURITY');
  assert.equal(repoUsesRowSecurity(nested), false, 'a comment does not count');
  put('nested/0001_a/migration.sql', 'ALTER TABLE a ENABLE ROW LEVEL SECURITY;');
  assert.equal(repoUsesRowSecurity(nested), true);
  assert.equal(repoUsesRowSecurity(join(root, 'new-folder', 'x.sql')), true, 'a file in a folder that is not on disk yet still sees the folders beside it');
  const outside = mkdtempSync(join(tmpdir(), 'pqb-'));
  mkdirSync(join(outside, 'a'));
  mkdirSync(join(outside, 'b'));
  writeFileSync(join(outside, 'a', 'm.sql'), 'ALTER TABLE a ENABLE ROW LEVEL SECURITY;');
  assert.equal(repoUsesRowSecurity(join(outside, 'b', 'm.sql')), false, 'outside a repository only the file\'s own folder is read');
});

test('it reads .sql files only', () => {
  assert.ok(guard.files('0001_init.sql'));
  assert.ok(!guard.files('schema.ts'));
});

test('as a hook it blocks an added violation with exit 2 and passes an old one', () => {
  const root = mkdtempSync(join(tmpdir(), 'pqb-'));
  const file = join(root, '0001.sql');
  const sql = 'CREATE INDEX i ON users (email);\n';
  writeFileSync(file, sql);
  const hook = (originalFile) => spawnSync(process.execPath, [script, '--hook'], { encoding: 'utf8', input: JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: file }, tool_response: { originalFile } }) });
  const added = hook(null);
  assert.equal(added.status, 2);
  assert.match(added.stderr, /khubaib:postgres-quality-bar/);
  assert.match(added.stderr, /0001\.sql:1 index-not-concurrent: index on users/);
  assert.match(added.stderr, /allow <rule>: <why>/);
  assert.equal(hook(sql).status, 0);
});

test('as a commit gate it denies a commit that adds a violation and fails closed on a broken call', () => {
  const root = mkdtempSync(join(tmpdir(), 'pqb-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  assert.equal(spawnSync('git', ['-C', root, 'init', '-q'], { env }).status, 0);
  writeFileSync(join(root, '0001.sql'), 'CREATE TABLE t (at timestamp);\n');
  const gate = (input) => spawnSync(process.execPath, [script, '--commit-hook'], { encoding: 'utf8', env, input });
  const denied = gate(JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git add -A && git commit -m x' } }));
  assert.equal(denied.status, 0);
  const out = JSON.parse(denied.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /0001\.sql:1 timestamp-without-time-zone/);
  assert.equal(gate('not json').status, 2);
});

test('a moved migrations folder keeps what its old lines were', () => {
  const root = mkdtempSync(join(tmpdir(), 'pqb-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...args) => assert.equal(spawnSync('git', ['-C', root, '-c', 'user.email=a@b', '-c', 'user.name=a', ...args], { env }).status, 0, args.join(' '));
  const put = (file, text) => {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  git('init', '-q');
  const old = `CREATE TABLE plain (id bigint);\n${'-- line\n'.repeat(20)}`;
  put('supabase/migrations/0001.sql', 'CREATE TABLE a (id bigint);\nALTER TABLE a ENABLE ROW LEVEL SECURITY;\n');
  put('supabase/migrations/0002.sql', old);
  put('db/one/up.sql', 'ALTER TABLE b ENABLE ROW LEVEL SECURITY;\n');
  put('db/two/up.sql', old);
  git('add', '-A');
  git('commit', '-qm', 'base');
  mkdirSync(join(root, 'backend'));
  git('mv', 'supabase', 'backend/supabase');
  git('mv', 'db', 'backend/db');
  const gate = () => spawnSync(process.execPath, [script, '--commit-hook'], { encoding: 'utf8', env, input: JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git commit -m x' } }) });
  const quiet = gate();
  assert.equal(quiet.status, 0, quiet.stderr);
  assert.equal(quiet.stdout.includes('"deny"'), false, quiet.stdout);
  put('backend/supabase/migrations/0002.sql', `${old}CREATE TABLE added (id bigint);\n`);
  git('add', '-A');
  const { permissionDecision, permissionDecisionReason } = JSON.parse(gate().stdout).hookSpecificOutput;
  assert.equal(permissionDecision, 'deny');
  assert.match(permissionDecisionReason, /added has no/);
  assert.doesNotMatch(permissionDecisionReason, /plain has no/);
});
