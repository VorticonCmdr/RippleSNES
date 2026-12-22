import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boards, expansion } from './boards.js'
import { cartridge } from './cartridge.js'
import { playback } from '../web/playback.js'
import { sha } from '../lab/suite.js'

function core(dir, file) {
  const wasm = new WebAssembly.Module(readFileSync('build/g26/' + dir + '/' + file))
  assert.deepEqual(WebAssembly.Module.imports(wasm), [])
  return new WebAssembly.Instance(wasm).exports
}
function load(c, bytes) {
  new Uint8Array(c.memory.buffer, c.rom_buffer(), bytes.length).set(bytes)
  return c.load_rom(bytes.length)
}
function result(c, size) {
  return [...new Uint8Array(c.memory.buffer, c.wram(), size)]
}

// Emit real 65C816 bus accesses. Interrupts stay masked so an IRQ wakes
// WAI and the following instructions can inspect both sources separately.
function program(pal = false) {
  const rom = cartridge(1, pal)
  rom.set([0x20, 0xe3, 5, 0], 0x7fd5)
  const code = [0x78]
  return {
    write(a, v) {
      code.push(0xa9, v, 0x8f, a & 255, (a >> 8) & 255, a >> 16)
    },
    read(a, offset) {
      code.push(0xaf, a & 255, (a >> 8) & 255, a >> 16, 0x85, offset)
    },
    wait() {
      code.push(0xcb)
    },
    finish() {
      rom.set([...code, 0xdb])
      return rom
    },
  }
}

const files = ['player.wasm', 'player-simd.wasm']
for (const file of files) {
  test(file + ' strict admission, failed load isolation and G25 state compatibility', () => {
    const rom = program().finish()
    const old = core('g25', file)
    const release = core('site', file)
    const fixture = core('fixture', file)
    for (const c of [old, release, fixture]) {
      assert.equal(load(c, cartridge()), 1)
      c.run_frame(1, 0)
    }
    const save = (c) => {
      const length = c.save_state()
      assert.ok(length)
      return sha(new Uint8Array(c.memory.buffer, c.rom_buffer(), length))
    }
    const reference = save(old)
    assert.equal(load(release, rom), 0)
    for (const c of [release, fixture]) {
      for (const row of boards) {
        assert.equal(load(c, expansion(row)), 0)
        assert.equal((c.cartridge_board() >>> 8) & 255, row[1])
      }
      const invalid = Buffer.from(rom)
      invalid[0x7fd8] = 10
      assert.equal(load(c, invalid), 0)
      assert.equal(save(c), reference)
    }
    assert.equal(load(fixture, Buffer.concat([Buffer.alloc(512), rom])), 255)
    assert.equal(fixture.battery_size(), 0)
    assert.equal(load(fixture, cartridge()), 1)
    fixture.run_frame(1, 0)
    assert.equal(save(fixture), reference)
  })

  test(file + ' ownership, timed IRQ, WAI and independent acknowledgements', () => {
    const c = core('fixture', file)
    const p = program()
    p.write(0x700000, 0x56)
    p.read(0x700000, 0)
    p.write(0x3000, 192)
    p.write(0x700001, 0x77)
    p.read(0x700000, 1)
    p.wait()
    p.read(0x700001, 10) // a locked write had no effect
    p.read(0x700000, 2)
    p.read(0x3001, 3) // was the event delivered on its exact tick?
    p.read(0x4211, 12)
    p.write(0x4200, 0)
    p.read(0x3002, 4) // CPU line + cartridge
    p.write(0x3002, 0)
    p.read(0x3002, 5)
    p.write(0x4207, 100)
    p.write(0x4208, 0)
    p.write(0x4200, 0x10)
    p.wait() // horizontal IRQ
    p.write(0x3000, 12)
    p.read(0x3002, 6) // both sources
    p.write(0x3002, 0)
    p.read(0x3002, 7) // timer still asserted
    p.read(0x4211, 12)
    p.read(0x3002, 8)
    p.read(0x3004, 9) // no system writes forwarded
    assert.equal(load(c, p.finish()), 255)
    c.run_frame(0, 0)
    assert.deepEqual(result(c, 11), [0x56, 0xee, 1, 0, 5, 0, 7, 6, 0, 0, 0])
  })

  test(file + ' queued events across refresh, line ends and exact CPU boundaries', () => {
    const c = core('fixture', file)
    const p = program()
    // Sweep each even delay from 2 to 510 master clocks. Short delays
    // expire during opcode reads, longer ones during WAI.
    for (let delay = 1; delay <= 255; delay++) {
      p.write(0x3000, delay)
      p.wait()
      p.read(0x3001, delay)
      p.write(0x3002, 0)
    }
    p.read(0x700000, 0)
    assert.equal(load(c, p.finish()), 255)
    c.run_frame(0, 0)
    assert.deepEqual(result(c, 256), [255, ...Array(255).fill(0)])
  })

  for (const bank of [0x70, 0x7e]) {
    const source = bank === 0x70 ? 'device RAM' : 'mapped WRAM'
    test(file + ' DMA from ' + source + ' respects cartridge deadlines', () => {
      const c = core('fixture', file)
      const p = program(true)
      // Fixed source, 64 writes to CGDATA. Only device reads count.
      // The IRQ becomes due partway through DMA, even in a quiet span.
      for (const [i, v] of [8, 0x22, 0, 0, bank, 64, 0].entries()) p.write(0x4300 + i, v)
      p.write(0x3000, 150)
      p.write(0x420b, 1)
      p.read(0x3003, 0)
      p.read(0x3001, 1)
      p.read(0x3002, 2)
      p.read(0x700000, 3)
      assert.equal(load(c, p.finish()), 255)
      assert.equal(c.run_frame(0, 0), 960)
      assert.deepEqual(result(c, 4), [bank === 0x70 ? 64 : 0, 0, 5, 1])
    })
  }
}

