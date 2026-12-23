// Generated core-only benchmark. Keep state and hashing outside timing.
import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { brotliCompressSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { session } from '../checks/gsu-session.js'
import { scene, start } from '../checks/st011-scene.js'
import { image } from '../checks/st010-rom.js'
import { cartridge } from '../checks/cartridge.js'

const arm = process.argv.includes('--st018')
const chip = arm ? await import('../checks/st018-scene.js') : { scene, start }
const latest = arm ? 144 : 134
const file = process.argv.includes('--scalar') ? 'player.wasm' : 'player-simd.wasm'
const roots = {
  25: 'build/g124/g25',
  124: 'build/g134/g124',
  ...(arm ? { 143: 'build/g143/probe', 144: 'build/g144/probe' } : { 133: 'build/g133/probe' }),
  134: 'build/g134/probe',
}
const repeats = 12
const report = { cpu: cpus()[0].model, node: process.version, file, builds: {}, workloads: {} }
const hash = (data) => createHash('sha256').update(data).digest('hex')
for (const [version, path] of Object.entries(roots)) {
  const wasm = readFileSync(path + '/' + file)
  report.builds[version] = {
    bytes: wasm.length,
    brotli: brotliCompressSync(wasm).length,
    sha256: hash(wasm),
  }
}
function frames(p, count, pad) {
  let samples = 0
  for (let i = 0; i < count; i++) samples += p.c.run_frame(pad, 0)
  return samples
}
for (const [name, versions, pad] of [
  ['wait', [latest - 1, latest], 0],
  ['arithmetic', [latest - 1, latest], 1],
  ...(arm ? [['st011', [134, 144], 1]] : []),
  ['st010', [124, latest], 0],
  ['ordinary', [25, 124, latest], 0],
]) {
  const machines = versions.map((v) => {
    const before = performance.now()
    const p =
      name === 'ordinary'
        ? session(file, cartridge(), roots[v], 1)
        : name === 'st010'
          ? session(file, image(), roots[v], 14)
          : name === 'st011'
            ? start(file, scene(false), roots[v])
            : chip.start(file, chip.scene(false), roots[v])
    const cold = performance.now() - before
    frames(p, 600, pad)
    return { p, v, cold, times: [], heap: p.c.memory.buffer.byteLength }
  })
  for (let j = 0; j < repeats; j++) {
    for (let i = 0; i < machines.length; i++) {
      const m = machines[(i + j) % machines.length]
      const before = performance.now()
      m.samples = frames(m.p, 100, pad)
      m.times.push(performance.now() - before)
    }
    const checks = machines.map(({ p, samples }) => [
      samples,
      hash(p.video()),
      hash(Buffer.from(p.c.memory.buffer, p.c.wram(), 131072)),
      hash(Buffer.from(p.c.memory.buffer, p.c.audio_buffer(), 960 * 4)),
    ])
    for (const result of checks) assert.deepEqual(result, checks[0])
    if (name !== 'ordinary')
      assert.ok(Buffer.from(machines[0].p.save().bytes).equals(machines[1].p.save().bytes))
  }
  const times = machines.at(-1).times
  report.workloads[name] = machines.map(({ v, cold, times: t, heap }) => ({
    v,
    cold,
    heap,
    times: t,
    mean: t.reduce((a, b) => a + b) / repeats,
    p95: Math.max(...t),
    ratio: t.reduce((a, b) => a + b) / times.reduce((a, b) => a + b),
    wins: t.filter((n, i) => n > times[i]).length,
  }))
}
console.log(JSON.stringify(report, null, 2))
