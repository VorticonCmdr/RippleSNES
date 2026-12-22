import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { probe } from './sa1-rom.js'
import { irqRom } from './sa1-irq-rom.js'

buildAdapter()
for (const pal of [false, true]) {
  for (const bit of [0x10,0x80,0x40]) {
    const { rom, expected } = irqRom(pal, bit)
    const result = referencePorts(rom, pal).subarray(0, expected.length)
    assert.deepEqual([...result], expected)
    for (const file of files) {
      const { c, t } = session(file, rom, probe, 7)
      for (let i = 0; i < 4; ++i) t.run(0, 0)
      assert.ok(Buffer.from(c.memory.buffer, c.wram() + 16, expected.length).equals(result))
    }
    console.log('PASS Snes9x and both Wasm builds', pal ? 'PAL' : 'NTSC', 'source', bit.toString(16))
  }
}
