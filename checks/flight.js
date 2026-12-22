// Private end-to-end integration check. See docs/g31.md.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playback, replay } from '../web/playback.js'
import { cartridge, digest, frames, recording, route, site, steering } from './flight-input.js'
import { checkpoints, picture, timeline } from './flight-metrics.js'
import { buildAdapter, independent, revision } from './flight-snes9x.js'

const rom = cartridge(process.argv[2])
const compare = !process.argv.includes('--wasm-only')
if (compare) buildAdapter()
const pads = route()
const movie = replay(recording(rom, pads), {
  sha256: digest(rom), pal: false, mapper: 5, nativeMouse: true,
})

function player(file) {
  const wasm = readFileSync(site + '/' + file)
  const c = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  assert.equal(c.load_rom(rom.length), 5)
  assert.equal(c.is_pal(), 0)
  const view = (ptr, length) => Buffer.from(c.memory.buffer, ptr, length)
  const t = playback(c)
  return {
    hash: digest(wasm), t,
    frame(pad) {
      const sound = t.run(pad, 0)
      assert.equal(c.frame_width(), 256)
      assert.equal(c.frame_height(), 240)
      const pcm = Buffer.from(sound.buffer, sound.byteOffset, sound.byteLength)
      const video = view(c.framebuffer(), 256 * 240 * 4)
      const ram = view(c.wram(), 128 * 1024)
      return { video, pcm, sound, ram }
    },
    state() {
      const n = c.save_state()
      assert.ok(n > 0)
      return view(c.rom_buffer(), n)
    },
  }
}

const simd = player('player-simd.wasm'), scalar = player('player.wasm')
scalar.t.action('movie', movie)
const measurements = timeline()
const images = new Map()
let neutral, response = 0, changes = 0
for (let frame = 1; frame <= frames; frame++) {
  if (frame === steering - 60) {
    // Verify a full second of identical output from the fork before
    // withholding the flight controls to test input response.
    neutral = player('player-simd.wasm')
    neutral.t.action('restore', simd.t.action('save'))
  }
  const a = simd.frame(pads[frame - 1])
  const b = scalar.frame(0)
  for (const key of ['video', 'pcm', 'ram'])
    assert.ok(a[key].equals(b[key]), key + ' differed on frame ' + frame)
  if (neutral) {
    const control = neutral.frame(0)
    if (frame < steering) {
      assert.ok(a.video.equals(control.video) && a.pcm.equals(control.pcm) && a.ram.equals(control.ram))
    } else if (!a.video.equals(control.video)) {
      if (!response) response = frame
      changes++
    }
  }
  const pixels = new Uint32Array(a.video.buffer, a.video.byteOffset + 8 * 256 * 4, 256 * 224)
  measurements.add(pixels.some((p) => p & 0xffffff), a.sound, () => picture(pixels))
  if (checkpoints.has(frame) || frame === frames) {
    assert.ok(simd.state().equals(scalar.state()), 'state differed on frame ' + frame)
    if (checkpoints.has(frame)) images.set(frame, picture(pixels))
  }
}
assert.ok(scalar.t.ended())
assert.ok(response && response < steering + 60 && changes > 300, 'no sustained steering response')
const ripple = measurements.summary()
assert.equal(ripple.starts.length, 6)
assert.ok(ripple.firstSound > 0 && ripple.firstSound < 200)
assert.equal(ripple.pairs, Math.floor(frames * 480000 / 601))
const report = { modules: { simd: simd.hash, scalar: scalar.hash }, ripple, response, changes }
if (compare) {
  const result = await independent(rom, pads, measurements, images)
  assert.equal(result.snes9x.starts.length, ripple.starts.length)
  assert.ok(Math.abs(result.snes9x.firstSound - ripple.firstSound) <= 5)
  assert.ok(Math.abs(result.snes9x.pairs / 32040 - ripple.pairs / 48000) < 0.1)
  Object.assign(report, { revision }, result)
}
console.log(JSON.stringify(report, null, 2))

// These are regression checks for this revision and input route, not
// a requirement that future timing improvements match Snes9x exactly.
if (compare) {
  assert.ok(report.launch.matched >= 160, 'launch sequence changed')
  for (const row of report.checkpoints) {
    assert.ok([...row.rippleDb, ...row.referenceDb].every(Number.isFinite), row.scene + ' silent')
    if (['intro', 'controls', 'game', 'map', 'hangar', 'tunnel', 'base'].includes(row.scene))
      assert.equal(row.best, 0, 'no exact reference picture near ' + row.scene)
  }
}
