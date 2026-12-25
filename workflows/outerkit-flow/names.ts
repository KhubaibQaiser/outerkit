const SLUG_LENGTH = 40

export function slugOf(request: string): string {
  const words = request.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().split(/[^a-z0-9]+/u).filter(Boolean)
  let slug = ''
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word
    if (next.length > SLUG_LENGTH) break
    slug = next
  }
  return slug || words[0]?.slice(0, SLUG_LENGTH) || 'work'
}

export function workName(date: string, slug: string, taken: readonly string[]): string {
  let free = slug
  for (let n = 2; taken.includes(free); n++) free = `${slug}-${n}`
  return `${date}-${free}`
}

export function today(now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export const workBranch = (work: string) => `work/${work.slice('yyyy-mm-dd-'.length)}`
export const prBranch = (work: string, slug: string) => `feature/${work}-${slug}`
export const handoverBranch = (branch: string, n: number) => `${branch}--handover-${n}`
export const planFolder = (work: string) => `docs/plans/${work}`
export const mockupFolder = (work: string) => `${planFolder(work)}/mockups`

export function namer(): (base: string) => string {
  const counts = new Map<string, number>()
  return (base) => {
    const n = (counts.get(base) ?? 0) + 1
    counts.set(base, n)
    return `${base}-${n}`
  }
}
