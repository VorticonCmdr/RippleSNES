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
