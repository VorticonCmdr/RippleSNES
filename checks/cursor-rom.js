import { cartridge } from './cartridge.js'

// A small native-mode program with one movable OBJ. X lives high in WRAM,
// Y crosses a little-endian carry, and a display copy follows X every frame.
// In ambiguous mode either X variable independently controls the sprite.
export function cursorRom({ ambiguous = false, pal = false, fixed = false } = {}) {
  const rom = cartridge(1, pal)
  const code = [0x78, 0x18, 0xfb] // SEI, CLC, XCE
  const write = (address, value) => code.push(0xa9, value, 0x8d, address & 255, address >> 8)
  const x = [0x39, 0xda, 0x7f],
    copy = [0x54, 0x23, 0x7e]
  write(0x2100, 0x80)
  write(0x2121, 129)
  write(0x2122, 31)
  write(0x2122, 0)
  write(0x2115, 0x80)
  write(0x2116, 16)
  write(0x2117, 0)
  for (const row of [0x80, 0xc0, 0xe0, 0xf0, 0xf8, 0xfc, 0xcc, 0x06]) {
    write(0x2118, row)
    write(0x2119, 0)
  }
  write(0x212c, 16)
  code.push(0xa9, 94, 0x8f, ...x, 0x8f, ...copy)
  write(0x0c85, 250)
  write(0x0c86, 0)
  write(0x4200, 0x81)
  code.push(0xcb, 0x80, 0xfd) // WAI, BRA
  rom.set(code)
  code.length = 0
  // Wait for automatic joypad polling, then sample the P1 D-pad.
  code.push(0xad, 0x12, 0x42, 0x29, 1, 0xd0, 0xf9)
  function when(mask, ...bytes) {
    code.push(0xad, 0x19, 0x42, 0x29, mask, 0xf0, bytes.length, ...bytes)
  }
  for (const [mask, op] of [
    [1, 0x1a],
    [2, 0x3a],
  ]) {
    const adjust = (a) => [0xaf, ...a, op, 0x8f, ...a]
    if (fixed) {
      // REP, LDA long, CLC, ADC ±1.5, STA long, SEP
      const value = [x[0] - 1, ...x.slice(1)]
      when(
        mask,
        0xc2,
        0x20,
        0xaf,
        ...value,
        0x18,
        0x69,
        0x80,
        mask === 1 ? 1 : 0xfe,
        0x8f,
        ...value,
        0xe2,
        0x20,
      )
    } else when(mask, ...adjust(x), ...(ambiguous ? adjust(copy) : []))
  }
  when(4, 0xc2, 0x20, 0xee, 0x85, 0x0c, 0xe2, 0x20)
  when(8, 0xc2, 0x20, 0xce, 0x85, 0x0c, 0xe2, 0x20)
  write(0x2102, 0)
  write(0x2103, 0)
  code.push(0xaf, ...x)
  if (ambiguous) code.push(0xc9, 94, 0xd0, 4, 0xaf, ...copy)
  else code.push(0x8f, ...copy)
  code.push(0x8d, 4, 0x21)
  // Display Y = Y - 160.
  code.push(0xad, 0x85, 0x0c, 0x38, 0xe9, 160, 0x8d, 4, 0x21)
  write(0x2104, 1)
  write(0x2104, 0)
  write(0x2100, 15)
  code.push(0x40)
  rom.set(code, 0x1000)
  rom.set([0, 0x90], 0x7fea)
  return rom
}
