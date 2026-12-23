import { gallery, shots } from './scope-scene.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { session, files, sameState } from './gsu-session.js'
import { program, wram } from './obc1-rom.js'
import { windows } from './obc1-workloads.js'

function boundary() {
  return program(true, ({ rom, write, read, dma }) => {
    write(0x420d, 1)
    for (let i = 0; i < 32768; i++) rom[0x1f8000 + i] = (i ^ (i >> 8)) & 255
    write(0x7ff5, 1)
    write(0x7ff6, 127)
    write(0x7ff0, 55)
    write(0x7ff4, 2)
    for (const [i, a] of [0xbf7fef, 0xbf7fff, 0xbf9fff, 0xbfffff, 0x3fffff, 0xf0ffff].entries())
      dma(a, 17, 0x10000 + 32 * i, 0)
    for (const [i, a] of [
      0x3f8000, 0xbfffff, 0xc08000, 0x407fff, 0x7e8000, 0x7ff4, 0xf0fff0,
    ].entries())
      read(a, 0x10100 + i)
    write(0x2100, 128)
    write(0x2115, 128)
    write(0x2116, 0, 2)
    dma(0xbf8000, 32768, 0, 1, 0x18)
  })
}
for (const file of files)
  for (const [name, game] of [
    ...windows(),
    ['audio', { cartridge: () => gallery(false, true), mapper: 13, route: () => shots(130) }],
    [
      'boundary',
      { cartridge: boundary, mapper: 13, route: () => Array.from({ length: 5 }, () => [0, 0]) },
    ],
  ])
    test(file + ' G97/G98 ' + name, () => {
      const rom = game.cartridge()
      const [a, b] = ['g97', 'site'].map((dir) =>
        session(file, rom, 'build/g98/' + dir, game.mapper),
      )
      let audible = false
      for (const pads of game.route().slice(0, 130)) {
        const pcm = a.t.run(...pads)
        audible ||= pcm.some(Boolean)
        assert.deepEqual(pcm, b.t.run(...pads))
        assert.ok(a.video().equals(b.video()))
        assert.ok(wram(a, 0, 131072).equals(wram(b, 0, 131072)))
      }
      if (name === 'audio') assert.ok(audible)
      sameState(a.save(), b.save())
    })
