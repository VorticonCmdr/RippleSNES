import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { image, program, probe, control, data, status, wram, stage, words } from './dsp4-rom.js'
import { cartridge } from './cartridge.js'
import { image as dsp1, layouts } from './dsp1-rom.js'
import { image as dsp2 } from './dsp2-rom.js'
import { boardName } from '../web/loader.js'
for (const file of files) {
  test(file + ' DSP-4 admission', () => {
    const base = session(file, cartridge(), control, 1)
    assert.equal(base.load(image()), 0)
    assert.equal(boardName(base.c.cartridge_board()), 'DSP-4')
    const p = session(file, image(), probe, 15)
    assert.equal(p.c.battery_size(), 0)
    p.t.run(0, 0)
    const saved = p.save()
    for (const [offset, v] of [
      [21, 49],
      [22, 5],
      [23, 9],
      [23, 11],
      [24, 3],
      [28, 0],
      [61, 127],
    ]) {
      const bad = image()
      bad[0x7fc0 + offset] = v
      assert.equal(p.load(bad), 0)
    }
    const ambiguous = image()
    ambiguous.copy(ambiguous, 32768, 0, 32768)
    ambiguous[0xffd5] = 49
    assert.equal(p.load(ambiguous), 0)
    assert.equal(p.load(image().subarray(0, -32768)), 0)
    const three = image()
    three[0x7fd6] = 5
    three[0x7fda] = 178
    assert.equal(p.load(three), 0)
    assert.equal(boardName(p.c.cartridge_board()), 'DSP-3')
    sameState(saved, p.save())
    for (const layout of layouts) assert.equal(p.load(dsp1(layout)), 6)
    assert.equal(p.load(dsp2()), 12)
    assert.equal(p.load(cartridge()), 1)
    assert.equal(p.load(image()), 15)
  })
  for (const pal of [true, false])
    test(file + ' DSP-4 port mirrors PAL=' + pal, () => {
      const rom = program(pal, (h) => {
        const { rom, read, write, dma } = h
        rom[rom.length - 1] = 91
        write(0x7e8000, 33)
        write(0x7f0000, 34)
        write(0x9fffff, 42)
        write(0xbfc000, 55)
        for (const [i, a] of [
          0x808000,
          0x1fffff,
          0x9fffff,
          0x7e8000,
          0x7f0000,
          0x208000,
          0xaf8000,
          0x307fff,
          0x408000,
          0x700000,
          data,
          0x3fbfff,
          0xb08000,
          status,
          0xbfffff,
        ].entries())
          read(a, 16 + i)
        dma(0x30bffe, 4, 32, 0)
        dma(0x9fffff, 2, 36, 0)
        words(h, 0)
      })
      const p = session(file, Buffer.concat([Buffer.alloc(512), rom]), probe, 15)
      p.t.run(0, 0)
      assert.equal(p.c.is_pal(), +pal)
      assert.deepEqual(
        [...wram(p, 16, 15)],
        [120, 91, 91, 33, 34, 32, 175, 48, 64, 112, 255, 255, 255, 128, 128],
      )
      assert.deepEqual([...wram(p, 32, 6)], [255, 255, 128, 128, 91, 0])
      if (stage === 106) {
        const b = Buffer.from(p.c.memory.buffer, p.c.dsp4_trace(), 32)
        assert.equal(b.readUInt32LE(8), data)
        assert.equal(b.readUInt32LE(12), data + 1)
      }
    })
}
