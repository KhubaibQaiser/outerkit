// Tests for the backend quality bar guard. Run: node --test plugins/khubaib/skills/backend-quality-bar/scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { analyze, guard, scan } from './backend-quality-bar.mjs';
import '../../../lib/test-temp.mjs';

// Hooks log each decision (lib/log.mjs): keep a test run's lines out of the real state folder.
process.env.OUTERKIT_STATE_DIR = mkdtempSync(join(tmpdir(), 'outerkit-state-'));

const script = fileURLToPath(new URL('./backend-quality-bar.mjs', import.meta.url));
const rules = (text) => analyze(text).map((v) => `${v.line} ${v.rule}`);

test('scan blanks comments and string insides, and keeps template code', () => {
  const { code, comments, literals } = scan('const a = "x`y"; // note `\nconst b = `p ${q("r")} s`;\n');
  assert.equal(code, `const a = "   ";${' '.repeat(10)}\nconst b = \`  \${q(" ")}  \`;\n`);
  assert.equal(comments.length, 1);
  assert.deepEqual(literals.map((l) => [l.hasExpr, l.tagged]), [[false, false], [false, false], [true, false]]);
});

test('SQL built by interpolation or concatenation is flagged', () => {
  assert.deepEqual(rules('db.query(`SELECT * FROM users WHERE id = ${id}`);'), ['1 sql-built-from-strings']);
  assert.deepEqual(rules('const q =\n  `update "users" set name = ${name}`;'), ['2 sql-built-from-strings']);
  assert.deepEqual(rules('client.unsafe(`delete from sessions where user_id = ${id}`)'), ['1 sql-built-from-strings']);
  assert.deepEqual(rules("db.query('SELECT * FROM users WHERE id = ' + id);"), ['1 sql-built-from-strings']);
  assert.deepEqual(rules('const q = "SELECT " + cols + " FROM t";'), ['1 sql-built-from-strings']);
  assert.deepEqual(rules('const q = `INSERT INTO t (a) VALUES (` + a + `)`;'), ['1 sql-built-from-strings']);
});

test('parameterised SQL, tagged templates and plain text pass', () => {
  assert.deepEqual(rules('db.query("SELECT * FROM users WHERE id = $1", [id]);'), []);
  assert.deepEqual(rules('await sql`SELECT * FROM users WHERE id = ${id}`;'), []);
  assert.deepEqual(rules('await db.execute(sql<Row>`select * from t where a = ${a}`);'), []);
  assert.deepEqual(rules('const msg = `Updated ${n} rows`;'), []);
  assert.deepEqual(rules('const label = "Select " + name;'), []);
  assert.deepEqual(rules('// db.query(`SELECT * FROM t WHERE id = ${id}`)'), []);
});

test('an empty catch, a catch that only returns a default, and a promise catch that drops the error are flagged', () => {
  assert.deepEqual(rules('try { a(); } catch (e) {}'), ['1 swallowed-error']);
  assert.deepEqual(rules('try { a(); } catch {\n}'), ['1 swallowed-error']);
  assert.deepEqual(rules('try { return a(); } catch (e) { return null; }'), ['1 swallowed-error']);
  assert.deepEqual(rules('try { return a(); } catch { return [] }'), ['1 swallowed-error']);
  assert.deepEqual(rules('a().catch(() => {});'), ['1 swallowed-error']);
  assert.deepEqual(rules('a().catch((e) => null);'), ['1 swallowed-error']);
  assert.deepEqual(rules('await a().catch(_ => undefined)'), ['1 swallowed-error']);
});

test('a handled error passes; a swallowed one is flagged even with a comment, since no comment waives it', () => {
  assert.deepEqual(rules('try { a(); } catch (e) { throw new Error("a failed", { cause: e }); }'), []);
  assert.deepEqual(rules('try { a(); } catch (e) { log.error(e); return null; }'), []);
  assert.deepEqual(rules('try { a(); } catch {\n  // the file is optional\n}'), ['1 swallowed-error']);
  assert.deepEqual(rules('try { return a(); } catch { return null; /* absent means not configured */ }'), ['1 swallowed-error']);
  assert.deepEqual(rules('a().catch(() => {}); // best-effort cache warm-up'), ['1 swallowed-error']);
  assert.deepEqual(rules('a().catch((e) => { report(e); });'), []);
  assert.deepEqual(rules('promise.catch(handle);'), []);
});

