import { Session } from 'node:inspector/promises'
const arm = process.argv.includes('--st018')
const { scene, start } = arm
  ? await import('../checks/st018-scene.js')
  : await import('../checks/st011-scene.js')

const profiler = new Session()
profiler.connect()
await profiler.post('Profiler.enable')
await profiler.post('Profiler.setSamplingInterval', { interval: 250 })
for (const pad of [0, 1]) {
  const { c } = start(
    'named-simd.wasm',
    scene(false),
    arm ? 'build/g143/probe' : 'build/g133/probe',
  )
  const run = (n) => {
    for (let i = 0; i < n; i++) c.run_frame(pad, 0)
  }
  run(600)
  await profiler.post('Profiler.start')
  run(600)
  const { profile } = await profiler.post('Profiler.stop')
  const counts = new Map()
  for (const {
    callFrame: { functionName: name },
    hitCount,
  } of profile.nodes)
    counts.set(name, (counts.get(name) || 0) + hitCount)
  const nodes = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10)
  console.log(pad ? 'arithmetic' : 'wait', profile.samples.length)
  for (const [name, count] of nodes)
    console.log(name, ((100 * count) / profile.samples.length).toFixed(1) + '%')
}
profiler.disconnect()
