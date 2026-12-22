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
