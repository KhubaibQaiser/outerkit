#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, posix, relative, resolve, sep } from 'node:path'
import { GUARDRAILS } from '../../plugins/khubaib/lib/guardrail-registry.mjs'
import { resolveSwitches } from '../../plugins/khubaib/lib/layers.mjs'
import { findProjectRoot, loadProjectLayer, projectDirs } from '../../plugins/khubaib/lib/project-layer.mjs'
import { findMultipleComponents, isPackageEntry, isReactRepo } from '../../plugins/khubaib/skills/react-practices/scripts/react-practices.mjs'

const CODE = /(?<!\.d)\.[cm]?[jt]sx?$/
const TEST_FOLDER = /(^|\/)(__tests__|__mocks__)\//
const PACKAGE_TEST_FOLDER = /^(tests?|e2e)\//
const TEST_SUFFIX = /\.(test|spec|stories)$/
const PLATFORM_SUFFIX = /\.(native|web|ios|android)$/
const TOOL_FILE = /(^|\/)\.[^/]+\/|\.(config|setup)\.[cm]?[jt]sx?$/
const TOOL_FOLDER = /^scripts\//
const STYLE = /(\.module)?\.(css|scss|sass|less)$/
const ONE_USER_ALLOWED = /^(src\/)?(lib|components\/(ui|form))\//
const ROUTER_PACKAGE = /^(?![./])(.*[/-])?(router|navigation|wouter)($|[/-])/
const ROUTE_API = /^(create\w*(Router|Routes?|RoutesFromElements|Navigator)\w*|useRoutes|Route)$/
const ENTRY = /^(src\/)?(main|index|App|app|_app)\.[cm]?[jt]sx?$/
const NEXT_ROUTE_NAMES = new Set([
  'page', 'layout', 'loading', 'error', 'not-found', 'forbidden', 'unauthorized', 'global-error', 'template', 'default',
  'route', 'opengraph-image', 'twitter-image', 'icon', 'apple-icon', 'sitemap', 'robots', 'manifest',
])
const NEXT_ROOT_FILE = /^(src\/)?(middleware|proxy|instrumentation|instrumentation-client|mdx-components)\.[cm]?[jt]sx?$/
const SCREENS = new Set(['loading', 'error'])
const CONTAINERS = new Set(['app', 'pages', 'src', 'features', 'components', 'form', 'hooks', 'lib', 'utils', 'types', 'constants'])
const NO_INPUTS = new Set([18002, 18003])
const NO_PATH = 'no free path follows from the rules, so choose one'
const LEFT_OUT = 'reports that depend on this move are left out, run the check again after it'

let ts

const fileName = (path) => posix.basename(path)
const folderOf = (path) => (posix.dirname(path) === '.' ? '' : posix.dirname(path))
const within = (folder, path) => folder === '' || path === folder || path.startsWith(`${folder}/`)
const stemOf = (path) => fileName(path).replace(CODE, '').replace(TEST_SUFFIX, '').replace(PLATFORM_SUFFIX, '')
const groupOf = (path) => posix.join(folderOf(path), stemOf(path))
const sameName = (a, b) => a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase()
const isTestName = (path) => TEST_SUFFIX.test(fileName(path).replace(CODE, ''))
const ancestors = (folder) => (folder === '' ? [''] : [folder, ...ancestors(folderOf(folder))])
const unique = (values) => [...new Set(values)]
const styleStem = (path) => (STYLE.test(path) ? fileName(path).replace(STYLE, '') : null)
const push = (map, key, value) => (map.get(key) ?? map.set(key, []).get(key)).push(value)

const git = (cwd, args) => {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (result.error) throw new Error(`could not run git (${result.error.message})`, { cause: result.error })
  if (result.status !== 0) throw new Error(`git ${args[0]} failed in ${cwd}: ${result.stderr.trim()}`)
  if (/could not open directory/.test(result.stderr)) throw new Error(result.stderr.trim())
  return result.stdout
}

const layoutIsOn = (root) => {
  const projectRoot = findProjectRoot(root)
  const [folder] = projectDirs(root, projectRoot)
  if (folder === undefined) return true
  const text = loadProjectLayer(folder, ['guardrails.json']).files['guardrails.json']
  if (text === undefined) return true
  const files = { project: { text, file: join(folder, 'guardrails.json') } }
  const { state, errors } = resolveSwitches({ kind: 'guardrails', registryIds: GUARDRAILS.map(({ id }) => id), files })
  if (errors.length > 0) throw new Error(errors.map(({ message }) => message).join('; '))
  return state['folder-hierarchy'].state === 'on'
}

