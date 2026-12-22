// Replay the benchmark window separately so reading the frame dimensions
// every frame never adds work to the emulation timing loop.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { matrix } from './matrix.js'
import { select } from './suite.js'

const { values } = parseArgs({
  options: {
    manifest: { type: 'string' },
    cases: { type: 'string' },
    blocks: { type: 'string', default: '4' },
  },
})
const blocks = Number(values.blocks)
if (!Number.isSafeInteger(blocks) || blocks < 1) throw Error('Expected positive blocks')
const { root } = matrix({ g4: true, variants: 'stock,burst-compact' })
const module = new WebAssembly.Module(readFileSync(root + '/burst-compact/player.wasm'))
const warmup = 600,
  frames = blocks * 100
const rows = []
for (const item of select(values.manifest, values.cases, ['lo-tiles-ntsc', 'video-switch'], {
  g4: true,
})) {
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), item.rom.length).set(item.rom)
  if (
    c.load_rom(item.rom.length) !== item.mapper ||
    !!c.is_pal() !== item.pal ||
    item.frames.length < warmup + frames
  )
    throw Error('Invalid workload ' + item.id)
  let compact = 0,
    switches = 0,
    bytes = 0,
    previous
  for (let i = 0; i < warmup + frames; i++) {
    c.run_frame(...item.frames[i])
    const width = c.frame_width(),
      height = c.frame_height()
    if (i >= warmup) {
      if (width === 256) compact++
      if (width !== previous) switches++
      bytes += width * height * 4
    }
    previous = width
  }
  rows.push({ id: item.id, frames, compact, switches, bytes, meanBytes: bytes / frames })
}
console.table(rows)
writeFileSync(root + '/bytes.json', JSON.stringify({ warmup, rows }, null, 2) + '\n')
