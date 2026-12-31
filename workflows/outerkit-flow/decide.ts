import { posix } from 'node:path'
import type { Role, Roles } from './roles.ts'
import type { ReviewResult } from './briefs.ts'
import type { Facts } from './machine.ts'

export const MAX_ROUNDS = 2
const SERVICES: Record<string, string> = {
  claudeAgent: 'Anthropic (Claude Code)',
  cursor: 'Anysphere (Grok Build, formerly Cursor)',
}
const VENDORS: Record<string, string> = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', xai: 'xAI' }

export type Grouping = { slug: string; title: string; steps: string[][] }
export type Findings = ReviewResult['findings']
export type Checks = 'passing' | 'failing' | 'missing' | 'pending' | 'conflicting' | 'closed' | 'skipped' | 'unrun' | 'uncounted'

export const CHECKS_APPEAR_MINUTES = 10
export const CHECKS_RUN_MINUTES = 60
export const SKIPPED_RERUN_MINUTES = 2
const CHECKS_LINES: Record<Checks, string> = {
  passing: 'checks are green',
  failing: 'checks still fail',
  missing: `no checks ran on the last commit within ${CHECKS_APPEAR_MINUTES} minutes`,
  pending: 'checks are still running',
  conflicting: 'the pull request conflicts with its base',
  closed: '',
  skipped: 'every check that ran passed',
  unrun: 'no check ran',
  uncounted: 'the checks are not counted as passed',
}
export const checksLine = (checks: Checks, failing: readonly string[] = [], skipped: readonly string[] = []) =>
  [
    failing.length > 0 ? `${CHECKS_LINES[checks]}: ${failing.join(', ')}` : CHECKS_LINES[checks],
    skipped.length > 0 ? `skipped: ${skipped.join(', ')}` : '',
  ].filter(Boolean).join('; ')

type Run = { name: string; running: boolean; failed: boolean; skipped: boolean }

export function checksNow(seen: { open: boolean; conflicting: boolean; commit: string; pushed: string; latest: readonly Run[] }): { checks: Checks; failing: string[]; skipped: string[] } {
  const named = (pick: (run: Run) => boolean) => [...new Set(seen.latest.filter(pick).map((run) => run.name))]
  const skipped = named((run) => run.skipped)
  const is = (checks: Checks, failing: string[] = []) => ({ checks, failing, skipped })
  if (!seen.open) return is('closed')
  if (seen.conflicting) return is('conflicting')
  if (seen.commit !== seen.pushed || seen.latest.length === 0) return is('missing')
  const failed = named((run) => run.failed)
  if (failed.length > 0) return is('failing', failed)
  const running = named((run) => run.running)
  if (running.length > 0) return is('pending', running)
  if (skipped.length === 0) return is('passing')
  return is(seen.latest.every((run) => run.skipped) ? 'unrun' : 'skipped')
}

export function altered(before: Facts, after: Facts, readied: boolean): string[] {
  if (!after.open) return []
  return [
    before.base === after.base ? '' : `the base branch is now ${after.base}`,
    before.commit === after.commit ? '' : 'the head commit changed',
    JSON.stringify(before.labels) === JSON.stringify(after.labels) ? '' : `the labels are now: ${after.labels.join(', ') || 'none'}`,
    after.draft === (readied ? false : before.draft) ? '' : after.draft ? 'it is a draft' : 'it was marked ready',
  ].filter(Boolean)
}

export function groupingProblem(pullRequests: readonly Grouping[], chunks: readonly string[]): string | null {
  if (pullRequests.length === 0) return 'there is no pull request'
  const slugs = new Set<string>()
  const placed: string[] = []
  for (const { slug, title, steps } of pullRequests) {
    if (!/^[a-z0-9-]+$/u.test(slug) || slugs.has(slug)) return `each pull request needs its own slug of a-z, 0-9 and -: slug ${slug}`
    slugs.add(slug)
    if (title.trim() === '') return `pull request ${slug} has no title`
    if (steps.length === 0 || steps.some((step) => step.length === 0)) return `pull request ${slug} has an empty step`
    placed.push(...steps.flat())
  }
  const unknown = placed.find((name) => !chunks.includes(name))
  if (unknown) return `${unknown} is not a chunk`
  const doubled = placed.find((name, at) => placed.indexOf(name) !== at)
  if (doubled) return `${doubled} is placed more than once`
  const left = chunks.find((name) => !placed.includes(name))
  return left ? `${left} is in no pull request` : null
}

export function afterReview(fixes: number, findings: number): 'clean' | 'fix' | 'open' {
  if (findings === 0) return 'clean'
  return fixes < MAX_ROUNDS ? 'fix' : 'open'
}

export const cutShort = (reason: string) => reason.startsWith("the agent's turn was cut short")

export const providerFailed = (reason: string) => cutShort(reason) || reason.startsWith('the agent could not be started')

const MERGES: Record<string, boolean> = { critical: false, standard: false, poc: false, yolo: true }

export function mayMerge(mode: string, checks: Checks): boolean {
  if (!Object.hasOwn(MERGES, mode)) throw new Error(`unknown mode ${JSON.stringify(mode)}`)
  return MERGES[mode] === true && checks === 'passing'
}

