import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { stage, probe, control, image, program, wram, battery, request } from './st010-rom.js'
import { boardName } from '../web/loader.js'
for (const file of files) {
  test(file + ' ST010 admission', () => {
    const old = session(file, cartridge(), control, 1)
    assert.equal(old.load(image()), 0)
    assert.equal(boardName(old.c.cartridge_board()), 'ST010')
    const p = session(file, Buffer.concat([Buffer.alloc(512), image()]), probe, 14)
    p.t.run(0, 0)
    const saved = p.save()
    for (const [i, v] of [
      [21, 32],
      [22, 245],
      [23, 9],
      [23, 11],
      [24, 3],
      [28, 0],
      [61, 127],
    ]) {
      const bad = image()
      bad[0x7fc0 + i] = v
      assert.equal(p.load(bad), 0)
    }
    const tie = image()
    tie.copy(tie, 32768, 0, 32768)
    tie[0xffd5] = 49
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image().subarray(0, -32768)), 0)
    const shogi = image().subarray(0, 524288)
    shogi[0x7fd7] = 9
    assert.equal(p.load(shogi), 0)
    assert.equal(boardName(p.c.cartridge_board()), 'ST011')
    sameState(saved, p.save())
    assert.equal(p.load(cartridge()), 1)
    assert.equal(p.c.battery_size(), 0)
    assert.equal(p.load(image()), 14)
    assert.equal(p.c.battery_size(), 4096)
  })
  for (const pal of [true, false])
    test(file + ' ST010 memory PAL=' + pal, () => {
      const rom = program(pal, (h) => {
        const { rom, read, write, dma } = h
        rom[0xfffff] = 0x65
        write(0x680000, 0x3412, 2)
        write(0xe87fff, 0x55)
        write(0x7e8000, 0x27)
        write(0x7f0000, 0x28)
        write(0x700000, 1)
        write(0xff8000, 1)
        for (const [i, a] of [
          0x808000, 0xffffff, 0x7e8000, 0x7f0000, 0x6f7000, 0xef2001, 0x681fff, 0x700000, 0xf00000,
          0x604000, 0xe73fff, 0x600001,
        ].entries())
          read(a, 16 + i)
        dma(0x680fff, 3, 28, 0)
        dma(0x687fff, 2, 31, 0)
        write(0x600000, 0)
        request(h, 6, false)
      })
      const p = session(file, rom, probe, 14)
      assert.equal(p.c.is_pal(), +pal)
      p.t.run(0, 0)
      assert.deepEqual(
        [...wram(p, 16, 17)],
        [120, 101, 39, 40, 18, 52, 85, 112, 240, 96, 128, 128, 85, 18, 52, 85, rom[8 << 15]],
      )
      if (stage === 99 || stage === 103) {
        const t = Buffer.from(p.c.memory.buffer, p.c.st010_trace(), 34)
        assert.equal(t.readUInt32LE(8), 0x680021)
        assert.deepEqual([...t.slice(32)], [6, 128])
      }
      p.c.reset()
      assert.equal(battery(p)[4095], 85)
      assert.equal(p.load(image()), 14)
      assert.ok(battery(p).every((x) => !x))
    })
}
