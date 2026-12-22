// Count paths on the exact local inputs from a G18 timing report.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { padText, select, sha } from './suite.js'
import { playback } from '../web/playback.js'

const [, , file, manifest] = process.argv
const bench = JSON.parse(readFileSync(file))
const { workloads, warmup } = bench
const root = 'build/reads/'
const release = sha(readFileSync(root + 'release/player.wasm'))
const control = bench.release === 'g18' ? bench.modules.simd : bench.modules.stock
assert.equal(control.sha256, release)
assert.equal(bench.playback, sha(readFileSync('web/playback.js')))
const bytes = readFileSync(root + 'counts/player.wasm')
const module = new WebAssembly.Module(bytes)
const keys =
  'total stream opcodes romReads ramReads decoded six eight twelve dma refresh event quiet mappedQuiet mappedEight joy'.split(
    ' ',
  )
const results = {}
const cases = select(manifest, workloads.map((w) => w.id).join(','), [], { g9: true })
for (const [i, item] of cases.entries()) {
  const row = workloads[i]
  assert.equal(row.id, item.id)
  assert.equal(row.rom, sha(item.rom))
  assert.equal(row.pads, sha(padText(item.frames.slice(0, row.frames))))
  assert.ok(item.frames.length >= row.frames && row.frames > warmup)
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), item.rom.length).set(item.rom)
  assert.equal(c.load_rom(item.rom.length), item.mapper)
  assert.equal(c.is_pal(), +item.pal)
  const timeline = playback(c)
  let frame = 0
  function until(end) {
    for (; frame < end; frame++) {
      timeline.run(...item.frames[frame])
      timeline.changed()
    }
    return new BigUint64Array(c.memory.buffer, c.read_counts(), keys.length).slice()
  }
  const start = until(warmup),
    finish = until(row.frames)
  const r = Object.fromEntries(keys.map((k, i) => [k, Number(finish[i] - start[i])]))
  assert.equal(r.total, r.six + r.eight + r.twelve)
  assert.equal(r.total, r.romReads + r.ramReads + r.decoded)
  assert.ok(r.opcodes <= r.stream && r.stream <= r.total)
  assert.ok(r.mappedEight <= r.mappedQuiet && r.mappedQuiet <= r.quiet && r.quiet <= r.total)
  assert.ok(r.mappedQuiet <= r.romReads + r.ramReads && r.mappedEight <= r.eight)
  results[item.id] = { frames: row.frames - warmup, ...r }
}
console.log(JSON.stringify({ release, probe: sha(bytes), results }, null, 2))
