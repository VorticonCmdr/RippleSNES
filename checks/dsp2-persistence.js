import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, data, probe, storageRom, wram } from './dsp2-rom.js'
import { small, image } from './dsp1-rom.js'
import { cartridge } from './cartridge.js'

for (const [phase, request, reads, index] of [
  [0, [], 0, 0],
  [1, [5], 0, 0],
  [1, [13, 7], 0, 1],
  [2, [3], 0, 0],
  [2, [5, 255, ...Array(509).fill(44)], 0, 509],
  [2, [13, 5, 4, 0xab], 0, 1],
  [3, [9, 255, 255, 255, 255], 0, 0],
  [3, [6, 3, 1, 2, 3], 2, 2],
  [3, [13, 6, 255, 1, 2, 3], 254, 254],
])
  test('DSP-2 restore phase ' + phase + ' op ' + (request[0] || 0) + ' index ' + index, () => {
    const rom = program(false, ({ read, write }) => {
      for (const v of [3, 0xfa, ...request]) write(data, v)
      for (let i = 0; i < reads; ++i) read(data, 0x10000 + i)
    })
    const [a, b] = files.map((f) => session(f, rom, probe, 12))
    a.t.run(0, 0)
    const snap = a.save()
    const bytes = Buffer.from(snap.bytes),
      start = bytes.readUInt32LE(8) - 773
    assert.equal(bytes.readUInt32LE(25), 87)
    assert.deepEqual([...bytes.subarray(start, start + 3)], [phase, request[0] || 0, 10])
    assert.equal(bytes.readUInt16LE(start + 6), index)
    b.restore(snap)
    sameState(snap, b.save())
    for (const [offset, v] of [
      [25 - start, 0],
      [-9, 0],
      [-1, 1],
      [0, 9],
      [1, 99],
      [2, 16],
      [3, bytes[start + 3] ^ 1],
      [7, 2],
    ]) {
      const bad = { ...snap, bytes: snap.bytes.slice() }
      bad.bytes[start + offset] = v
      assert.throws(() => b.restore(bad), /Incompatible/)
      sameState(snap, b.save())
    }
    assert.throws(() => b.restore({ ...snap, bytes: snap.bytes.slice(0, -1) }))
    sameState(snap, b.save())
    b.t.action('ahead', true)
    for (let f = 0; f < 5; f++) assert.deepEqual(a.t.run(f & 1, 0), b.t.run(f & 1, 0))
    sameState(a.save(), b.save())
    while (a.t.position > 1) a.t.action('rewind')
    sameState(snap, a.save())
    a.restore(b.save())
    sameState(a.save(), b.save())
  })

test('DSP-2 battery, movie isolation and cartridge replacement', () => {
  const p = session(files[0], storageRom(), probe, 12)
  const ram = new Uint8Array(32768).fill(64)
  p.t.action('battery', ram)
  p.t.run(0, 0)
  const snap = p.save()
  p.t.action('movie', new Uint32Array(2))
  p.t.run(0, 0)
  assert.equal(p.t.changed(), undefined)
  for (const [rom, mapper] of [
    [image(small), 6],
    [cartridge(), 1],
  ]) {
    assert.equal(p.load(rom), mapper)
    assert.throws(() => p.restore(snap))
    assert.equal(p.load(storageRom()), 12)
    assert.ok(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 32768).every((x) => !x))
  }
})

test('finish a transparent overlay across three frame boundaries', () => {
  const rom = program(true, ({ write, read, code }) => {
    const next = () => code.push(0xad, 0x12, 0x42, 0x10, 0xfb, 0xad, 0x12, 0x42, 0x30, 0xfb)
    for (const v of [3, 10, 5]) write(data, v)
    next()
    for (const v of [2, 0x12, 0x34, 0xa5]) write(data, v)
    next()
    write(data, 0x6a)
    read(data, 16)
    next()
    read(data, 17)
  })
  const pair = files.map((f) => session(f, rom, probe, 12))
  let active = pair[0]
  for (const phase of [1, 2, 3, 0]) {
    active.t.run(0, 0)
    const snap = active.save()
    const bytes = Buffer.from(snap.bytes)
    assert.equal(bytes[bytes.readUInt32LE(8) - 773], phase)
    active = active === pair[0] ? pair[1] : pair[0]
    active.restore(snap)
    sameState(snap, active.save())
  }
  assert.deepEqual([...wram(active, 16, 2)], [0x15, 0x64])
})
