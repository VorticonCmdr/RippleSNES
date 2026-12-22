import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { cartridge } from './cartridge.js'
import { gamepad } from '../web/inputs.js'

const wasm = await WebAssembly.compile(
  await readFile(process.env.RIPPLE_WASM || 'build/site/player.wasm'),
)
const core = new WebAssembly.Instance(wasm).exports
const load = (bytes) => {
  new Uint8Array(core.memory.buffer, core.rom_buffer(), bytes.length).set(bytes)
  return core.load_rom(bytes.length)
}
const pads = () => [...new Uint8Array(core.memory.buffer, core.wram(), 2)]
const pixel = () => [
  ...new Uint8Array(core.memory.buffer, core.framebuffer() + 4 * (240 * 512 + 256), 4),
]

test('module runs without a host or embedded cartridge', () => {
  assert.deepEqual(WebAssembly.Module.imports(wasm), [])
  assert.equal(core.run_frame(0, 0), 0)
  assert.equal(core.load_rom(-1), 0)
  assert.equal(core.load_rom(core.rom_capacity() + 1), 0)
})

for (const mapper of [1, 2, 3]) {
  for (const prefix of [0, 512]) {
    test('mapper ' + mapper + ', prefix ' + prefix + ' and both controller ports', () => {
      assert.equal(load(cartridge(mapper, !!prefix, prefix)), mapper)
      assert.equal(core.is_pal(), prefix ? 1 : 0)
      core.run_frame(0, 0)
      assert.deepEqual(pixel(), [255, 0, 0, 255])
      core.run_frame(1, 0)
      assert.deepEqual(pads(), [1, 0])
      assert.deepEqual(pixel(), [0, 0, 0, 255])
      core.run_frame(0, 1)
      assert.deepEqual(pads(), [0, 1])
      core.reset()
      assert.deepEqual(pads(), [0, 0])
      assert.equal(core.run_frame(0, 0), prefix ? 960 : 798)
    })
  }
}

test('rejected replacement leaves live state and region intact', () => {
  assert.equal(load(cartridge(3, true, 512, 0x800000)), 3)
  core.run_frame(1, 1)
  for (const size of [0, 32767, 32768, 32769, 65536]) assert.equal(load(Buffer.alloc(size)), 0)
  for (const [field, value] of [
    [0x15, 0x23],
    [0x16, 0x13],
    [0x18, 255],
    [0x3d, 0],
  ]) {
    const bad = cartridge()
    bad[0x7fc0 + 0x16] = 2
    bad[0x7fc0 + field] = value
    assert.equal(load(bad), 0)
  }
  assert.deepEqual(pads(), [1, 1])
  assert.equal(core.run_frame(0, 0), 960)
})

test('fractional NTSC audio and PAL audio do not drift after switching', () => {
  for (const pal of [false, true, false]) {
    assert.equal(load(cartridge(1, pal)), 1)
    let sum = 0
    const frames = pal ? 50 : 61
    for (let i = 0; i < frames; i++) sum += core.run_frame(0, 0)
    assert.equal(sum, Math.floor((480000 * frames) / (pal ? 500 : 601)))
  }
})

test('standard gamepad uses physical positions and analog directions', () => {
  assert.equal(
    gamepad({ mapping: 'standard', buttons: [{ pressed: true }], axes: [-1, 1] }),
    1 | 64 | 32,
  )
})
