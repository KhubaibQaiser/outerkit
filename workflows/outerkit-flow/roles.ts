const REQUIRED = ['planner', 'taskCreator', 'builder', 'codeReviewer', 'uiReviewer', 'designer', 'prHandler', 'tracker'] as const;
const OPTIONAL = ['builderUp'] as const;
const LEVELS = ['low', 'mid', 'frontier'] as const;
const MAX_AGENTS = 8;

export type RoleName = (typeof REQUIRED)[number] | (typeof OPTIONAL)[number];
export type Role = { instance: string; model: string; vendor: string; level: (typeof LEVELS)[number] };
export type Roles = {
  mode: 'standard';
  agentsAtOnce: number;
  roles: Record<(typeof REQUIRED)[number], Role> & Partial<Record<(typeof OPTIONAL)[number], Role>>;
};
export type Review = { role: RoleName; crossReviewed: boolean };

function fail(field: string, wanted: string): never {
  throw new Error(`roles file: ${field} ${wanted}`);
}

function object(value: unknown, field: string, keys: readonly string[], prefix = `${field}.`): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(field, 'must be an object');
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`${prefix}${key}`, 'is not a known field');
  return value as Record<string, unknown>;
}

function checkRole(value: unknown, field: string): void {
  const role = object(value, field, ['instance', 'model', 'vendor', 'level']);
  for (const key of ['instance', 'model', 'vendor']) {
    const text = role[key];
    if (typeof text !== 'string' || !text.trim()) fail(`${field}.${key}`, 'must be a non-empty string');
  }
  if (!/^[a-z0-9-]+$/.test(role.vendor as string)) fail(`${field}.vendor`, 'must use only a-z, 0-9 and -');
  if (!(LEVELS as readonly unknown[]).includes(role.level)) fail(`${field}.level`, `must be one of ${LEVELS.join(', ')}`);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new Error('roles file: not valid JSON', { cause });
  }
}

export function readRoles(text: string): Roles {
  const file = object(parse(text), 'the file', ['mode', 'agentsAtOnce', 'roles'], '');
  if (file.mode !== 'standard') fail('mode', 'must be standard');
  const agents = file.agentsAtOnce;
  if (!Number.isInteger(agents) || (agents as number) < 1 || (agents as number) > MAX_AGENTS) {
    fail('agentsAtOnce', `must be a whole number from 1 to ${MAX_AGENTS}`);
  }
  const roles = object(file.roles, 'roles', [...REQUIRED, ...OPTIONAL]);
  for (const name of REQUIRED) checkRole(roles[name], `roles.${name}`);
  for (const name of OPTIONAL) if (name in roles) checkRole(roles[name], `roles.${name}`);
  return file as Roles;
}

function review({ roles }: Roles, author: 'planner' | 'builder', first: 'codeReviewer' | 'uiReviewer', consented: boolean): Review {
  const second = first === 'codeReviewer' ? 'uiReviewer' : 'codeReviewer';
  const reviewers = [first, second] as const;
  const authorVendors = [roles[author].vendor, author === 'builder' ? roles.builderUp?.vendor : undefined];
  const other = consented ? reviewers.find((name) => !authorVendors.includes(roles[name].vendor)) : undefined;
  if (other) return { role: other, crossReviewed: true };
  const same = reviewers.find((name) => roles[name].vendor === roles[author].vendor && roles[name].instance === roles[author].instance);
  return { role: same ?? author, crossReviewed: false };
}

export function reviewPlan(roles: Roles, consented: boolean): { plan: Review; code: Review; ui: Review } {
  return {
    plan: review(roles, 'planner', 'codeReviewer', consented),
    code: review(roles, 'builder', 'codeReviewer', consented),
    ui: review(roles, 'builder', 'uiReviewer', consented),
  };
}
