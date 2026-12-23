import test from 'node:test'
import assert from 'node:assert/strict'
import { bytes, packets } from './dsp4-packets.js'
import { road, end } from './dsp4-road-fixtures.js'

function colors(n) {
  return [
    [[0x4000, 0xffff], bytes(0x3def), 4],
    [[-32768, 0x001f], bytes(1), 4],
    [[32767, 0x0421], bytes(0), 4],
    [[16384, 0x401f], 2 + 6 * n, 2],
  ]
}
test('four RGB555 exchanges precede each visible table, including lit turnoffs', () => {
  for (const [op, n, head] of [
    [15, 8, 10],
    [16, 12, 6],
  ]) {
    const fork = op === 16
    const r = packets([
      [road(fork ? 7 : 1), head + 6 * n, 2],
      end,
      [road(op), head, 4],
      ...colors(n),
      [[16384], 0, fork ? 10 : 6],
      [fork ? [12, -4, 22, 6, 0] : [0, 0, 1], head, 4],
      ...colors(2),
      end,
      [road(op, 10), head, 2],
      end,
    ])
    assert.deepEqual(r[2], r[0].subarray(0, head))
    assert.deepEqual(r[6], Buffer.concat([bytes(0x200f), r[0].subarray(head)]))
    assert.equal(r[14].readUInt16LE(head - 2), 0)
  }
})
test('multiplayer viewports reset row pointers, coordinates and clipping', () => {
  const lower = road(13, 120, 40, -16, 0x4100, 16)
  lower[18] = -512
  const r = packets(
    [
      [[14], 0],
      [road(13), 82, 2],
      [[16384], 0, 6],
      [[0, 0, 1], 22, 2],
      end,
      [[3], 0],
      [lower, 130, 2],
      end,
      [[14], 0],
      [road(13), 82, 2],
      end,
      [road(13, 10), bytes(16, 8, 24, 12, 0), 2],
      end,
    ],
    true,
  )
  assert.deepEqual(r[1], r[9])
  assert.deepEqual(r[6].subarray(0, 12), bytes(-18, -9, 40, 20, 20, 0x4100))
})