const parseSources = (root, paths) => {
  const options = { allowJs: true, noLib: true, noResolve: true, jsx: ts.JsxEmit.Preserve }
  const host = ts.createCompilerHost(options)
  host.getSourceFile = (file, version) => ts.createSourceFile(file, readFileSync(file, 'utf8'), version)
  const program = ts.createProgram(paths.map((path) => join(root, path)), options, host)
  const [broken] = program.getSyntacticDiagnostics()
  if (broken) {
    const line = broken.file.getLineAndCharacterOfPosition(broken.start).line + 1
    throw new Error(`${relative(root, broken.file.fileName)}:${line} cannot be parsed: ${ts.flattenDiagnosticMessageText(broken.messageText, ' ')}`)
  }
  return new Map(
    paths.map((path) => {
      const source = program.getSourceFile(join(root, path))
      if (!source) throw new Error(`${path} cannot be parsed: the parser does not take this file`)
      return [path, source]
    }),
  )
}

const isTypeOnlyImport = ({ importClause }) => {
  if (!importClause) return false
  if (importClause.isTypeOnly) return true
  const { name, namedBindings } = importClause
  return !name && !!namedBindings && ts.isNamedImports(namedBindings) && namedBindings.elements.length > 0 && namedBindings.elements.every((element) => element.isTypeOnly)
}

const importOf = (node) => {
  if (ts.isImportDeclaration(node)) return [node.moduleSpecifier, isTypeOnlyImport(node) ? 'type' : 'static']
  if (ts.isExportDeclaration(node)) return [node.moduleSpecifier, node.isTypeOnly ? 'type' : 'static']
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) return [node.moduleReference.expression, 'static']
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return [node.argument.literal, 'type']
  if (!ts.isCallExpression(node)) return []
  if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return [node.arguments[0], 'lazy']
  if (ts.isIdentifier(node.expression) && node.expression.text === 'require') return [node.arguments[0], 'static']
  return []
}

const buildsRoutes = (source) =>
  source.statements.some((node) => {
    if (!ts.isImportDeclaration(node) || !ROUTER_PACKAGE.test(node.moduleSpecifier.text)) return false
    const bindings = node.importClause?.namedBindings
    return !!bindings && ts.isNamedImports(bindings) && bindings.elements.some((element) => ROUTE_API.test((element.propertyName ?? element.name).text))
  })

