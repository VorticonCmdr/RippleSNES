import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { entries, expected, program } from './sa1-program.js'
import { files, session } from './gsu-session.js'

buildAdapter()
for (const pal of [false, true]) {
  for (const entry of entries) {
    const rom = program(entry, pal)
    const result = referencePorts(rom, pal).subarray(0, expected.length)
    assert.deepEqual([...result], expected)
    for (const file of files) {
      const root = process.env.RIPPLE_SA1_PROBE || 'build/g44'
      const { c, t } = session(file, rom, root + '/probe', 7)
      t.run(0, 0)
      if (root === 'build/g44') for (let i = 0; i < 100; ++i) {
        if (c.step_sa1() === 1) break
      }
      for (let i = 0; i < 3; ++i) t.run(0, 0)
      const actual = Buffer.from(c.memory.buffer, c.wram() + 16, expected.length)
      assert.ok(actual.equals(result))
    }
    console.log('PASS Snes9x and both Wasm builds', pal ? 'PAL' : 'NTSC', entry.toString(16))
  }
}
