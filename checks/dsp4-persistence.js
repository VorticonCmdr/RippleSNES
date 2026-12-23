import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, words, data, probe, wram, control, image } from './dsp4-rom.js'
import { cartridge } from './cartridge.js'
import { race } from './dsp4-race.js'
import { bounds, viewport } from './dsp4-scene.js'
import { road } from './dsp4-road-fixtures.js'
import { blank } from './obc1-scene.js'
const record = 2356

function corrupt(p, state) {
  const b = Buffer.from(state.bytes),
    start = b.readUInt32LE(8) - record
  assert.equal(b.readUInt32LE(25), 1)
  const now = b.readBigUInt64LE(74)
  const changes = [
    (v) => v[25]++,
    (v) => (v[74] |= 1),
    ...[now, now + 1n, now + 10n].map((time) => (v) => v.writeBigUInt64LE(time, start - 9)),
    ...[-1, 0, 2, 4, 6, 8, 10, 101, 2153, 2154, 2218, 2219, 2277, 2350].map(
      (offset) => (v) => (v[start + offset] = 255),
    ),
  ]
  for (const change of changes) {
    const bytes = Buffer.from(b)
    change(bytes)
    assert.throws(
      () => p.restore({ ...state, bytes }),
      /Incompatible/,
      'index ' + changes.indexOf(change),
    )
    sameState(state, p.save())
  }
  assert.throws(() => p.restore({ ...state, bytes: b.subarray(1) }))
  sameState(state, p.save())
}

for (const pal of [false, true])
  test('DSP-4 save during scheduled work PAL=' + pal, () => {
    const rom = program(pal, (h) => {
      const loop = h.code.length
      words(h, 0, 9, 7)
      h.dma(data, 4, 64, 0)
      h.code.push(0xa5, 32, 0xd0, 3, 0x4c, loop & 255, 128 + (loop >> 8))
    })
    const [a, b] = files.map((f) => session(f, rom, probe, 15))
    for (let i = 0; i < 512; i++) {
      a.c.run_frame(0, 0)
      const size = a.c.save_state()
      const bytes = Buffer.from(a.c.memory.buffer, a.c.rom_buffer(), size)
      const pos = bytes.readUInt32LE(8) - record
      if (!bytes[pos + 10]) continue
      wram(a, 32, 1)[0] = 1
      wram(a, 64, 1)[0] = 0
      const state = { ...a.save(), position: i + 1 }
      b.restore(state)
      corrupt(b, state)
      for (const p of [a, b]) {
        p.c.run_frame(0, 0)
        assert.equal(wram(p, 64, 1)[0], 63)
        p.restore(state)
        p.c.reset()
        const reset = Buffer.from(p.save().bytes)
        assert.ok(reset.subarray(pos, pos + record).every((v) => !v))
        assert.equal(reset.readBigUInt64LE(pos - 9), 2n ** 64n - 1n)
      }
      return
    }
    assert.fail('missed deadline')
  })

test('cross-build restores at every suspended command phase', () => {
  let pauses = 0
  const rom = program(false, (h) => {
    const wait = () => {
      blank(h)
      pauses++
    }
    function packet(input, count = 0) {
      words(h, ...input)
      wait()
      if (count) {
        h.read(data, 33)
        wait()
        if (count > 1) h.dma(data, count - 1, 128, 0)
      }
    }
    h.write(data, 0)
    wait()
    h.write(data, 0)
    h.write(data, 7)
    wait()
    h.write(data, 0)
    packet([8], 4)
    packet(road(15), 10)
    for (let j = 0; j < 4; j++) packet([16384, 32767], j === 3 ? 50 : 2)
    packet([0x8001])
    packet([16384, 1, 1])
    packet([16384])
    packet([0, 0, 0], 10)
    for (let j = 0; j < 4; j++) packet([16384, 31], j === 3 ? 14 : 2)
    packet([0x8000])
    packet(bounds(), 2)
    packet([8192])
    packet([4, 98, -2, 79, 0, 0, 0, 0], 16)
    packet([32768], 2)
    packet([3, 5, ...viewport])
    packet([130, 0x9000])
    packet([32768, 8, 24, 16, 8, 16384, 32], 2)
    packet([32, 4])
    packet([0x2001])
    packet([0, 0], 8)
    packet([0])
    packet([0])
    packet([100, 16384])
    packet([0, 0, 20, -16, 1])
    packet([0x8000])
    packet([6], 32)
    h.write(0x7e0020, 91)
  })
  const [a, b] = files.map((f) => session(f, rom, probe, 15))
  const phases = new Set()
  for (let i = 0; i < pauses + 2; i++) {
    assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
    const state = a.save()
    sameState(state, b.save())
    const buf = Buffer.from(state.bytes),
      pos = buf.readUInt32LE(8) - record
    phases.add(buf[pos + 2])
    const receiver = i % 2 ? a : b
    receiver.c.reset()
    receiver.restore(state)
    sameState(state, receiver.save())
  }
  assert.deepEqual(
    [...phases].sort((a, b) => a - b),
    Array.from({ length: 15 }, (_, i) => i),
  )
  assert.equal(wram(a, 32, 1)[0], 91)
  corrupt(a, a.save())
})

test('movies, prediction, rewind, older saves and swaps', () => {
  const [a, b] = files.map((f) => session(f, race(), probe, 15))
  const pads = Array.from({ length: 100 }, (_, i) => [i & 1, (i >> 1) & 1])
  b.t.action('ahead', true)
  for (const pad of pads) {
    assert.deepEqual(a.t.run(...pad), b.t.run(...pad))
    sameState(a.save(), b.save())
  }
  const end = a.save()
  a.t.action('rewind')
  assert.ok(a.t.position < 100)
  while (a.t.position < 100) a.t.run(...pads[a.t.position])
  sameState(end, a.save())
  a.t.action('movie', Uint32Array.from(pads.flat()))
  for (const _ of pads) a.t.run(0, 0)
  assert.deepEqual(
    Buffer.from(a.c.memory.buffer, a.c.rom_buffer(), a.c.save_state()),
    Buffer.from(end.bytes),
  )
  assert.equal(a.t.changed(), undefined)
  const old = session(files[0], cartridge(), control, 1)
  old.t.run(1, 0)
  const prior = old.save()
  assert.throws(() => b.restore(prior))
  assert.equal(b.load(cartridge()), 1)
  b.restore(prior)
  sameState(prior, b.save())
  assert.throws(() => b.restore(end))
  assert.equal(b.load(image()), 15)
  assert.equal(b.c.battery_size(), 0)
})
