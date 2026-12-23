import test from 'node:test'
import { bytes, packets } from './dsp4-packets.js'

test('DSP-4 signed nibbles and coordinate packing', () => {
  const steps = []
  for (let i = 0; i < 64; i++) {
    const n = [i * 13, i * 7 + 1, i * 5 + 2, i * 3 + 3].map((v) => v % 16)
    const value = n.reduce((a, b) => a * 16 + b, 0)
    const inputs = [-32768 + i * 11, 32767 - i * 19, i - 32, -i * 89]
    const packed = inputs.reduceRight((m, x) => 16 * m + (Math.floor((x * 341) / 16384) & 15), 0)
    steps.push(
      [
        [10, 65535, value, 17],
        bytes(...[1, 0, 3, 2].map((j) => 48 * (n[j] >= 8 ? n[j] - 16 : n[j]))),
      ],
      [[17, ...inputs], bytes(packed)],
    )
  }
  packets(steps)
})

test('row limits, negative coordinates, packed high table and independent clears', () => {
  for (const [op, max] of [
    [3, 33],
    [14, 16],
  ]) {
    const steps = [
      [[op], 0],
      [[5], 0],
    ]
    const hi = Buffer.alloc(32)
    let count = 0
    function insert(x, y, ok) {
      steps.push([[11, x, y, 0xabcd], ok ? bytes(1, (y << 8) | (x & 255), 0xabcd) : bytes(0)])
      if (ok) {
        if (x < 0 || x > 255) hi[count >> 2] |= 1 << ((count % 4) * 2)
        count++
      }
    }
    for (let i = 0; i < max + 2; i++) insert(i - 10, 32, i < max)
    insert(-1, 235, false)
    insert(256, 234, true)
    insert(255, -1, true)
    insert(-32768, -32768, true)
    steps.push([[6], Buffer.from(hi)], [[5], 0], [[6], Buffer.alloc(32)])
    insert(0, 32, false)
    steps.push([[op], 0])
    insert(0, 32, true)
    packets(steps)
  }
})

test('all 128 OAM slots, overflow and 32-byte transfer', () => {
  const steps = [
    [[3], 0],
    [[5], 0],
  ]
  for (let i = 0; i < 128; i++) {
    const x = i % 2 ? 256 + i : i
    steps.push([[11, x, i, i], bytes(1, i * 257, i)])
  }
  steps.push(
    [[11, 1, 1, 1], bytes(0)],
    [[6], Buffer.alloc(32, 68)],
    [[3], 0],
    [[6], Buffer.alloc(32, 68)],
  )
  packets(steps, true)
})
