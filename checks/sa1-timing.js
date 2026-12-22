import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { image, probe } from './sa1-rom.js'
import { entries, expected, program, cpuState } from './sa1-program.js'

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  for (const entry of entries) {
    test(region + ' concurrent mailbox from ' + entry.toString(16), () => {
      for (const stop of [0xcb, 0xdb]) {
        const rom = program(entry, pal, stop)
        const states = files.map((file) => {
          const p = session(file, rom, probe, 7)
          assert.equal(p.c.step_sa1, undefined)
          p.t.run(0, 0)
          assert.deepEqual([...new Uint8Array(p.c.memory.buffer, p.c.wram() + 16, expected.length)], expected)
          const state = p.save()
          const regs = cpuState(state)
          assert.equal(regs.waiting, +(stop === 0xcb))
          assert.equal(regs.stopped, +(stop === 0xdb))
          return state
        })
        sameState(...states)
      }
    })
  }
  test(region + ' restore on another build during an active instruction', () => {
    const rom = image(pal)
    rom.set([0xa9,0x90,0x8d,4,0x22, 0x9c,0,0x22, 0x80,0xfe])
    // Enable private BW-RAM, then repeatedly read and increment a byte.
    rom.set([0xa9,0x80,0x8d,0x27,0x22, 0xee,0,0x60, 0x80,0xfb], 0x1000)
    const [a, b] = files.map((file) => session(file, rom, probe, 7))
    let state, partial = false
    for (let i = 0; i < 8 && !partial; ++i) {
      a.t.run(0, 0)
      state = a.save()
      const bytes = Buffer.from(state.bytes)
      const timing = bytes.readUInt32LE(8) - 2067 - 47 - (bytes.readUInt32LE(25) >= 4 ? 32 : 0)
      partial = bytes[timing + 29] > 0
    }
    assert.ok(partial)
    assert.ok(cpuState(state).pc >= 0x9005)
    b.restore(state)
    sameState(state, b.save())
    for (let i = 0; i < 8; ++i) {
      assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
      assert.ok(a.video().equals(b.video()))
      sameState(a.save(), b.save())
    }
  })
}
