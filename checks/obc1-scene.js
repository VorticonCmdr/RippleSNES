import { program } from './obc1-rom.js'
export function objectVideo({ write, dma, rom }) {
  write(0x2100, 128)
  write(0x2101, 0)
  write(0x2105, 1)
  write(0x212c, 16)
  write(0x2121, 129)
  for (const v of [31, 0, 0, 124]) write(0x2122, v)
  write(0x2115, 128)
  write(0x2116, 0, 2)
  // Solid 16x16 red and blue objects starting at tiles 0 and 2.
  for (const t of [0, 1, 2, 3, 16, 17, 18, 19])
    for (let i = 0; i < 8; i++) rom[0x8000 + 32 * t + i * 2 + ((t >> 1) & 1)] = 255
  dma(0x018000, 640, 0, 1, 0x18)
}
export function tables({ write }) {
  for (const [which, base] of [
    [0, 0x7c00],
    [1, 0x7800],
  ]) {
    write(0x7ff5, which)
    for (let i = 0; i < 512; i++) write(base + i, (i & 3) === 1 ? 240 : 0)
    for (let i = 0; i < 32; i++) write(base + 512 + i, 0)
    for (const [i, row] of [
      [32 + which * 64, 40, 0, 48, 0],
      [36 + which * 64, 40, 2, 48, 2],
      [252, 72, 2, 48, 1],
    ].entries()) {
      write(0x7ff6, i)
      row.forEach((v, j) => write(0x7ff0 + j, v))
    }
  }
}
export function blank({ code }) {
  code.push(0xad, 0x12, 0x42, 0x30, 0xfb, 0xad, 0x12, 0x42, 0x10, 0xfb)
}
export function send({ write, dma }, base) {
  write(0x2102, 0, 2)
  dma(base, 512, 0, 0, 4)
  dma(base + 512, 32, 0, 0, 4)
}
export function objects(pal = false) {
  return program(pal, (host) => {
    const { write, dma } = host
    objectVideo(host)
    tables(host)
    dma(0x007fef, 9, 16 + 1088, 0)
    for (const [i, base] of [0x7c00, 0x7800].entries()) {
      blank(host)
      send(host, base)
      write(0x2102, 0, 2)
      dma(0x7e0010 + 544 * i, 544, 0, 128, 0x38)
      write(0x2100, 15)
    }
  })
}
