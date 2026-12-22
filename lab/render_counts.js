// Match the frame ranges and inputs of a G15 sampling run or the G15 control of a G16 comparison.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { padText, select, sha } from './suite.js'
import { playback } from '../web/playback.js'

const [, , file, manifest] = process.argv
const report = JSON.parse(readFileSync(file))
const { workloads, warmup } = report
const root = 'build/render/'
const paired = report.baseline === 'G15 SIMD with rewind'
if (!paired) assert.equal(report.render, 'release')
const release = paired ? report.modules.stock.sha256 : report.release
assert.equal(release, sha(readFileSync(root + 'release/player.wasm')))
const bytes = readFileSync(root + 'counts/player.wasm')
const module = new WebAssembly.Module(bytes)
const keys =
  'blank active mode0 mode1 mode2 mode3 mode4 mode5 mode6 mode7 wide sub math clip window direct dim simple objects chunks empty zeroRows'.split(
    ' ',
  )
const results = {}
const cases = select(manifest, workloads.map((w) => w.id).join(','), [], { g9: true, g16: paired })
for (const [i, item] of cases.entries()) {
  const row = workloads[i]
  const frames = paired ? row.frames - warmup : row.runs[0].frames
  if (paired) {
    assert.equal(row.rom, sha(item.rom))
    assert.equal(row.pads, sha(padText(item.frames.slice(0, row.frames))))
  }
  assert.ok(item.frames.length >= warmup + frames)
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
    return new Uint32Array(c.memory.buffer, c.render_counts(), keys.length).slice()
  }
  const start = until(warmup),
    finish = until(warmup + frames)
  const r = Object.fromEntries(keys.map((k, i) => [k, (finish[i] - start[i]) >>> 0]))
  assert.equal(
    r.active,
    keys.slice(2, 10).reduce((a, k) => a + r[k], 0),
  )
  assert.equal(r.chunks, 16 * r.objects)
  assert.ok(r.active + r.blank > 0 && r.empty <= r.chunks)
  if (item.id === 'dense-sprites') {
    assert.equal(r.objects, r.active)
    assert.equal(r.empty, 0)
  }
  results[item.id] = { frames, ...r }
}
console.log(JSON.stringify({ release, probe: sha(bytes), results }, null, 2))
