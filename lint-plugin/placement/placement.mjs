#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isBuiltin } from 'node:module'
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
const ASSET = /\.(css|scss|sass|less|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|eot|json|md|mdx|txt|mp3|mp4|webm|wasm|graphql|gql|html|ya?ml)$/i
const PATH_PATTERN = /^\.\.?\//
const NEXT_BUILTIN = /^(server|client)-only$/
const MOCK_CALL = /^(mock|unmock|doMock|dontMock|requireActual|requireMock|importActual|importMock|setMock|createMockFromModule)$/
const ENTRY_REASON = 'is a public or app entry'

let ts

const fileName = (path) => posix.basename(path)
const folderOf = (path) => (posix.dirname(path) === '.' ? '' : posix.dirname(path))
const within = (folder, path) => folder === '' || path === folder || path.startsWith(`${folder}/`)
const stemOf = (path) => fileName(path).replace(CODE, '').replace(TEST_SUFFIX, '').replace(PLATFORM_SUFFIX, '')
const groupOf = (path) => posix.join(folderOf(path), stemOf(path))
const sameName = (a, b) => a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase()
const isTestName = (path) => TEST_SUFFIX.test(fileName(path).replace(CODE, ''))
const memo = (compute) => {
  const known = new Map()
  return (key) => (known.has(key) ? known : known.set(key, compute(key))).get(key)
}
const ancestors = (folder) => (folder === '' ? [''] : [folder, ...ancestors(folderOf(folder))])
const unique = (values) => [...new Set(values)]
const styleStem = (path) => (STYLE.test(path) ? fileName(path).replace(STYLE, '').replace(PLATFORM_SUFFIX, '') : null)
const nameStem = (path) => {
  if (CODE.test(path)) return stemOf(path)
  if (path.endsWith('.snap')) return stemOf(path.slice(0, -'.snap'.length))
  return styleStem(path) ?? /^(.+)\.d\.[cm]?ts$/.exec(fileName(path))?.[1] ?? null
}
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
  host.getSourceFile = (file, version) => ts.createSourceFile(file, readFileSync(file, 'utf8'), version, true)
  const program = ts.createProgram(paths.map((path) => join(root, path)), options, host)
  const [broken] = program.getSyntacticDiagnostics()
  if (broken) {
    const line = broken.file.getLineAndCharacterOfPosition(broken.start).line + 1
    throw new Error(`${relative(root, broken.file.fileName)}:${line} cannot be parsed: ${ts.flattenDiagnosticMessageText(broken.messageText, ' ')}`)
  }
  return new Map(paths.map((path) => [path, program.getSourceFile(join(root, path))]))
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
  const callee = node.expression
  if (ts.isPropertyAccessExpression(callee) && ['jest', 'vi'].includes(callee.expression.getText()) && MOCK_CALL.test(callee.name.text)) return [node.arguments[0], 'mock']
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

const headOf = (node) => {
  if (ts.isTemplateExpression(node)) return node.head.text
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return ts.isStringLiteralLike(node.left) ? node.left.text : headOf(node.left)
  return null
}

const isBarrel = (path, source) => stemOf(path) === 'index' && source.statements.some((node) => ts.isExportDeclaration(node) && !!node.moduleSpecifier)

const hasDefaultExport = (source) =>
  source.statements.some(
    (node) =>
      ts.isExportAssignment(node) ||
      node.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.DefaultKeyword) ||
      (ts.isExportDeclaration(node) && !!node.exportClause && ts.isNamedExports(node.exportClause) && node.exportClause.elements.some(({ name }) => name.text === 'default')),
  )

const stringsIn = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(stringsIn) : [])

