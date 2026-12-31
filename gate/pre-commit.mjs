const blocked = 'Every commit in this repository is blocked until this is repaired.'
const update = 'Update the outerkit clone this hook calls, then commit again.'

try {
  const { main } = await import('./local.mjs')
  process.exitCode = main()
} catch (error) {
  process.stderr.write(`gate fault: ${error.message}\n${blocked} ${error.repair ?? `If nothing above names what to repair: ${update.toLowerCase()}`}\n`)
  process.exitCode = 2
}
