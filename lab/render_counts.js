// Match a G15 sampling run, G16 comparison control or G18 candidate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { padText, select, sha } from './suite.js'
import { playback } from '../web/playback.js'

const [, , file, manifest] = process.argv
const report = JSON.parse(readFileSync(file))
const { workloads, warmup } = report
const root = 'build/render/'
const priorities = report.baseline === 'G17 SIMD with rewind' && !!report.modules?.g18
const paired = priorities || report.baseline === 'G15 SIMD with rewind'
if (!paired) assert.equal(report.render, 'release')
const release = paired ? report.modules[priorities ? 'g18' : 'stock'].sha256 : report.release
const player = priorities ? 'build/g18/site/player-simd.wasm' : root + 'release/player.wasm'
assert.equal(release, sha(readFileSync(player)))
const bytes = readFileSync(root + (priorities ? 'priorities' : 'counts') + '/player.wasm')
const module = new WebAssembly.Module(bytes)
const keys =
  'blank active mode0 mode1 mode2 mode3 mode4 mode5 mode6 mode7 wide sub math clip window direct dim simple objects chunks empty zeroRows'.split(
    ' ',
  )
if (priorities) keys.push('rebuilds')
const results = {}
const cases = select(manifest, workloads.map((w) => w.id).join(','), [], {
  g9: true,
  g16: paired,
  g18: priorities,
})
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
  if (priorities) {
    assert.ok(r.rebuilds <= r.active)
    if (item.id === 'priority-switch') assert.equal(r.rebuilds, r.active)
    if (item.id === 'lo-tiles-ntsc') assert.equal(r.rebuilds, 0)
  }
  if (item.id === 'dense-sprites') {
    assert.equal(r.objects, r.active)
    assert.equal(r.empty, 0)
  }
  results[item.id] = { frames, ...r }
}
console.log(JSON.stringify({ release, probe: sha(bytes), results }, null, 2))
