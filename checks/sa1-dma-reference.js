import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { probe } from './sa1-rom.js'
import { dmaRom, routes } from './sa1-dma-rom.js'

buildAdapter()
for (const pal of [false, true]) {
  for (const [route, name] of routes) {
    const { rom, expected } = dmaRom(pal, route)
    const result = referencePorts(rom, pal).subarray(0, expected.length)
    assert.deepEqual([...result], expected, name)
    for (const file of files) {
      const { c, t } = session(file, rom, probe, 7)
      for (let i = 0; i < 4; ++i) t.run(0, 0)
      assert.ok(Buffer.from(c.memory.buffer, c.wram() + 16, expected.length).equals(result))
    }
    console.log('PASS Snes9x and both Wasm builds', pal ? 'PAL' : 'NTSC', name)
  }
}
