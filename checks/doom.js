// Optional private G33 integration check. Record counts, never pictures or audio.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { digest, recording } from './flight-input.js'
import { cartridge, frames, route, steering } from './doom-input.js'
import { picture, timeline } from './flight-metrics.js'
import { buildAdapter, independent, revision } from './flight-snes9x.js'
import { session, files, sameState, site, device } from './gsu-session.js'
import { replay } from '../web/playback.js'

const rom = cartridge(process.argv[2]), pads = route()
const reference = !process.argv.includes('--wasm-only')
if (reference) buildAdapter()
const a = session(files[1], rom), b = session(files[0], rom)
assert.equal(a.c.cartridge_model(), 2)
assert.equal(a.c.battery_size(), 0)
assert.equal(a.c.is_pal(), 0)
b.t.action('movie', replay(recording(rom, pads), {
  sha256: digest(rom), pal: false, mapper: 5, nativeMouse: true,
}))
const images = new Map(), measurements = timeline()
const scenes = new Map([
  [100, 'intro'], [350, 'publisher'], [600, 'title'], [850, 'level'],
  [940, 'spawn'], [1050, 'forward'], [1140, 'turn'], [1220, 'fire'],
  [1380, 'move'], [1430, 'pause'], [1500, 'resume'],
])

function active(player) {
  const v = player.video()
  const pixels = new Uint32Array(v.buffer, v.byteOffset, v.length / 4)
  if (player.c.frame_width() === 256) return pixels.subarray(8 * 256, 232 * 256)
  // Sample even columns and rows on the wide title screens.
  const out = new Uint32Array(256 * 224)
  for (let y = 0; y < 224; ++y)
    for (let x = 0; x < 256; ++x) out[y * 256 + x] = pixels[(y + 8) * 1024 + x * 2]
  return out
}

let neutral, response = 0, changes = 0, pending, restored
for (let frame = 1; frame <= frames; frame++) {
  if (frame === steering) {
    neutral = session(files[1], rom)
    neutral.restore(a.save())
  }
  const pad = pads[frame - 1]
  const pcm = a.t.run(pad, 0)
  assert.deepEqual(b.t.run(0, 0), pcm)
  assert.ok(a.video().equals(b.video()), 'video ' + frame)
  const wram = ({ c }) => Buffer.from(c.memory.buffer, c.wram(), 131072)
  assert.ok(wram(a).equals(wram(b)), 'WRAM ' + frame)
  if (neutral && frame < 1400) {
    neutral.t.run(0, 0)
    if (!neutral.video().equals(a.video())) {
      response ||= frame
      changes++
    }
  }
  const pixels = active(a)
  measurements.add(pixels.some((p) => p & 0xffffff), pcm, () => picture(pixels))
  if (scenes.has(frame)) {
    const size = b.c.save_state()
    assert.ok(size)
    sameState(a.save(), {
      position: b.t.position, bytes: Buffer.from(b.c.memory.buffer, b.c.rom_buffer(), size),
    })
    images.set(frame, picture(pixels))
  }
  if (restored && frame <= pending + 60) {
    assert.deepEqual(restored.t.run(pad, 0), pcm)
    assert.ok(restored.video().equals(a.video()))
    sameState(restored.save(), a.save())
  }
  if (!pending && frame >= steering && frame < 1300) {
    const saved = a.save(), work = device(saved)
    if (work.active && work.cpu) {
      pending = frame
      restored = session(files[0], rom)
      restored.restore(saved)
      sameState(restored.save(), saved)
    }
  }
}
assert.ok(b.t.ended())
const ripple = measurements.summary()
assert.equal(ripple.starts.length, 4)
assert.ok(ripple.firstSound > 0 && ripple.firstSound < 300)
for (const frame of [850, 1050, 1220, 1500]) {
  assert.ok(new Set(images.get(frame)).size > 32, 'missing scene at frame ' + frame)
  assert.ok(measurements.level(frame).every(Number.isFinite), 'silent at frame ' + frame)
}
const hash = (i) => digest(readFileSync(site + '/' + files[i]))
const report = { modules: { simd: hash(1), scalar: hash(0) }, ripple, response, changes, pending }
if (reference) {
  const { snes9x, checkpoints } = await independent(rom, pads, measurements, images)
  for (const row of checkpoints) row.scene = scenes.get(row.frame)
  assert.equal(snes9x.starts.length, ripple.starts.length)
  assert.ok(Math.abs(snes9x.starts[3] - ripple.starts[3]) <= 10)
  assert.ok(Math.abs(snes9x.firstSound - ripple.firstSound) <= 5)
  for (const row of checkpoints.filter((c) => c.scene === 'level' || c.scene === 'spawn'))
    assert.equal(row.best, 0, 'no matching picture near ' + row.scene)
  Object.assign(report, { revision, snes9x, checkpoints })
}
console.log(JSON.stringify(report, null, 2))
assert.ok(pending && response && response < steering + 60 && changes > 300)
assert.equal(ripple.pairs, Math.floor(frames * 480000 / 601))
