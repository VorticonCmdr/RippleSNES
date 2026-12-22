import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { layouts, portRom, portReport } from './dsp1-rom.js'
import { files, session } from './gsu-session.js'

buildAdapter()
for (const layout of layouts) {
  for (const pal of [false, true]) {
    const rom = portRom(layout, pal)
    const expected = portReport(layout, false)
    const ref = referencePorts(rom, pal).subarray(0, expected.length)
    assert.deepEqual(ref, expected)
    for (const file of files) {
      const { c, t } = session(file, rom, undefined, 6)
      for (let i = 0; i < 4; ++i) t.run(0, 0)
      assert.equal(c.is_pal(), Number(pal))
      const report = Buffer.from(c.memory.buffer, c.wram() + 16, expected.length)
      assert.deepEqual(report, portReport(layout, true))
      // Status observations were checked against each device above.
      // Compare the actual result bytes and SRAM echoes directly.
      for (const [i, value] of ref.entries())
        if (![0, 1, 3, 25].includes(i)) assert.equal(report[i], value)
    }
    console.log('PASS Snes9x and both Wasm builds', layout.model, layout.ram, pal ? 'PAL' : 'NTSC')
  }
}
