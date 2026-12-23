import { cartridge } from './cartridge.js'

const root = process.env.RIPPLE_CX4_PROBE || 'build/g53'
export const control = root + '/g52'
export const probe = root + '/probe'

export function image(pal = false, split = true) {
  const rom = cartridge(1, pal, 0, split ? 0x180000 : 0x200000)
  rom[0x7fbf] = 0x10
  rom.set([0x20, 0xf3, 11, 0, pal ? 2 : 1, 0x33], 0x7fd5)
  return rom
}

// The generated host leaves its report at $7E:0010. Avoid any launch or
// cache request so a command emulator can run the same program unmodified.
export function program(pal, split) {
  const rom = image(pal, split)
  for (let i = 0; i < rom.length / 32768; ++i) rom[32768 * i + 0x1234] = i + 1
  const code = [0x78], expected = []
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const write = (a, v) => code.push(0xa9, v, 0x8f, ...addr(a))
  function read(a, value) {
    code.push(0xaf, ...addr(a), 0x85, 16 + expected.length)
    expected.push(value)
  }
  function dma(a, i, reverse = false) {
    write(0x2181, i)
    write(0x2182, 0)
    write(0x2183, 0)
    const fields = [reverse ? 0x80 : 0, 0x80, ...addr(a), 1, 0]
    fields.forEach((v, j) => write(0x4300 + j, v))
    write(0x420b, 1)
  }

  read(0x209234, split ? 1 : 33)
  write(0x807f52, split ? 0 : 1)
  read(0x7f52, split ? 0 : 1)
  read(0x009234, 1)
  read(0x9f9234, 32)
  read(0xa09234, 33)
  read(0x2f9234, 48)
  read(0x309234, split ? 33 : 49)
  dma(0xbf9234, 16 + expected.length)
  expected.push(split ? 48 : 64)
  for (const [a, value] of [[0x6000, 0x31], [0x6bff, 0x32], [0x7f49, 0x33], [0x7f4e, 0x34],
    [0x7f60, 0x35], [0x7f7f, 0x36], [0x7f80, 0x37], [0x7faf, 0x38]]) {
    write(a, value)
    read(a | 0xbf0000, value)
  }
  read(0x7f5e, 0)
  write(0x40, 0x5a)
  dma(0x806100, 0x40, true)
  dma(0x3f6100, 16 + expected.length)
  expected.push(0x5a)
  code.push(0xad, 0x12, 0x42, 0x10, 0xfb) // wait for VBlank
  read(0x6100, 0x5a)
  read(0xbf9234, split ? 48 : 64)
  read(0x807f49, 0x33)
  read(0x7faf, 0x38)
  // Initialize the aliases independently so even a flat 8 KiB model
  // has deterministic bytes.
  write(0x7000, 0x41)
  read(0x6000, 0x41)
  write(0x7fc0, 0x42)
  read(0x7f80, 0x42)
  write(0x6f49, 0x43)
  read(0x7f49, 0x43)
  code.push(0x80, 0xfe)
  rom.set(code)
  return { rom, expected }
}

export function report(c, length) {
  return [...new Uint8Array(c.memory.buffer, c.wram() + 16, length)]
}

// Inspect $7F40..52 in the G53 record, just before vectors and R0..R15.
export function ports({ bytes }) {
  const state = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const end = state.readUInt32LE(8)
  return [...state.subarray(end - 99, end - 80)]
}
