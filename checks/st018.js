import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { image, probe, program, wram } from './st018-rom.js'
import { image as st010 } from './st010-rom.js'
import { image as st011, install, fixture } from './st011-rom.js'
import { image as spc } from './spc7110-rom.js'
import { boardName } from '../web/loader.js'

for (const file of files) {
  test(file + ' ST018 header, overlap and safe replacement', () => {
    for (const root of ['build/g134/g124', 'build/g135/g134']) {
      const old = session(file, cartridge(), root, 1)
      const before = old.save()
      assert.equal(old.load(image()), 0)
      assert.equal(boardName(old.c.cartridge_board()), 'ST018')
      sameState(before, old.save())
    }
    const p = session(file, Buffer.concat([Buffer.alloc(512), image()]), probe, 18)
    p.t.run(0, 0)
    const saved = p.save()
    for (const [i, v] of [
      [-1, 1],
      [21, 32],
      [22, 246],
      [23, 10],
      [24, 2],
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
    assert.equal(p.load(Buffer.concat([image(), Buffer.alloc(163840)])), 0)
    sameState(saved, p.save())
    assert.equal(p.load(st010()), 14)
    assert.equal(install(p.c, st011(), fixture()), 17)
    assert.equal(p.load(spc()), 10)
    assert.equal(p.load(image()), 18)
    assert.equal(p.c.battery_size(), 8192)
    assert.equal(p.load(cartridge()), 1)
    assert.equal(p.c.battery_size(), 0)
  })
  for (const pal of [true, false])
    test(file + ' ST018 bus PAL=' + pal, () => {
      const rom = program(pal, ({ rom, read, write, dma }) => {
        rom[0x7ffff] = 111
        read(0x003804, 0)
        write(0x700000, 0x12)
        write(0xf01000, 0x34)
        write(0xff9fff, 0x56)
        write(0x7e8000, 0x78)
        write(0x7f0000, 0x9a)
        for (const [i, a] of [
          0xbf38ff, 0x003900, 0x808000, 0xc00000, 0xef7fff, 0x6fffff, 0x7d8000, 0xff9000, 0x701fff,
          0x7e8000, 0x7f0000,
        ].entries())
          read(a, 1 + i)
        dma(0x701fff, 2, 12, 0)
        dma(0x703fff, 2, 14, 0)
      })
      const p = session(file, rom, probe, 18)
      p.t.run(0, 0)
      assert.equal(p.c.st018_first(), 0x3804)
      assert.deepEqual(
        [...wram(p, 0, 16)],
        [0, 0, 0, 120, 120, 111, 111, 18, 52, 86, 120, 154, 86, 18, 86, 18],
      )
      p.c.reset()
      assert.equal(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 8192)[4096], 52)
    })
}
