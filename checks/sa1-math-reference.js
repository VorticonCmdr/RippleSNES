import assert from 'node:assert/strict'
import { buildAdapter, referencePorts } from './flight-snes9x.js'
import { files, session } from './gsu-session.js'
import { probe } from './sa1-rom.js'
import { mathPrograms } from './sa1-math-rom.js'

buildAdapter()
for (const pal of [false, true]) {
  for (const { name, rom, expected, reference } of mathPrograms(pal)) {
    const actual = [...referencePorts(rom, pal).subarray(0, expected.length)]
    assert.deepEqual(actual, reference, name)
    for (const file of files) {
      const { c, t } = session(file, rom, probe, 7)
      for (let i = 0; i < 4; ++i) t.run(0, 0)
      assert.deepEqual([...new Uint8Array(c.memory.buffer, c.wram() + 16, expected.length)], expected)
    }
    const matches = actual.filter((v, i) => v === expected[i]).length
    console.log('PASS', pal ? 'PAL' : 'NTSC', name, matches + '/' + expected.length, 'bytes match Snes9x')
  }
}
