import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { scene, start } from './st011-scene.js'
import { jp, ld, fixture } from './st011-rom.js'
import { battery } from './st010-rom.js'

for (const pal of [true, false])
  for (const file of files) {
    test(file + ' ST011 G133/G134 PAL=' + pal, () => {
      const active = scene(pal)
      const mixed = scene(pal)
      // Request followed by a wait, then a loop with changing accumulator,
      // a multiply and branches that must not be coalesced.
      mixed.pair = fixture([
        ld(6, 0x3456),
        jp(0xbe, 1),
        ld(13, 0x8000),
        0x09001a,
        0x25001f,
        jp(0x100, 3),
      ])
      for (const s of [active, mixed]) {
        const [a, b] = [133, 134].map((v) => start(file, s, 'build/g' + v + '/probe'))
        for (let i = 0; i < 16; i++) {
          const pad = +(i === 5)
          assert.deepEqual(a.t.run(pad, 0), b.t.run(pad, 0))
          assert.ok(a.video().equals(b.video()))
          assert.ok(battery(a).equals(battery(b)))
          sameState(a.save(), b.save())
          if (i === 2 || i === 10) b.restore(a.save())
        }
      }
    })
  }
