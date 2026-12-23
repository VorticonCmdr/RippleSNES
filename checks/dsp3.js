import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { image, program, probe, control, data, status, wram, ram, battery } from './dsp3-rom.js'
import { cartridge } from './cartridge.js'
import { image as dsp1, layouts } from './dsp1-rom.js'
import { image as dsp2 } from './dsp2-rom.js'
import { image as dsp4 } from './dsp4-rom.js'
import { boardName } from '../web/loader.js'
for (const file of files) {
  test(file + ' DSP-3 admission', () => {
    const base = session(file, cartridge(), control, 1)
    assert.equal(base.load(image()), 0)
    assert.equal(boardName(base.c.cartridge_board()), 'DSP-3')
    const p = session(file, image(), probe, 16)
    assert.equal(p.c.battery_size(), 8192)
    p.t.run(0, 0)
    const saved = p.save()
    for (const [offset, v] of [
      [21, 49],
      [22, 3],
      [23, 9],
      [23, 11],
      [24, 0],
      [26, 0],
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
    sameState(saved, p.save())
    for (const layout of layouts) assert.equal(p.load(dsp1(layout)), 6)
    assert.equal(p.load(dsp2()), 12)
    assert.equal(p.load(dsp4()), 15)
    assert.equal(p.load(cartridge()), 1)
    assert.equal(p.load(image()), 16)
    assert.ok(battery(p).every((v) => !v))
  })
  for (const pal of [true, false])
    test(file + ' DSP-3 mirrors PAL=' + pal, () => {
      const rom = program(pal, (h) => {
        const { write, read, dma, rom } = h
        rom[rom.length - 1] = 91
        write(0x7e8000, 33)
        write(0x7f0000, 34)
        write(0x9fffff, 42)
        write(0xbfc000, 55)
        write(ram, 65)
        write(0xff7fff, 94)
        for (const [i, a] of [
          0x808000,
          0x1fffff,
          0x9fffff,
          0x7e8000,
          0x7f0000,
          0x408000,
          0x207fff,
          data,
          0x3fbfff,
          0xa08000,
          status,
          0xbfffff,
          0x7d2000,
          0xf06000,
          0x701fff,
        ].entries())
          read(a, 16 + i)
        dma(0x20bffe, 4, 32, 0)
        dma(0x9fffff, 2, 36, 0)
        dma(0x701fff, 2, 38, 0)
      })
      const p = session(file, Buffer.concat([Buffer.alloc(512), rom]), probe, 16)
      p.t.run(0, 0)
      assert.equal(p.c.is_pal(), +pal)
      assert.deepEqual(
        [...wram(p, 16, 15)],
        [120, 91, 91, 33, 34, 64, 32, 128, 128, 128, 132, 132, 65, 65, 94],
      )
      assert.deepEqual([...wram(p, 32, 8)], [128, 128, 132, 132, 91, 0, 94, 65])
      p.c.reset()
      assert.equal(battery(p)[8191], 94)
      assert.equal(p.load(image()), 16)
      assert.ok(battery(p).every((v) => !v))
    })
}
