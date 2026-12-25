const alias = (path) => `@/${path.replace(/^src\//, '').replace(/\.tsx?$/, '')}`
const imports = (...targets) => targets.map(([name, path]) => `import { ${name} } from '${alias(path)}'\n`).join('')
const component = (name, ...targets) => `${imports(...targets)}export function ${name}() {\n  return <div />\n}\n`
const screen = (name, ...targets) => component(name, ...targets).replace('export function', 'export default function')
const value = (name, ...targets) => `${imports(...targets)}export const ${name} = 1\n`

const button = ['Button', 'src/components/ui/button.tsx']
const input = ['Input', 'src/components/ui/input.tsx']
const cn = ['cn', 'src/lib/cn.ts']
const db = ['db', 'src/lib/db.ts']
const debounce = ['useDebounce', 'src/hooks/use-debounce.ts']
const mealType = ['Meal', 'src/types/meal.ts']
const mealList = ['MealList', 'src/features/meals/meal-list/meal-list.tsx']
const mealKeys = ['mealKeys', 'src/features/meals/query-keys.ts']
const skeleton = ['MealListSkeleton', 'src/features/meals/meal-list/components/meal-list-skeleton.tsx']

export const app = {
  'package.json': JSON.stringify({ dependencies: { next: '16.0.0', react: '19.0.0' } }),
  'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] }, jsx: 'preserve' }, include: ['**/*.ts', '**/*.tsx'] }),
  'next.config.ts': 'export default {}\n',
  'tailwind.config.ts': "import { colors } from './src/theme/colors'\nexport default { colors }\n",
  'vitest.config.ts': 'export default {}\n',
  'vitest.setup.ts': "import { server } from './src/mocks/server'\n",
  'scripts/seed.ts': "import { db } from '../src/lib/db'\n",
  'e2e/meals.spec.ts': "import { ROUTES } from '../src/constants/routes'\n",
  'src/theme/colors.ts': value('colors'),
  'src/mocks/server.ts': value('server'),
  'src/middleware.ts': value('middleware', ['getSession', 'src/lib/auth.ts']),
  'src/instrumentation.ts': "export async function register() {\n  await import('@/lib/telemetry')\n}\n",
  'src/lib/telemetry.ts': value('telemetry'),
  'src/lib/auth.ts': value('getSession'),
  'src/lib/db.ts': value('db'),
  'src/lib/cn.ts': value('cn'),
  'src/lib/env.ts': value('env'),
  'src/lib/api-client.ts': value('api', ['env', 'src/lib/env.ts']),
  'src/lib/format-date.ts': value('formatDate'),
  'src/lib/theme-context.ts': value('ThemeContext'),
  'src/types/meal.ts': 'export type Meal = { id: string }\n',
  'src/types/user.ts': value('User'),
  'src/constants/routes.ts': value('ROUTES'),
  'src/app/layout.tsx': screen('Layout', ['Providers', 'src/components/providers.tsx'], ['SiteHeader', 'src/components/site-header.tsx']),
  'src/app/page.tsx': screen('Home', mealList, ['getSession', 'src/lib/auth.ts']),
  'src/app/meals/page.tsx': screen('Meals', mealList, ['MealFilters', 'src/features/meals/meal-filters.tsx']),
  'src/app/meals/loading.tsx': screen('Loading', skeleton),
  'src/app/meals/[id]/page.tsx': screen('MealPage', ['MealDetail', 'src/features/meals/meal-detail.tsx'], db),
  'src/app/profile/page.tsx': screen('Profile', ['ProfileForm', 'src/features/profile/profile-form/profile-form.tsx']),
  'src/app/settings/page.tsx': screen('Settings', ['ThemeToggle', 'src/app/settings/components/theme-toggle.tsx']),
  'src/app/settings/components/theme-toggle.tsx': component('ThemeToggle', button, ['useTheme', 'src/hooks/use-theme.ts']),
  'src/app/api/meals/route.ts': value('GET', db, ['mealSchema', 'src/app/api/meals/schema.ts']),
  'src/app/api/meals/schema.ts': value('mealSchema'),
  'src/app/actions.ts': `'use server'\n${value('saveProfile', db)}`,
  'src/components/providers.tsx': component('Providers', ['ThemeProvider', 'src/components/theme-provider.tsx']),
  'src/components/theme-provider.tsx': component('ThemeProvider', ['ThemeContext', 'src/lib/theme-context.ts']),
  'src/components/site-header.tsx': component('SiteHeader', ['ROUTES', 'src/constants/routes.ts'], button, cn),
  'src/components/ui/button.tsx': component('Button', cn),
  'src/components/ui/input.tsx': component('Input', cn),
  'src/components/ui/dialog.tsx': component('Dialog', cn),
  'src/components/form/text-field.tsx': component('TextField', input),
  'src/hooks/use-theme.ts': value('useTheme', ['ThemeContext', 'src/lib/theme-context.ts']),
  'src/hooks/use-debounce.ts': value('useDebounce'),
  'src/features/meals/meal-list/meal-list.tsx': component('MealList', skeleton, ['useMeals', 'src/features/meals/meal-list/use-meals.ts'], ['MealCard', 'src/features/meals/meal-card.tsx']),
  'src/features/meals/meal-list/meal-list.module.css': '.list {}\n',
  'src/features/meals/meal-list/use-meals.ts': value('useMeals', ['api', 'src/lib/api-client.ts'], mealType),
  'src/features/meals/meal-list/use-meals.test.ts': imports(['useMeals', 'src/features/meals/meal-list/use-meals.ts']),
  'src/features/meals/meal-list/components/meal-list-skeleton.tsx': component('MealListSkeleton'),
  'src/features/meals/meal-card.tsx': component('MealCard', mealType, ['formatDate', 'src/lib/format-date.ts']),
  'src/features/meals/meal-detail.tsx': component('MealDetail', mealType, ['DeleteMealDialog', 'src/features/meals/delete-meal-dialog.tsx'], mealKeys),
  'src/features/meals/delete-meal-dialog.tsx': component('DeleteMealDialog', ['Dialog', 'src/components/ui/dialog.tsx'], mealKeys),
  'src/features/meals/query-keys.ts': value('mealKeys'),
  'src/features/meals/meal-filters.tsx': component('MealFilters', debounce, input),
  'src/features/profile/profile-form/profile-form.tsx': component(
    'ProfileForm',
    ['saveProfile', 'src/app/actions.ts'],
    ['TextField', 'src/components/form/text-field.tsx'],
    debounce,
    ['User', 'src/types/user.ts'],
    ['profileSchema', 'src/features/profile/profile-form/schema.ts'],
  ),
  'src/features/profile/profile-form/schema.ts': value('profileSchema'),
  'src/features/profile/profile-form/profile-form.test.tsx': imports(['ProfileForm', 'src/features/profile/profile-form/profile-form.tsx']),
}

export const moved = (files, moves) =>
  Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      moves[path] ?? path,
      Object.entries(moves).reduce((body, [from, to]) => body.replaceAll(`'${alias(from)}'`, `'${alias(to)}'`), text),
    ]),
  )
