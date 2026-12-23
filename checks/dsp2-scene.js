import { sound } from '../lab/suite.js'
import { data, status, program } from './dsp2-rom.js'

// Convert one checkerboard in the cartridge and stream its planes to VRAM.
// B changes both the horizontal scroll and the first battery byte.
export function scene(mode = 'play') {
  return program(false, ({ write, read, dma, code }) => {
    if (mode === 'audio') {
      const upload = sound(true)
      code.push(...upload.subarray(0, upload.indexOf(Buffer.from([0x80, 0xfe]))))
    }
    write(0x2100, 128)
    write(0x2105, 1)
    write(0x2107, 0x10)
    write(0x210b, 0)
    write(0x212c, 1)
    write(0x2121, 0)
    for (const v of [0, 0, 31, 0, 0, 124]) write(0x2122, v)
    write(0x2115, 128)
    function tile() {
      write(data, 1)
      for (let i = 0; i < 32; i++) write(data, i & 4 ? 0x21 : 0x12)
    }
    tile()
    for (let i = 0; i < 32; i++) read(data, 0x10000 + i)
    write(0x2116, 0, 2)
    tile()
    dma(data, 32, 0, 9, 0x18)
    write(0x4016, 1)
    write(0x2100, 15)
    const loop = 0x8000 + code.length
    if (mode === 'bitmap') {
      tile()
      dma(data, 32, 0x10000)
    } else if (mode === 'poll') {
      read(status, 0x10000)
    } else if (mode === 'dma') {
      dma(0x018000, 8192, 0x12000, 0)
    } else {
      code.push(0xad, 0x12, 0x42, 0x30, 0xfb, 0xad, 0x12, 0x42, 0x10, 0xfb)
      code.push(0xad, 0x16, 0x40, 0x29, 1, 0x8f, 32, 0, 127, 0x8f, 0, 0, 112, 0x8d, 13, 33)
      write(0x210d, 0)
    }
    code.push(0x4c, loop & 255, loop >> 8)
  })
}
