import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { offsets } from './sa1-program.js'
import { activeMath, mathPrograms } from './sa1-math-rom.js'
import { probe } from './sa1-rom.js'

for (const pal of [false, true]) {
  const region = pal ? 'PAL' : 'NTSC'
  for (const { name, rom, expected } of mathPrograms(pal)) {
    test(region + ' ' + name, () => {
      const states = files.map((file) => {
        const p = session(file, rom, probe, 7)
        p.t.run(0, 0)
        assert.deepEqual([...new Uint8Array(p.c.memory.buffer, p.c.wram() + 16, expected.length)], expected)
        return p.save()
      })
      sameState(...states)
    })
  }
  test(region + ' exchange in-flight arithmetic and bitstream saves', () => {
    const rom = activeMath(pal)
    const [a, b] = files.map((file) => session(file, rom, probe, 7))
    let arithmetic = false, window = false
    for (let i = 0; i < 60 && !(arithmetic && window); ++i) {
      a.t.run(0, 0)
      const state = a.save(), bytes = Buffer.from(state.bytes)
      const { math } = offsets(bytes)
      const done = bytes.readBigUInt64LE(math)
      const ready = bytes.readBigUInt64LE(math + 8)
      if ((!arithmetic && done) || (!window && ready)) {
        arithmetic ||= !!done
        window ||= !!ready
        b.restore(state)
        sameState(state, b.save())
        for (let j = 0; j < 3; ++j) {
          assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
          sameState(a.save(), b.save())
        }
      }
    }
    assert.ok(arithmetic && window)
  })
}
