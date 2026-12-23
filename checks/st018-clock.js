import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { start, echo, wram } from './st018-rom.js'

for (const file of files)
  for (const pal of [true, false])
    test(file + ' ST018 clock and DMA PAL=' + pal, () => {
      const p = start(file, echo(pal))
      p.t.run(0, 0)
      assert.deepEqual([...wram(p, 0, 6)], [0, 133, 192, 132, 0, 128])
      const first = p.save()
      p.t.run(0, 0)
      const later = p.save()
      p.restore(first)
      p.t.run(0, 0)
      sameState(later, p.save())
    })
