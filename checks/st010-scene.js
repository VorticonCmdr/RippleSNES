import { sound } from '../lab/suite.js'
import { program, ram, enable, request } from './st010-rom.js'
import { blank } from './obc1-scene.js'
export function track({ write, rom, dma }) {
  write(0x2100, 128)
  write(0x2105, 7)
  write(0x212c, 1)
  write(0x2121, 0)
  for (const c of [0, 31, 992, 31744, 32767]) {
    write(0x2122, c)
    write(0x2122, c >> 8)
  }
  for (let i = 0; i < 16384; i++) {
    rom[32768 + 2 * i] = ((i >> 1) & 1) + 2 * ((i >> 9) & 1)
    rom[32769 + 2 * i] = 1 + ((i >> 6) & 3)
  }
  write(0x2115, 128)
  write(0x2116, 0, 2)
  dma(0x018000, 32768, 0, 1, 0x18)
  for (const p of [0x210d, 0x210e, 0x211f, 0x2120]) {
    write(p, 0)
    write(p, 0)
  }
  for (let i = 0; i < 4; i++) {
    const table = 0x1000 + i * 16,
      reg = 0x4310 + i * 16,
      base = 240 + 352 * i
    write(table, 255)
    write(table + 1, base, 2)
    write(table + 3, 177)
    write(table + 4, base + 254, 2)
    write(table + 6, 0)
    write(reg, 0x42)
    write(reg + 1, 0x1b + i)
    write(reg + 2, 0x7e0000 + table, 3)
    write(reg + 7, 0x68)
  }
}

export function course(pal, mode) {
  return program(pal, (h) => {
    track(h)
    h.write(enable, 0)
    h.write(ram, mode === 2 ? 0x2100 : 0, 2)
    request(h, 7)
    blank(h)
    h.write(0x420c, mode ? 30 : 0)
    h.write(0x2100, 15)
  })
}

export function race(pal = false) {
  return program(pal, (h) => {
    const { code, write, read } = h
    const upload = sound(true)
    code.push(...upload.subarray(0, upload.indexOf(Buffer.from([128, 254]))))
    track(h)
    write(enable, 0)
    // An opponent travelling south and a player gaining when B is held.
    for (const [offset, v] of [
      [194, 180],
      [204, 32768],
      [212, 16384],
      [214, 128],
      [216, 24576],
      [224, 400],
      [36, 2],
      [128, 1],
      [130, 2],
    ])
      write(ram + offset, v, 2)
    const loop = code.length
    blank(h)
    write(0x4016, 1)
    write(0x4016, 0)
    // B advances the camera angle and increases the player's progress.
    code.push(0xad, 22, 64, 41, 1, 0x85, 0, 0xf0, 6, 0xe6, 1, 0xe6, 2, 0xe6, 2, 0xe6, 2)
    code.push(0xa5, 2, 0x8f, 64, 0, 104)
    request(h, 5)
    code.push(0xaf, 202, 0, 104, 0x8f, 66, 0, 104, 0x8d, 14, 33, 0x9c, 14, 33)
    write(ram + 128, 1, 2)
    write(ram + 130, 2, 2)
    request(h, 2)
    code.push(0xa5, 1, 0x8f, 1, 0, 104)
    request(h, 7)
    for (const [i, n] of [198, 202, 128, 130, 64, 66].entries()) read(ram + n, i + 3)
    write(0x420c, 30)
    write(0x2100, 15)
    code.push(0x4c, loop & 255, 128 + (loop >> 8))
  })
}
export const racePad = (i) => +(i % 120 >= 30 && i % 120 < 85)
