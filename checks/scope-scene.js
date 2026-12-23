import { sound } from '../lab/suite.js'
import { program } from './obc1-rom.js'
import { objectVideo, blank, send } from './obc1-scene.js'
export function gallery(pal = false, audio = false) {
  return program(pal, (h) => {
    const { code, write, read, dma } = h
    if (audio) {
      const upload = sound(true)
      code.push(...upload.subarray(0, upload.indexOf(Buffer.from([0x80, 0xfe]))))
    }
    objectVideo(h)
    write(0x7ff5, 0)
    write(0x7ff6, 0)
    for (let i = 4; i < 544; i++) write(0x7c00 + i, i < 512 && (i & 3) === 1 ? 240 : 0)
    for (const [i, v] of [32, 40, 0, 48, 0].entries()) write(0x7ff0 + i, v)
    write(0x16, 0)
    write(0x17, 0)
    const loop = code.length
    blank(h)
    // $10 flag, $11 H, $12 V, $13 Scope, $14 P1 B, $15 X, $16 paused, $17 hits
    code.push(0xad, 0x3f, 0x21, 0x29, 64, 0x85, 16)
    read(0x213c, 17)
    read(0x213d, 18)
    write(0x4016, 1)
    write(0x4016, 0)
    code.push(0xad, 0x16, 0x40, 0x29, 1, 0x85, 20)
    for (let i = 0; i < 8; i++) code.push(0xad, 0x17, 0x40, 0x4a, 0x26, 19)
    code.push(0xa5, 19, 0x29, 16, 0xf0, 6, 0xa5, 22, 0x49, 1, 0x85, 22)
    write(0x7ff2, 0)
    const skip = []
    function branch(op) {
      code.push(op, 0)
      skip.push(code.length - 1)
    }
    code.push(0xa5, 22)
    branch(0xd0)
    // Move the eight-dot target one dot per frame unless paused.
    code.push(0xee, 0xf0, 0x7f, 0xa5, 16)
    branch(0xf0)
    code.push(0xa5, 19, 0x29, 0x82, 0xc9, 128)
    branch(0xd0)
    code.push(0xa5, 17, 0x38, 0xe9, 40, 0xe5, 21, 0xc9, 8)
    branch(0xb0)
    code.push(0xa5, 18, 0x38, 0xe9, 41, 0xc9, 8)
    branch(0xb0)
    code.push(0xe6, 23)
    write(0x7ff2, 2)
    for (const i of skip) code[i] = code.length - i - 1
    read(0x7ff0, 21)
    send(h, 0x7c00)
    write(0x2102, 0, 2)
    dma(0x7e0020, 544, 0, 128, 0x38)
    write(0x2100, 15)
    code.push(0x4c, loop & 255, 128 + (loop >> 8))
  })
}
export function shots(n = 34) {
  return Array.from({ length: n }, (_, i) => {
    const frame = i % 34
    const buttons =
      {
        5: 128,
        8: 128,
        11: 64,
        13: 16,
        15: 128,
        17: 16,
        19: 2,
        20: 130,
        22: 32,
        23: 160,
        24: 160,
        25: 160,
        26: 160,
        27: 32,
      }[frame] || 0
    const x = frame === 8 ? 200 : frame < 18 ? 43 : 53
    return [+(frame === 5), 0x40340000 | (x << 8) | buttons]
  })
}
