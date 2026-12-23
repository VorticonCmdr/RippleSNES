import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, wram } from './dsp2-rom.js'
import { scene } from './dsp2-scene.js'
import { cartridge } from './cartridge.js'

function boundary() {
  return program(true, ({ rom, write, read, dma }) => {
    write(0x420d, 1)
    for (let i = 0; i < 8192; i++) rom[0x9000 + i] = (i ^ (i >> 7)) & 255
    write(0x700000, 0x71)
    dma(0x819fff, 2, 0x10000, 0)
    dma(0x01ffff, 2, 0x10002, 0)
    dma(0xbfbfff, 2, 0x10004, 0)
    read(0xf08000, 0x10006)
    write(0x2100, 128)
    write(0x2115, 128)
    write(0x2116, 0, 2)
    dma(0x819000, 8192, 0, 1, 0x18)
    dma(0x01afff, 8192, 0, 17, 0x18)
    dma(0x9fff00, 512, 0, 1, 0x18)
    write(0x208000, 1)
    write(0x208000, 0x55)
  })
}

for (const file of files)
  for (const mode of ['bitmap', 'dma', 'poll', 'play', 'audio', 'boundary'])
    test(file + ' G88/G89 ' + mode, () => {
      const rom = mode === 'boundary' ? boundary() : scene(mode)
      const [a, b] = ['g88', 'site'].map((dir) => session(file, rom, 'build/g89/' + dir, 12))
      let sound = false
      for (let i = 0; i < (mode === 'boundary' ? 3 : 130); i++) {
        const pad = (i >> 4) & 1
        const pcm = a.t.run(pad, 0)
        sound ||= pcm.some(Boolean)
        assert.deepEqual(b.t.run(pad, 0), pcm)
        assert.ok(a.video().equals(b.video()))
        assert.ok(wram(a, 0, 131072).equals(wram(b, 0, 131072)))
        if (i === 60) {
          sameState(a.save(), b.save())
          b.restore(a.save())
        }
      }
      sameState(a.save(), b.save())
      if (mode === 'audio') assert.ok(sound)
      if (mode === 'boundary') {
        assert.deepEqual([...wram(b, 0x10000, 7)], [224, 32, 0, 0, 128, 132, 0x71])
        b.restore(a.save())
        const plain = cartridge(3)
        for (const p of [a, b]) {
          assert.equal(p.load(plain), 3)
          p.c.run_frame(1, 0)
        }
        sameState(a.save(), b.save())
      }
    })
