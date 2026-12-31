const stop = (error, then) => {
  process.stderr.write(`gate fault: ${error.message}\n${then}\n`)
  process.exitCode = 2
}

let gate
try {
  gate = await import('./local.mjs')
} catch (error) {
  stop(error, 'Every commit in this repository is blocked until the gate loads again. Update the outerkit clone this hook calls, then commit again.')
}

if (gate) {
  try {
    process.exitCode = gate.main()
  } catch (error) {
    stop(error, `This commit is blocked. ${error.repair ?? 'Repair what is named above. If it names nothing of yours, update the outerkit clone this hook calls.'}`)
  }
}
