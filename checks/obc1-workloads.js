import { program } from './obc1-rom.js'
import { objectVideo, blank, send } from './obc1-scene.js'
import { gallery, shots } from './scope-scene.js'

export function workload(id) {
  const plain = id.startsWith('scope')
  if (id === 'combined') return gallery()
  return program(
    false,
    (h) => {
      const { write, code, read } = h
      objectVideo(h)
      write(0x2100, 15)
      const loop = code.length
      if (id === 'poll') {
        code.push(0x8e, 0xf6, 0x7f, 0x8e, 0xf0, 0x7f, 0x8e, 0xf4, 0x7f, 0xe8)
        read(0x7ff4, 16)
      } else {
        blank(h)
        if (id === 'dma') send(h, 0x7c00)
        write(0x4016, 1)
        write(0x4016, 0)
        read(0x4017, 16)
        read(0x213f, 17)
        read(0x213c, 18)
        read(0x213d, 19)
      }
      code.push(0x4c, loop & 255, 128 + (loop >> 8))
    },
    plain,
  )
}

export function windows() {
  return ['poll', 'dma', 'scope-pad', 'scope-idle', 'scope-fire', 'combined'].map((id) => [
    'obc1-' + id,
    {
      cartridge: () => workload(id),
      mapper: id.startsWith('scope') ? 1 : 13,
      route: () =>
        id === 'combined'
          ? shots(1200)
          : Array.from({ length: 1200 }, (_, i) => [
              0,
              id === 'scope-idle'
                ? 0x40708000
                : id === 'scope-fire'
                  ? 0x407000a0 | ((i & 255) << 8)
                  : 0,
            ]),
    },
    600,
  ])
}
