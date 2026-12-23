import { image } from './sa1-rom.js'

// Build a two-tile-wide image. Store the reference independently by
// selecting one bit from each pixel, in SNES tile byte order.
export function charProgram(pal, automatic, depth, offset = 0, repeat = false) {
  const rom = image(pal, 10, 5)
  const host = [0x78], sa = [0x78]
  const write = (target, a, v) => target.push(0xa9,v & 255,0x8d,a & 255,a >> 8)
  const put = (a, v) => write(host, a, v)
  const send = (a, v) => write(sa, a, v)
  const mode = { 2: 2, 4: 1, 8: 0 }[depth]
  const tiles = automatic ? 4 : 2
  const pixels = Array.from({ length: tiles * 64 }, (_, i) =>
    (i * 139 + (i >> 1) * 13 + 19 * (i >> 3) + 77) & 255)
  const at = (tile, y, x) => pixels[(tile >> 1) * 128 + (tile & 1) * 8 + y * 16 + x]
  const expected = Array.from({ length: tiles * depth * 8 }, (_, j) => {
    const tile = Math.floor(j / (depth * 8)), y = (j >> 1) & 7
    const plane = (Math.floor(j / 16) * 2 + (j & 1)) % depth
    let bits = 0
    for (let x = 0; x < 8; ++x) bits |= ((at(tile, y, x) >> plane) & 1) << (7 - x)
    return bits
  })
  put(0x2100, 0x80)
  send(0x222a, 255)
  send(0x2230, automatic ? 0xb0 : 0xa0)
  if (automatic) {
    put(0x2226, 0x80)
    for (let i = 0; i < expected.length; ++i) {
      let packed = 0
      for (let j = 0; j < 8 / depth; ++j)
        packed |= (pixels[i * 8 / depth + j] & ((1 << depth) - 1)) << (depth * j)
      host.push(0xa9,packed,0x8f,i & 255,0x20,0x40)
    }
  } else {
    send(0x2231, mode)
    send(0x2235, 0)
    send(0x2236, 2)
    for (let tile = 0; tile < tiles; ++tile) {
      for (let y = 0; y < 8; ++y)
        for (let x = 0; x < 8; ++x) send(0x2240 + (y & 1) * 8 + x, at(tile, y, x))
    }
    sa.push(0xea,0xea,0xea,0xea)
  }
  send(0x2209, 1)
  sa.push(0xcb,0x80,0xfd)
  put(0x2203, 0)
  put(0x2204, 0x90)
  put(0x2200, 0)
  const wait = (mask) => host.push(0xad,0,0x23,0x29,mask,0xf0,0xf9)
  wait(1)
  const loop = host.length
  if (automatic) {
    put(0x2232, 0)
    put(0x2233, 0x20)
    put(0x2234, 0)
    put(0x2231, 4 | mode)
    put(0x2235, 0)
    put(0x2236, 2)
    wait(0x20)
    put(0x2202, 0x20)
  }
  // Leave the two full buffers live at the first VBlank for restoration.
  if (!repeat) host.push(0xad,0x12,0x42,0x10,0xfb)
  function dma(control, port, address, length) {
    const fields = [control, port, address, address >> 8, address >> 16, length, length >> 8]
    fields.forEach((v, i) => put(0x4300 + i, v))
    put(0x420b, 1)
  }
  put(0x2115, 0x80)
  put(0x2116, 0)
  put(0x2117, 0)
  dma(1, 0x18, automatic ? 0x402000 : 0x3200, expected.length)
  if (automatic) put(0x2231, 0x80)
  if (repeat) {
    // Stress automatic conversion without VBlank delays. Count batches
    // of four tiles in WRAM and return directly to the trigger sequence.
    if (!automatic) throw Error('Only packed conversion can be restarted by the host')
    host.push(0xe6,0, 0x4c,loop & 255,0x80 + (loop >> 8))
  }
  // Read VRAM back through the PPU. The Snes9x adapter exposes 32
  // report bytes, so it can also request a later slice of the tiles.
  put(0x2116, offset / 2)
  put(0x2117, 0)
  host.push(0xad,0x3a,0x21)
  dma(0x81, 0x39, 0x7e0010, expected.length - offset)
  host.push(0x80,0xfe)
  rom.set(host)
  rom.set(sa, 0x1000)
  return { rom, expected: expected.slice(offset) }
}
