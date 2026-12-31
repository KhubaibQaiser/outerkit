const item = /^(?:[-*+]|\d+[.)]) +(.*)$/u
const checkLine = /^\s*check:(.*)$/u
const nearCheck = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[[ xX]\]\s*)?[`*_]*checks?\s*:/iu
const inlineCheck = /\s\**checks?:(?:\s|$)/iu

export type Criterion = { text: string; commands: string[] }

export function parseCriteria(text: string): Criterion[] {
  const criteria: Criterion[] = []
  let inside = false
  const bad = (number: number, what: string) => new Error(`line ${number}: ${what}`)
  for (const [index, line] of text.split(/\r\n|\r|\n/u).entries()) {
    const check = checkLine.exec(line)
    if (check) {
      const command = check[1].trim()
      if (!inside || criteria.length === 0) throw bad(index + 1, 'a check: line belongs under an acceptance criterion')
      if (command === '') throw bad(index + 1, 'the check: line is empty')
      if (command.startsWith('`') && command.endsWith('`')) throw bad(index + 1, 'write the command without backticks')
      if (command.startsWith('#')) throw bad(index + 1, 'the check: line is only a comment')
      if (command.endsWith('\\')) throw bad(index + 1, 'the command must be on one line')
      criteria[criteria.length - 1].commands.push(command)
    } else if (nearCheck.test(line) || (inside && inlineCheck.test(line))) {
      throw bad(index + 1, 'write the line as "check: <command>"')
    } else if (/^#{1,2}(\s|$)/u.test(line)) {
      inside = /^## Acceptance criteria\s*$/u.test(line)
    } else if (inside) {
      const found = item.exec(line)
      if (found) criteria.push({ text: found[1].trim(), commands: [] })
      else if (criteria.length > 0 && line.trim() !== '') criteria[criteria.length - 1].text += ` ${line.trim()}`
    }
  }
  return criteria
}
