import { cartridge } from './cartridge.js'

// Four independent 2 MiB regions, each with a distinct byte at $xx:8100.
// Reset executes in the third region. Probe both ROM halves via long reads.
export function extended(pal = false, prefix = 0, mode = 0x30) {
  const bytes = Buffer.alloc(prefix + 0x800000)
  const rom = bytes.subarray(prefix)
  cartridge(1, pal).copy(rom, 0x400000)
  rom.set([mode, 2, 13, 3], 0x407fd5)
  for (let i = 0; i < 4; i++) rom[0x100 + i * 0x200000] = 0x40 + i
  // prettier-ignore
  rom.set([
    0x78,0xaf,0,0x81,0x80,0x85,0, // $80:8100
    0xaf,0,0x01,0xc0,0x85,1,      // $c0:0100
    0xaf,0,0x81,0,0x85,2,         // $00:8100
    0xaf,0,0x01,0x40,0x85,3,      // $40:0100
    0xa9,0x5a,0x8f,0,0,0xf0,0xaf,0,0,0x70,0x85,4,
    0xa9,0xa5,0x8f,0,0,0x7f,0xaf,0,0,0x7f,0x85,5,
    0xdb,
  ],0x400000)
  return bytes
}

// map mode, cartridge type, probable chip, ROM exponent, maker
export const boards = [
  [0x20, 3, 'DSP-1'],
  [0x21, 5, 'DSP-1'],
  [0x20, 5, 'DSP-2'],
  [0x30, 5, 'DSP-3', 10, 0xb2],
  [0x30, 3, 'DSP-4'],
  [0x20, 0xf3, 'CX4'],
  [0x20, 0x13, 'Super FX'],
  [0x30, 0x1a, 'Super FX'],
  [0x23, 0x34, 'SA-1'],
  [0x23, 0x35, 'SA-1'],
  [0x32, 0x43, 'S-DD1'],
  [0x32, 0x45, 'S-DD1'],
  [0x30, 0x25, 'OBC1'],
  [0x35, 0x55, 'S-RTC'],
  [0x3a, 0xf5, 'SPC7110'],
  [0x3a, 0xf9, 'SPC7110 with RTC'],
  [0x30, 0xf6, 'ST010', 10],
  [0x30, 0xf6, 'ST011', 9],
  [0x30, 0xf5, 'ST018'],
]

export function expansion([mode, type, , exponent = 10, maker = 0]) {
  const hi = [0x21, 0x3a].includes(mode)
  const rom = cartridge(hi ? 2 : 1)
  const h = hi ? 0xffc0 : 0x7fc0
  rom.set([mode, type, exponent], h + 0x15)
  rom[h + 0x1a] = maker
  return rom
}
