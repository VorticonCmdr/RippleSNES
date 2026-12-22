import { cartridge } from './cartridge.js'

// Synthetic board header. Keep the payload free of game data.
export function boardRom(exponent = 10, pal = false, prefix = 0) {
  const bytes = cartridge(1, pal, prefix, 1024 << exponent)
  bytes.set([0x20, 0x13, exponent, 0], prefix + 0x7fd5)
  return bytes
}

// After reset, copy the probe to $7e:2000 so the 65C816 can keep
// fetching instructions while the Super FX holds the cartridge ROM.
export function busProgram() {
  const rom = boardRom()
  const code = [0x78]
  const write = (a, v) => code.push(0xa9, v, 0x8f, a & 255, (a >> 8) & 255, a >> 16)
  const read = (a, slot) => code.push(0xaf, a & 255, (a >> 8) & 255, a >> 16, 0x85, slot)
  function dma(address, wram, count, reverse = false) {
    write(0x2181, wram & 255)
    write(0x2182, wram >> 8)
    write(0x2183, 0)
    const fields = [reverse ? 0x80 : 0, 0x80, address & 255, (address >> 8) & 255,
      address >> 16, count & 255, count >> 8]
    fields.forEach((v, i) => write(0x4300 + i, v))
    write(0x420b, 1)
  }
  dma(0x009000, 0x2000, 2048)
  code.push(0x5c, 0, 0x20, 0x7e)
  rom.set(code)
  code.length = 0
  rom.fill(0x9b, 0x2000, 0x2010)
  read(0x303b, 0)
  read(0x3000, 1)
  read(0x310f, 2)
  read(0x700034, 3)
  write(0x3000, 0xa5)
  write(0x803001, 0x5a)
  read(0xbf3000, 4)
  read(0x3f3001, 5)
  write(0x310f, 0x3c)
  read(0x81310f, 6)
  write(0x600034, 0x75)
  write(0x303a, 0x18)
  read(0xe08034, 7) // grants inactive until GO
  write(0x301e, 0)
  read(0x3030, 8)
  write(0x301f, 0x80)
  read(0x3030, 9)
  read(0x70ff00, 10) // open bus is the last long-address byte ($70)
  read(0x80a00a, 11)
  dma(0x80a000, 0x100, 16)
  write(0x140, 0x68)
  dma(0xe08034, 0x140, 1, true) // denied
  write(0x303a, 0x10)
  read(0x7d8034, 12)
  dma(0xe08034, 0x140, 1, true)
  dma(0x700034, 0x141, 1)
  read(0x600034, 13)
  // DMA can change the grant itself. Keep GO set, give ROM to the CPU.
  write(0x142, 8)
  dma(0x303a, 0x142, 1, true)
  dma(0x80a000, 0x110, 16)
  read(0x80a00a, 14)
  write(0x3030, 0)
  read(0x700034, 15)
  dma(0x310f, 0x143, 1)
  code.push(0xdb)
  if (code.length > 2048) throw Error('WRAM probe overflow')
  rom.set(code, 0x1000)
  return rom
}

// CPU boots from ROM and runs a multi-frame GSU loop from shared RAM.
// The green backdrop comes from a word stored at an odd GSU address.
export function instructionProgram(prefix = 0, pal = false) {
  const rom = boardRom(10, pal, prefix)
  const code = [0x78]
  const write = (a, v) => code.push(0xa9, v, 0x8f, a & 255, (a >> 8) & 255, a >> 16)
  const read = (a, slot) => code.push(0xaf, a & 255, (a >> 8) & 255, a >> 16, 0x85, slot)
  // prettier-ignore
  const gsu = [
    0xfc, 0xff, 0xff, // IWT R12,65535
    0xfd, 6, 0,       // IWT R13,6
    0xd1, 0x3c, 0xd2, // INC R1 / LOOP / INC R2 (delay slot)
    0xf0, 0xe0, 3,    // IWT R0,$03e0
    0x3e, 0xf0, 1, 4, // ALT2 SM ($0401),R0
    0, 0x01,          // STOP / NOP
  ]
  gsu.forEach((v, i) => write(0x700000 + i, v))
  write(0x3034, 0x70)
  write(0x303a, 8)
  write(0x301f, 0)
  code.push(0xad, 0x30, 0x30, 0x29, 0x20, 0xd0, 0xf9) // wait for GO to clear
  for (const [i, a] of [0x3002, 0x3003, 0x3004, 0x3005, 0x3031, 0x3031, 0x700401, 0x700400].entries())
    read(a, i)
  write(0x2121, 0)
  for (const slot of [6, 7]) code.push(0xa5, slot, 0x8d, 0x22, 0x21)
  write(0x2100, 15)
  code.push(0xdb)
  rom.set(code, prefix)
  return rom
}

// Draw a tile in cartridge RAM, replace just one pixel, then let the
// 65C816 send the result to the PPU. No precomputed tile data in the ROM.
export function pixelProgram(depth = 4, prefix = 0) {
  const rom = boardRom(10, false, prefix)
  const code = [0x78]
  const write = (a, v) => code.push(0xa9, v, 0x8f, a & 255, (a >> 8) & 255, a >> 16)
  const read = (a, slot) => code.push(0xaf, a & 255, (a >> 8) & 255, a >> 16, 0x85, slot)
  const mode = { 2: 0, 4: 1, 8: 3 }[depth]
  const first = depth === 8 ? 0x81 : 1
  const second = depth === 8 ? 0x42 : depth === 4 ? 10 : 2
  // CMODE opaque + dither. In 8 bpp dither has no effect, so draw
  // alternating colors explicitly. PLOT advances R1.
  const gsu = [0xa0, 3, 0x3d, 0x4e, 0xa0, (second << 4) | 1, 0x4e]
  for (let y = 0; y < 8; ++y) {
    gsu.push(0xa1, 0, 0xa2, y)
    for (let x = 0; x < 8; ++x) {
      if (depth === 8) gsu.push(0xa0, (x ^ y) & 1 ? second : first, 0x4e)
      gsu.push(0x4c)
    }
  }
  gsu.push(0xa1, 2, 0xa2, 3, 0xa0, depth === 8 ? 3 : 0x33, 0x4e, 0x4c, 0xa1, 2, 0x13, 0x3d, 0x4c, 0, 1)
  write(0x2100, 128)
  gsu.forEach((v, i) => write(0x700000 + i, v))
  write(0x3034, 0x70)
  write(0x3038, 4)
  write(0x303a, 8 | mode)
  write(0x301f, 0)
  code.push(0xad, 0x30, 0x30, 0x29, 0x20, 0xd0, 0xf9)
  read(0x3006, 0)
  for (let i = 0; i < depth * 8; i++) read(0x701000 + i, i + 1)
  write(0x2115, 128)
  write(0x2116, 0)
  write(0x2117, 0)
  const dma = [1, 0x18, 0, 0x10, 0x70, depth * 8, 0]
  dma.forEach((v, i) => write(0x4300 + i, v))
  write(0x420b, 1)
  write(0x2105, mode)
  write(0x2107, 0x10)
  write(0x210b, 0)
  write(0x212c, 1)
  for (const [index, color] of [[first, 31], [second, 0x3e0], [3, 0x7c00]]) {
    write(0x2121, index)
    write(0x2122, color & 255)
    write(0x2122, color >> 8)
  }
  write(0x2100, 15)
  code.push(0xdb)
  rom.set(code, prefix)
  return rom
}
