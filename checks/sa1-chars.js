import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { offsets } from './sa1-program.js'
import { probe } from './sa1-rom.js'
import { charProgram } from './sa1-char-rom.js'

for (const pal of [false, true]) {
  for (const automatic of [true, false]) {
    for (const depth of [2, 4, 8]) {
      test((pal ? 'PAL' : 'NTSC') + (automatic ? ' CC1 ' : ' CC2 ') + depth + ' bpp VRAM', () => {
        const { rom, expected } = charProgram(pal, automatic, depth)
        const [a, b] = files.map((file) => session(file, rom, probe, 7))
        a.t.run(0, 0)
        const state = a.save(), bytes = Buffer.from(state.bytes)
        const { chars } = offsets(bytes)
        assert.equal(bytes.readUInt32LE(chars + 12), 2)
        assert.equal(bytes[chars + 27], automatic ? 3 : 0)
        b.restore(state)
        sameState(state, b.save())
        for (let i = 0; i < 3; ++i) {
          assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
          sameState(a.save(), b.save())
        }
        const actual = [...new Uint8Array(b.c.memory.buffer, b.c.wram() + 16, expected.length)]
        assert.deepEqual(actual, expected)
      })
    }
  }
}
