// Cost per committed frame. Leave canvas, storage and audio delivery out of
// the timing window, then compare the complete committed state after each block.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { brotliCompressSync } from 'node:zlib'
import { playback } from '../web/playback.js'
import { sha, videoSwitch } from './suite.js'

const root = process.env.RIPPLE_SITE || 'build/site'
const out = process.env.RIPPLE_RESULTS || 'build/g11'
mkdirSync(out, { recursive: true })
const rom = videoSwitch()
const bytes = readFileSync(root + '/player-simd.wasm')
const module = new WebAssembly.Module(bytes)
function setup(mode) {
  const core = new WebAssembly.Instance(module).exports
  new Uint8Array(core.memory.buffer, core.rom_buffer(), rom.length).set(rom)
  assert.ok(core.load_rom(rom.length))
  const t = playback(core)
  if (mode === 'predict') t.action('ahead', true)
  return {
    mode,
    run: mode === 'core' ? core.run_frame : t.run,
    state: () => sha(t.action('save').bytes),
    size: core.state_size(),
    timings: [],
  }
}
const variants = ['core', 'history', 'predict'].map(setup)
function block(variant, start, n) {
  const before = performance.now()
  for (let f = start; f < start + n; f++) variant.run(f & 4095, (f * 19) & 4095)
  return (performance.now() - before) / n
}
for (const v of variants) block(v, 0, 600)
for (let i = 0; i < 9; i++) {
  for (let j = 0; j < variants.length; j++) {
    const v = variants[(i + j) % variants.length]
    v.timings.push(block(v, 600 + i * 100, 100))
  }
  assert.equal(new Set(variants.map((v) => v.state())).size, 1)
}
const reports = variants.map(({ mode, timings, size }) => ({
  mode,
  size,
  timings,
  mean: timings.reduce((a, b) => a + b) / timings.length,
  p95: [...timings].sort((a, b) => a - b)[Math.ceil(timings.length * 0.95) - 1],
}))
console.table(reports.map(({ mode, mean, p95 }) => ({ mode, mean, p95 })))
writeFileSync(
  out + '/playback.json',
  JSON.stringify(
    {
      node: process.version,
      cpu: cpus()[0].model,
      sha256: sha(bytes),
      bytes: bytes.length,
      brotli: brotliCompressSync(bytes).length,
      workload: 'videoSwitch',
      reports,
    },
    null,
    2,
  ) + '\n',
)
