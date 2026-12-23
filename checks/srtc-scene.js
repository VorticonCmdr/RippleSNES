import { sound } from '../lab/suite.js'
import { program } from './srtc-rom.js'

// The WRAM report contains the 15 clock nibbles and the latched B button.
// At each VBlank the seconds digit and the pad independently change CGRAM.
export function scene(mode = 'play') {
  return program(false, ({ code, read, write }) => {
    if (mode === 'audio') {
      const upload = sound(true)
      code.push(...upload.subarray(0, upload.indexOf(Buffer.from([0x80, 0xfe]))))
    }
    write(0x2100, 128)
    write(0x2105, 1)
    write(0x4016, 1)
    for (const v of [14, 4, 13, 14, 0, 8, 5, 9, 5, 3, 2, 8, 2, 2, 4, 2, 10, 13]) write(0x2801, v)
    const loop = 0x8000 + code.length
    if (mode === 'poll') {
      // Continuous port reads without any display work.
      code.push(0xad, 0, 0x28, 0x4c, loop & 255, loop >> 8)
      return
    }
    if (mode === 'idle') {
      code.push(0xcb, 0x80, 0xfd)
      return
    }
    code.push(0xad, 0x12, 0x42, 0x30, 0xfb, 0xad, 0x12, 0x42, 0x10, 0xfb)
    write(0x2801, 13)
    for (let i = 0; i < 15; i++) read(0x2800, 0x10000 + i)
    code.push(0xad, 0x16, 0x40, 0x29, 1, 0x8f, 15, 0, 127)
    write(0x2121, 0)
    code.push(0xaf, 1, 0, 127, 0x0a, 0x09, 1, 0x8d, 0x22, 0x21)
    code.push(0xaf, 15, 0, 127, 0x0a, 0x0a, 0x0a, 0x0a, 0x0a, 0x8d, 0x22, 0x21)
    write(0x2100, 15)
    code.push(0x4c, loop & 255, loop >> 8)
  })
}
