import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { image, program, probe, control, wram } from './obc1-rom.js'
import { boardName } from '../web/loader.js'

for (const file of files) {
  test(file + ' OBC-1 detection and rejection', () => {
    const plain = image(false, true)
    const old = session(file, plain, control, 1)
    assert.equal(old.load(image()), 0)
    assert.equal(boardName(old.c.cartridge_board()), 'OBC1')
    const p = session(file, Buffer.concat([Buffer.alloc(512), image()]), probe, 13)
    p.t.run(0, 0)
    const snap = p.save()
    for (const [field, value] of [
      [21, 32],
      [22, 36],
      [23, 10],
      [24, 4],
      [28, 0],
      [61, 127],
    ]) {
      const bad = image()
      bad[0x7fc0 + field] = value
      assert.equal(p.load(bad), 0)
    }
    const tie = image()
    tie.copy(tie, 0x8000, 0, 0x8000)
    tie[0xffd5] = 0x31
    assert.equal(p.load(tie), 0)
    assert.equal(p.load(image().subarray(0, -32768)), 0)
    sameState(snap, p.save())
    assert.equal(p.load(plain), 1)
    assert.equal(p.c.battery_size(), 0)
    assert.equal(p.load(image()), 13)
    assert.equal(p.c.battery_size(), 8192)
  })
  for (const pal of [false, true])
    test(file + ' OBC-1 bus PAL=' + pal, () => {
      const rom = program(pal, ({ rom, write, read, dma }) => {
        rom[0x1fffff] = 0x6a
        write(0x006000, 0x55)
        write(0xf1ffff, 0xbb)
        write(0x7e6000, 0x77)
        write(0x7fffff, 0x88)
        write(0xbfffff, 0x99)
        write(0x726000, 1)
        for (const [i, a] of [
          0x808000, 0x3fffff, 0xbfffff, 0x806000, 0x706000, 0xf0e000, 0x717fff, 0x7e6000, 0x7fffff,
          0x726000, 0x408000, 0x700000,
        ].entries())
          read(a, 16 + i)
        dma(0xbf7fff, 2, 28, 0)
      })
      const p = session(file, rom, probe, 13)
      assert.equal(p.c.is_pal(), +pal)
      p.t.run(0, 0)
      assert.deepEqual(
        [...wram(p, 16, 14)],
        [120, 106, 106, 85, 85, 85, 187, 119, 136, 114, 64, 112, 187, 0],
      )
      p.c.reset()
      assert.equal(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 8192)[8191], 187)
      assert.equal(p.load(image()), 13)
      assert.ok(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 8192).every((v) => !v))
    })
}