export function checksState(standing: { state: string; checks: string; mergeability?: string } | null): Checks {
  if (standing === null) return 'pending'
  if (standing.state !== 'open') return 'closed'
  if (standing.mergeability === 'conflicting') return 'conflicting'
  if (standing.checks === 'none') return 'missing'
  return standing.checks === 'passing' || standing.checks === 'pending' ? standing.checks : 'failing'
}

type Receiver = Pick<Role, 'instance' | 'vendor'>
export type Company = Receiver & { roles: string[] }

const HOME: Receiver = { instance: 'claudeAgent', vendor: 'anthropic' }
const REVIEWERS = ['codeReviewer', 'uiReviewer']

export const receiverKey = ({ instance, vendor }: Receiver) => `${instance} ${vendor}`

const elsewhere = ({ instance, vendor }: Receiver) => instance !== HOME.instance || vendor !== HOME.vendor

export function otherVendors({ roles }: Roles): Company[] {
  const found = new Map<string, Company>()
  for (const [name, { instance, vendor }] of Object.entries(roles)) {
    if (!elsewhere({ instance, vendor })) continue
    const known = found.get(receiverKey({ instance, vendor })) ?? { instance, vendor, roles: [] }
    found.set(receiverKey(known), { ...known, roles: [...known.roles, name] })
  }
  return [...found.values()]
}

export function withoutConsent(file: Roles): { file: Roles; missing: string[] } {
  const { builder, builderUp } = file.roles
  const home = [builder, builderUp, ...Object.values(file.roles)].find((role) => role && !elsewhere(role))
  const away = Object.entries(file.roles).filter(([name, role]) => !REVIEWERS.includes(name) && elsewhere(role)).map(([name]) => name)
  if (!home) return { file, missing: away }
  const moved = Object.fromEntries(away.map((name) => [name, { ...home }]))
  return { file: { ...file, roles: { ...file.roles, ...moved } }, missing: [] }
}

const receiver = ({ instance, vendor, roles }: Company) => {
  const work = roles.every((name) => REVIEWERS.includes(name)) ? 'reviews' : `works as the ${roles.join(', ')}`
  return `${SERVICES[instance] ?? instance}, provider "${instance}" in T3 Code, and from there to ${VENDORS[vendor] ?? vendor}, whose model ${work}`
}

export function consentQuestion(others: readonly Company[], repository: string): string {
  return `May the code of ${repository} go to other companies for review? It would go to ${others.map(receiver).join('; and to ')}. Asked once per repository and receiver.`
}

export const failureOf = (reason: string) => {
  if (cutShort(reason)) return 'failed'
  if (reason.startsWith('the agent could not be started')) return 'could not start'
  if (reason.includes('it was not done after')) return 'took too long'
  return reason.startsWith("the agent's turn was stopped") ? 'was stopped' : 'gave no usable answer'
}

export function providerChoices(file: Roles, current: Role, consented: boolean, authors: readonly string[] = []): Role[] {
  const found = new Map<string, Role>()
  for (const role of Object.values(file.roles)) {
    if (role.instance === current.instance || (!consented && elsewhere(role))) continue
    const known = found.get(role.instance)
    if (!known || (known.level !== current.level && role.level === current.level)) found.set(role.instance, role)
  }
  const rank = (role: Role) => (authors.includes(role.vendor) ? 2 : 0) + (role.level === current.level ? 0 : 1)
  return [...found.values()].sort((one, other) => rank(one) - rank(other))
}

export const findingsText = (findings: Findings) =>
  findings.map(({ where, problem, example, fix }) => `- ${where}: ${problem}\n  Example: ${example}\n  Fix: ${fix}`).join('\n')

export function resultText(input: { summary: string; open: Findings; checks: Checks; failing?: readonly string[]; skipped?: readonly string[]; crossReviewed: boolean; commit?: string; unreviewed?: boolean }): string {
  return [
    input.unreviewed ? 'The last change of the code is not reviewed.' : '',
    input.commit ? `Reviewed commit: ${input.commit.slice(0, 12)}.` : '',
    input.summary,
    input.open.length > 0 ? `Open findings after ${MAX_ROUNDS} rounds of fixes:\n${findingsText(input.open)}` : '',
    input.checks === 'passing' || input.checks === 'closed' ? '' : `Checks: ${checksLine(input.checks, input.failing, input.skipped)}.`,
    input.crossReviewed || input.unreviewed ? '' : 'The pull request is not cross-reviewed.',
  ].filter(Boolean).join('\n\n') || 'The review found nothing to report.'
}

export function section(markdown: string, heading: string): string {
  const lines = markdown.split('\n')
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`)
  if (start < 0) return ''
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^##? /u.test(line))
  return rest.slice(0, end < 0 ? rest.length : end).join('\n').trim()
}

export function insideFolder(path: string, folder: string, worktree?: string): string | null {
  const local = worktree && path.startsWith(`${worktree}/`) ? path.slice(worktree.length + 1) : path
  const full = posix.normalize(local !== path || local === folder || local.startsWith(`${folder}/`) ? local : posix.join(folder, local))
  return !local || posix.isAbsolute(local) || !full.startsWith(`${folder}/`) ? null : full
}

export function githubBlob(remote: string, sha: string, path: string): string | null {
  const repository = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/u.exec(remote)?.[1]
  return repository ? `https://github.com/${repository}/blob/${sha}/${path.split('/').map(encodeURIComponent).join('/')}?raw=true` : null
}
