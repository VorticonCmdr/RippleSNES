import { sound } from '../lab/suite.js'
import { blank } from './obc1-scene.js'
import { projected } from './dsp4-scene.js'
import { program, words, data } from './dsp4-rom.js'
import { road } from './dsp4-road-fixtures.js'

// Two pads steer independent strips of the same tiled background.
// DMA reads the entire projected table. HDMA consumes its X/Y pairs.
export function race(pal = false, dual = true) {
  return program(pal, (h) => {
    const { write, code, read, dma, rom } = h
    const upload = sound(true)
    code.push(...upload.subarray(0, upload.indexOf(Buffer.from([128, 254]))))
    projected(h, false)
    write(0x2107, 0x20)
    write(0x210b, 3)
    write(0x2116, 0x2000, 2)
    rom.fill(0, 0x9000, 0x9800)
    dma(0x019000, 2048, 0, 1, 0x18)
    write(0x2116, 0x3000, 2)
    for (let i = 0; i < 8; i++) {
      rom[0x9800 + 2 * i] = 0xf0
      rom[0x9801 + 2 * i] = 15
    }
    rom.fill(0, 0x9810, 0x9820)
    dma(0x019800, 32, 0, 1, 0x18)
    write(0x2121, 1)
    for (const v of [224, 3, 0, 124]) write(0x2122, v)
    write(0x212c, 17)
    write(0x212e, 1)
    write(0x2123, 2)
    write(0x4320, 3)
    write(0x4321, 13)
    write(0x4322, 0x7e1200, 3)
    write(0x420c, 6)
    const loop = code.length
    blank(h)
    write(0x4016, 1)
    write(0x4016, 0)
    for (let p = 0; p < (dual ? 2 : 1); p++) {
      const table = 0x1200 + 33 * p
      const packet = road(dual ? 13 : 1, 16, 16, 0, table + 29)
      words(h, ...packet.slice(0, 8))
      code.push(0xad, 22 + p, 64, 41, 1, 10, 10, 0x8f, 0, 128, 48)
      write(data, 0)
      words(h, ...packet.slice(9))
      dma(data, 58, 0x1400 + p * 64, 0)
      words(h, 32768)
      write(table, 136)
      for (let j = 0; j < 8; j++)
        for (let k = 0; k < 4; k++)
          read(0x7e140c + p * 64 + 6 * j + ((k + 2) % 4), table + 29 - j * 4 + k)
    }
    write(0x1200 + (dual ? 66 : 33), 0)
    write(0x2100, 15)
    code.push(0x4c, loop & 255, 128 + (loop >> 8))
  })
}
