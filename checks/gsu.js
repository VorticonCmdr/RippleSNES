import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playback } from '../web/playback.js'
import { cartridge } from './cartridge.js'
import { boardRom, busProgram } from './gsu-rom.js'
import { sha } from '../lab/suite.js'

function core(file, site = 'site') {
  const wasm = new WebAssembly.Module(readFileSync('build/g27/' + site + '/' + file))
  assert.deepEqual(WebAssembly.Module.imports(wasm), [])
  return new WebAssembly.Instance(wasm).exports
}
function load(c, bytes) {
  new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
  return c.load_rom(bytes.length)
}
function ram(c, start, n) {
  return [...new Uint8Array(c.memory.buffer, c.wram() + start, n)]
}
const files = ['player.wasm', 'player-simd.wasm']
for (const file of files) {
  test(file + ' MARIO admission is isolated, size-specific and independent of title', () => {
    const c = core(file)
    const control = core(file, 'g26')
    for (const exponent of [9, 10]) {
      for (const pal of [true, false]) {
        for (const prefix of [0, 512]) {
          const rom = boardRom(exponent, pal, prefix)
          rom.fill(0x20, prefix + 0x7fc0, prefix + 0x7fd5)
          assert.equal(load(control, rom), 0)
          assert.equal(load(c, rom), 5)
          assert.equal(c.battery_size(), 0)
          assert.equal(c.is_pal(), +pal)
          assert.ok(c.run_frame(1, 0))
          assert.deepEqual(ram(c, 0, 2), [1, 0])
        }
      }
    }
  })

  test(file + ' malformed, ambiguous and later boards leave the active state intact', () => {
    const c = core(file)
    assert.equal(load(c, busProgram()), 5)
    const t = playback(c)
    t.run(0, 0)
    const before = sha(t.action('save').bytes)
    for (const [offset, value] of [
      [0x15, 0x30], [0x16, 0x14], [0x16, 0x15], [0x16, 0x1a],
      [0x17, 9], [0x17, 255], [0x18, 5], [0x1d, 0], [0x3d, 0],
    ]) {
      const rom = boardRom()
      rom[0x7fc0 + offset] = value
      assert.equal(load(c, rom), 0)
    }
    const duplicate = boardRom()
    cartridge(2).copy(duplicate, 0x8000, 0x8000)
    assert.equal(load(c, duplicate), 0)
    const hi = cartridge(2, false, 0, 0x100000)
    hi.set([0x20, 0x13, 10, 0], 0xffd5)
    assert.equal(load(c, hi), 0)
    assert.equal(load(c, boardRom(11)), 0)
    assert.equal(load(c, boardRom().subarray(0, 0xf8000)), 0)
    assert.equal(sha(t.action('save').bytes), before)
  })

  test(file + ' CPU, DMA and reverse DMA observe grant changes from WRAM', () => {
    const c = core(file)
    assert.equal(load(c, busProgram()), 5)
    c.run_frame(0, 0)
    assert.deepEqual(ram(c, 0, 16), [
      1, 0, 0, 0, 0xa5, 0x5a, 0x3c, 0x75, 0, 0x20, 0x70, 8, 0x75, 0x68, 0x9b, 0x68,
    ])
    assert.deepEqual(ram(c, 0x100, 16), [0, 1, 0, 1, 4, 1, 0, 1, 0, 1, 8, 1, 0, 1, 12, 1])
    assert.deepEqual(ram(c, 0x110, 16), Array(16).fill(0x9b))
    assert.deepEqual(ram(c, 0x141, 3), [0x68, 8, 0x3c])
    c.reset()
    c.run_frame(0, 0)
    assert.deepEqual(ram(c, 0, 4), [1, 0, 0, 0x68])
    c.power_on()
    c.run_frame(0, 0)
    assert.deepEqual(ram(c, 0, 4), [1, 0, 0, 0])
    assert.equal(load(c, cartridge()), 1)
    assert.equal(load(c, busProgram()), 5)
    c.run_frame(0, 0)
    assert.deepEqual(ram(c, 0, 4), [1, 0, 0, 0])
  })
}

test('board state survives rewind, prediction and scalar/SIMD interchange', () => {
  const [a, b] = files.map((name) => core(name))
  for (const c of [a, b]) assert.equal(load(c, busProgram()), 5)
  const t = playback(a)
  t.action('ahead', true)
  t.run(0, 0)
  const first = t.action('save')
  t.run(0, 0)
  const second = t.action('save')
  t.action('rewind')
  assert.equal(sha(t.action('save').bytes), sha(first.bytes))
  const other = playback(b)
  other.action('restore', first)
  other.run(0, 0)
  assert.equal(sha(other.action('save').bytes), sha(second.bytes))
  b.reset()
  b.run_frame(0, 0)
  assert.equal(ram(b, 3, 1)[0], 0x68)
})
