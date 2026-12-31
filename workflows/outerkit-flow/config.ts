import { LEVELS, ROWS, reader } from './roles.ts';
import type { Level, ModeRoles, Role, RoleRow } from './roles.ts';

const MODES = ['critical', 'standard', 'poc', 'yolo'] as const;

export type Mode = (typeof MODES)[number];
export type Choice = { level: Level; instance: string } | { level: 'none'; instance?: string };
export type Config = { version: 1; modes: Record<Mode, { agentsAtOnce: number; roles: Record<RoleRow, Choice> }> };

type Model = { model: string; vendor: string };
type Mapped = Partial<Record<Level, Model>>;
export type Levels = Record<string, Mapped & { designer?: Mapped }>;

const config = reader('config file');
const levelsFile = reader('levels file');

function checkChoice(value: unknown, field: string, name: RoleRow): void {
  const choice = config.object(value, field, ['level', 'instance']);
  config.level(choice.level, `${field}.level`, name === 'uiReviewer' ? [...LEVELS, 'none'] : LEVELS);
  if (choice.level !== 'none' || 'instance' in choice) config.words(choice, field, ['instance']);
}

export function readConfig(text: string): Config {
  const file = config.object(config.parse(text), 'the file', ['version', 'modes'], '');
  if (file.version !== 1) config.fail('version', 'must be 1');
  const modes = config.object(file.modes, 'modes', MODES);
  for (const mode of MODES) {
    const entry = config.object(modes[mode], `modes.${mode}`, ['agentsAtOnce', 'roles']);
    config.agentsAtOnce(entry.agentsAtOnce, `modes.${mode}.agentsAtOnce`);
    const roles = config.object(entry.roles, `modes.${mode}.roles`, ROWS);
    for (const name of ROWS) checkChoice(roles[name], `modes.${mode}.roles.${name}`, name);
  }
  return file as Config;
}

function checkMapped(mapped: Record<string, unknown>, field: string): void {
  for (const level of LEVELS.filter((name) => name in mapped)) {
    const entry = levelsFile.object(mapped[level], `${field}.${level}`, ['model', 'vendor']);
    levelsFile.words(entry, `${field}.${level}`, ['model', 'vendor']);
    levelsFile.vendor(entry, `${field}.${level}`);
  }
}

export function readLevels(text: string): Levels {
  const file = levelsFile.object(levelsFile.parse(text), 'the file');
  for (const [instance, value] of Object.entries(file)) {
    const entry = levelsFile.object(value, instance, [...LEVELS, 'designer']);
    checkMapped(entry, instance);
    if ('designer' in entry) checkMapped(levelsFile.object(entry.designer, `${instance}.designer`, LEVELS), `${instance}.designer`);
  }
  return file as Levels;
}

function seat(levels: Levels, instance: string, level: Level, name: RoleRow | 'builderUp', field: string): Role {
  if (!Object.hasOwn(levels, instance)) config.fail(field, `is ${instance}, which the levels file does not list`);
  const entry = levels[instance];
  const found = (name === 'designer' ? entry.designer?.[level] : undefined) ?? entry[level];
  if (!found) config.fail(field, `needs ${instance}.${level}, which the levels file does not list`);
  return { instance, model: found.model, vendor: found.vendor, level };
}

export function resolveRoles({ modes }: Config, levels: Levels, mode: Mode): ModeRoles {
  if (!MODES.includes(mode)) throw new Error(`unknown mode: ${mode}`);
  const { agentsAtOnce, roles } = modes[mode];
  const field = (name: RoleRow) => `modes.${mode}.roles.${name}.instance`;
  const seats: [string, Role][] = ROWS.flatMap((name) => {
    const { level, instance } = roles[name];
    return level === 'none' ? [] : [[name, seat(levels, instance as string, level, name, field(name))]];
  });
  const builder = roles.builder as { level: Level; instance: string };
  const up = LEVELS[LEVELS.indexOf(builder.level) + 1];
  if (up) seats.push(['builderUp', seat(levels, builder.instance, up, 'builderUp', field('builder'))]);
  return { mode, agentsAtOnce, roles: Object.fromEntries(seats) as ModeRoles['roles'] };
}
