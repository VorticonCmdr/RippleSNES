// Diagnostic replay only. The timed release has no counters.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { matrix } from './matrix.js'
import { select } from './suite.js'

const { values } = parseArgs({
  options: {
    manifest: { type: 'string' },
    g6: { type: 'boolean' },
    cases: { type: 'string' },
    blocks: { type: 'string', default: '4' },
  },
})
const blocks = Number(values.blocks)
if (!Number.isSafeInteger(blocks) || blocks < 1) throw Error('Expected positive blocks')
const variant = values.g6 ? 'row-cache' : 'cached'
const stage = values.g6 ? { g6: true } : { g5: true }
const { root } = matrix({ ...stage, variants: 'stock,' + variant })
const module = new WebAssembly.Module(readFileSync(root + '/' + variant + '/probe.wasm'))
const warmup = 600,
  frames = blocks * 100
const rows = []
const defaults = values.g6
  ? ['hi-modes-pal', 'raster-mix', 'video-switch']
  : ['lo-tiles-ntsc', 'layer-mix', 'video-switch']
for (const item of select(values.manifest, values.cases, defaults, stage)) {
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), item.rom.length).set(item.rom)
  if (
    c.load_rom(item.rom.length) !== item.mapper ||
    !!c.is_pal() !== item.pal ||
    item.frames.length < warmup + frames
  )
    throw Error('Invalid workload ' + item.id)
  const counters = () => [0, 1, 2].map((k) => [0, 1, 2, 3].map((g) => c.tile_stats(g, k)))
  for (let i = 0; i < warmup; i++) c.run_frame(...item.frames[i])
  const before = counters()
  for (let i = warmup; i < warmup + frames; i++) c.run_frame(...item.frames[i])
  counters().forEach((counts, k) => {
    const [hits, misses, transparent, invalidated] = counts.map((n, i) => (n - before[k][i]) >>> 0)
    rows.push({
      id: item.id,
      bpp: 2 << k,
      hits,
      misses,
      transparent,
      invalidated,
      hitRate: hits + misses ? hits / (hits + misses) : null,
      cacheBytes: c.tile_stats(4, k),
    })
  })
}
console.table(rows)
writeFileSync(root + '/tiles.json', JSON.stringify({ warmup, frames, rows }, null, 2) + '\n')
