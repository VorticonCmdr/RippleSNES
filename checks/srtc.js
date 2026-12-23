import assert from 'node:assert/strict'
import test from 'node:test'
import { files, session, sameState } from './gsu-session.js'
import { boardName } from '../web/loader.js'
import { cartridge } from './cartridge.js'
import { image, program, wram, probe, control } from './srtc-rom.js'

for (const file of files) {
  test(file + ' Sharp header and replacement', () => {
    const plain = cartridge(3)
    const old = session(file, plain, control, 3),
      p = session(file, plain, probe, 3)
    const rom = image()
    assert.equal(old.load(rom), 0)
    assert.equal(boardName(old.c.cartridge_board()), 'S-RTC')
    assert.equal(p.load(Buffer.concat([Buffer.alloc(512), rom])), 11)
    assert.equal(p.c.battery_size(), 8192)
    p.c.run_frame(0, 0)
    const save = p.save()
    for (const [field, bad] of [
      [21, 0x31],
      [22, 0x56],
      [23, 12],
      [24, 4],
      [28, 0],
      [61, 0],
    ]) {
      const i = 0x40ffc0 + field,
        before = rom[i]
      rom[i] = bad
      assert.equal(p.load(rom), 0)
      rom[i] = before
    }
    assert.equal(p.load(rom.subarray(0, -32768)), 0)
    rom.copy(rom, 0xffc0, 0x40ffc0, 0x410000)
    rom[0x8000] = 0x78
    assert.equal(p.load(rom), 0)
    sameState(save, p.save())
    assert.equal(p.load(plain), 3)
    for (const q of [old, p]) q.c.run_frame(1, 0)
    sameState(old.save(), p.save())
    assert.equal(p.c.battery_size(), 0)
  })
  test(file + ' Sharp reset vector, ROM boundaries, mirrors, SRAM and WRAM', () => {
    const rom = program(true, ({ rom, write, read }) => {
      for (const [offset, v] of [
        [0, 1],
        [0x3fffff, 2],
        [0x400000, 3],
        [0x4fffff, 4],
        [0x9234, 5],
        [0x409234, 6],
        [0x402800, 7],
      ])
        rom[offset] = v
      write(0x206000, 8)
      write(0xbf7fff, 9)
      write(0x7e6000, 10)
      write(0x006000, 11)
      for (const [i, a] of [
        0xc00000, 0xffffff, 0x400000, 0x4fffff, 0x500000, 0x6fffff, 0x809234, 0x009234, 0x309234,
        0x709234, 0x402800, 0xa06000, 0x3f7fff, 0x7e6000, 0x006000,
      ].entries())
        read(a, 16 + i)
    })
    const p = session(file, rom, probe, 11)
    assert.equal(p.c.is_pal(), 1)
    p.c.run_frame(0, 0)
    assert.deepEqual([...wram(p, 16, 15)], [1, 2, 3, 4, 3, 4, 5, 6, 6, 6, 7, 8, 9, 10, 0])
    p.c.reset()
    assert.equal(new Uint8Array(p.c.memory.buffer, p.c.battery_buffer(), 8192)[8191], 9)
  })
}