test('a waiver comment waives nothing', () => {
  assert.deepEqual(rules('// allow sql-built-from-strings: table name comes from a fixed list\ndb.query(`SELECT * FROM ${TABLE} WHERE id = $1`, [id]);'), ['2 sql-built-from-strings']);
  assert.deepEqual(rules('// allow swallowed-error: wrong rule\ndb.query(`SELECT * FROM ${TABLE}`);'), ['2 sql-built-from-strings']);
});

test('it reads source files only, not tests, declarations, config or installed code', () => {
  const reads = (path) => guard.files(path.split('/').pop(), path);
  for (const p of ['/r/src/api.ts', '/r/app/page.tsx', '/r/server.mjs', '/r/lib/db.js']) assert.ok(reads(p), p);
  for (const p of ['/r/src/api.test.ts', '/r/types.d.ts', '/r/vite.config.ts', '/r/node_modules/x/index.js', '/r/dist/a.js', '/r/a.sql', '/r/a.min.js']) assert.ok(!reads(p), p);
});

test('the guard passes on its own source and on the shared plumbing', () => {
  for (const f of [script, fileURLToPath(new URL('../../../lib/quality-guard.mjs', import.meta.url))]) assert.deepEqual(analyze(readFileSync(f, 'utf8')), [], f);
});

test('as a hook it blocks an added violation with exit 2, passes an old one, and reports a broken call with exit 1', () => {
  const root = mkdtempSync(join(tmpdir(), 'bqb-'));
  const file = join(root, 'api.ts');
  writeFileSync(file, 'try { a(); } catch {}\n');
  const hook = (originalFile) => spawnSync(process.execPath, [script, '--hook'], { encoding: 'utf8', input: JSON.stringify({ cwd: root, tool_name: 'Write', tool_input: { file_path: file }, tool_response: { originalFile } }) });
  const added = hook(null);
  assert.equal(added.status, 2);
  assert.match(added.stderr, /khubaib:backend-quality-bar/);
  assert.match(added.stderr, /api\.ts:1 swallowed-error: empty catch/);
  assert.doesNotMatch(added.stderr, /allow <rule>/);
  assert.match(added.stderr, /There is no waiver/);
  assert.equal(hook('try { a(); } catch {}\n').status, 0);
  const broken = spawnSync(process.execPath, [script, '--hook'], { encoding: 'utf8', input: 'not json' });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /could not read the tool call/);
});

test('as a commit gate it denies a commit that adds a violation and fails closed on a broken call', () => {
  const root = mkdtempSync(join(tmpdir(), 'bqb-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  assert.equal(spawnSync('git', ['-C', root, 'init', '-q'], { env }).status, 0);
  writeFileSync(join(root, 'api.ts'), 'a().catch(() => {});\n');
  const gate = (input) => spawnSync(process.execPath, [script, '--commit-hook'], { encoding: 'utf8', env, input });
  const denied = gate(JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git add -A && git commit -m x' } }));
  assert.equal(denied.status, 0);
  const out = JSON.parse(denied.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /api\.ts:1 swallowed-error/);
  assert.doesNotMatch(out.permissionDecisionReason, /allow <rule>/);
  const listed = spawnSync(process.execPath, [script, '--files', join(root, 'api.ts')], { encoding: 'utf8' });
  assert.equal(listed.status, 1);
  assert.match(listed.stdout, /There is no waiver/);
  assert.doesNotMatch(listed.stdout, /allow <rule>/);
  assert.equal(gate(JSON.stringify({ cwd: root, tool_name: 'Bash', tool_input: { command: 'git status' } })).stdout, '');
  assert.equal(gate('not json').status, 2);
});