const importsIn = (source) => {
  const found = []
  const visit = (node) => {
    const [specifier, kind] = importOf(node)
    if (specifier && ts.isStringLiteralLike(specifier)) found.push({ specifier: specifier.text, kind })
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const parseConfig = (path) => {
  const { config, error } = ts.readConfigFile(path, ts.sys.readFile)
  const fail = (diagnostic) => {
    throw new Error(`${path}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`)
  }
  if (error) fail(error)
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(path), undefined, path)
  const broken = parsed.errors.find(({ code }) => !NO_INPUTS.has(code))
  if (broken) fail(broken)
  return parsed
}

const resolver = (root) => {
  const configs = new Map()
  const prepared = new Map()
  const chosen = new Map()
  const bare = {}
  const existing = new Map()
  const host = {
    ...ts.sys,
    fileExists: (path) => existing.get(path) ?? existing.set(path, ts.sys.fileExists(path)).get(path),
  }
  const parsedAt = (path) => {
    if (!configs.has(path)) {
      const parsed = parseConfig(path)
      configs.set(path, { ...parsed, files: new Set(parsed.fileNames.map((name) => resolve(name))) })
    }
    return configs.get(path)
  }
  const optionsFor = (file) => {
    const found = ancestors(folderOf(file))
      .flatMap((folder) => ['tsconfig.json', 'jsconfig.json'].map((name) => join(root, folder, name)))
      .find((path) => existsSync(path))
    if (!found) return bare
    const parsed = parsedAt(found)
    const takes = ({ files }) => files.has(join(root, file))
    if (takes(parsed) || !parsed.projectReferences) return parsed.options
    const referenced = parsed.projectReferences.map((reference) => parsedAt(ts.resolveProjectReferencePath(reference)))
    return (referenced.find(takes) ?? parsed).options
  }
  const prepare = (options) => {
    if (!prepared.has(options)) {
      const merged = {
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        ...options,
        allowJs: true,
        moduleSuffixes: [...(options.moduleSuffixes ?? ['']), '.web', '.native', '.ios', '.android'],
      }
      prepared.set(options, { merged, cache: ts.createModuleResolutionCache(root, (name) => name, merged) })
    }
    return prepared.get(options)
  }
  return (specifier, file) => {
    if (!chosen.has(file)) chosen.set(file, prepare(optionsFor(file)))
    const { merged, cache } = chosen.get(file)
    const { resolvedModule } = ts.resolveModuleName(specifier, join(root, file), merged, host, cache)
    return resolvedModule && relative(root, resolvedModule.resolvedFileName).split(sep).join('/')
  }
}

const packages = (root) => {
  const cache = new Map()
  const next = new Map()
  const at = (folder) => {
    if (!cache.has(folder)) {
      const manifest = join(root, folder, 'package.json')
      const react = isReactRepo(join(root, folder))
      let deps = null
      if (existsSync(manifest)) {
        const { dependencies, devDependencies, peerDependencies } = JSON.parse(readFileSync(manifest, 'utf8'))
        deps = { ...dependencies, ...devDependencies, ...peerDependencies }
      }
      cache.set(folder, { react, deps, isPackage: deps !== null })
    }
    return cache.get(folder)
  }
  const folderFor = (path) => ancestors(folderOf(path)).find((folder) => at(folder).isPackage) ?? ''
  const hasNextConfig = (folder) => {
    if (!next.has(folder)) next.set(folder, ['js', 'mjs', 'cjs', 'ts'].some((ext) => existsSync(join(root, folder, `next.config.${ext}`))))
    return next.get(folder)
  }
  return {
    hasNextConfig,
    localTo: (path) => (folderFor(path) === '' ? path : path.slice(folderFor(path).length + 1)),
    folderFor,
    isPackage: (folder) => at(folder).isPackage,
    isReact: (path) => ancestors(folderOf(path)).some((folder) => at(folder).react),
    depsFor: (path) => at(folderFor(path)).deps ?? {},
  }
}

const routing = (pkg) => (path) => {
  const base = pkg.folderFor(path)
  const local = pkg.localTo(path)
  const deps = pkg.depsFor(path)
  const [, app] = /^((?:src\/)?app)\//.exec(local) ?? []
  const [, pages] = /^((?:src\/)?pages)\//.exec(local) ?? []
  const expo = !!deps['expo-router']
  const next = !!deps.next || pkg.hasNextConfig(base)
  const tree = (next && (app ?? pages)) || (expo && app)
  return {
    local,
    tree: tree ? posix.join(base, tree) : null,
    expoRoute: expo && !!app,
    framework:
      ENTRY.test(local) ||
      (expo && !!app) ||
      (next && (!!pages || (!!app && NEXT_ROUTE_NAMES.has(stemOf(path))) || NEXT_ROOT_FILE.test(local))),
  }
}

const cyclesOf = (imports) => {
  const order = new Map()
  const low = new Map()
  const cycle = new Map()
  const open = []
  const enter = (node) => {
    order.set(node, order.size)
    low.set(node, order.get(node))
    open.push(node)
    return [node, (imports.get(node) ?? new Set()).values()]
  }
  for (const start of imports.keys()) {
    if (order.has(start)) continue
    const path = [enter(start)]
    while (path.length > 0) {
      const [node, rest] = path.at(-1)
      const { value: next, done } = rest.next()
      if (!done) {
        if (!order.has(next)) path.push(enter(next))
        else if (!cycle.has(next)) low.set(node, Math.min(low.get(node), order.get(next)))
        continue
      }
      path.pop()
      if (path.length > 0) low.set(path.at(-1)[0], Math.min(low.get(path.at(-1)[0]), low.get(node)))
      if (low.get(node) !== order.get(node)) continue
      for (let member; member !== node; ) {
        member = open.pop()
        cycle.set(member, node)
      }
    }
  }
  return (group) => cycle.get(group) ?? group
}

const takenPaths = (all) => {
  const files = new Set()
  const modules = new Map()
  for (const file of all) {
    files.add(file.toLowerCase())
    if (CODE.test(file)) push(modules, groupOf(file).toLowerCase(), file)
  }
  return (source, target) => {
    if (files.has(target.toLowerCase())) return true
    return CODE.test(target) && !isTestName(target) && (modules.get(groupOf(target).toLowerCase()) ?? []).some((file) => groupOf(file) !== groupOf(source))
  }
}

const render = (findings, all) => {
  const dependsOn = (start, goal, seen = new Set()) =>
    (findings.get(start)?.on ?? []).some((group) => {
      if (group === goal) return true
      if (seen.has(group)) return false
      seen.add(group)
      return dependsOn(group, goal, seen)
    })
  const waits = (finding, key) => finding.on.filter((group) => group !== key && findings.has(group) && (!dependsOn(group, key) || group < key))
  const blocking = new Set()
  const shown = []
  for (const [key, finding] of findings) {
    const first = waits(finding, key)
    if (first.length === 0) shown.push([key, finding])
    for (const group of first) blocking.add(group)
  }
  const taken = takenPaths(all)
  const claims = new Map()
  for (const [, { moves }] of shown) {
    for (const [source, target] of moves) claims.set(target.toLowerCase(), (claims.get(target.toLowerCase()) ?? new Set()).add(source))
  }
  return shown
    .map(([key, { path, rule, what, fix, moves }]) => {
      const free = moves.every(([source, target]) => !taken(source, target) && claims.get(target.toLowerCase()).size === 1)
      return `${path}: ${rule}: ${what}; ${free ? fix : NO_PATH}${blocking.has(key) ? `; ${LEFT_OUT}` : ''}`
    })
    .sort()
}

const check = async (root) => {
  const all = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    .split('\0')
    .filter((path) => path && lstatSync(join(root, path), { throwIfNoEntry: false }))
  const pkg = { ...packages(root), root }
  const code = all.filter((path) => CODE.test(path)).sort()
  if (!code.some((path) => pkg.isReact(path))) return { findings: [], notes: [] }

  ;({ default: ts } = await import('typescript'))
  const layout = layoutIsOn(root)
  const sources = parseSources(root, code)
  const known = new Set(code)
  const route = routing(pkg)
  const target = resolver(root)
  const isTest = (path) => isTestName(path) || TEST_FOLDER.test(path) || PACKAGE_TEST_FOLDER.test(pkg.localTo(path))
  const isTool = (path) => TOOL_FILE.test(path) || TOOL_FOLDER.test(pkg.localTo(path))
  const routers = new Set(code.filter((path) => buildsRoutes(sources.get(path))))
  const isEntry = (path) => routers.has(path) || route(path).framework

  const groups = Map.groupBy(code.filter((path) => !isTest(path) && !isTool(path)), groupOf)
  const importers = new Map()
  const imports = new Map()
  const tested = new Map()
  for (const path of code) {
    if (isTool(path)) continue
    for (const { specifier, kind } of importsIn(sources.get(path))) {
      const found = target(specifier, path)
      if (!found || !known.has(found) || isTest(found) || isTool(found)) continue
      if (isTest(path)) {
        if (stemOf(found) === stemOf(path)) push(tested, path, found)
        continue
      }
      const [from, to] = [groupOf(path), groupOf(found)]
      if (from === to) continue
      push(importers, to, { path, group: from, kind })
      imports.set(from, (imports.get(from) ?? new Set()).add(to))
    }
  }
  const cycleOf = cyclesOf(imports)

  const inFolder = new Map()
  const filesUnder = new Map()
  for (const file of all) {
    push(inFolder, folderOf(file), file)
    for (const folder of ancestors(folderOf(file))) filesUnder.set(folder, (filesUnder.get(folder) ?? 0) + 1)
  }
  const mains = new Map()
  for (const group of groups.keys()) {
    const folder = folderOf(group)
    if (folder === '' || CONTAINERS.has(fileName(folder)) || pkg.isPackage(folder)) continue
    if (sameName(fileName(group), fileName(folder))) mains.set(folder, group)
  }
  const unitChain = (folder) => ancestors(folder).filter((candidate) => mains.has(candidate))
  const featureOf = (path) => /^(.*?features\/[^/]+)\//.exec(path)?.[1] ?? unitChain(folderOf(path)).at(-1) ?? groupOf(path)
  const kept = (folder) => folder.split('/').filter((part) => part && !CONTAINERS.has(part) && !/^[([_@]/.test(part))
  const keptOf = (path) => {
    const folder = folderOf(pkg.localTo(path))
    return kept(route(path).tree ? (/(^|\/)components(\/(?<rest>.*))?$/.exec(folder)?.groups.rest ?? '') : folder)
  }
  const beneath = (path, home) => {
    const own = keptOf(path)
    const theirs = kept(pkg.localTo(`${home}/_`).slice(0, -2))
    const shared = own.findIndex((part, index) => part !== theirs[index])
    return shared === -1 ? [] : own.slice(shared)
  }

  const judge = (group, files, usedBy, readable) => {
    const [path] = files
    const folder = folderOf(group)
    const stem = fileName(group)
    const name = fileName(path)
    const isMain = mains.get(folder) === group
    const position = isMain ? folderOf(folder) : folder
    const enclosing = unitChain(position)[0]
    const base = pkg.folderFor(path)
    const { local, tree } = route(path)
    const hook = /^use(-|[A-Z])/.test(stem)
    const component = !hook && files.some((file) => !/ts$/.test(file) && findMultipleComponents(sources.get(file).text).length > 0)
    const own = isMain ? posix.join(fileName(folder), name) : name
    const under = (home) =>
      posix.join(home, layout && component ? 'components' : '', ...(isMain ? [] : beneath(path, home)), own)
    const shared = posix.join(
      base,
      local.startsWith('src/') ? 'src' : '',
      hook ? 'hooks' : component ? 'components' : 'lib',
      ...(isMain ? keptOf(folder) : keptOf(path)),
      own,
    )
    const report = (rule, what, fix, moves, on = []) => ({ key: group, path, rule, what, fix, moves: moves.map((to) => [path, to]), on })
    const placed = (what, fix, to, on) => report('rule 7 (placed by use)', what, fix, [to], on)
    const movesFor = (home) => unitChain(home).map((unit) => mains.get(unit))

    const others = usedBy.filter((user) => !isMain || !within(folder, user.path))
    const loaders = unique(others.filter(({ kind }) => kind === 'lazy').map((user) => user.path))
    if (loaders.length > 0) {
      const direct = unique(others.filter(({ kind }) => kind === 'static').map((user) => user.path))
      const second = direct.length > 0 ? `, and ${direct[0]} imports it directly` : loaders.length > 1 ? `, and so does ${loaders[1]}` : ''
      if (second) {
        return report('rule 9 (lazy code)', `${loaders[0]} loads it with import()${second}`, 'keep import() as its only importer, and move what others need into its own file', [])
      }
    }

    const screens = (user) => SCREENS.has(stemOf(user.path)) && route(user.path).framework
    const outside = others.filter((user) => cycleOf(user.group) !== cycleOf(group))
    const users = outside.some((user) => !screens(user)) ? outside.filter((user) => !screens(user)) : outside
    if (readable && users.length > 0) {
      const chains = users.map((user) => unitChain(folderOf(user.path)))
      const common = chains[0].find((candidate) => chains.every((chain) => chain.includes(candidate)))
      const owners = unique(users.map((user, index) => chains[index][0] ?? user.group))
      const mayStay = ONE_USER_ALLOWED.test(local)
      if (common !== undefined) {
        if (!mayStay && enclosing !== common) {
          return placed(`only ${common}/ imports it`, `move it to ${under(common)}`, under(common), movesFor(common))
        }
        if (!mayStay && layout && component && position !== posix.join(common, 'components')) {
          return report('folder-hierarchy (layout)', 'a subcomponent sits in components/', `move it to ${under(common)}`, [under(common)], movesFor(common))
        }
      } else if (owners.length === 1) {
        const [user] = users
        const userFolder = folderOf(user.group)
        if (isEntry(user.path)) {
          if (!mayStay && tree && within(tree, path) && !within(userFolder, path)) {
            return placed(`only ${user.path} imports it`, `move it to ${under(userFolder)}`, under(userFolder))
          }
        } else if (!mayStay && within(user.group, path)) {
          const to = posix.join(user.group, fileName(user.path))
          return {
            key: user.group,
            path: user.path,
            rule: 'rule 4 (folder)',
            what: `it uses files in ${user.group}/, so it belongs there`,
            fix: `move it to ${to}`,
            moves: [[user.path, to]],
            on: [],
          }
        } else if (!mayStay) {
          const to = under(user.group)
          const beside = posix.join(user.group, fileName(user.path))
          return {
            ...placed(`only ${user.path} imports it`, `move it to ${to}, with ${fileName(user.path)} beside it`, to, [user.group]),
            moves: [[path, to], [user.path, beside]],
          }
        }
      } else {
        const features = unique(users.filter((user) => !isEntry(user.path)).map((user) => featureOf(user.path)))
        const inHooks = /^(src\/)?hooks\//.test(local)
        const outsideRoute = tree && within(tree, path) && !users.every((user) => within(folder.replace(/(^|\/)components(\/.*)?$/, ''), user.path))
        const leaves = enclosing !== undefined || outsideRoute || (features.length > 1 && (hook ? !inHooks : /(^|\/)features\//.test(local)))
        if (leaves && hook) return report('rule 5 (shared hook)', `${features.length} features use it`, `move it to ${shared}`, [shared])
        if (leaves) return placed(`${owners.length} units import it`, `move it to the shared level, ${shared}`, shared)
      }
    }

    const beside = (inFolder.get(folder) ?? []).filter((file) => (CODE.test(file) && stemOf(file) === stem) || styleStem(file) === stem)
    if (!isMain && enclosing === undefined && beside.length > 1) {
      return {
        ...report('rule 4 (folder)', `this unit has ${beside.length} files`, `move them into ${group}/`, []),
        moves: beside.map((file) => [file.match(CODE) ? file : path, posix.join(group, fileName(file))]),
      }
    }
    if (isMain && fileName(position) !== 'features' && filesUnder.get(folder) === 1) {
      const to = posix.join(position, name)
      return report('rule 4 (folder)', 'a unit of one file is not a folder', `move it to ${to}`, [to])
    }
    return null
  }

  const findings = new Map()
  const unread = new Map()
  for (const file of all.filter((path) => path.endsWith('.mdx') && pkg.isReact(path))) {
    if (/^import\s/m.test(readFileSync(join(root, file), 'utf8'))) push(unread, pkg.folderFor(file), file)
  }
  for (const [group, files] of groups) {
    const [path] = files
    const { expoRoute, framework, local } = route(path)
    const usedBy = importers.get(group) ?? []
    if (!pkg.isReact(path) || isPackageEntry(join(root, path))) continue
    if (usedBy.some((user) => pkg.folderFor(user.path) !== pkg.folderFor(path))) continue
    if (expoRoute && usedBy.length > 0) {
      const home = posix.join(pkg.folderFor(path), local.startsWith('src/') ? 'src' : '', 'components', fileName(path))
      findings.set(group, { path, rule: 'rule 4 (routes)', what: 'only route files go under app/, and this one is imported', fix: `move it to ${home}`, moves: [[path, home]], on: [] })
    }
    if (framework || routers.has(path)) continue
    const found = judge(group, files, usedBy, !unread.has(pkg.folderFor(path)))
    if (found && (found.key === group || !findings.has(found.key))) findings.set(found.key, found)
  }
  for (const [path, units] of tested) {
    if (!pkg.isReact(path) || PACKAGE_TEST_FOLDER.test(pkg.localTo(path))) continue
    if (units.some((unit) => folderOf(unit) === folderOf(path))) continue
    const to = posix.join(folderOf(units[0]), fileName(path))
    findings.set(path, { path, rule: 'rule 4 (folder)', what: 'a test or story stays next to its unit', fix: `move it to ${folderOf(units[0])}/`, moves: [[path, to]], on: [groupOf(units[0])] })
  }
  const notes = [...unread].map(([folder, files]) => {
    const more = files.length > 1 ? ` and ${files.length - 1} more` : ''
    return `placement: note: ${files[0]}${more}: .mdx files are not read, so rules 5 and 7 and the components/ layout are not judged in ${folder || 'the repository root package'}`
  })
  return { findings: render(findings, all), notes }
}

const main = async (args) => {
  if (args.length > 1) throw new Error('usage: placement.mjs [folder in the repository]')
  const top = git(resolve(args[0] ?? '.'), ['rev-parse', '--show-toplevel']).replace(/\n$/, '')
  const { findings, notes } = await check(realpathSync(top))
  for (const line of [...findings, ...notes]) process.stdout.write(`${line}\n`)
  return findings.length > 0 ? 1 : 0
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`placement: could not check: ${error.message}\n`)
  process.exitCode = 2
}
