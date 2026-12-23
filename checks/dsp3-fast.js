import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, wram, words, data, battery } from './dsp3-rom.js'
import { windows } from './dsp3-workloads.js'

function boundary() {
  return program(true, (h) => {
    const { write, dma, read, rom } = h
    write(0x420d, 1)
    write(data, 0)
    words(h, 9, 7)
    for (let i = 32768; i < rom.length; i++) rom[i] = (i ^ (i >> 8) ^ (i >> 16)) & 255
    for (let b = 0; b < 256; b++) {
      for (const [j, offset] of [0x8000, 0x9fff, 0xc000, 0xffff].entries()) {
        read(b * 65536 + offset, 0x10000 + 4 * b + j)
      }
    }
    for (const [i, a] of [
      0x1ffff8, 0x208000, 0x307ff8, 0x30bff8, 0x30fff8, 0xb0bff8, 0x9ffff8, 0x7efff8, 0x7ffff8,
      0x809ff8, 0xe87ff8, 0xfffff8,
    ].entries())
      dma(a, 17, 0x10400 + 32 * i, 0)
    write(0x2115, 128)
    write(0x2116, 0, 2)
    dma(0x9f8000, 32768, 0, 1, 0x18)
  })
}

for (const file of files)
  for (const [id, game] of [
    ...windows(),
    ['boundary', { cartridge: boundary, route: () => Array.from({ length: 6 }, () => [0, 0]) }],
  ]) {
    test(file + ' G123/G124 ' + id, () => {
      const rom = game.cartridge()
      const [a, b] = ['g123', 'site'].map((dir) => session(file, rom, 'build/g124/' + dir, 16))
      for (const [i, pads] of game.route().slice(0, 180).entries()) {
        if (game.resets?.includes(i + 1)) for (const p of [a, b]) p.t.action('restart')
        assert.deepEqual(a.t.run(...pads), b.t.run(...pads))
        assert.ok(a.video().equals(b.video()))
        assert.ok(wram(a, 0, 131072).equals(wram(b, 0, 131072)))
        assert.ok(battery(a).equals(battery(b)))
        if (i % 30 === 0) sameState(a.save(), b.save())
      }
      sameState(a.save(), b.save())
    })
  }
