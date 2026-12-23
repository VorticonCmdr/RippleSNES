import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { probe, program, enable, ram, request, battery, storageRom, control } from './st010-rom.js'
import { cartridge } from './cartridge.js'
import { race, racePad } from './st010-scene.js'

function corrupt(player, snap, pending) {
  const bytes = Buffer.from(snap.bytes),
    offset = bytes.readUInt32LE(8) - 229
  assert.equal(bytes.readUInt32LE(25), 1)
  const now = bytes.readBigUInt64LE(74)
  const change = [
    (b) => (b[25] = 2),
    (b) => (b[offset] = 2),
    (b) => (b[offset - 1] = 1),
    (b) => (b[offset + 2] ^= 128),
    (b) => (b[74] |= 1),
    ...[now, now + 1n, now + 66n].map((time) => (b) => b.writeBigUInt64LE(time, offset - 9)),
    pending ? (b) => (b[offset] = 0) : (b) => (b[offset + 3] = 1),
  ]
  for (const mutate of change) {
    const altered = Buffer.from(bytes)
    mutate(altered)
    assert.throws(() => player.restore({ ...snap, bytes: altered }), /Incompatible/)
    sameState(snap, player.save())
  }
  assert.throws(() => player.restore({ ...snap, bytes: bytes.slice(0, -1) }))
  sameState(snap, player.save())
}

for (const pal of [false, true])
  test('pending ST010 request PAL=' + pal, () => {
    const rom = program(pal, (h) => {
      h.write(enable, 0)
      h.write(ram, 9, 2)
      h.write(ram + 2, 7, 2)
      const loop = h.code.length
      request(h, 6)
      // The test sets this stop byte once a boundary splits the multiply.
      h.code.push(0xaf, 64, 0, 104, 0xd0, 3, 0x4c, loop & 255, 128 + (loop >> 8))
    })
    const pair = files.map((file) => session(file, rom, probe, 14))
    const [a, b] = pal ? pair.reverse() : pair
    let pending
    for (let i = 0; i < 64; i++) {
      a.t.run(0, 0)
      const snap = Buffer.from(a.save().bytes),
        r = snap.readUInt32LE(8) - 229
      if (snap[r + 2] & 128) {
        assert.deepEqual([...snap.subarray(r, r + 6)], [1, 6, 128, 9, 0, 7])
        const left = snap.readBigUInt64LE(r - 9) - snap.readBigUInt64LE(74)
        assert.ok(left > 0n && left <= 64n)
        const live = battery(a)
        live[64] = 1
        live[0] = 4
        live[16] = 0
        pending = a.save()
        break
      }
    }
    assert.ok(pending)
    b.restore(pending)
    sameState(pending, b.save())
    corrupt(b, pending, true)
    b.t.action('ahead', true)
    assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
    assert.equal(battery(b)[16], 126)
    sameState(a.save(), b.save())
    corrupt(b, b.save(), false)
    for (const p of pair) {
      battery(p)[16] = 17
      p.t.run(0, 0)
      assert.equal(battery(p)[16], 17)
      p.restore(pending)
      p.c.reset()
      assert.equal(battery(p)[0], 4)
      const bytes = Buffer.from(p.save().bytes),
        end = bytes.readUInt32LE(8)
      assert.ok(bytes.subarray(end - 229, end).every((v) => v === 0))
      assert.equal(bytes.readBigUInt64LE(end - 238), 2n ** 64n - 1n)
    }
  })

test('ST010 power, battery and historical saves', () => {
  const bytes = new Uint8Array(4096).fill(37)
  for (const file of files) {
    const p = session(file, storageRom(), probe, 14)
    p.t.action('battery', bytes)
    p.t.run(0, 0)
    const raw = Buffer.from(battery(p))
    assert.equal(raw[0], 90)
    assert.equal(raw[4095], 165)
    assert.ok(raw.subarray(1, -1).every((v) => v === 37))
    assert.throws(() => p.t.action('battery', bytes.subarray(1)))
    p.c.power_on()
    assert.ok(battery(p).every((v) => v === 0))
    p.t.action('battery', raw)
    assert.deepEqual(raw, battery(p))
    const old = session(file, cartridge(), control, 1)
    old.t.run(1, 0)
    const prior = old.save()
    assert.throws(() => p.restore(prior))
    const fresh = session(file, cartridge(), probe, 1)
    fresh.restore(prior)
    sameState(prior, fresh.save())
  }
})
test('race rewind, prediction and movie battery isolation', () => {
  const [a, b] = files.map((f) => session(f, race(), probe, 14))
  b.t.action('ahead', true)
  for (let i = 0; i < 100; i++) {
    assert.deepEqual(a.t.run(racePad(i), 0), b.t.run(racePad(i), 0))
    sameState(a.save(), b.save())
  }
  const end = a.save()
  a.t.action('rewind')
  assert.ok(a.t.position < 100)
  while (a.t.position < 100) a.t.run(racePad(a.t.position), 0)
  sameState(end, a.save())
  a.t.action(
    'movie',
    Uint32Array.from({ length: 200 }, (_, i) => (i & 1 ? 0 : racePad(i >> 1))),
  )
  assert.ok(battery(a).every((v) => v === 0))
  for (let i = 0; i < 100; i++) a.t.run(0, 0)
  assert.equal(a.t.changed(), undefined)
  assert.deepEqual(battery(a), battery(b))
})
