import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cartridge } from './cartridge.js'
import { extended } from './boards.js'
import { playback } from '../web/playback.js'
import { suite } from '../lab/suite.js'

const modules = ['g13', 'site'].map((folder) =>
  ['player.wasm', 'player-simd.wasm'].map(
    (file) => new WebAssembly.Module(readFileSync('build/g14/' + folder + '/' + file)),
  ),
)
function load(module, rom, mapper) {
  const c = new WebAssembly.Instance(module).exports
  new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
  assert.equal(c.load_rom(rom.length), mapper)
  return { c, t: playback(c) }
}

function sameState(a, b) {
  const x = a.action('save'),
    y = b.action('save')
  assert.equal(x.position, y.position)
  assert.equal(x.bytes[4], 3)
  assert.ok(
    Buffer.from(x.bytes.buffer, x.bytes.byteOffset, x.bytes.length).equals(y.bytes),
    'state bytes',
  )
  return [x, y]
}

const cases = suite(null, { g9: true })
for (const pal of [true, false])
  cases.push({ id: pal ? 'exlo-pal' : 'exlo-ntsc', rom: extended(pal), mapper: 4 })

for (const [simd, label] of ['scalar', 'SIMD'].entries()) {
  for (const { id, rom, mapper } of cases)
    test(label + ' exchanges G13/G14 snapshots on ' + id, () => {
      const [a, b] = modules.map((pair) => load(pair[simd], rom, mapper))
      const play = (i) => assert.deepEqual(a.t.run(i, i * 3), b.t.run(i, i * 3))
      for (let i = 1; i <= 66; i++) play(i)
      for (const { t } of [a, b]) t.action('rewind')
      const [old, current] = sameState(a.t, b.t)
      for (let i = 1; i <= 3; i++) {
        a.t.action('restore', current)
        b.t.action('restore', old)
        a.t.action('ahead', true)
        b.t.action('ahead', true)
        play(i)
        sameState(a.t, b.t)
      }
    })

  test(
    label + ' preserves every battery size and bounds the write after a cartridge change',
    () => {
      const [a, b] = modules.map((pair) => load(pair[simd], cartridge(), 1).c)
      for (const exponent of [0, 9, 1, 8, 2, 7, 3, 6, 4, 5, 0]) {
        const rom = cartridge()
        rom[0x7fd6] = exponent ? 2 : 0
        rom[0x7fd8] = exponent
        const size = exponent ? 1024 << exponent : 0
        for (const c of [a, b]) {
          new Uint8Array(c.memory.buffer, c.rom_buffer(), rom.length).set(rom)
          assert.equal(c.load_rom(rom.length), 1)
          assert.equal(c.battery_size(), size)
          const ram = new Uint8Array(c.memory.buffer, c.battery_buffer(), size)
          for (let i = 0; i < ram.length; i++) ram[i] = (i * 31) ^ (i >> 12)
          c.run_frame(0, 0)
        }
        const mem = b.memory.buffer
        const n = a.state_size()
        const scratch = new Uint8Array(mem, b.rom_buffer(), n + 8)
        scratch.fill(0xa5)
        assert.equal(b.state_size(), n)
        assert.ok(
          scratch.every((v) => v === 0xa5),
          'size query leaves output alone',
        )
        assert.equal(b.save_state(), n)
        assert.equal(b.memory.buffer, mem)
        assert.ok(scratch.subarray(n).every((v) => v === 0xa5))
        assert.equal(a.save_state(), n)
        assert.ok(Buffer.from(a.memory.buffer, a.rom_buffer(), n).equals(scratch.subarray(0, n)))
        assert.equal(b.load_state(n - 1), 0)
        assert.equal(b.load_state(n + 1), 0)
        assert.equal(b.load_state(n), 1)
        assert.equal(b.save_state(), n)
        assert.ok(Buffer.from(a.memory.buffer, a.rom_buffer(), n).equals(scratch.subarray(0, n)))
      }
    },
  )
}

test('PAL and NTSC history evicts old checkpoints, restores all 16 and branches', () => {
  for (const pal of [false, true]) {
    const interval = pal ? 25 : 30
    const rom = cartridge(1, pal)
    rom[0x7fd6] = 2
    rom[0x7fd8] = 9
    const [{ t: a }, { t: b }] = modules.map((pair, i) => load(pair[i], rom, 1))
    for (let i = 1; i <= 18 * interval + 1; i++) assert.deepEqual(a.run(i, 0), b.run(i, 0))
    for (let i = 18; i >= 3; i--) {
      for (const t of [a, b]) assert.equal(t.action('rewind').position, i * interval)
      sameState(a, b)
    }
    for (const t of [a, b]) assert.throws(() => t.action('rewind'), /No earlier checkpoint/)
    for (let i = 0; i <= interval; i++) assert.deepEqual(a.run(0, i), b.run(0, i))
    for (const t of [a, b]) assert.equal(t.action('rewind').position, 4 * interval)
    sameState(a, b)
  }
})
