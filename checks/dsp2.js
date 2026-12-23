import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { image as dsp1, layouts } from './dsp1-rom.js'
import { image, program, data, status, stage, probe, control, wram } from './dsp2-rom.js'
import { boardName } from '../web/loader.js'

for (const file of files) {
  test(file + ' DSP-2 layout, replacement and rejected candidates', () => {
    const old = session(file, dsp1(layouts[0]), control, 6)
    assert.equal(old.load(image()), 0)
    assert.equal(boardName(old.c.cartridge_board()), 'DSP-2')
    const p = session(file, Buffer.concat([Buffer.alloc(512), image()]), probe, 12)
    assert.equal(p.c.battery_size(), 32768)
    p.t.run(0, 0)
    const snap = p.save()
    for (const [field, value] of [[21, 0x30], [22, 3], [23, 9], [24, 0], [24, 3], [28, 0], [61, 0]]) {
      const bad = image()
      bad[0x7fc0 + field] = value
      assert.equal(p.load(bad), 0)
    }
    const tie = image()
    tie.copy(tie, 0x8000, 0, 0x8000)
    tie[0xffd5] = 0x21
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image().subarray(0, -32768)), 0)
    sameState(snap, p.save())
    for (const layout of layouts) assert.equal(p.load(dsp1(layout)), 6)
    assert.equal(p.load(image()), 12)
    assert.equal(p.c.battery_buffer() > 0, true)
  })
  for (const pal of [false, true]) test(file + ' DSP-2 bus PAL=' + pal, () => {
    const rom = program(pal, ({ rom, read, write, dma }) => {
      rom[0xfffff] = 0x77
      write(0x700000, 17)
      write(0xffffff, 18)
      write(0x7e8000, 19)
      write(0x7fffff, 20)
      write(0x206000, 3)
      write(0xbfffff, 4)
      for (const [i, a] of [0x808000, 0x9fffff, 0x1fffff, 0xf08000, 0x7d7fff,
        0x7e8000, 0x7fffff, 0x206000, 0xbf6fff, 0x3f7fff, 0x408000, status, 0xbfffff].entries())
        read(a, 16 + i)
      dma(0xbfbfff, 2, 32, 0)
      write(data, 3)
      if (stage === 83) {
        write(0xbfbfff, 6)
        read(0x3fc000, 34)
        read(0xa08000, 35)
      }
    })
    const p = session(file, rom, probe, 12)
    assert.equal(p.c.is_pal(), +pal)
    p.t.run(0, 0)
    assert.deepEqual([...wram(p, 16, 13)], [120,119,119,17,18,19,20,32,191,63,64,132,132])
    assert.deepEqual([...wram(p, 32, 2)], [128,132])
    if (stage === 83) assert.deepEqual([...wram(p, 34, 2)], [4,3])
    p.c.reset()
    assert.equal(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 32768)[32767], 18)
  })
}
