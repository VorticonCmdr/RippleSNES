import { image } from './sa1-rom.js'

// The cartridge publishes 1 when ready. Its interrupt handler records
// the private flags before and after acknowledge, then signals the host.
export function irqRom(pal, bit) {
  const rom = image(pal, 10, 5)
  const host = [0x78], sa = [0x18,0xfb], handler = []
  const put = (dst, a, v) => dst.push(0xa9,v, 0x8d,a & 255,a >> 8)
  const copy = (dst, a, b) => dst.push(0xad,a & 255,a >> 8, 0x8d,b & 255,b >> 8)
  const wait = (v) => host.push(0xad,0,0x23, 0xc9,v, 0xd0,0xf9)
  for (const [i, value] of [0,0x90,0,0x91,0,0x92].entries()) put(host, 0x2203 + i, value)
  put(host, 0x2201, 0x80)
  put(host, 0x2200, 5)
  if (bit !== 0x40) {
    wait(1)
    put(host, 0x2200, bit | 5)
  }
  wait(0x82)
  copy(host, 0x2300, 16)
  put(host, 0x2202, 0x80)
  copy(host, 0x2300, 17)
  copy(host, 0x3000, 18)
  copy(host, 0x3001, 19)
  host.push(0x80,0xfe)

  put(sa, 0x222a, 0xff)
  put(sa, 0x220b, 0xf0)
  put(sa, 0x220a, bit)
  if (bit === 0x40) {
    put(sa, 0x2212, 80)
    put(sa, 0x2213, 0)
    put(sa, 0x2211, 0)
    put(sa, 0x2210, 1)
  }
  sa.push(0x58)
  put(sa, 0x2209, 1)
  sa.push(0xcb, 0x80,0xfd)

  copy(handler, 0x2301, 0x3000)
  put(handler, 0x220b, bit)
  copy(handler, 0x2301, 0x3001)
  put(handler, 0x2209, 0x82)
  handler.push(0x40)
  rom.set(host)
  rom.set(sa, 0x1000)
  rom.set(handler, bit === 0x10 ? 0x1100 : 0x1200)
  return { rom, expected: [0x82, 2, bit | 5, 5] }
}
