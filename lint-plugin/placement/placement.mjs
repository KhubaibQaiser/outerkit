#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, posix, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { GUARDRAILS } from '../../plugins/khubaib/lib/guardrail-registry.mjs'
import { resolveSwitches } from '../../plugins/khubaib/lib/layers.mjs'
import { findProjectRoot, loadProjectLayer, projectDirs } from '../../plugins/khubaib/lib/project-layer.mjs'
import { findMultipleComponents, isPackageEntry, isReactRepo } from '../../plugins/khubaib/skills/react-practices/scripts/react-practices.mjs'

const CODE = /(?<!\.d)\.[cm]?[jt]sx?$/
const TEST_FOLDER = /(^|\/)(__tests__|__mocks__|tests?|e2e)\//
const TEST_SUFFIX = /\.(test|spec|stories)$/
const PLATFORM_SUFFIX = /\.(native|web|ios|android)$/
const CONFIG = /(^|\/)\.[^/]+\/|\.config\.[cm]?[jt]s$/
const ENTRY = /^(src\/)?(main|index|App|app|_app)\.[cm]?[jt]sx?$/
const NEXT_ROUTE_NAMES = new Set([
  'page', 'layout', 'loading', 'error', 'not-found', 'forbidden', 'unauthorized', 'global-error', 'template', 'default',
  'route', 'opengraph-image', 'twitter-image', 'icon', 'apple-icon', 'sitemap', 'robots', 'manifest',
])
const NEXT_ROOT_FILE = /^(src\/)?(middleware|proxy|instrumentation|instrumentation-client|mdx-components)\.[cm]?[jt]sx?$/
const SCREENS = new Set(['loading', 'error'])
const CONTAINERS = new Set(['app', 'pages', 'src', 'features', 'components', 'form', 'hooks', 'lib', 'utils', 'types'])
const NO_INPUTS = new Set([18002, 18003])

const fileName = (path) => posix.basename(path)
const folderOf = (path) => (posix.dirname(path) === '.' ? '' : posix.dirname(path))
const within = (folder, path) => folder === '' || path === folder || path.startsWith(`${folder}/`)
const stemOf = (path) => fileName(path).replace(CODE, '').replace(TEST_SUFFIX, '').replace(PLATFORM_SUFFIX, '')
const groupOf = (path) => posix.join(folderOf(path), stemOf(path))
const sameName = (a, b) => a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase()
const isTest = (path) => TEST_FOLDER.test(path) || TEST_SUFFIX.test(fileName(path).replace(CODE, ''))
const ancestors = (folder) => (folder === '' ? [''] : [folder, ...ancestors(folderOf(folder))])
const unique = (values) => [...new Set(values)]

const git = (cwd, args) => {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (result.error) throw new Error(`could not run git (${result.error.message})`, { cause: result.error })
  if (result.status !== 0) throw new Error(`git ${args[0]} failed in ${cwd}: ${result.stderr.trim()}`)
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
  const parsedAt = (path) => {
    if (!configs.has(path)) configs.set(path, parseConfig(path))
    return configs.get(path)
  }
  const optionsFor = (file) => {
    const found = ancestors(folderOf(file))
      .flatMap((folder) => ['tsconfig.json', 'jsconfig.json'].map((name) => join(root, folder, name)))
      .find((path) => existsSync(path))
    if (!found) return {}
    const parsed = parsedAt(found)
    const takes = ({ fileNames }) => fileNames.some((name) => resolve(name) === join(root, file))
    if (takes(parsed) || !parsed.projectReferences) return parsed.options
    const referenced = parsed.projectReferences.map((reference) => parsedAt(ts.resolveProjectReferencePath(reference)))
    return (referenced.find(takes) ?? parsed).options
  }
  return (specifier, file) => {
    const options = optionsFor(file)
    const merged = {
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      ...options,
      allowJs: true,
      moduleSuffixes: [...(options.moduleSuffixes ?? ['']), '.web', '.native', '.ios', '.android'],
    }
    const { resolvedModule } = ts.resolveModuleName(specifier, join(root, file), merged, ts.sys)
    return resolvedModule && relative(root, resolvedModule.resolvedFileName).split(sep).join('/')
  }
}

const packages = (root) => {
  const cache = new Map()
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
  return {
    folderFor,
    isPackage: (folder) => at(folder).isPackage,
    isReact: (path) => ancestors(folderOf(path)).some((folder) => at(folder).react),
    depsFor: (path) => at(folderFor(path)).deps ?? {},
  }
}

