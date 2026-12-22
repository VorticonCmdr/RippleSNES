import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { probe } from './sa1-rom.js'
import { charProgram } from './sa1-char-rom.js'

buildAdapter()
for (const pal of [false, true]) {
  for (const automatic of [true, false]) {
    for (const depth of [2, 4, 8]) {
      const { rom, expected } = charProgram(pal, automatic, depth)
      const reference = []
      for (let offset = 0; offset < expected.length; offset += 32)
        reference.push(...referencePorts(charProgram(pal, automatic, depth, offset).rom, pal))
      assert.deepEqual(reference, expected)
      for (const file of files) {
        const { c, t } = session(file, rom, probe, 7)
        for (let i = 0; i < 4; ++i) t.run(0, 0)
        assert.deepEqual([...new Uint8Array(c.memory.buffer, c.wram() + 16, expected.length)], reference)
      }
      console.log('PASS Snes9x and both Wasm builds', pal ? 'PAL' : 'NTSC', automatic ? 'CC1' : 'CC2',
        depth, 'bpp,', reference.length, 'VRAM bytes')
    }
  }
}
