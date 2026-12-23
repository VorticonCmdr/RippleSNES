import test from 'node:test'
import assert from 'node:assert/strict'
import { files, sameState } from './gsu-session.js'
import { bios, size, start, wram } from './bsx-rom.js'
import { workloads, workload } from '../lab/bsx-workloads.js'
for (const file of files) {
  test(file + ' flash commands on mapped read pages', () => {
    const rom = bios(({ read, write, dma }) => {
      write(0x0c5000, 128)
      write(0x0d5000, 128)
      write(0x0e5000, 128)
      read(0xc00000, 0)
      read(0xd00000, 1)
      write(0xc00000, 0x90)
      read(0xd00000, 2)
      write(0xc00000, 255)
      read(0xc00000, 3)
      write(0xc00000, 0x40)
      write(0xd00000, 23)
      read(0xc00000, 4)
      write(0xc00000, 255)
      read(0xc00000, 5)
      read(0xd00000, 6)
      dma(0xc00000, 12, 10, 0)
    })
    const [a, b] = [153, 154].map((v) =>
      start(file, { rom, pack: Buffer.alloc(size, 255) }, 'build/g' + v + '/probe'),
    )
    for (const p of [a, b]) {
      p.t.run(0, 0)
      assert.deepEqual([...wram(p, 0, 7)], [255, 255, 176, 255, 128, 23, 23])
      assert.equal(wram(p, 10, 1)[0], 23)
    }
    sameState(a.save(), b.save())
  })
  test(file + ' G153 and G154 workload equivalence', () => {
    for (const name of workloads) {
      const [a, b] = [153, 154].map((v) => workload(name, file, 'build/g' + v + '/probe'))
      for (let i = 0; i < 6; i++) {
        assert.deepEqual(a.t.run(i & 1, 0), b.t.run(i & 1, 0))
        assert.ok(a.video().equals(b.video()))
        sameState(a.save(), b.save())
        if (i === 2) b.restore(a.save())
      }
    }
  })
}