const literalsIn = (source, skip) => {
  const found = []
  const visit = (node) => {
    if (skip.has(node)) return
    if (ts.isStringLiteralLike(node)) {
      const call = ts.isCallExpression(node.parent) ? node.parent.expression.getText() : ''
      found.push(call === 'require.context' ? `${node.text}/*` : node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const importsIn = (source) => {
  const found = []
  const visit = (node) => {
    const [specifier, kind] = importOf(node)
    if (specifier && ts.isStringLiteralLike(specifier)) found.push({ specifier: specifier.text, kind, node: specifier })
    else if (specifier && headOf(specifier) !== null) found.push({ head: headOf(specifier), kind, node: specifier })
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
        ...options,
        moduleSuffixes: [...(options.moduleSuffixes ?? ['']), '.web', '.native', '.ios', '.android'],
      }
      prepared.set(options, { merged, cache: ts.createModuleResolutionCache(root, (name) => name, merged) })
    }
    return prepared.get(options)
  }
  return (specifier, file) => {
    if (!chosen.has(file)) chosen.set(file, prepare(optionsFor(file)))
    const { merged, cache } = chosen.get(file)
    const { resolvedModule } = ts.resolveModuleName(specifier, join(root, file), merged, ts.sys, cache)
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
        const { dependencies, devDependencies, peerDependencies, optionalDependencies } = JSON.parse(readFileSync(manifest, 'utf8'))
        deps = { ...dependencies, ...devDependencies, ...peerDependencies, ...optionalDependencies }
      }
      cache.set(folder, { react, deps, isPackage: deps !== null })
    }
    return cache.get(folder)
  }
  const ownerOf = memo((folder) => ancestors(folder).find((candidate) => at(candidate).isPackage) ?? '')
  const folderFor = (path) => ownerOf(folderOf(path))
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
    declares: (path, name) => ancestors(folderOf(path)).some((folder) => name in (at(folder).deps ?? {})),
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

const takenPaths = (files) => {
  const paths = new Set(files.map((file) => file.toLowerCase()))
  const modules = new Map()
  for (const file of files) if (CODE.test(file)) push(modules, groupOf(file).toLowerCase(), file)
  return (target, sources) =>
    paths.has(target.toLowerCase()) ||
    (CODE.test(target) && !isTestName(target) && (modules.get(groupOf(target).toLowerCase()) ?? []).some((file) => !sources.has(file)))
}

const load = async (root, all, pkg) => {
  ;({ default: ts } = await import('typescript'))
  const code = all.filter((path) => CODE.test(path)).sort()
  const sources = parseSources(root, code)
  const known = new Set(code)
  const route = routing(pkg)
  const target = resolver(root)
  const isTest = (path) => isTestName(path) || TEST_FOLDER.test(path) || PACKAGE_TEST_FOLDER.test(pkg.localTo(path))
  const isTool = (path) => TOOL_FILE.test(path) || TOOL_FOLDER.test(pkg.localTo(path))
  const routers = new Set(code.filter((path) => buildsRoutes(sources.get(path))))

  const workspaces = new Map()
  for (const manifest of all.filter((path) => fileName(path) === 'package.json')) {
    const { name } = JSON.parse(readFileSync(join(root, manifest), 'utf8'))
    if (name) workspaces.set(name, folderOf(manifest))
  }
  const nameOf = (specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')
  const looksLocal = (specifier, file) => {
    const bare = specifier.replace(/\?.*$/, '')
    if (ASSET.test(bare) || isBuiltin(bare) || /^[a-z][a-z0-9+.-]*:/i.test(bare)) return false
    if (NEXT_BUILTIN.test(bare) && pkg.depsFor(file).next) return false
    if (bare.startsWith('.')) return !statSync(join(root, folderOf(file), bare), { throwIfNoEntry: false })?.isFile()
    return workspaces.has(nameOf(bare)) || !pkg.declares(file, nameOf(bare))
  }

  const present = new Set(all)
  const assets = new Map()
  const edges = []
  const unresolved = new Map()
  const exact = new Map()
  const prefixes = []
  const named = (path, where) => exact.has(path) || exact.set(path, where)
  const mention = (value, bases, where) => {
    for (const base of bases) {
      const star = value.indexOf('*')
      if (star === -1) named(posix.join(base, value), where)
      else prefixes.push([posix.join(base, value.slice(0, star)), where, isTool(where)])
    }
  }
  for (const path of code) {
    const imported = importsIn(sources.get(path))
    for (const { specifier, head, kind } of imported) {
      if (head !== undefined) {
        if (head.startsWith('.')) {
          if (PATH_PATTERN.test(head)) prefixes.push([posix.join(folderOf(path), head), path])
        } else if (!isTest(path) && !isTool(path) && looksLocal(head, path)) unresolved.set(pkg.folderFor(path), [head, path])
        continue
      }
      const bare = specifier.replace(/\?.*$/, '')
      if (bare.startsWith('.') && ASSET.test(bare) && present.has(posix.join(folderOf(path), bare))) push(assets, posix.join(folderOf(path), bare), path)
      const found = target(specifier, path)
      if (found && known.has(found)) edges.push({ from: path, to: found, kind })
      else if (!found && kind !== 'mock' && !isTest(path) && !isTool(path) && looksLocal(specifier, path)) {
        unresolved.set(pkg.folderFor(path), [specifier, path])
        if (workspaces.has(nameOf(specifier))) unresolved.set(workspaces.get(nameOf(specifier)), [specifier, path])
      }
    }
    for (const value of literalsIn(sources.get(path), new Set(imported.map(({ node }) => node)))) {
      if (PATH_PATTERN.test(value)) mention(value, [folderOf(path), ...(isTool(path) ? [pkg.folderFor(path)] : [])], path)
      else if ((isTool(path) || isTest(path)) && value.includes('/')) mention(value, [pkg.folderFor(path)], path)
    }
  }
  for (const path of all) {
    const name = fileName(path)
    if (name === 'package.json' || /^[tj]sconfig.*\.json$/.test(name)) {
      const { config, error } = ts.readConfigFile(join(root, path), ts.sys.readFile)
      if (error) throw new Error(`${path}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`)
      for (const value of stringsIn(config).flatMap((text) => text.split(/\s+/))) if (!value.includes('*')) named(posix.join(folderOf(path), value), path)
    } else if (path.endsWith('.html')) {
      for (const [, value] of readFileSync(join(root, path), 'utf8').matchAll(/\b(?:src|href)=["']([^"']+)/g)) {
        named(posix.join(value.startsWith('/') ? pkg.folderFor(path) : folderOf(path), value.replace(/^\/+/, '')), path)
      }
    }
  }
  for (const sheet of all.filter((path) => STYLE.test(path))) {
    for (const [, imported, url] of readFileSync(join(root, sheet), 'utf8').matchAll(/(?:@import|@use|@forward)\s+["']([^"']+)["']|url\(\s*["']?([^"')]+)/g)) {
      const value = (imported ?? url).replace(/[?#].*$/, '')
      if (/^([a-z][a-z0-9+.-]*:|[/~#])/i.test(value)) continue
      const base = posix.join(folderOf(sheet), value)
      const partial = posix.join(folderOf(base), `_${fileName(base)}`)
      const found = [base, partial].flatMap((path) => [path, `${path}.css`, `${path}.scss`, `${path}.sass`, `${path}.less`]).find((path) => present.has(path))
      if (!found) continue
      named(found, sheet)
      named(sheet, sheet)
    }
  }
  const unread = new Map()
  for (const file of all.filter((path) => path.endsWith('.mdx'))) {
    const text = readFileSync(join(root, file), 'utf8')
    if (!/^import\s/m.test(text)) continue
    if (pkg.isReact(file)) push(unread, pkg.folderFor(file), file)
    for (const [, specifier] of text.matchAll(/^import\s(?:[^'"]*?from\s*)?['"]([^'"]+)['"]/gm)) {
      const found = target(specifier, file)
      if (found) named(found, file)
    }
  }
  for (const file of all.filter((path) => /\.d\.[cm]?ts$/.test(path))) {
    for (const { fileName: referenced } of ts.preProcessFile(readFileSync(join(root, file), 'utf8')).referencedFiles) {
      named(posix.join(folderOf(file), referenced), file)
    }
  }
  const crossed = new Map(edges.filter(({ from, to }) => pkg.folderFor(from) !== pkg.folderFor(to)).map(({ from, to }) => [to, from]))
  const namedIn = (from, to) =>
    exact.get(from) ?? exact.get(from.replace(CODE, '')) ?? prefixes.find(([prefix, , keeps]) => from.startsWith(prefix) && !(keeps && to.startsWith(prefix)))?.[1]

  const isPublic = memo((path) => isPackageEntry(join(root, path)))
  const holdsComponent = memo((path) => findMultipleComponents(sources.get(path).text).length > 0)

  return { assets, present, isPublic, holdsComponent, root, pkg, route, code, sources, edges, unresolved, unread, routers, crossed, namedIn, isTest, isTool }
}

const judgeAll = (facts, layout, now) => {
  const { pkg, route, routers, isTest, isTool, unread, isPublic, holdsComponent, sources } = facts
  const files = [...now.values()]
  const was = new Map([...now].map(([original, current]) => [current, original]))
  const code = facts.code.map((path) => now.get(path)).sort()
  const isRouter = (path) => routers.has(was.get(path))
  const isEntry = (path) => isRouter(path) || route(path).framework

  const groups = Map.groupBy(code.filter((path) => !isTest(path) && !isTool(path)), groupOf)
  const inFolder = new Map()
  const filesUnder = new Map()
  for (const file of files) {
    push(inFolder, folderOf(file), file)
    for (const folder of ancestors(folderOf(file))) filesUnder.set(folder, (filesUnder.get(folder) ?? 0) + 1)
  }
  const mains = new Map()
  for (const group of groups.keys()) {
    const folder = folderOf(group)
    if (CONTAINERS.has(fileName(folder)) || pkg.isPackage(folder)) continue
    if (sameName(fileName(group), fileName(folder))) mains.set(folder, group)
  }
  const unitChain = (folder) => ancestors(folder).filter((candidate) => mains.has(candidate))

  const importers = new Map()
  const folderUsers = new Map()
  const imports = new Map()
  const tested = new Map()
  for (const edge of facts.edges) {
    const path = now.get(edge.from)
    const found = now.get(edge.to)
    if (edge.kind === 'mock' || isTool(path) || isTest(found)) continue
    if (isTest(path)) {
      if (stemOf(found) === stemOf(path)) push(tested, path, found)
      continue
    }
    const [from, to] = [groupOf(path), groupOf(found)]
    if (from === to) continue
    const user = { path, group: from, kind: edge.kind }
    push(importers, to, user)
    for (const folder of unitChain(folderOf(found))) if (!within(folder, path)) push(folderUsers, folder, user)
    imports.set(from, (imports.get(from) ?? new Set()).add(to))
  }
  const cycleOf = cyclesOf(imports)

  const owned = new Map()
  for (const [asset, users] of facts.assets) {
    const [group, ...more] = unique(users.map((user) => groupOf(now.get(user))))
    if (more.length === 0 && within(folderOf(group), now.get(asset))) push(owned, group, now.get(asset))
  }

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

  const unitOf = (group) => {
    const folder = folderOf(group)
    const isMain = mains.get(folder) === group
    const beside = (inFolder.get(folder) ?? []).filter((file) => nameStem(file) === fileName(group))
    const testsAnother = (file) => tested.has(file) && !tested.get(file).some((found) => groupOf(found) === group)
    const companions = ['__tests__', '__mocks__', '__snapshots__']
      .flatMap((name) => inFolder.get(posix.join(folder, name)) ?? [])
      .filter((file) => nameStem(file) === fileName(group) && !testsAnother(file))
    const members = isMain ? files.filter((file) => within(folder, file)) : unique([...beside, ...companions, ...(owned.get(group) ?? [])])
    const isFolder = isMain || beside.length > 1
    const movesInto = (dir) => members.map((file) => [file, posix.join(dir, file.slice(folder === '' ? 0 : folder.length + 1))])
    return {
      isMain,
      folder: isMain ? folder : null,
      beside,
      isFolder,
      makes: !isMain && isFolder ? fileName(group) : null,
      under: (parent) => (isMain ? posix.join(parent, fileName(folder)) : isFolder ? posix.join(parent, fileName(group)) : parent),
      movesInto,
    }
  }

  const judge = (group, paths, direct) => {
    const [path] = paths
    const folder = folderOf(group)
    const stem = fileName(group)
    const unit = unitOf(group)
    const { isMain } = unit
    const position = isMain ? folderOf(folder) : folder
    const enclosing = unitChain(position)[0]
    const base = pkg.folderFor(path)
    const { local, tree } = route(path)
    const hook = /^use(-|[A-Z])/.test(stem)
    const component = !hook && paths.some((file) => !/ts$/.test(file) && holdsComponent(was.get(file)))
    const under = (home) => unit.under(posix.join(home, layout && component ? 'components' : '', ...(isMain ? [] : beneath(path, home))))
    const shared = () =>
      unit.under(
        posix.join(base, local.startsWith('src/') ? 'src' : '', hook ? 'hooks' : component ? 'components' : 'lib', ...keptOf(isMain ? folder : path)),
      )
    const plan = (rule, what, moves, uses = [], makes = unit.makes) => ({ key: group, path, rule, what, moves, uses, makes, folder: unit.folder })
    const placed = (what, dir, uses) => plan('rule 7 (placed by use)', what, unit.movesInto(dir), uses)

    const others = direct.filter((user) => !isMain || !within(folder, user.path))
    const loaders = unique(others.filter(({ kind }) => kind === 'lazy').map((user) => user.path))
    const named = (path) => was.get(path)
    if (loaders.length > 0) {
      const eager = unique(others.filter(({ kind }) => kind === 'static').map((user) => user.path))
      const second = eager.length > 0 ? `, and ${named(eager[0])} imports it directly` : loaders.length > 1 ? `, and so does ${named(loaders[1])}` : ''
      if (second) {
        return plan('rule 9 (lazy code)', `${named(loaders[0])} loads it with import()${second}; keep import() as its only importer, and move what others need into its own file`, [])
      }
    }

    const screens = (user) => SCREENS.has(stemOf(user.path)) && route(user.path).framework
    const outside = (isMain ? (folderUsers.get(folder) ?? []) : others).filter((user) => cycleOf(user.group) !== cycleOf(group))
    const users = outside.some((user) => !screens(user)) ? outside.filter((user) => !screens(user)) : outside
    if (!unread.has(pkg.folderFor(path)) && users.length > 0) {
      const chains = users.map((user) => unitChain(folderOf(user.path)))
      const common = chains[0].find((candidate) => chains.every((chain) => chain.includes(candidate)))
      const owners = unique(users.map((user, index) => chains[index][0] ?? user.group))
      const uses = users.map((user) => user.path)
      const mayStay = ONE_USER_ALLOWED.test(local)
      if (common !== undefined) {
        const main = was.get(groups.get(mains.get(common))[0])
        const owner = folderOf(main) === common ? `${common}/` : `the unit of ${main}`
        if (!mayStay && enclosing !== common) return placed(`only ${owner} imports it`, under(common), uses)
        if (!mayStay && layout && component && position !== posix.join(common, 'components')) {
          return plan('folder-hierarchy (layout)', 'a subcomponent sits in components/', unit.movesInto(under(common)), uses)
        }
      } else if (owners.length === 1) {
        const [user] = users
        const userFolder = folderOf(user.group)
        if (isEntry(user.path)) {
          if (tree && !within(userFolder, path)) return placed(`only ${was.get(user.path)} imports it`, under(userFolder), uses)
        } else if (!mayStay) {
          const owner = unitOf(user.group)
          if (within(user.group, path)) {
            return {
              key: user.group,
              path: user.path,
              rule: 'rule 4 (folder)',
              what: `it uses files in ${user.group}/, so it belongs there`,
              moves: owner.movesInto(user.group),
              folder: owner.folder,
              uses: [],
              makes: fileName(user.group),
            }
          }
          const moves = [...unit.movesInto(under(user.group)), ...owner.movesInto(user.group)]
          return plan('rule 7 (placed by use)', `only ${was.get(user.path)} imports it`, moves, uses, [fileName(user.group), unit.makes])
        }
      } else {
        const features = unique(users.filter((user) => !isEntry(user.path)).map((user) => featureOf(user.path)))
        const inHooks = /^(src\/)?hooks\//.test(local)
        const outsideRoute = tree && !users.every((user) => within(folder.replace(/(^|\/)components(\/.*)?$/, ''), user.path))
        const leaves = enclosing !== undefined || outsideRoute || (features.length > 1 && (hook ? !inHooks : /(^|\/)features\//.test(local)))
        if (leaves && hook) return plan('rule 5 (shared hook)', `${features.length} features use it`, unit.movesInto(shared()), uses)
        if (leaves) return placed(`${owners.length} units import it`, shared(), uses)
      }
    }

    if (!isMain && enclosing === undefined && unit.beside.length > 1) {
      return plan('rule 4 (folder)', `this unit has ${unit.beside.length} files`, unit.movesInto(group), [], stem)
    }
    if (isMain && fileName(position) !== 'features' && filesUnder.get(folder) === 1) {
      return { ...plan('rule 4 (folder)', 'a unit of one file is not a folder', [[path, posix.join(position, fileName(path))]], [], null), collapses: true }
    }
    return null
  }

  const plans = new Map()
  for (const [group, paths] of groups) {
    const [path] = paths
    const { expoRoute, local } = route(path)
    const direct = importers.get(group) ?? []
    if (!pkg.isReact(path) || paths.some(isPublic)) continue
    const barredBy = () => {
      if (direct.some((user) => pkg.folderFor(user.path) !== pkg.folderFor(path))) return 'is imported from another package'
      const barrels = (file) => isBarrel(file, sources.get(was.get(file)))
      return paths.some(barrels) || (direct.length > 0 && direct.every((user) => barrels(user.path))) ? 'is reached only through a re-export file' : null
    }
    if (expoRoute && direct.length > 0) {
      const unit = unitOf(group)
      const home = unit.under(posix.join(pkg.folderFor(path), local.startsWith('src/') ? 'src' : '', 'components'))
      const what = 'only route files go under app/, and this one is imported'
      plans.set(group, { path, rule: 'rule 4 (routes)', what, moves: unit.movesInto(home), uses: direct.map((user) => user.path), makes: unit.makes, folder: unit.folder, expo: true })
    }
    if (paths.some(isEntry)) continue
    const found = judge(group, paths, direct)
    const reason = found && barredBy()
    if (reason) plans.set(group, { ...found, path, moves: [], barred: `${was.get(path)} ${reason}` })
    else if (found && (found.key === group || !plans.has(found.key))) plans.set(found.key, found)
  }
  for (const [path, units] of tested) {
    if (!pkg.isReact(path) || PACKAGE_TEST_FOLDER.test(pkg.localTo(path))) continue
    if (/(^|\/)__mocks__\//.test(path) || units.some((unit) => folderOf(unit) === folderOf(path))) continue
    const moves = [[path, posix.join(folderOf(units[0]), fileName(path))]]
    const snapshot = posix.join(folderOf(path), '__snapshots__', `${fileName(path)}.snap`)
    if (was.has(snapshot)) moves.push([snapshot, posix.join(folderOf(units[0]), '__snapshots__', fileName(snapshot))])
    plans.set(path, { path, rule: 'rule 4 (folder)', what: 'a test or story stays next to its unit', moves, uses: units, makes: null })
  }
  return { plans: [...plans.values()], was, files, isRouter }
}

const ignoredBy = (root, paths) => {
  if (paths.length === 0) return new Set()
  const { status, stdout, stderr, error } = spawnSync('git', ['-C', root, 'check-ignore', '-z', '--stdin'], {
    input: paths.join('\0'),
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
  if (error) throw new Error(`could not run git (${error.message})`, { cause: error })
  if (status !== 0 && status !== 1) throw new Error(`git check-ignore failed in ${root}: ${stderr.trim()}`)
  return new Set(stdout.split('\0'))
}

const blocker = (facts, { was, files, isRouter, plans }) => {
  const { root, pkg, route, sources, crossed, namedIn, isPublic, present } = facts
  const ignored = ignoredBy(root, unique(plans.flatMap((plan) => plan.moves.map(([, to]) => to))))
  const taken = takenPaths(files)
  const pinned = (path, to, plan) => {
    const original = was.get(path)
    if (fileName(path) === 'package.json' || isPublic(original)) return `${original} ${ENTRY_REASON}`
    if (CODE.test(path)) {
      const { framework, expoRoute } = route(path)
      const movableImport = plan.expo && expoRoute && !hasDefaultExport(sources.get(original)) && !/^(_layout|\+)/.test(fileName(path))
      if (isRouter(path) || (framework && !movableImport)) return `${original} ${ENTRY_REASON}`
    }
    if (crossed.has(original)) return `${original} is imported from another package, by ${crossed.get(original)}`
    const where = namedIn(original, to)
    return where === undefined ? null : `${where} names ${original} by its path`
  }
  return (plan) => {
    const sourcesMoved = new Set(plan.moves.map(([from]) => from))
    plan.moves.sort(([one], [other]) => (one < other ? -1 : 1))
    for (const [from, to] of plan.moves) {
      const reason = pinned(from, to, plan)
      if (reason) return { reason, fails: false }
    }
    const shared = [plan.makes].flat().find((name) => CONTAINERS.has(name))
    if (shared) return { reason: `a folder named ${shared}/ holds shared files, not one unit`, fails: true }
    for (const [from, to] of plan.moves) {
      if (CODE.test(to) && route(to).framework) return { reason: `${to} would be a route or app entry`, fails: true }
      if (ignored.has(to)) return { reason: `${to} is ignored by git`, fails: true }
      if (taken(to, sourcesMoved) || (from !== to && !present.has(to) && existsSync(join(root, to)))) return { reason: `${to} is already taken`, fails: true }
      if (pkg.folderFor(to) !== pkg.folderFor(from)) return { reason: `${to} is in another package`, fails: true }
    }
    return null
  }
}

const pass = (facts, layout, from, frozen = new Set()) => {
  const { pkg, unresolved } = facts
  const now = new Map(from)
  const visited = new Map([...now].map(([original, current]) => [original, new Set([current])]))
  const skipped = new Map()
  const lazy = new Map()
  const done = []
  for (;;) {
    const world = judgeAll(facts, layout, now)
    const { was } = world
    const reasonFor = blocker(facts, world)
    const safe = []
    for (const plan of world.plans) {
      const original = was.get(plan.path)
      if (plan.barred) {
        skipped.set(original, { rule: plan.rule, reason: plan.barred, fails: false })
        continue
      }
      if (plan.moves.length === 0) {
        lazy.set(original, plan)
        continue
      }
      plan.moves = plan.moves.filter(([from, to]) => from !== to)
      if (plan.moves.length > 0 && !unresolved.has(pkg.folderFor(plan.path))) {
        const still = plan.moves.find(([from]) => frozen.has(was.get(from)))
        const blocked = still ? { reason: `the rules would move ${was.get(still[0])} back and forth`, fails: true } : reasonFor(plan)
        if (blocked) skipped.set(original, { rule: plan.rule, ...blocked })
        else if (plan.moves.some(([from, to]) => visited.get(was.get(from)).has(to))) {
          return pass(facts, layout, from, new Set([...frozen, ...plan.moves.map(([source]) => was.get(source))]))
        } else safe.push(plan)
      }
    }
    safe.sort((a, b) => !!a.collapses - !!b.collapses || a.moves.length - b.moves.length || (a.path < b.path ? -1 : 1))
    const claims = new Map()
    for (const plan of safe) for (const [from, to] of plan.moves) claims.set(to.toLowerCase(), (claims.get(to.toLowerCase()) ?? new Set()).add(from))
    const touched = new Set()
    const landed = []
    const accepted = []
    for (const plan of safe) {
      const clash = plan.moves.find(([, to]) => claims.get(to.toLowerCase()).size > 1)
      if (clash) {
        skipped.set(was.get(plan.path), { rule: plan.rule, reason: `two moves would take ${clash[1]}`, fails: true })
        continue
      }
      const needs = [...plan.moves.map(([from]) => from), ...plan.uses]
      const leavesBehind = !!plan.folder && landed.some((path) => within(plan.folder, path))
      if (leavesBehind || needs.some((path) => touched.has(path))) continue
      for (const [from, to] of plan.moves) {
        touched.add(from)
        landed.push(to)
      }
      accepted.push(plan)
    }
    if (accepted.length === 0) return { now, done, skipped, lazy }
    for (const plan of accepted) {
      const moves = plan.moves.map(([from, to]) => [was.get(from), to])
      for (const [original, to] of moves) {
        now.set(original, to)
        visited.get(original).add(to)
        skipped.delete(original)
      }
      done.push({ path: was.get(plan.path), rule: plan.rule, what: plan.what, files: moves.map(([original]) => original), uses: plan.uses.map((path) => was.get(path)) })
    }
  }
}

const planMoves = (facts, layout) => {
  let result = pass(facts, layout, new Map(facts.all.map((path) => [path, path])))
  const { lazy } = result
  const done = [...result.done]
  const seen = new Set()
  while (result.done.length > 0) {
    const tree = JSON.stringify([...result.now.values()])
    if (seen.has(tree)) throw new Error('the placement rules do not settle on one layout for this repository')
    seen.add(tree)
    result = pass(facts, layout, result.now)
    done.push(...result.done)
  }
  return { now: result.now, skipped: result.skipped, lazy, done }
}

const report = ({ now, done, skipped, lazy }, unresolved) => {
  const parents = new Map()
  const rootOf = (file) => {
    const parent = parents.get(file) ?? file
    if (parent === file) return file
    const root = rootOf(parent)
    parents.set(file, root)
    return root
  }
  const moving = new Set(done.flatMap(({ files }) => files))
  for (const { files, uses } of done) {
    for (const file of [...files, ...uses.filter((use) => moving.has(use))]) {
      if (rootOf(file) !== rootOf(files[0])) parents.set(rootOf(file), rootOf(files[0]))
    }
  }
  const moves = [...Map.groupBy(done, ({ files }) => rootOf(files[0])).values()].map((steps) => {
    const reasons = unique(steps.map(({ path, rule, what }) => `${path}: ${rule}: ${what}`))
    const files = unique(steps.flatMap((step) => step.files)).sort()
    return `${reasons.join('; also ')}; move ${files.map((file) => `${file} to ${now.get(file)}`).join(', ')}`
  })
  const rules = [...lazy].map(([path, { rule, what }]) => `${path}: ${rule}: ${what}`)
  const findings = [...moves, ...rules].sort()
  const unjudged = [...skipped].map(([path, { rule, reason }]) => `placement: not judged: ${path}: ${rule} applies, but ${reason}`)
  const unresolvedLines = [...unresolved].map(
    ([folder, [specifier, file]]) => `placement: not judged: ${folder || 'the repository root package'}: '${specifier}' in ${file} does not resolve`,
  )
  const failed = findings.length > 0 || unresolved.size > 0 || [...skipped.values()].some(({ fails }) => fails)
  return { findings, unjudged: [...unresolvedLines, ...unjudged].sort(), failed }
}

const check = async (root) => {
  const all = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    .split('\0')
    .filter((path) => path && lstatSync(join(root, path), { throwIfNoEntry: false }))
  const pkg = packages(root)
  if (!all.some((path) => CODE.test(path) && pkg.isReact(path))) return { lines: [], failed: false }

  const facts = { ...(await load(root, all, pkg)), all }
  const { findings, unjudged, failed } = report(planMoves(facts, layoutIsOn(root)), facts.unresolved)
  const notes = [...facts.unread].map(([folder, files]) => {
    const more = files.length > 1 ? ` and ${files.length - 1} more` : ''
    return `placement: note: ${files[0]}${more}: .mdx files are not read, so rules 5 and 7 and the components/ layout are not judged in ${folder || 'the repository root package'}`
  })
  return { lines: [...findings, ...unjudged, ...notes], failed }
}

const main = async (args) => {
  if (args.length > 1) throw new Error('usage: placement.mjs [folder in the repository]')
  const top = git(resolve(args[0] ?? '.'), ['rev-parse', '--show-toplevel']).replace(/\n$/, '')
  const { lines, failed } = await check(realpathSync(top))
  for (const line of lines) process.stdout.write(`${line}\n`)
  return failed ? 1 : 0
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`placement: could not check: ${error.message}\n`)
  process.exitCode = 2
}
