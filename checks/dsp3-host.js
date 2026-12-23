import { data, words } from './dsp3-rom.js'
import { encode, narrow } from './dsp3-stream.js'
export function expand(h) {
  const { write, dma, read, code } = h
  const a = encode([65, 66, 260], narrow, [[0], [1], [2, 2]])
  write(0x2100, 128)
  write(data, 56)
  words(h, a.size, a.count)
  let n = 0
  for (const [i, [end]] of a.results.entries()) {
    while (n * 16 < end) words(h, a.input[n++])
    read(data, [64, 65, 56, 57][i])
    read(data, 58)
  }
  // In this fixture, the low marker byte means length and the next
  // word is a positive lookback. Copy forward with overlap.
  code.push(
    0xa4,
    56,
    0xa9,
    66,
    0x38,
    0xe5,
    57,
    0xaa,
    0x84,
    60,
    0xa0,
    0,
    0xb5,
    0,
    0x99,
    66,
    0,
    0xe8,
    0xc8,
    0xc4,
    60,
    0xd0,
    0xf5,
  )
  write(0x2115, 128)
  write(0x2116, 0, 2)
  dma(0x7e0040, 8, 0, 1, 24)
  write(0x2116, 0, 2)
  read(0x2139, 59)
  read(0x213a, 59)
  for (let i = 0; i < 8; i++) read(0x2139 + (i % 2), 80 + i)
}
