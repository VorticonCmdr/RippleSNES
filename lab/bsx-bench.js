// No profiler or rendering surface. Input programs, output checks and
// digests are outside the rotating time intervals.
import { workload, workloads } from './bsx-workloads.js'
import { controls, control } from '../checks/bsx-controls.js'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { brotliCompressSync } from 'node:zlib'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
const file = process.argv.includes('--scalar') ? 'player.wasm' : 'player-simd.wasm'
const roots = {
  25: 'build/g124/g25',
  124: 'build/site',
  134: 'build/g134/probe',
  144: 'build/g144/probe',
  153: 'build/g153/probe',
  154: 'build/g154/probe',
}
const report = { file, node: process.version, cpu: cpus()[0].model, builds: {}, workloads: {} }
const hash = (data) => createHash('sha256').update(data).digest('hex')
for (const [v, root] of Object.entries(roots)) {
  const b = readFileSync(root + '/' + file)
  report.builds[v] = { sha256: hash(b), bytes: b.length, brotli: brotliCompressSync(b).length }
}
const mean = (x) => x.reduce((s, n) => s + n, 0) / x.length
for (const [name, item] of [
  ...workloads.map((n) => [n, null]),
  ...controls.map((t) => ['mapper' + t[0], t]),
]) {
  const id = item?.[0]
  const audit = process.argv.includes('--audit')
  if (audit && id !== 1 && id !== 7) continue
  const versions = audit
    ? [124, 144, 153, 154]
    : !id
      ? [153, 154]
      : id === 1
        ? [25, 124, 154]
        : [id === 18 ? 144 : id === 17 ? 134 : 124, 154]
  const pad = id === 17 || id === 18 ? 1 : 0
  function frames(p, n) {
    let samples = 0
    for (let i = 0; i < n; i++) {
      samples += p.c.run_frame(pad, 0)
      if (name === 'rewind') p.save()
    }
    return samples
  }
  const machines = versions.map((v) => {
    const before = performance.now()
    const p = item ? control(file, roots[v], item) : workload(name, file, roots[v])
    const load = performance.now() - before
    const boot = performance.now()
    frames(p, 1)
    const first = performance.now() - boot
    frames(p, 599)
    return {
      p,
      v,
      load,
      first,
      heap: p.c.memory.buffer.byteLength,
      state: p.c.state_size(),
      times: [],
    }
  })
  for (let j = 0; j < 12; j++) {
    for (let i = 0; i < machines.length; i++) {
      const m = machines[(i + j) % machines.length]
      const start = performance.now()
      m.samples = frames(m.p, 100)
      m.times.push(performance.now() - start)
    }
    const checks = machines.map(({ p, samples }) => [
      samples,
      hash(p.video()),
      hash(Buffer.from(p.c.memory.buffer, p.c.wram(), 131072)),
      hash(Buffer.from(p.c.memory.buffer, p.c.audio_buffer(), 960 * 4)),
      id === 1 ? null : hash(p.save().bytes),
    ])
    for (const result of checks) assert.deepEqual(result, checks[0], name)
  }
  const last = machines.at(-1).times
  report.workloads[name] = machines.map(({ p, times, ...rest }) => ({
    ...rest,
    times,
    mean: mean(times),
    p95: Math.max(...times),
    ratio: mean(times) / mean(last),
    wins: times.filter((t, i) => t > last[i]).length,
  }))
}
report.peakKiB = process.resourceUsage().maxRSS
console.log(JSON.stringify(report, null, 2))
