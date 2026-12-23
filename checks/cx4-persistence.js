import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { probe, host, transfer, storageRom } from './cx4-rom.js'

const device = bytes => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).readUInt32LE(8) - 4313
function fill(pal) {
  return host(pal, ({write}) => {
    write(0x7f48, 1)
    write(0x7f55, 0)
  }, [[0xfc00]])
}

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  test(region + ' partial fill, transfer lock and pending IRQ survive both restore directions', () => {
    const locked = transfer(pal, 3073)
    const cases = [
      [fill(pal), (b, i) => {
        assert.equal(b[i + 15], 1)
        assert.equal(b[i + 31], 1)
        const left = b.readUInt16LE(i + 29)
        assert.ok(left > 0 && left < 512)
      }],
      [locked, (b, i) => assert.equal(b[i + 14], 1)],
      [storageRom(pal, !pal), (b, i) => {
        assert.equal(b[i - 1], 1)
        assert.equal(b[i + 16], 1)
      }],
    ]
    for (const [rom, check] of cases) {
      const [a, b] = files.map(file => session(file, rom, probe, 8))
      a.t.run(0, 0)
      const mid = a.save(), bytes = Buffer.from(mid.bytes)
      check(bytes, device(bytes))
      assert.equal(bytes.readUInt32LE(25), 0x500 | a.c.cartridge_model())
      assert.equal(a.c.battery_buffer(), 0)
      for (const key of ['step_cx4', 'x2_trace', 'x2_full_brightness']) assert.equal(a.c[key], undefined)
      b.restore(mid)
      sameState(mid, b.save())
      b.t.action('ahead', true)
      for (const pad of [1, 0]) {
        assert.deepEqual(a.t.run(pad, 0), b.t.run(pad, 0))
        sameState(a.save(), b.save())
      }
      a.c.reset()
      a.restore(b.save())
      sameState(a.save(), b.save())
    }
  })

  test(region + ' reject damaged CX4 records without modifying the running cartridge', () => {
    for (const file of files) {
      const p = session(file, transfer(pal, 3072, true), probe, 8)
      p.t.run(0, 0)
      const mid = p.save(), i = device(mid.bytes)
      p.t.run(0, 0)
      const before = p.save()
      const cpu = 17 + 20 + 1034, io = 4313 - 99
      const changes = [
        [-9, 0], [-1, 1], [3, 1], [7, 1], [10, 0], [10, 9], [12, 225],
        [13, 1], [14, 1], [15, 2], [16, 1], [17, 7], [28, 1], [30, 3],
        [31, 2], [32, 1], [33, 9], [34, 3], [35, 1], [36, 1],
        [37 + 1027, 1], [37 + 1032, 4], [37 + 1033, 2],
        [cpu + 3, 1], [cpu + 34, 128], [cpu + 65, 128], [cpu + 69, 12], [cpu + 70, 1],
        [io + 8, 2], [io + 12, 4], [io + 14, 128], [io + 16, 8], [io + 18, 2],
      ]
      for (const [offset, value] of changes) {
        const bad = { ...mid, bytes: mid.bytes.slice() }
        assert.notEqual(bad.bytes[i + offset], value)
        bad.bytes[i + offset] = value
        assert.throws(() => p.restore(bad), /Incompatible/, 'offset ' + offset)
        sameState(before, p.save())
      }
    }
  })
}
