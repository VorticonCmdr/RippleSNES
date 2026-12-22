import { image } from './sa1-rom.js'

// The SNES loads a small program, releases reset and polls a mailbox.
// The cartridge CPU publishes its results in I-RAM before signalling.
export const entries = [0x9000, 0x3400, 0x6400]
export const expected = [
  9, 0x55, 0xaa, 0, 0, 0x99, 0x99, 0x34, 0x12, 0x34, 0x5c, 0xa5, 0xe4, 0x7d, 0x67,
]

export function program(entry, pal, stop = 0xcb) {
  const rom = image(pal, 10, 5)
  const host = [0x78], code = [0x78]
  const addr = (a) => [a & 255, (a >> 8) & 255, a >> 16]
  const write = (out, a, v) => out.push(0xa9, v, 0x8f, ...addr(a))
  const put = (a, v) => write(code, a, v)
  const copy = (a, slot) => code.push(0xaf, ...addr(a), 0x8d, slot, 0x32)

  put(0x222a, 0xff)
  put(0x2227, 0x80)
  copy(0x2301, 0)
  code.push(
    0xa2,0, 0x9a, 0xa9,0xaa, 0x48, 0xa9,0x55, 0x48, // wrap the emulation stack
    0x68, 0x8d,1,0x32, 0x68, 0x8d,2,0x32,
    0x18, 0xfb, 0xc2,0x30, 0xf8, 0x18, // native, 16-bit, decimal
    0xa9,0x99,0x99, 0x69,1,0, 0x8d,3,0x32,
    0xe9,1,0, 0x8d,5,0x32, 0xd8,
    0xa2,0x34,0x12, 0x8e,7,0x32, 0xe2,0x30, 0x8e,9,0x32,
  )
  put(0x0005, 0x5c)
  copy(0x803005, 10)
  put(0x400100, 0)
  put(0x600200, 5)
  put(0x600201, 10)
  copy(0x400100, 11)
  put(0x223f, 0x80)
  put(0x400101, 0)
  for (let i = 0; i < 4; ++i) put(0x600404 + i, i)
  copy(0x400101, 12)
  put(0x402000, 0x7d)
  copy(0x402000, 13)
  code.push(0x38, 0xfb) // return to emulation mode
  put(0x320e, 0x67)
  put(0x2209, 10)
  code.push(stop, 0x80, 0xfe)

  write(host, 0x2229, 0xff)
  write(host, 0x2226, 0x80)
  if (entry >= 0x8000) rom.set(code, entry - 0x8000)
  else code.forEach((v, i) => write(host, entry + i, v))
  write(host, 0x2203, entry & 255)
  write(host, 0x2204, entry >> 8)
  write(host, 0x2200, 9)
  host.push(0xad,0,0x23, 0x29,15, 0xc9,10, 0xd0,0xf7)
  expected.forEach((_, i) => host.push(0xad,i,0x32, 0x85,16 + i))
  host.push(0x80, 0xfe)
  rom.set(host)
  return rom
}

// The probe keeps the original 2,067-byte board state at the end of
// the LakeSnes section. Each version adds fields after the private CPU.
export function offsets(b) {
  const version = b.readUInt32LE(25)
  const sizes = [0, 0, 0, 47, 32, 50, 31, 53]
  if (version < 2 || version >= sizes.length) throw Error('Unknown SA-1 state version')
  const board = b.readUInt32LE(8) - 2067
  const timing = board - sizes.slice(0, version + 1).reduce((a, n) => a + n, 0)
  const irq = timing + sizes[3], math = irq + sizes[4], dma = math + sizes[5]
  return { cpu: timing - 11 - 29, timing, irq, math, dma, chars: dma + sizes[6] }
}

export function cpuState({ bytes }) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  const { cpu: start } = offsets(b)
  return {
    e: b[start + 8], waiting: b[start + 9], stopped: b[start + 10],
    reset: b[start + 14], k: b[start + 15],
    a: b.readUInt16LE(start + 17), x: b.readUInt16LE(start + 19),
    sp: b.readUInt16LE(start + 23), pc: b.readUInt16LE(start + 25),
  }
}
