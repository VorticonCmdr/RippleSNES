import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { fixture, install, ld, jp, program, wram } from './st011-rom.js'

const root = 'build/g' + (process.env.RIPPLE_ST011 || 130) + '/probe'
const pair = fixture([
  ld(6, 0x1234),
  jp(0xbe, 1),
  0x9f,
  ld(7, 0x400),
  ld(6, 0x95),
  jp(0xbe, 5),
  jp(0x100, 6),
])
for (const pal of [false, true])
  for (const file of files) {
    test(file + ' ST011 CPU and DMA handshake PAL=' + pal, () => {
      const rom = program(pal, ({ read, write, dma }) => {
        read(0x600001, 0)
        read(0x600000, 1)
        read(0x600001, 2)
        write(0xe00000, 0x67)
        read(0x680000, 3)
        read(0x680001, 4)
        read(0x600001, 5)
        dma(0x600000, 1, 6)
        read(0x600001, 7)
      })
      const p = session(file, rom, root, 17, (c) => install(c, rom, pair))
      p.t.run(0, 0)
      assert.deepEqual([...wram(p, 0, 8)], [128, 52, 144, 52, 103, 132, 149, 4])
      const first = p.save()
      p.t.run(0, 0)
      const second = p.save()
      p.restore(first)
      p.t.run(0, 0)
      sameState(second, p.save())
    })
  }
