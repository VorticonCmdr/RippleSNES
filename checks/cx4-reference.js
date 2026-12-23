import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { probe, program, report } from './cx4-rom.js'

buildAdapter()
for (const pal of [false, true]) {
  for (const split of [false, true]) {
    const { rom, expected } = program(pal, split)
    const reference = [...referencePorts(rom, pal).subarray(0, expected.length)]
    // Snes9x maps all ROM banks at reset and treats aliases as separate bytes.
    const flat = expected.slice(0, -3).concat(0x31, 0x37, 0x33)
    flat[0] = 33
    assert.deepEqual(reference, flat)
    for (const file of files) {
      const { c } = session(file, rom, probe, 8)
      for (let i = 0; i < 4; ++i) c.run_frame(0, 0)
      assert.deepEqual(report(c, expected.length), expected)
    }
    const matches = reference.filter((v, i) => v === expected[i]).length
    console.log('PASS Snes9x and both Wasm builds', pal ? 'PAL' : 'NTSC', split ? 'split' : 'single',
      matches + '/' + expected.length, 'matching bytes')
  }
}