const routing = (pkg) => (path) => {
  const base = pkg.folderFor(path)
  const local = base === '' ? path : path.slice(base.length + 1)
  const deps = pkg.depsFor(path)
  const [, app] = /^((?:src\/)?app)\//.exec(local) ?? []
  const [, pages] = /^((?:src\/)?pages)\//.exec(local) ?? []
  const expo = !!deps['expo-router']
  const next = !!deps.next || ['js', 'mjs', 'cjs', 'ts'].some((ext) => existsSync(join(pkg.root, base, `next.config.${ext}`)))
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

const reachedFrom = (imports, start) => {
  const seen = new Set([start])
  for (const group of seen) {
    for (const next of imports.get(group) ?? []) seen.add(next)
  }
  return seen
}

const check = (root) => {
  const all = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    .split('\0')
    .filter((path) => path && lstatSync(join(root, path), { throwIfNoEntry: false }))
  const pkg = { ...packages(root), root }
  const code = all.filter((path) => CODE.test(path)).sort()
  if (!code.some((path) => pkg.isReact(path))) return []

  const layout = layoutIsOn(root)
  const sources = parseSources(root, code)
  const known = new Set(code)
  const route = routing(pkg)
  const target = resolver(root)

  const groups = Map.groupBy(code.filter((path) => !isTest(path)), groupOf)
  const importers = new Map()
  const imports = new Map()
  const tested = new Map()
  for (const path of code) {
    for (const { specifier, kind } of importsIn(sources.get(path))) {
      const found = target(specifier, path)
      if (!found || !known.has(found) || isTest(found)) continue
      if (isTest(path)) {
        if (stemOf(found) === stemOf(path)) tested.set(path, [...(tested.get(path) ?? []), found])
        continue
      }
      const [from, to] = [groupOf(path), groupOf(found)]
      if (from === to) continue
      importers.set(to, [...(importers.get(to) ?? []), { path, group: from, kind }])
      imports.set(from, (imports.get(from) ?? new Set()).add(to))
    }
  }

  const isUnitFolder = (folder) =>
    folder !== '' &&
    !CONTAINERS.has(fileName(folder)) &&
    !pkg.isPackage(folder) &&
    [...groups.keys()].some((group) => folderOf(group) === folder && sameName(fileName(group), fileName(folder)))
  const unitFolders = new Set(unique([...groups.keys()].map(folderOf)).filter(isUnitFolder))
  const unitChain = (folder) => ancestors(folder).filter((candidate) => unitFolders.has(candidate))
  const featureOf = (path) => /^(.*?features\/[^/]+)\//.exec(path)?.[1] ?? unitChain(folderOf(path)).at(-1) ?? groupOf(path)

  const judge = (group, files, usedBy) => {
    const cycle = usedBy.length > 0 ? reachedFrom(imports, group) : new Set()
    const [path] = files
    const folder = folderOf(group)
    const stem = fileName(group)
    const name = fileName(path)
    const isMain = unitFolders.has(folder) && sameName(stem, fileName(folder))
    const position = isMain ? folderOf(folder) : folder
    const enclosing = unitChain(position)[0]
    const base = pkg.folderFor(path)
    const { local, tree } = route(path)
    const hook = /^use(-|[A-Z])/.test(stem)
    const component = !hook && files.some((file) => !/ts$/.test(file) && findMultipleComponents(sources.get(file).text).length > 0)
    const own = isMain ? posix.join(fileName(folder), name) : name
    const under = (home) => posix.join(home, layout && component ? 'components' : '', own)
    const shared = posix.join(base, local.startsWith('src/') ? 'src' : '', hook ? 'hooks' : component ? 'components' : 'lib', own)
    const finding = (rule, text) => `${path}: ${rule}: ${text}`
    const placed = (text) => finding('rule 7 (placed by use)', text)

    const others = usedBy.filter((user) => !isMain || !within(folder, user.path))
    const loaders = unique(others.filter(({ kind }) => kind === 'lazy').map((user) => user.path))
    if (loaders.length > 0) {
      const direct = unique(others.filter(({ kind }) => kind === 'static').map((user) => user.path))
      const second = direct.length > 0 ? `, and ${direct[0]} imports it directly` : loaders.length > 1 ? `, and so does ${loaders[1]}` : ''
      if (second) return finding('rule 9 (lazy code)', `${loaders[0]} loads it with import()${second}; keep import() as its only importer, and move what others need into its own file`)
    }

    const screens = (user) => SCREENS.has(stemOf(user.path)) && route(user.path).framework
    const outside = others.filter((user) => !cycle.has(user.group))
    const users = outside.some((user) => !screens(user)) ? outside.filter((user) => !screens(user)) : outside
    if (users.length > 0) {
      const chains = users.map((user) => unitChain(folderOf(user.path)))
      const common = chains[0].find((candidate) => chains.every((chain) => chain.includes(candidate)))
      const owners = unique(users.map((user, index) => chains[index][0] ?? user.group))
      if (common !== undefined) {
        if (enclosing !== common) return placed(`only ${common}/ imports it; move it to ${under(common)}`)
        if (layout && component && position !== posix.join(common, 'components')) {
          return finding('folder-hierarchy (layout)', `a subcomponent sits in components/; move it to ${under(common)}`)
        }
      } else if (owners.length === 1) {
        const [user] = users
        const userFolder = folderOf(user.group)
        if (route(user.path).framework) {
          if (tree && within(tree, path) && !within(userFolder, path)) return placed(`only ${user.path} imports it; move it to ${under(userFolder)}`)
        } else {
          return placed(`only ${user.path} imports it; move it to ${under(user.group)}, with ${fileName(user.path)} beside it`)
        }
      } else {
        const features = unique(users.filter((user) => !route(user.path).framework).map((user) => featureOf(user.path)))
        const inHooks = /^(src\/)?hooks\//.test(local)
        const outsideRoute = tree && within(tree, path) && !users.every((user) => within(folder.replace(/(^|\/)components(\/.*)?$/, ''), user.path))
        const leaves = enclosing !== undefined || outsideRoute || (features.length > 1 && (hook ? !inHooks : /(^|\/)features\//.test(local)))
        if (leaves && hook) return finding('rule 5 (shared hook)', `${features.length} features use it; move it to ${shared}`)
        if (leaves) return placed(`${owners.length} units import it; move it to the shared level, ${shared}`)
      }
    }

    const beside = all.filter((file) => folderOf(file) === folder && CODE.test(file) && stemOf(file) === stem)
    if (!isMain && enclosing === undefined && beside.length > 1) {
      return finding('rule 4 (folder)', `this unit has ${beside.length} files; move them into ${group}/`)
    }
    if (isMain && fileName(position) !== 'features' && all.filter((file) => within(folder, file)).length === 1) {
      return finding('rule 4 (folder)', `a unit of one file is not a folder; move it to ${posix.join(position, name)}`)
    }
    return null
  }

  const findings = []
  for (const [group, files] of groups) {
    const [path] = files
    const { expoRoute, framework, local } = route(path)
    const usedBy = importers.get(group) ?? []
    if (!pkg.isReact(path) || CONFIG.test(path) || isPackageEntry(join(root, path))) continue
    if (usedBy.some((user) => pkg.folderFor(user.path) !== pkg.folderFor(path))) continue
    if (expoRoute && usedBy.length > 0) {
      const home = posix.join(pkg.folderFor(path), local.startsWith('src/') ? 'src' : '', 'components', fileName(path))
      findings.push(`${path}: rule 4 (routes): only route files go under app/, and this one is imported; move it to ${home}`)
    }
    if (framework) continue
    const found = judge(group, files, usedBy)
    findings.push(found)
  }
  for (const [path, units] of tested) {
    if (pkg.isReact(path) && !units.some((unit) => folderOf(unit) === folderOf(path))) {
      findings.push(`${path}: rule 4 (folder): a test or story stays next to its unit; move it to ${folderOf(units[0])}/`)
    }
  }
  return findings.filter(Boolean).sort()
}

const main = (args) => {
  if (args.length > 1) throw new Error('usage: placement.mjs [folder in the repository]')
  const top = git(resolve(args[0] ?? '.'), ['rev-parse', '--show-toplevel']).replace(/\n$/, '')
  const findings = check(realpathSync(top))
  for (const finding of findings) process.stdout.write(`${finding}\n`)
  return findings.length > 0 ? 1 : 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`placement: could not check: ${error.message}\n`)
  process.exitCode = 2
}
