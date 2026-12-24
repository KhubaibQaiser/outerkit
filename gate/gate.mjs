try {
  const { main } = await import('./check.mjs')
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`gate fault: the gate could not run (${error.name})\n`)
  process.exitCode = 2
}
