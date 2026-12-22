import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cartridge } from './cartridge.js'
import { raster, sound, videoSwitch, sha } from '../lab/suite.js'
import { playback, replay } from '../web/playback.js'

const site = process.env.RIPPLE_SITE || 'build/site'
const modules = ['player.wasm', 'player-simd.wasm'].map(
  (name) => new WebAssembly.Module(readFileSync(site + '/' + name)),
)
function load(bytes, simd = false) {
  const core = new WebAssembly.Instance(modules[+simd]).exports
  new Uint8Array(core.memory.buffer, core.rom_buffer(), bytes.length).set(bytes)
  assert.ok(core.load_rom(bytes.length))
  return core
}
const video = (core) =>
  sha(
    new Uint8Array(
      core.memory.buffer,
      core.framebuffer(),
      4 * core.frame_width() * core.frame_height(),
    ),
  )
const wram = (core) => sha(new Uint8Array(core.memory.buffer, core.wram(), 131072))
const input = (i) => [(i * 47) & 4095, (i * 18) & 4095]

for (const [label, rom] of [
  ['interlace, hires, overscan and compact fields', videoSwitch()],
  ['echo and DSP', sound(true)],
  ['PAL and DMA', raster(2, true, true)],
  ['controller ports', cartridge()],
])
  test('restore across reload and scalar/SIMD, prediction rollback, ' + label, () => {
    const a = load(rom),
      b = load(rom, true)
    const real = playback(a),
      future = playback(b)
    for (let i = 0; i < 11; i++) real.run(...input(i))
    const state = real.action('save')
    future.action('restore', state)
    assert.equal(video(a), video(b))
    assert.equal(wram(a), wram(b))
    future.action('ahead', true)
    for (let i = 11; i < 33; i++) {
      const audio = real.run(...input(i)).slice()
      assert.deepEqual(future.run(...input(i)), audio)
      assert.equal(wram(a), wram(b))
      const after = real.action('save')
      assert.equal(sha(future.action('save').bytes), sha(after.bytes))
      real.run(...input(i))
      assert.equal(video(a), video(b))
      real.action('restore', after)
    }
    assert.throws(() => future.action('restore', { ...state, bytes: state.bytes.slice(1) }))
    state.bytes[0] ^= 1
    assert.throws(() => future.action('restore', state))
    assert.equal(sha(future.action('save').bytes), sha(real.action('save').bytes))
  })

test('battery types, length, dirty tracking and isolation on replay', () => {
  for (const [mapper, prefix] of [
    [1, 512],
    [2, 0],
    [3, 0],
  ]) {
    const rom = cartridge(mapper, false, prefix)
    const header = prefix + [0, 0x7fc0, 0xffc0, 0x40ffc0][mapper]
    rom[header + 0x18] = 3
    rom[header + 0x16] = 1
    assert.equal(load(rom).battery_size(), 0)
    rom[header + 0x16] = 2
    const core = load(rom)
    assert.equal(core.battery_size(), 8192)
    const t = playback(core)
    assert.throws(() => t.action('battery', new Uint8Array(8)))
    t.action('battery', new Uint8Array(8192).fill(42))
    const mem = new Uint8Array(core.memory.buffer, core.battery_buffer(), 8192)
    assert.equal(mem[0], 42)
    assert.equal(t.changed(), undefined)
    mem[4] = 55
    assert.equal(t.changed()[4], 55)
    t.action('movie', Uint16Array.of(0, 0))
    assert.equal(mem[4], 0)
    mem[4] = 1
    assert.equal(t.changed(), undefined)
    assert.throws(() => t.action('save'))
  }
})

test('rewind discards the future and speed changes preserve the real timeline', () => {
  const rom = sound()
  const a = load(rom),
    b = load(rom, true)
  const t = playback(a),
    control = playback(b)
  let half = 0,
    fast = 0
  for (let i = 0; i < 62; i++) {
    const normal = control.run(...input(i))
    if (i === 0) t.action('speed', 0.5)
    if (i === 30) t.action('speed', 2)
    const got = t.run(...input(i))
    if (i < 30) half += got.length - normal.length * 2
    else fast += got.length - normal.length / 2
  }
  assert.equal(half, 0)
  assert.ok(Math.abs(fast) <= 1)
  assert.equal(sha(t.action('save').bytes), sha(control.action('save').bytes))
  assert.equal(t.action('rewind').position, 60)
  assert.equal(t.action('rewind').position, 30)
  for (let i = 30; i < 62; i++) t.action('step', input(i))
  assert.equal(sha(t.action('save').bytes), sha(control.action('save').bytes))
})

test('movie consumes exact recorded masks and stops, rejecting invalid input', () => {
  const rom = cartridge()
  const identity = { mapper: 1, pal: false, sha256: sha(rom) }
  const text = JSON.stringify([{ ...identity, inputs: '001 000\n000 001\n' }])
  assert.throws(() => replay(text, { ...identity, mapper: 2 }))
  assert.throws(() => replay(text.replace('001', 'xxx'), identity))
  const core = load(rom)
  const t = playback(core)
  t.action('movie', replay(text, identity))
  for (const expected of [
    [1, 0],
    [0, 1],
  ]) {
    t.run(0, 0)
    assert.deepEqual([...new Uint8Array(core.memory.buffer, core.wram(), 2)], expected)
  }
  assert.ok(t.ended())
  assert.throws(() => t.run(0, 0))
})

test('speculative SRAM writes and latch reads stay in the predicted frame', () => {
  const rom = cartridge()
  rom[0x7fd6] = 2
  rom[0x7fd8] = 3
  // Each NMI increments SRAM[0] and reads the B latch into SRAM[1].
  // prettier-ignore
  rom.set([0x78,0x18,0xfb,0xa9,0x80,0x8d,0,0x42,0xcb,0x80,0xfd])
  // prettier-ignore
  rom.set([0xaf,0,0,0x70,0x1a,0x8f,0,0,0x70,0xa9,1,0x8d,0x16,0x40,0xad,0x16,0x40,
    0x29,1,0x8f,1,0,0x70,0x40],0x1000)
  rom.set([0, 0x90], 0x7fea)
  const core = load(rom, true)
  const t = playback(core)
  t.action('ahead', true)
  t.run(0, 0)
  const initial = new Uint8Array(core.memory.buffer, core.battery_buffer(), 2)[0]
  for (let i = 1; i <= 35; i++) {
    t.run(i & 1, 0)
    const changed = t.changed()
    assert.deepEqual([...changed.slice(0, 2)], [initial + i, i & 1])
  }
  assert.equal(t.action('rewind').position, 30)
  assert.equal(new Uint8Array(core.memory.buffer, core.battery_buffer(), 2)[0], initial + 29)
})
