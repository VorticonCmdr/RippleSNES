// Replay the same timed ranges with a separate counting module. Keep inputs local.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { select, sha, padText } from './suite.js'
import { playback } from '../web/playback.js'

const [, , file, manifest] = process.argv
const { workloads, warmup } = JSON.parse(readFileSync(file))
const module = new WebAssembly.Module(readFileSync('build/g15/lines.wasm'))
const cases = select(manifest, workloads.map((w) => w.id).join(','), [], { g9: true })
const counts = {}
for (const item of cases) {
  const row = workloads.find((w) => w.id === item.id)
  const frames = item.frames.slice(0, row.frames)
  assert.equal(sha(item.rom), row.rom)
  assert.equal(sha(padText(frames)), row.pads)
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), item.rom.length).set(item.rom)
  assert.equal(c.load_rom(item.rom.length), item.mapper)
  assert.equal(c.is_pal(), +item.pal)
  const timeline = playback(c)
  function play(start, end) {
    for (let i = start; i < end; i++) {
      timeline.run(...frames[i])
      timeline.changed()
    }
  }
  play(0, warmup)
  const active = c.blank_rows(0),
    blank = c.blank_rows(1)
  play(warmup, frames.length)
  const visible = c.blank_rows(0) - active
  const forced = c.blank_rows(1) - blank
  const n = frames.length - warmup
  assert.ok(visible + forced >= 224 * n && visible + forced <= 239 * n)
  counts[item.id] = { frames: n, forced, total: visible + forced }
}
assert.equal(Object.keys(counts).length, workloads.length)
console.log(JSON.stringify(counts, null, 2))
