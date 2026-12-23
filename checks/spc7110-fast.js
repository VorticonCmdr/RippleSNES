import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { host, wram } from './spc7110-rom.js'
import { data } from './spc7110-trace.js'
import { scene } from './spc7110-scene.js'

function pair(file, rom, trial) {
  return ['g75', trial].map((path) =>
    session(file, rom, (process.env.RIPPLE_G76_ROOT || 'build/g76') + '/' + path, 10),
  )
}
function run([a, b], n) {
  for (let i = 0; i < n; i++) {
    const pad = (i >> 2) & 1
    assert.deepEqual(a.t.run(pad, 0), b.t.run(pad, 0))
    assert.ok(a.video().equals(b.video()))
    assert.ok(wram(a, 0, 131072).equals(wram(b, 0, 131072)))
  }
  sameState(a.save(), b.save())
}

for (const f of files)
  for (const trial of ['site', 'both', 'colors']) {
    test(f + ' ' + trial + ' G75 and G76 frame, audio, WRAM and state equivalence', () => {
      for (const mode of ['load', 'play', 'rom', 'ports', 'decode', 'dma', 'audio']) {
        const both = pair(f, scene(4, mode), trial)
        run(both, 70)
        const save = both[0].save()
        both[1].c.reset()
        both[1].restore(save)
        run(both, 3)
      }
    })
    test(f + ' ' + trial + ' G75 and G76 long streams and remapped pages', () => {
      for (const mode of [0, 1, 2]) {
        const rom = host(4, false, ({ rom, write, read, dma, code }) => {
          for (let i = 1; i <= 4; i++) {
            rom.set(data, i << 20)
            rom[(i << 20) + 0x9234] = i
          }
          rom.set([mode, 0, 0, 4], 1 << 20)
          write(0x4834, 2)
          write(0x4831, 3)
          write(0x4832, 4)
          write(0x4804, 0)
          write(0x480b, 3)
          write(0x4807, 3)
          write(0x4805, 17, 2)
          dma(0x500000, 65535, 0x10000)
          const loop = 0x8000 + code.length
          for (const [i, a] of [0x109234, 0x909234, 0xd09234, 0xe09234].entries()) read(a, i)
          code.push(0x4c, loop & 255, loop >> 8)
        })
        const both = pair(f, rom, trial)
        run(both, 4)
        assert.deepEqual([...wram(both[1], 0, 4)], [4, 4, 4, 0])
        const state = both[0].save()
        both[1].c.reset()
        both[1].restore(state)
        run(both, 2)
      }
    })
  }
