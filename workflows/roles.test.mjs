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
  const plan = reviewPlan(readRoles(shipped()), true, ['builder', 'builderUp']);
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

const byAuthor = {
  plan: { role: 'planner', crossReviewed: false },
  code: { role: 'builder', crossReviewed: false },
  ui: { role: 'builder', crossReviewed: false },
};
const configured = {
  plan: { role: 'codeReviewer', crossReviewed: false },
  code: { role: 'codeReviewer', crossReviewed: false },
  ui: { role: 'uiReviewer', crossReviewed: false },
};
const reviewers = (change) => read((v) => Object.assign(v.roles, { codeReviewer: change(), uiReviewer: change() }));

test('consent that is not true or false throws', () => {
  for (const bad of ['false', 'no', 1, {}, undefined]) {
    assert.throws(() => reviewPlan(read(), bad, ['builder']), /consented must be true or false/, JSON.stringify(bad));
  }
});

test('a writers list that is empty, not a list or names no builder role throws', () => {
  for (const bad of [[], undefined, 'builder', ['planner'], ['builder', 'other']]) {
    assert.throws(() => reviewPlan(read(), true, bad), /writers/, JSON.stringify(bad));
  }
  const roles = read((v) => delete v.roles.builderUp);
  assert.throws(() => reviewPlan(roles, true, ['builderUp']), /writers/);
});

test('with consent, equal vendors use the configured reviewers', () => {
  assert.deepEqual(reviewPlan(reviewers(() => role('one')), true, ['builder']), configured);
});

test('with consent, equal vendors use the configured reviewers on another instance too', () => {
  assert.deepEqual(reviewPlan(reviewers(() => role('one', 'mid', 'other')), true, ['builder']), configured);
});

test('without consent, a configured reviewer of the author vendor and instance is used', () => {
  assert.deepEqual(reviewPlan(reviewers(() => role('one')), false, ['builder']), configured);
});

test('without consent, another vendor gives the author role', () => {
  assert.deepEqual(reviewPlan(read(), false, ['builder']), byAuthor);
});

test('without consent, another vendor on the author instance gives the author role', () => {
  assert.deepEqual(reviewPlan(reviewers(() => role('two', 'mid', 'one-host')), false, ['builder']), byAuthor);
});

test('without consent, the author vendor on another instance gives the author role', () => {
  assert.deepEqual(reviewPlan(reviewers(() => role('one', 'mid', 'other')), false, ['builder']), byAuthor);
});

test('a reviewer of the author vendor gives way to one of another vendor', () => {
  const roles = read((v) => (v.roles.codeReviewer = role('one')));
  assert.deepEqual(reviewPlan(roles, true, ['builder']).code, { role: 'uiReviewer', crossReviewed: true });
  assert.deepEqual(reviewPlan(roles, true, ['builder']).plan, { role: 'uiReviewer', crossReviewed: true });
});

test('the plan review compares with the planner, code and UI reviews with the writers', () => {
  const roles = read((v) => (v.roles.planner = role('two', 'frontier')));
  assert.deepEqual(reviewPlan(roles, true, ['builder']), {
    plan: { role: 'codeReviewer', crossReviewed: false },
    code: { role: 'codeReviewer', crossReviewed: true },
    ui: { role: 'uiReviewer', crossReviewed: true },
  });
});

const mixed = () => read((v) => (v.roles.builderUp = role('two', 'frontier')));

test('only the roles that wrote the chunks count as authors', () => {
  const cases = [
    [['builder'], { role: 'codeReviewer', crossReviewed: true }],
    [['builderUp'], { role: 'codeReviewer', crossReviewed: false }],
    [['builder', 'builderUp'], { role: 'codeReviewer', crossReviewed: false }],
  ];
  for (const [writers, code] of cases) assert.deepEqual(reviewPlan(mixed(), true, writers).code, code, String(writers));
});

test('without consent, code goes only to a vendor and service that wrote it', () => {
  const none = read((v) => (v.roles.builderUp = role('three', 'frontier')));
  assert.deepEqual(reviewPlan(none, false, ['builderUp']).code, { role: 'builderUp', crossReviewed: false });
  assert.deepEqual(reviewPlan(none, false, ['builder']).code, { role: 'builder', crossReviewed: false });
  for (const writers of [['builder', 'builderUp'], ['builderUp', 'builder']]) {
    assert.deepEqual(reviewPlan(none, false, writers).ui, { role: 'builderUp', crossReviewed: false });
  }
  assert.deepEqual(reviewPlan(mixed(), false, ['builderUp']).code, { role: 'codeReviewer', crossReviewed: false });
  assert.deepEqual(reviewPlan(mixed(), false, ['builder']).code, { role: 'builder', crossReviewed: false });
});

const split = () =>
  read((v) => {
    const outside = () => role('two', 'mid', 'elsewhere');
    Object.assign(v.roles, { builder: outside(), codeReviewer: outside(), uiReviewer: outside() });
  });
const takeover = { role: 'builderUp', crossReviewed: false };

test('without consent, a reviewer that matches one of two writers does not review', () => {
  const { code, ui } = reviewPlan(split(), false, ['builder', 'builderUp']);
  assert.deepEqual({ code, ui }, { code: takeover, ui: takeover });
});

test('without consent, every writer is compared, not the first one listed', () => {
  for (const writers of [['builder', 'builderUp'], ['builderUp', 'builder']]) {
    assert.deepEqual(reviewPlan(split(), false, writers).code, takeover, String(writers));
  }
});
