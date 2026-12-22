import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { offsets } from './sa1-program.js'
import { probe } from './sa1-rom.js'
import { dmaRom, routes } from './sa1-dma-rom.js'

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  for (const [route, name] of routes) {
    test(region + ' DMA ' + name, () => {
      const { rom, expected } = dmaRom(pal, route)
      const states = files.map((file) => {
        const p = session(file, rom, probe, 7)
        p.t.run(0, 0)
        assert.deepEqual([...new Uint8Array(p.c.memory.buffer, p.c.wram() + 16, expected.length)], expected)
        return p.save()
      })
      sameState(...states)
    })
  }
  test(region + ' save and resume active ROM to BW-RAM DMA', () => {
    const { rom } = dmaRom(pal, 4, true)
    const [a, b] = files.map((file) => session(file, rom, probe, 7))
    a.t.run(0, 0)
    const state = a.save(), bytes = Buffer.from(state.bytes)
    const { dma } = offsets(bytes)
    const remaining = bytes.readUInt16LE(dma + 26)
    assert.ok(bytes.readBigUInt64LE(dma) && remaining > 0 && remaining < 65535)
    assert.equal(bytes.readUInt32LE(dma + 16), 0xc20000 + 65535 - remaining)
    b.restore(state)
    sameState(state, b.save())
    for (let i = 0; i < 8; ++i) {
      assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
      assert.ok(a.video().equals(b.video()))
      sameState(a.save(), b.save())
    }
    const after = Buffer.from(a.save().bytes)
    assert.notEqual(after.readUInt16LE(dma + 26), remaining)
  })
}
