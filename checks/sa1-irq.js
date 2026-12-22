import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { irqRom } from './sa1-irq-rom.js'
import { probe } from './sa1-rom.js'

for (const pal of [false, true]) {
  for (const bit of [0x10,0x80,0x40]) {
    const source = bit === 0x10 ? 'NMI' : bit === 0x80 ? 'IRQ' : 'timer'
    test((pal ? 'PAL ' : 'NTSC ') + source + ' handler and host response', () => {
      const { rom, expected } = irqRom(pal, bit)
      const [a, b] = files.map((file) => session(file, rom, probe, 7))
      a.t.run(0, 0)
      b.restore(a.save())
      for (let i = 0; i < 6; ++i) {
        assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
        sameState(a.save(), b.save())
        assert.deepEqual([...new Uint8Array(b.c.memory.buffer, b.c.wram() + 16, 4)], expected)
      }
    })
  }
}
