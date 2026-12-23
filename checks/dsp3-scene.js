import { sound } from '../lab/suite.js'
import { program, data, words, ram, status } from './dsp3-rom.js'
import { expand } from './dsp3-host.js'
import { blank } from './obc1-scene.js'

export function scene(mode = 'scene', pal = false) {
  return program(pal, (h) => {
    const { write, dma, read, code } = h
    if (mode === 'scene') {
      const upload = sound(true)
      code.push(...upload.subarray(0, upload.indexOf(Buffer.from([128, 254]))))
    }
    write(0x2100, 128)
    write(0x2105, 0)
    write(0x2107, 4)
    write(0x210b, 0)
    write(0x212c, 1)
    write(0x2121, 0)
    for (const v of [0, 0, 31, 0, 0, 124]) write(0x2122, v)
    write(0x2115, 128)
    write(0x4016, 1)
    write(data, 6)
    words(h, 0x909)
    const loop = 0x8000 + code.length
    if (mode === 'scene') {
      blank(h)
      code.push(0xad, 22, 64, 41, 1, 0x8f, 0, 0, 112, 0x8d, 13, 33)
      write(0x210d, 0)
    }
    if (mode === 'poll') read(status, 16)
    if (mode === 'boot') {
      write(data, 31)
      words(h, 0)
      dma(data, 2048, 4096)
    }
    if (mode === 'decode' || mode === 'scene') expand(h)
    if (mode === 'bitmap' || mode === 'scene') {
      write(0x2116, 0, 2)
      write(data, 24)
      words(h, 2)
      for (let i = 0; i < 2; i++) {
        words(h, 513, 513, 513, 513)
        dma(data, 8, 0, 1, 24)
      }
    }
    if (mode === 'grid' || mode === 'scene') {
      write(data, 62)
      words(h, 0x404)
      dma(data, 2, 128)
      write(data, 30)
      words(h, 256)
      for (let i = 0; i < 6; i++) {
        dma(data, 2, 130 + i * 2)
        write(data, 0)
        write(data, 1)
      }
      dma(data, 2, 142)
      words(h, 256)
      dma(data, 20, 144)
    }
    if (mode === 'scene') write(0x2100, 15)
    code.push(0x4c, loop & 255, loop >> 8)
  })
}