test('pending device state across prediction, rewind, scalar/SIMD, rejection and reset', () => {
  const p = program()
  p.read(0x700000, 0)
  p.read(0x3002, 1)
  p.write(0x3003, 41)
  p.write(0x3000, 0) // 400,000 clocks, after frame 1
  p.wait()
  p.read(0x700000, 2)
  p.read(0x3001, 3)
  p.read(0x3002, 4)
  const rom = p.finish()
  const [a, b] = files.map((name) => core('fixture', name))
  for (const c of [a, b]) assert.equal(load(c, rom), 255)
  const t = playback(a)
  t.action('ahead', true)
  t.run(0, 0)
  const pending = t.action('save')
  assert.deepEqual(result(a, 5), [0, 0, 0, 0, 0])
  assert.equal(load(a, expansion(boards[0])), 0)
  t.run(0, 0)
  assert.deepEqual(result(a, 5), [0, 0, 42, 0, 5])
  const finished = t.action('save')
  t.action('rewind')
  assert.equal(sha(t.action('save').bytes), sha(pending.bytes))
  t.run(0, 0)
  assert.equal(sha(t.action('save').bytes), sha(finished.bytes))
  const other = playback(b)
  other.action('restore', pending)
  other.run(0, 0)
  assert.equal(sha(other.action('save').bytes), sha(finished.bytes))
  for (const offset of [12, 21, 25]) { // mapper, board and device format
    const bytes = pending.bytes.slice()
    bytes[offset] ^= 1
    assert.throws(() => other.action('restore', { ...pending, bytes }), /Incompatible/)
    assert.equal(sha(other.action('save').bytes), sha(finished.bytes))
  }
  b.reset()
  b.run_frame(0, 0)
  assert.deepEqual(result(b, 5), [42, 0, 0, 0, 0])
  b.power_on()
  b.run_frame(0, 0)
  assert.deepEqual(result(b, 5), [0, 0, 0, 0, 0])
})
