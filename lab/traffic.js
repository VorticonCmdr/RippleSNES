import { cartridge } from '../checks/cartridge.js'

// Run from bank $80. The copy loop reads ROM and the low WRAM mirror,
// writes WRAM and SRAM, then flips FastROM at each 8 KiB boundary.
export function copyLoop() {
  const rom = cartridge()
  rom.set([2, 5, 3], 0x7fd6)
  // prettier-ignore
  rom.set([
    0x78,0x18,0xfb,0xc2,0x10,0x5c,9,0x80,0x80,
    0xa2,0,0,                                // LDX #0
    0xbf,0,0xa0,0x80,0x9f,0,0,0x7e,          // ROM -> WRAM
    0xbd,0,0,0x9f,0,0,0x70,                  // mirror -> SRAM
    0xbf,0,0,0xf0,0x9f,0,0x20,0x7f,          // SRAM mirror -> WRAM
    0xe8,0xe0,0,0x20,0xd0,0xe3,              // INX, CPX, BNE
    0xaf,0,0x40,0x7f,0x1a,0x8f,0,0x40,0x7f, // increment counter
    0x8d,0x0d,0x42,                          // FastROM
    0x4c,9,0x80,
  ])
  rom.set(pattern(), 0x2000)
  return rom
}

function pattern() {
  return Array.from({ length: 8192 }, (_, i) => (i * 31 + 17) & 255)
}

// A deliberate upper bound on DMA throughput. Channel 0 streams VRAM
// during forced blank. Channels 3 and 7 use direct and indirect HDMA.
export function dmaStream() {
  const rom = cartridge()
  const code = [0x78]
  const write = (address, value) => code.push(0xa9, value, 0x8d, address & 255, address >> 8)
  const word = (address, value) => {
    write(address, value & 255)
    write(address + 1, value >> 8)
  }
  write(0x2100, 0x80)
  write(0x2115, 0x80)
  word(0x2116, 0)
  for (const [ch, mode, reg, addr] of [
    [0, 1, 0x18, 0xa000],
    [3, 0, 0x2c, 0x9000],
    [7, 0x40, 0x2d, 0x9100],
  ]) {
    const base = 0x4300 + 16 * ch
    write(base, mode)
    write(base + 1, reg)
    word(base + 2, addr)
    write(base + 4, 0)
    write(base + 7, 0)
  }
  write(0x420c, 0x88)
  const loop = code.length
  word(0x4302, 0xa000)
  word(0x4305, 8192)
  write(0x420b, 1)
  code.push(0xe6, 0, 0x4c, loop, 0x80) // INC $00, JMP loop
  rom.set(code)
  rom.set([0xff, ...pattern().slice(0, 127), 0xe2, ...pattern().slice(0, 98), 0], 0x1000)
  rom.set([0xff, 0, 0xa0, 0xe2, 0, 0xa1, 0], 0x1100)
  rom.set(pattern(), 0x2000)
  return rom
}
