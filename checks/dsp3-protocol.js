import test from 'node:test'
import { ports } from './dsp3-ports.js'
import { status } from './dsp3-rom.js'
import { blank } from './obc1-scene.js'
for (const pal of [false, true])
  test('mixed data phases and DMA PAL=' + pal, () => {
    ports(
      ({ send, word, byte, sr, get, block, h }) => {
        sr(132)
        byte(128)
        send(0x41)
        sr(132)
        byte(0x41)
        send(15)
        sr(128)
        send(8)
        sr(144)
        sr(144)
        blank(h)
        h.write(status, 0)
        send(1)
        sr(128)
        byte(0)
        sr(144)
        blank(h)
        byte(0)
        sr(132)
        send(15)
        word(0)
        block(2)
        sr(132)
        byte(128)
        send(15)
        send(17)
        byte(0)
        get(0)
        sr(132)
        send(15)
        word(0)
        byte(0)
        send(9)
        sr(132)
      },
      { pal },
    )
  })
