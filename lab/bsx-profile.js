import { Session } from 'node:inspector/promises'
import { workload, workloads } from './bsx-workloads.js'
const s = new Session()
s.connect()
await s.post('Profiler.enable')
await s.post('Profiler.setSamplingInterval', { interval: 250 })
for (const name of workloads) {
  const p = workload(name, 'named-simd.wasm', 'build/g153/probe')
  function run() {
    for (let i = 0; i < 600; i++) {
      p.c.run_frame(0, 0)
      if (name === 'rewind') p.save()
    }
  }
  run()
  await s.post('Profiler.start')
  run()
  const { profile } = await s.post('Profiler.stop')
  const counts = new Map()
  for (const {
    callFrame: { functionName: f },
    hitCount: n,
  } of profile.nodes)
    counts.set(f, (counts.get(f) || 0) + n)
  console.log(name, profile.samples.length)
  for (const [f, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10))
    console.log(f, ((100 * n) / profile.samples.length).toFixed(1) + '%')
}
s.disconnect()
