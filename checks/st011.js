import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { probe, control, image, program, wram } from './st011-rom.js'
import { image as st010, battery } from './st010-rom.js'
import { boardName } from '../web/loader.js'

for (const file of files) {
  test(file + ' ST011 admission and swaps', () => {
    const old = session(file, cartridge(), control, 1)
    const before = old.save()
    assert.equal(old.load(image()), 0)
    assert.equal(boardName(old.c.cartridge_board()), 'ST011')
    sameState(before, old.save())
    const p = session(file, Buffer.concat([Buffer.alloc(512), image()]), probe, 17)
    assert.equal(p.c.battery_size(), 4096)
    p.t.run(0, 0)
    const saved = p.save()
    for (const [i, v] of [
      [21, 32],
      [22, 245],
      [23, 10],
      [23, 8],
      [24, 3],
      [28, 0],
      [61, 127],
    ]) {
      const bad = image()
      bad[0x7fc0 + i] = v
      assert.equal(p.load(bad), 0)
      if (i === 22) assert.equal(boardName(p.c.cartridge_board()), 'ST018')
    }
    const tie = image()
    tie.copy(tie, 32768, 0, 32768)
    tie[0xffd5] = 49
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image().subarray(0, -32768)), 0)
    assert.equal(p.load(Buffer.concat([image(), Buffer.alloc(32768)])), 0)
    sameState(saved, p.save())
    assert.equal(p.load(st010()), 14)
    assert.equal(p.load(cartridge()), 1)
    assert.equal(p.c.battery_size(), 0)
  })
  for (const pal of [false, true])
    test(file + ' ST011 bus PAL=' + pal, () => {
      const rom = program(pal, ({ rom, read, write, dma }) => {
        rom[0x7ffff] = 101
        rom[8 << 15] = 91
        write(0x680000, 0x3412, 2)
        write(0xe87fff, 85)
        write(0x7e8000, 39)
        write(0x7f0000, 40)
        write(0x700000, 1)
        write(0xffffff, 1)
        for (const [i, a] of [
          0x808000, 0xffffff, 0x7e8000, 0x7f0000, 0x6f7000, 0xef2001, 0x681fff, 0x700000, 0xf00000,
          0x604000, 0xe73fff, 0x600001,
        ].entries())
          read(a, 16 + i)
        dma(0x680fff, 3, 28, 0)
        dma(0x687fff, 2, 31, 0)
      })
      const p = session(file, rom, probe, 17)
      assert.equal(p.c.is_pal(), +pal)
      p.t.run(0, 0)
      assert.deepEqual(
        [...wram(p, 16, 17)],
        [120, 101, 39, 40, 18, 52, 85, 112, 240, 96, 0, 0, 85, 18, 52, 85, 91],
      )
      p.c.reset()
      assert.equal(battery(p)[4095], 85)
      assert.equal(p.load(image()), 17)
      assert.ok(battery(p).every((x) => !x))
    })
}
