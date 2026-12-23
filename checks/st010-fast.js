import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, wram, battery, ram, enable, request } from './st010-rom.js'
import { windows } from './st010-workloads.js'

function boundary() {
  return program(true, (h) => {
    const { write, dma, read, rom } = h
    write(0x420d, 1)
    write(enable, 0)
    write(ram, 7, 2)
    write(ram + 2, 9, 2)
    for (let i = 32768; i < rom.length; i++) rom[i] = (i ^ (i >> 8) ^ (i >> 16)) & 255
    for (let b = 0; b < 256; b++) {
      for (const [j, offset] of [0x8000, 0x9fff, 0xc000, 0xffff].entries()) {
        request(h, 6, false)
        read(b * 65536 + offset, 0x10000 + 4 * b + j)
      }
    }
    for (const [i, a] of [
      0x687ff8, 0x68fff8, 0x7efff8, 0x7ffff8, 0x809ff8, 0xe87ff8, 0xfffff8,
    ].entries())
      dma(a, 17, 0x10400 + 32 * i, 0)
    write(0x2115, 128)
    write(0x2116, 0, 2)
    dma(0xff8000, 32768, 0, 1, 0x18)
  })
}

for (const file of files)
  for (const [id, game] of [
    ...windows(),
    ['boundary', { cartridge: boundary, route: () => Array.from({ length: 6 }, () => [0, 0]) }],
  ]) {
    test(file + ' G104/G105 ' + id, () => {
      const rom = game.cartridge()
      const [a, b] = ['g104', 'site'].map((dir) => session(file, rom, 'build/g105/' + dir, 14))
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
