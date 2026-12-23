import test from 'node:test'
import { bytes, packets } from './dsp4-packets.js'
import { road, end } from './dsp4-road-fixtures.js'
import assert from 'node:assert/strict'

// Independent interpolation from endpoints for a half-scale opening.
test('road segment lengths, clipped slopes and wrapped HDMA addresses', () => {
  for (const n of [0, 1, 2, 3, 7, 8, 31, 63, 64, 78]) {
    const y = 20,
      x = -12
    const head = [x, x / 2, y, y / 2, n]
    const rows = []
    for (let j = 0; j < n; j++) {
      const step = (j * Math.trunc(32768 / Math.min(n, 63))) / 32768
      rows.push(4 - j * 4, Math.round(6 + (n - 1) * step), Math.round(116 + 6 * step))
    }
    packets([
      [road(1, n + y / 2, y, x, 4), bytes(...head, ...rows), 2],
      end,
      [[0, 7, -9], bytes(-63, -1)],
    ])
  }
})

test('normal road and turnoff continuations, repeated zero spans and cutoff', () => {
  const steps = [
    [road(1, 20, 24, 16, 8192, 8), 58, 2],
    [[16384], 0, 6],
    [[0, 0, 1], 22, 2],
    [[0x8001], 0, 6],
    [[16384, 12, -2], 0, 2],
    [[16384], 0, 6],
    [[0, 0, 1], 22, 2],
    [[16384], 0, 6],
    [[0, 0, 1], 10, 2],
    [[16384], 0, 6],
    [[0, 0, 1], 10, 2],
    end,
    [road(7), 78, 2],
    [[16384], 0, 10],
    [[12, -4, 22, 6, 0], 18, 2],
    [[16384], 0, 10],
    [[10, 0, 0, 0, 0], bytes(0, 10, 0), 2],
    [[16384], 0, 10],
    [[8, -20, 0, 0, 0], 66, 2],
    end,
    [[0, 1, 2], bytes(2, 0)],
  ]
  const r = packets(steps, true)
  assert.deepEqual(r[0].subarray(0, 10), bytes(16, 8, 24, 12, 8))
  assert.deepEqual(r[2].subarray(0, 10), bytes(18, 9, 20, 10, 2))
  assert.deepEqual(r[6].subarray(0, 10), bytes(20, 15, 16, 8, 2))
  assert.deepEqual(r[12].subarray(0, 6), bytes(16, 12, 12))
  assert.deepEqual(r[14].subarray(0, 6), bytes(25, 10, 2))
})
