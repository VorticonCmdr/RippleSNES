import { image } from './sa1-rom.js'

export const routes = new Map([
  [0, 'ROM to I-RAM'], [4, 'ROM to BW-RAM'], [1, 'BW-RAM to I-RAM'], [6, 'I-RAM to BW-RAM'],
])

export function dmaRom(pal, route, repeat = false) {
  const rom = image(pal, 10, 7)
  const host = [0x78, 0xa9,0x90,0x8d,4,0x22, 0x9c,3,0x22, 0x9c,0,0x22]
  const code = [0x78]
  const put = (a, v) => code.push(0xa9,v & 255,0x8d,a & 255,a >> 8)
  const copy = (a, i) => code.push(0xad,a & 255,a >> 8,0x8d,i,0x33)
  const source = route & 3, bw = route & 4
  const length = repeat ? 65535 : 17
  const input = Array.from({ length }, (_, i) => (0x26 + 93 * i) & 255)
  put(0x222a, 255)
  put(0x2227, 0x80)
  if (source) input.forEach((v, i) => put((source === 1 ? 0x6100 : 0x3100) + i, v))
  else rom.set(input, 0x20000)
  const loop = code.length
  put(0x220b, 0x20)
  put(0x2230, 0xc0 | route)
  put(0x2232, 0)
  put(0x2233, source ? 1 : 0)
  put(0x2234, source ? 0 : 0xc2)
  put(0x2238, length)
  put(0x2239, length >> 8)
  put(0x2235, 0)
  put(0x2236, 2)
  if (bw) put(0x2237, 0)
  // Poll the completion flag. The test only proceeds after the final write.
  code.push(0xad,1,0x23,0x29,0x20,0xf0,0xf9)
  if (repeat) {
    code.push(0x80, (loop - code.length - 2) & 255)
    host.push(0xcb,0x80,0xfd)
  } else {
    copy(0x2301, 0)
    put(0x220b, 0x20)
    copy(0x2301, 1)
    input.forEach((_, i) => copy((bw ? 0x6200 : 0x3200) + i, i + 2))
    put(0x2209, 1)
    code.push(0xcb, 0x80,0xfd)
    host.push(0xad,0,0x23,0xc9,1,0xd0,0xf9)
    for (let i = 0; i < length + 2; ++i) host.push(0xad,i,0x33,0x85,16+i)
    host.push(0x80,0xfe)
  }
  rom.set(host)
  rom.set(code, 0x1000)
  return { rom, expected: [0x20, 0, ...input] }
}
