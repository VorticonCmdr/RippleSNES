// Homebrew test program. Paint the backdrop red, read both B buttons into
// WRAM, and blank the screen while either is held. No game data required.
export function cartridge(mapper = 1, pal = false, prefix = 0, size) {
  const offset = [0, 0x7fc0, 0xffc0, 0x40ffc0][mapper] + prefix
  const rom = Buffer.alloc(prefix + (size ?? [0, 0x8000, 0x10000, 0x600000][mapper]))
  rom.write('RIPPLE CONTROLLER    ', offset)
  rom.set(
    [[0, 0x20, 0x31, 0x35][mapper], 0, 0x06, 0, pal ? 2 : 1, 0, 0, 0xcd, 0xab, 0x32, 0x54],
    offset + 0x15,
  )
  rom.set([0, 0x80], offset + 0x3c)
  // prettier-ignore
  const code = [
    0x78,                               // SEI
    0x9c, 0x21, 0x21,                   // STZ CGADD
    0xa9, 31, 0x8d, 0x22, 0x21,         // CGDATA low
    0x9c, 0x22, 0x21,                   // CGDATA high
    0xa9, 1, 0x8d, 0x05, 0x21,          // Mode 1
    0x8d, 0x16, 0x40,                   // Latch pads
  ]
  const loop = code.length
  // prettier-ignore
  code.push(
    0xad, 0x16, 0x40, 0x29, 1, 0x85, 0, // P1
    0xad, 0x17, 0x40, 0x29, 1, 0x85, 1, // P2
    0x05, 0, 0xf0, 4,                   // ORA $00, BEQ bright
    0xa9, 0x80, 0x80, 2,                // Blank
    0xa9, 15,                           // Bright
    0x8d, 0x00, 0x21, 0x4c, loop, 0x80, // INIDISP, JMP loop
  )
  rom.set(code, offset + 64 - 0x8000)
  return rom
}
