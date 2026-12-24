import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readRoles, reviewPlan } from './outerkit-flow/roles.ts';

const shipped = () => readFileSync(new URL('./outerkit-flow/roles.json', import.meta.url), 'utf8');

const role = (vendor, level = 'mid', instance = `${vendor}-host`) => ({ instance, model: 'family', vendor, level });
const config = () => ({
  mode: 'standard',
  agentsAtOnce: 3,
  roles: {
    planner: role('one', 'frontier'),
    taskCreator: role('one', 'frontier'),
    builder: role('one'),
    builderUp: role('one', 'frontier'),
    codeReviewer: role('two'),
    uiReviewer: role('two', 'frontier'),
    designer: role('one', 'frontier'),
    prHandler: role('one', 'low'),
    tracker: role('one', 'low'),
  },
});
const read = (change = () => {}) => {
  const value = config();
  change(value);
  return readRoles(JSON.stringify(value));
};
const REQUIRED = ['planner', 'taskCreator', 'builder', 'codeReviewer', 'uiReviewer', 'designer', 'prHandler', 'tracker'];

test('a valid file reads', () => {
  assert.deepEqual(read(), config());
});

test('the shipped roles file reads and gives cross-vendor reviews with consent', () => {
  const plan = reviewPlan(readRoles(shipped()), true);
  assert.deepEqual(plan, {
    plan: { role: 'codeReviewer', crossReviewed: true },
    code: { role: 'codeReviewer', crossReviewed: true },
    ui: { role: 'uiReviewer', crossReviewed: true },
  });
});

test('text that is not JSON throws', () => {
  assert.throws(() => readRoles('{'), /roles file: not valid JSON/);
});

test('a file that is not an object throws', () => {
  for (const text of ['null', '[]', '3']) assert.throws(() => readRoles(text), /the file must be an object/);
});

test('each missing top-level field throws with its name', () => {
  for (const field of ['mode', 'agentsAtOnce', 'roles']) {
    assert.throws(() => read((v) => delete v[field]), new RegExp(`\\b${field}\\b`), field);
  }
});

test('each missing role throws with its name', () => {
  for (const name of REQUIRED) {
    assert.throws(() => read((v) => delete v.roles[name]), new RegExp(`roles\\.${name} `), name);
  }
});

test('a missing builderUp is allowed', () => {
  assert.equal('builderUp' in read((v) => delete v.roles.builderUp).roles, false);
});

test('each missing role field throws with its name', () => {
  for (const name of [...REQUIRED, 'builderUp']) {
    for (const field of ['instance', 'model', 'vendor', 'level']) {
      assert.throws(() => read((v) => delete v.roles[name][field]), new RegExp(`roles\\.${name}\\.${field} `), `${name}.${field}`);
    }
  }
});

test('an empty or non-text role field throws', () => {
  for (const bad of ['', '  ', 4, null]) assert.throws(() => read((v) => (v.roles.builder.model = bad)), /roles\.builder\.model /);
});

test('an unknown level throws', () => {
  assert.throws(() => read((v) => (v.roles.builder.level = 'high')), /roles\.builder\.level /);
});

test('a vendor that is not a lower-case id throws', () => {
  for (const bad of ['One', 'one ']) assert.throws(() => read((v) => (v.roles.builder.vendor = bad)), /roles\.builder\.vendor /);
});

test('an unknown field or role throws with its name', () => {
  assert.throws(() => read((v) => (v.extra = 1)), /\bextra\b/);
  assert.throws(() => read((v) => (v.roles.builderup = role('one'))), /roles\.builderup\b/);
  assert.throws(() => read((v) => (v.roles.builder.effort = 'x')), /roles\.builder\.effort\b/);
});

test('a mode other than standard throws', () => {
  assert.throws(() => read((v) => (v.mode = 'fast')), /\bmode\b/);
});

test('agentsAtOnce accepts 1 to 8 and nothing else', () => {
  for (const good of [1, 8]) assert.equal(read((v) => (v.agentsAtOnce = good)).agentsAtOnce, good);
  for (const bad of [0, 9, 2.5, '3', null]) assert.throws(() => read((v) => (v.agentsAtOnce = bad)), /agentsAtOnce/, String(bad));
});

const fallback = {
  plan: { role: 'planner', crossReviewed: false },
  code: { role: 'builder', crossReviewed: false },
  ui: { role: 'builder', crossReviewed: false },
};

test('equal vendors give same-vendor reviewers and crossReviewed false', () => {
  const roles = read((v) => Object.assign(v.roles, { codeReviewer: role('one'), uiReviewer: role('one') }));
  assert.deepEqual(reviewPlan(roles, true), {
    plan: { role: 'codeReviewer', crossReviewed: false },
    code: { role: 'codeReviewer', crossReviewed: false },
    ui: { role: 'uiReviewer', crossReviewed: false },
  });
});

test('no consent gives the author vendor and crossReviewed false', () => {
  assert.deepEqual(reviewPlan(read(), false), fallback);
});

test('no consent keeps the code off another service even for the same vendor', () => {
  const roles = read((v) => Object.assign(v.roles, { codeReviewer: role('one', 'mid', 'other'), uiReviewer: role('one', 'mid', 'other') }));
  assert.deepEqual(reviewPlan(roles, false), fallback);
});

test('a reviewer of the author vendor gives way to one of another vendor', () => {
  const roles = read((v) => (v.roles.codeReviewer = role('one')));
  assert.deepEqual(reviewPlan(roles, true).code, { role: 'uiReviewer', crossReviewed: true });
  assert.deepEqual(reviewPlan(roles, true).plan, { role: 'uiReviewer', crossReviewed: true });
});

test('the plan review compares with the planner, code and UI reviews with the builder', () => {
  const roles = read((v) => (v.roles.planner = role('two', 'frontier')));
  assert.deepEqual(reviewPlan(roles, true), {
    plan: { role: 'codeReviewer', crossReviewed: false },
    code: { role: 'codeReviewer', crossReviewed: true },
    ui: { role: 'uiReviewer', crossReviewed: true },
  });
});

test('a reviewer of the builderUp vendor does not count as cross-vendor', () => {
  const roles = read((v) => (v.roles.builderUp = role('two', 'frontier')));
  assert.deepEqual(reviewPlan(roles, true).code, { role: 'builder', crossReviewed: false });
});
