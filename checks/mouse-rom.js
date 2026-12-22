import { cartridge } from './cartridge.js'

// Native-mode NMI reader. Store reports in wire order at $00 and $04.
// $08/$09 collect the bit after each packet, $10..$17 retain nonzero bytes.
// For manual polls, $30 skips a latch and $31/$32 request speed clocks.
export function mouseRom(auto = false, pal = false) {
  const rom = cartridge(1, pal)
  rom.set([0x78, 0x18, 0xfb, 0xa9, auto ? 0x81 : 0x80, 0x8d, 0, 0x42, 0xcb, 0x80, 0xfd])
  const code = []
  if (auto) {
    // Wait out HVBJOY, then copy the big-endian header from JOY1/JOY2.
    code.push(0xad, 0x12, 0x42, 0x29, 1, 0xd0, 0xf9)
    for (let i = 0; i < 4; i++)
      code.push(0xad, 0x18 + (i ^ 1), 0x42, 0x85, (i >> 1) * 4 + (i & 1))
  } else {
    code.push(0xa5, 0x30, 0xf0, 1, 0x40, 0xa9, 1, 0x8d, 0x16, 0x40)
    for (let i = 0; i < 2; i++) code.push(0xa5, 0x31 + i, 0xf0, 3, 0xad, 0x16 + i, 0x40)
    code.push(0x9c, 0x16, 0x40)
  }
  for (let i = 0; i < 2; i++) {
    for (let b = auto ? 2 : 0; b < 4; b++) {
      // LDA port / LSR A / ROL byte. The port's other bits are open bus.
      for (let bit = 0; bit < 8; bit++) code.push(0xad, 0x16 + i, 0x40, 0x4a, 0x26, i * 4 + b)
    }
    code.push(0xad, 0x16 + i, 0x40, 0x29, 1, 0x85, 8 + i)
  }
  // Ignore pad over-read ones in the sticky mouse bytes.
  for (let p = 0; p < 8; p += 4) {
    code.push(0xa5, p + 1, 0x29, 15, 0xc9, 1, 0xd0, 24)
    for (let i = p; i < p + 4; i++) code.push(0xa5, i, 0x05, 0x10 + i, 0x85, 0x10 + i)
  }
  code.push(0x40)
  rom.set(code, 0x1000)
  rom.set([0, 0x90], 0x7fea)
  return rom
}
