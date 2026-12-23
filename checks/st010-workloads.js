import { program, enable, ram, request } from './st010-rom.js'
import { race, racePad } from './st010-scene.js'

// Use the same race for repeated boot (APU upload and VRAM DMA) and
// sustained play. The other four stress loops intentionally saturate CPU.
export function workload(id, pal = false) {
  if (id === 'boot' || id === 'race') return race(pal)
  return program(pal, (h) => {
    const { write, code, read } = h
    write(enable, 0)
    for (const [offset, v] of [
      [0, 31],
      [2, 13],
      [4, 12345],
      [194, 1200],
      [212, 16384],
      [214, 128],
      [216, 24576],
    ])
      write(ram + offset, v, 2)
    const loop = code.length
    if (id === 'poll') read(ram + 33, 16)
    else if (id === 'math') for (const op of [1, 3, 4, 6, 8]) request(h, op)
    else if (id === 'opponent') request(h, 5)
    else if (id === 'raster') {
      code.push(0x8a, 0x8f, 1, 0, 104, 0xe8)
      request(h, 7)
    } else throw Error('unknown workload')
    code.push(0x4c, loop & 255, 128 + (loop >> 8))
  })
}
export function windows() {
  return ['boot', 'poll', 'math', 'opponent', 'raster', 'race'].map((id) => [
    'st010-' + id,
    {
      cartridge: () => workload(id),
      mapper: 14,
      route: () => Array.from({ length: 1200 }, (_, i) => [racePad(i), 0]),
      resets: id === 'boot' ? Array.from({ length: 299 }, (_, i) => 5 + 4 * i) : undefined,
    },
    600,
  ])
}
