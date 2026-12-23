import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, words, data, probe, wram, control, image } from './dsp3-rom.js'
import { cartridge } from './cartridge.js'
import { scene } from './dsp3-scene.js'
import { encode, narrow } from './dsp3-stream.js'
import { blank } from './obc1-scene.js'
const record = 33890

function corrupt(p, state) {
  const b = Buffer.from(state.bytes),
    start = b.readUInt32LE(8) - record
  assert.equal(b.readUInt32LE(25), 1)
  const now = b.readBigUInt64LE(74)
  const changes = [
    (v) => v[25]++,
    (v) => (v[74] |= 1),
    ...[now, now + 1n, now + 10n].map((time) => (v) => v.writeBigUInt64LE(time, start - 9)),
    ...[-1, 2, 4, 6, 9, 15, 17, 29, 32, 34, 36, 38, 42, 1105, 1107, 1109, 1111, 1113, 1114].map(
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
  test('DSP-3 save during scheduled work PAL=' + pal, () => {
    const rom = program(pal, (h) => {
      const loop = h.code.length
      h.write(data, 3)
      words(h, 63)
      h.dma(data, 2, 64, 0)
      h.code.push(0xa5, 32, 0xd0, 3, 0x4c, loop & 255, 128 + (loop >> 8))
    })
    const [a, b] = files.map((f) => session(f, rom, probe, 16))
    for (let i = 0; i < 512; i++) {
      a.c.run_frame(0, 0)
      const size = a.c.save_state()
      const bytes = Buffer.from(a.c.memory.buffer, a.c.rom_buffer(), size)
      const pos = bytes.readUInt32LE(8) - record
      if (bytes[pos + 2]) continue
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
        assert.equal(reset.readUInt32LE(pos), 0x840080)
        assert.ok(reset.subarray(pos + 4, pos + record).every((v) => !v))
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

    const send = (v) => h.write(data, v)
    const take = (n) => h.dma(data, n, 512)
    send(24)
    words(h, 1, 1, 2)
    wait()
    words(h, 3, 4)
    take(1)
    wait()
    take(7)
    const a = encode([33, 256, 257], narrow, [[0], [1, 1], [2, 4094, true]])
    send(56)
    words(h, a.size, a.count)
    let n = 0
    for (const [end] of a.results) {
      while (n * 16 < end) {
        words(h, a.input[n++])
        wait()
      }
      take(1)
      wait()
      take(1)
      wait()
    }
    send(6)
    words(h, 0x909)
    send(62)
    words(h, 0x404)
    take(2)
    send(30)
    wait()
    words(h, 256)
    for (let i = 0; i < 6; i++) {
      wait()
      take(2)
      wait()
      send(0)
      wait()
      send(1)
    }
    wait()
    take(2)
    wait()
    words(h, 256)
    for (let i = 0; i < 6; i++) {
      wait()
      take(2)
      wait()
      take(1)
    }
    take(2)
    h.write(0x7e0020, 91)
  })
  const [a, b] = files.map((f) => session(f, rom, probe, 16))
  const phases = new Set()
  for (let i = 0; i < pauses + 2; i++) {
    assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
    const state = a.save()
    sameState(state, b.save())
    const buf = Buffer.from(state.bytes),
      pos = buf.readUInt32LE(8) - record
    phases.add(buf[pos + 4])
    const receiver = i % 2 ? a : b
    receiver.c.reset()
    receiver.restore(state)
    sameState(state, receiver.save())
  }
  for (const phase of [13, 14, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28])
    assert.ok(phases.has(phase), [phase, ...phases].join(','))
  assert.equal(wram(a, 32, 1)[0], 91)
  corrupt(a, a.save())
})

test('movies, prediction, rewind, older saves and swaps', () => {
  const [a, b] = files.map((f) => session(f, scene(), probe, 16))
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
  assert.equal(b.load(image()), 16)
  assert.equal(b.c.battery_size(), 8192)
})

test('a decoder header cannot resume with an existing table cursor', () => {
  const rom = program(false, ({ write }) => write(data, 56))
  for (const file of files) {
    const p = session(file, rom, probe, 16)
    p.t.run(0, 0)
    const clean = p.save()
    const bytes = Buffer.from(clean.bytes)
    const pos = bytes.readUInt32LE(8) - record
    assert.equal(bytes[pos + 4], 16)
    bytes.writeUInt16LE(1, pos + 8)
    assert.throws(() => p.restore({ ...clean, bytes }), /Incompatible/)
    sameState(clean, p.save())
  }
})
