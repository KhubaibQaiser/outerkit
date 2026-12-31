import type { Builder } from './retry.ts';

export const ROWS = ['planner', 'taskCreator', 'builder', 'codeReviewer', 'uiReviewer', 'designer', 'prHandler', 'tracker'] as const;
const OPTIONAL = ['builderUp'] as const;
export const LEVELS = ['low', 'mid', 'frontier'] as const;
const MAX_AGENTS = 8;
const KEYS_AND_BRACES = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|[{}\[\]]/g;

export type RoleName = (typeof ROWS)[number] | (typeof OPTIONAL)[number];
export type Level = (typeof LEVELS)[number];
export type Role = { instance: string; model: string; vendor: string; level: Level };
export type RoleRow = (typeof ROWS)[number];
export type Roles = {
  mode: 'standard';
  agentsAtOnce: number;
  roles: Record<RoleRow, Role> & Partial<Record<(typeof OPTIONAL)[number], Role>>;
};
export type Review = { role: RoleName; crossReviewed: boolean };
type ReviewerName = 'codeReviewer' | 'uiReviewer';
export type ModeRoles = {
  mode: string;
  agentsAtOnce: number;
  roles: Record<Exclude<RoleRow, 'uiReviewer'>, Role> & Partial<Record<'uiReviewer' | (typeof OPTIONAL)[number], Role>>;
};

export function reader(label: string) {
  function fail(field: string, wanted: string): never {
    throw new Error(`${label}: ${field} ${wanted}`);
  }

  function object(value: unknown, field: string, keys?: readonly string[], prefix = `${field}.`): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(field, 'must be an object');
    for (const key of Object.keys(value)) if (keys && !keys.includes(key)) fail(`${prefix}${key}`, 'is not a known field');
    return value as Record<string, unknown>;
  }

  function refuseDuplicateKeys(json: string): void {
    const open: Set<string>[] = [];
    for (const [token, key, colon] of json.matchAll(KEYS_AND_BRACES)) {
      if (token === '{' || token === '[') open.push(new Set());
      else if (token === '}' || token === ']') open.pop();
      else if (colon) {
        const name: string = JSON.parse(key);
        const keys = open[open.length - 1];
        if (keys.has(name)) throw new Error(`${label}: duplicate key ${JSON.stringify(name)}`);
        keys.add(name);
      }
    }
  }

  function parse(text: string): unknown {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (cause) {
      throw new Error(`${label}: not valid JSON`, { cause });
    }
    refuseDuplicateKeys(text);
    return value;
  }

  function words(entry: Record<string, unknown>, field: string, keys: readonly string[]): void {
    for (const key of keys) {
      const text = entry[key];
      if (typeof text !== 'string' || !text.trim()) fail(`${field}.${key}`, 'must be a non-empty string');
    }
  }

  function vendor(entry: Record<string, unknown>, field: string): void {
    if (!/^[a-z0-9-]+$/.test(entry.vendor as string)) fail(`${field}.vendor`, 'must use only a-z, 0-9 and -');
  }

  function level(value: unknown, field: string, levels: readonly string[]): void {
    if (!(levels as readonly unknown[]).includes(value)) fail(field, `must be one of ${levels.join(', ')}`);
  }

  function agentsAtOnce(value: unknown, field: string): void {
    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_AGENTS) {
      fail(field, `must be a whole number from 1 to ${MAX_AGENTS}`);
    }
  }

  return { fail, object, parse, words, vendor, level, agentsAtOnce };
}

const file = reader('roles file');

function checkRole(value: unknown, field: string): void {
  const role = file.object(value, field, ['instance', 'model', 'vendor', 'level']);
  file.words(role, field, ['instance', 'model', 'vendor']);
  file.vendor(role, field);
  file.level(role.level, `${field}.level`, LEVELS);
}

export function readRoles(text: string): Roles {
  const value = file.object(file.parse(text), 'the file', ['mode', 'agentsAtOnce', 'roles'], '');
  if (value.mode !== 'standard') file.fail('mode', 'must be standard');
  file.agentsAtOnce(value.agentsAtOnce, 'agentsAtOnce');
  const roles = file.object(value.roles, 'roles', [...ROWS, ...OPTIONAL]);
  for (const name of ROWS) checkRole(roles[name], `roles.${name}`);
  for (const name of OPTIONAL) if (name in roles) checkRole(roles[name], `roles.${name}`);
  return value as Roles;
}

type Author = 'planner' | Builder;

function review({ roles }: ModeRoles, writers: readonly Author[], first: ReviewerName, consented: boolean): Review {
  const second: ReviewerName = first === 'codeReviewer' ? 'uiReviewer' : 'codeReviewer';
  const reviewers = [first, second].flatMap((name) => (roles[name] ? [{ name, role: roles[name] }] : []));
  const authors = writers.map((name) => roles[name] as Role);
  if (consented) {
    const other = reviewers.find(({ role }) => authors.every((author) => author.vendor !== role.vendor));
    return other ? { role: other.name, crossReviewed: true } : { role: first, crossReviewed: false };
  }
  const inside = reviewers.find(({ role }) =>
    authors.every((author) => author.vendor === role.vendor && author.instance === role.instance),
  );
  return { role: inside?.name ?? (writers.includes('builderUp') ? 'builderUp' : writers[0]), crossReviewed: false };
}

function checkWriters({ roles }: ModeRoles, writers: readonly Builder[]): void {
  const wrote = (name: Builder) => (name === 'builder' || name === 'builderUp') && roles[name] !== undefined;
  if (!Array.isArray(writers) || writers.length === 0 || !writers.every(wrote)) {
    throw new Error('reviewPlan: writers must list the builder roles that wrote the chunks');
  }
}

type Reviews<Ui> = { plan: Review; code: Review; ui: Ui };

export function reviewPlan(roles: Roles, consented: boolean, writers: readonly Builder[]): Reviews<Review>;
export function reviewPlan(roles: ModeRoles, consented: boolean, writers: readonly Builder[]): Reviews<Review | null>;
export function reviewPlan(roles: ModeRoles, consented: boolean, writers: readonly Builder[]): Reviews<Review | null> {
  if (typeof consented !== 'boolean') throw new Error('reviewPlan: consented must be true or false');
  checkWriters(roles, writers);
  return {
    plan: review(roles, ['planner'], 'codeReviewer', consented),
    code: review(roles, writers, 'codeReviewer', consented),
    ui: roles.roles.uiReviewer ? review(roles, writers, 'uiReviewer', consented) : null,
  };
}
