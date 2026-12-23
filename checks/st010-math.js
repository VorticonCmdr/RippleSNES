import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, vector } from './st010-vectors.js'

test('ST010 quadrants, signed products, distances and rotations', () => {
  const inputs = []
  const edge = [0, -32768, -32767, -31, -1, 1, 31, 32, 32767]
  for (const op of [1, 3, 4, 6, 8])
    for (const x of edge) for (const y of edge) inputs.push(vector(op, x, y, y))
  for (let i = 0; i < 256; i++) inputs.push(vector(8, 32767, -16384, (i << 8) | 255))
  for (let i = 0; i < 1024; i++) inputs.push(vector(1, i >> 5, i & 31))
  let seed = 21729
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
  for (let i = 0; i < 160; i++)
    inputs.push(vector([1, 3, 4, 6, 8][i % 5], random(), random(), random()))
  compare(inputs, (v, a) => {
    const x = v.readInt16LE(0),
      y = v.readInt16LE(2),
      z = v.readInt16LE(4),
      op = v[4095]
    const e = Buffer.from(v)
    if (op === 6) e.writeUInt32LE((x * y * 2) >>> 0, 16)
    if (op === 3) {
      e.writeUInt32LE((x * z * 2) >>> 0, 16)
      e.writeUInt32LE((y * z * 2) >>> 0, 20)
    }
    if (op === 4) {
      const mag = (v) => (Math.abs(v) === 32768 ? -32768 : Math.abs(v))
      const [hi, lo] = [x, y].sort((a, b) => Math.abs(b) - Math.abs(a))
      e.writeUInt16LE(Math.round((mag(hi) * 15736 + mag(lo) * 6518) / 16384) & 65535, 16)
    }
    if (op === 1) {
      const take = (n) => (n === 32768 ? -32768 : n)
      let [u, w, q] =
        x <= 0 && y < 0
          ? [take(-x), take(-y), 2]
          : x < 0
            ? [y, take(-x), 3]
            : y < 0
              ? [take(-y), x, 1]
              : [x, y, 0]
      while (Math.max(u, w) > 31) {
        if (u > 1) u >>= 1
        if (w > 1) w >>= 1
      }
      const i = u & 31,
        j = w & 31
      const theta =
        i === 10 && j === 9
          ? 32
          : i === 31 && j === 8
            ? 53
            : Math.round((Math.atan2(i, j) * 128) / Math.PI)
      e.writeInt16LE(u, 0)
      e.writeInt16LE(w, 2)
      e.writeUInt16LE(!x && y < 0 ? 16384 : q * 16384, 4)
      e.writeInt16LE(y, 6)
      e.writeUInt16LE(((q << 14) | (theta << 8)) ^ 32768, 16)
    }
    if (op === 8) {
      const r = (v[5] * Math.PI) / 128
      const c = Math.cos(r),
        s = Math.sin(r)
      for (const [i, n] of [x * c + y * s, y * c - x * s].entries()) {
        const diff = ((a.readInt16LE(16 + 2 * i) - n) * Math.PI) / 32768
        assert.ok(Math.abs(Math.sin(diff / 2)) < 0.0004)
      }
      a.copy(e, 16, 16, 20)
    }
    assert.ok(e.equals(a), 'opcode ' + op + ' ' + x + ',' + y)
  })
})
