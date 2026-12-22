import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boards, extended, expansion } from './boards.js'
import { cartridge } from './cartridge.js'
import { playback } from '../web/playback.js'
import { boardName } from '../web/loader.js'
import { sha, sound } from '../lab/suite.js'

const site = process.env.RIPPLE_SITE || 'build/site'
function load(c, rom) {
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  return c.load_rom(rom.length)
}

for (const file of ['player.wasm', 'player-simd.wasm']) {
  const module = new WebAssembly.Module(readFileSync(site + '/' + file))
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  const core = () => new WebAssembly.Instance(module).exports
  test(file + ' ExLoROM header, quadrants, SRAM, WRAM priority, state and hot swap', () => {
    const c = core()
    for (const mode of [0x20, 0x22, 0x30, 0x32]) {
      const pal = !!(mode & 2)
      const bytes = extended(pal, mode < 0x30 ? 512 : 0, mode)
      assert.equal(load(c, bytes), 4)
      assert.equal(c.battery_size(), 8192)
      assert.equal(c.is_pal(), +pal)
      const t = playback(c)
      assert.equal(t.run(0, 0).length, pal ? 1920 : 1596)
      const first = () => [...new Uint8Array(c.memory.buffer, c.wram(), 6)]
      assert.deepEqual(first(), [0x40, 0x41, 0x42, 0x43, 0x5a, 0xa5])
      assert.equal(t.changed()[0], 0x5a)
      const state = t.action('save')
      assert.equal(state.bytes[4], 3)
      const older = state.bytes.slice()
      older[4] = 2
      assert.throws(() => t.action('restore', { ...state, bytes: older }), /Incompatible/)
      assert.equal(load(c, cartridge()), 1)
      assert.equal(c.battery_size(), 0)
      assert.equal(load(c, bytes), 4)
      const again = playback(c)
      again.action('restore', state)
      assert.deepEqual(first(), [0x40, 0x41, 0x42, 0x43, 0x5a, 0xa5])
      assert.equal(sha(again.action('save').bytes), sha(state.bytes))
    }
    const plain = extended()
    for (const type of [0, 1]) {
      plain[0x407fd6] = type
      assert.equal(load(c, plain), 4)
      assert.equal(c.battery_size(), 0)
      c.run_frame(0, 0)
      const ram = new Uint8Array(c.memory.buffer, c.wram(), 6)
      assert.equal(ram[4], type ? 0x5a : 0)
    }
    const bad = extended()
    for (const [offset, value] of [
      [0x15, 0x31],
      [0x16, 0x43],
      [0x17, 12],
      [0x1e, 0],
      [0x3d, 0],
    ]) {
      const index = 0x407fc0 + offset
      const old = bad[index]
      bad[index] = value
      assert.equal(load(c, bad), 0)
      bad[index] = old
    }
    // A competing ordinary header with the same score makes the layout ambiguous.
    cartridge().copy(bad)
    assert.equal(load(c, bad), 0)
    bad.fill(0, 0, 0x8000)
    assert.equal(load(c, bad.subarray(0, 0x600000)), 0)
    assert.equal(load(c, cartridge(1, false, 0, 0x800000)), 0)
  })
  test(file + ' expansion diagnostics reject without changing active cartridge', () => {
    const c = core()
    assert.equal(load(c, cartridge(2, true)), 2)
    const t = playback(c)
    t.run(1, 0)
    const before = sha(t.action('save').bytes)
    for (const spec of boards) {
      assert.equal(load(c, expansion(spec)), 0)
      assert.equal(boardName(c.cartridge_board()), spec[2])
      assert.equal(sha(t.action('save').bytes), before)
    }
    assert.equal(c.load_rom(0), 0)
    assert.equal(c.cartridge_board(), 0)
    assert.equal(load(c, Buffer.alloc(32768)), 0)
    assert.equal(boardName(c.cartridge_board()), null)
    assert.equal(c.run_frame(0, 1), 960)
  })
  test(file + ' IPL upload with varied data-to-index delays produces echo', () => {
    const c = core()
    for (const pal of [false, true]) {
      for (const delay of [0, 1, 3, 7, 15]) {
        const bytes = sound(true, delay)
        bytes[0x7fd9] = pal ? 2 : 1
        assert.equal(load(c, bytes), 1)
        assert.equal(c.is_pal(), +pal)
        const t = playback(c)
        let heard = false
        for (let i = 0; i < 24 && !heard; i++) heard = t.run(0, 0).some(Boolean)
        assert.ok(heard, `silent after 24 frames, PAL=${pal}, delay=${delay}`)
      }
    }
  })
  test(file + ' emulation BRK and COP return through three-byte frames', () => {
    const bytes = cartridge()
    bytes.set([0x78, 0xa2, 0xfe, 0x9a, 0x00, 0x11, 0x02, 0x22, 0xa9, 0xaa, 0x85, 2, 0xdb])
    bytes.set([0, 0x90], 0x7ffe)
    bytes.set([0, 0x91], 0x7ff4)
    bytes.set([0xba, 0x86, 0, 0x40], 0x1000)
    bytes.set([0xba, 0x86, 1, 0x40], 0x1100)
    const c = core()
    assert.equal(load(c, bytes), 1)
    c.run_frame(0, 0)
    assert.deepEqual([...new Uint8Array(c.memory.buffer, c.wram(), 3)], [0xfb, 0xfb, 0xaa])
  })
}
