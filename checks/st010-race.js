import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, vector, vectorPlayer } from './st010-vectors.js'
import { files, session } from './gsu-session.js'
import { probe } from './st010-rom.js'
import { course } from './st010-scene.js'

test('stable unsigned standings and oversized requests', () => {
  const inputs = []
  for (let n = 0; n <= 32; n++) {
    const v = vector(2)
    v.writeUInt16LE(n, 36)
    for (let i = 0; i < 32; i++) {
      v.writeUInt16LE(((i * 3) % 6) * 21845, 64 + 2 * i)
      v.writeUInt16LE(0x8000 + i, 128 + 2 * i)
    }
    inputs.push(v)
  }
  compare(inputs, (v, a) => {
    const e = Buffer.from(v)
    Array.from({ length: v[36] }, (_, i) => [
      v.readUInt16LE(64 + 2 * i),
      v.readUInt16LE(128 + 2 * i),
    ])
      .sort((a, b) => b[0] - a[0])
      .forEach(([rank, id], i) => {
        e.writeUInt16LE(rank, 64 + 2 * i)
        e.writeUInt16LE(id, 128 + 2 * i)
      })
    assert.ok(e.equals(a))
  })
  for (const file of files) {
    const run = vectorPlayer(file)
    for (const n of [33, 256, 65535]) {
      const v = Buffer.from(inputs[32])
      v.writeUInt16LE(n, 36)
      assert.ok(run(v).equals(v))
    }
  }
})

test('steering, wraparound, thresholds, flags and consecutive waypoints', () => {
  const inputs = []
  function turn(x, y, theta, vertical) {
    const v = vector(5)
    ;[
      x,
      y,
      0,
      0,
      0,
      0,
      theta,
      0,
      0,
      0,
      50000,
      5000,
      52000,
      vertical ? 32768 : 0,
      0x4000,
      90,
      0xa023,
    ].forEach((w, i) => v.writeUInt16LE(w & 65535, 192 + 2 * i))
    return v
  }
  for (const n of [7, 8, 127, 128, -7, -8, -127, -128]) {
    inputs.push(
      turn(n, 0, 0, false),
      turn(0, n, 0, false),
      turn(n, 0, 0, true),
      turn(0, n, 0, true),
    )
  }
  for (const theta of [0, 1, 255, 256, 4095, 4096, 32768, 65535])
    inputs.push(turn(0, -256, theta, false))
  let seed = 97
  for (let i = 0; i < 300; i++) {
    const v = vector(5)
    for (let j = 192; j < 226; j++)
      v[j] = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24
    inputs.push(v)
  }
  const run = vectorPlayer(files[0])
  let step = turn(0, 200, 0xff00, false),
    wrapped = false
  for (let i = 0; i < 150; i++) {
    inputs.push(step)
    const next = run(step)
    if (Math.abs(next.readUInt16LE(204) - step.readUInt16LE(204)) > 60000) wrapped = true
    step = next
  }
  assert.ok(wrapped)
  compare(inputs, (v, a) => {
    const e = Buffer.from(v)
    const dx = ((v.readInt16LE(192) - v.readInt16LE(198)) << 16) >> 16
    const dy = ((v.readInt16LE(194) - v.readInt16LE(202)) << 16) >> 16
    const vertical = v[219] >= 128
    if (Math.abs(dx) < (vertical ? 8 : 128) && Math.abs(dy) < (vertical ? 128 : 8)) {
      e.writeUInt16LE(v.readUInt16LE(222), 192)
      e.writeUInt16LE(v.readUInt16LE(224) & 4095, 194)
      e.writeUInt16LE(v[225] >= 128 ? 65535 : 0, 218)
      e[220] |= 8
    }
    e.writeInt16LE(dx, 208)
    e.writeInt16LE(dy, 210)
    const delta = a.readInt16LE(206)
    const loss = Math.abs(delta) === 32768 ? 63488 : Math.abs(delta) >> 4
    const speed = v.readUInt16LE(212)
    e.writeUInt16LE(
      loss >= 256
        ? Math.max(0, speed - loss)
        : Math.min(speed + v.readUInt16LE(214), v.readUInt16LE(216)),
      212,
    )
    e.writeUInt16LE((v.readUInt16LE(204) + (delta < 0 ? -640 : delta > 255 ? 640 : 0)) & 65535, 204)
    for (const j of [196, 200]) assert.ok(a.readUInt32LE(j) < 2 ** 29)
    a.copy(e, 196, 196, 204)
    a.copy(e, 206, 206, 208)
    assert.ok(e.equals(a))
  })
})

test('all raster phases, 176 rows, complement and destructive shift', () => {
  compare(
    Array.from({ length: 256 }, (_, i) => vector(7, i * 256 + 253)),
    (v, a) => {
      const e = Buffer.from(v)
      e.writeUInt16LE(v[1], 0)
      for (let i = 0; i < 176; i++) {
        const scale = Math.round(7884.8 / (i + 8.8))
        const [x, y] = [240, 592].map((p) => a.readInt16LE(p + i * 2))
        const t = (v[1] * Math.PI) / 128
        assert.ok(
          Math.abs(x - scale * Math.cos(t)) < 1.1 && Math.abs(y - scale * Math.sin(t)) < 1.1,
        )
        ;[x, y, y ? ~y : 0, x].forEach((w, j) => e.writeInt16LE(w, 240 + 352 * j + i * 2))
      }
      assert.ok(e.equals(a))
    },
  )
})

test('indirect HDMA consumes four ST010 matrix tables', () => {
  for (const pal of [false, true]) {
    const results = files.map((file) =>
      [0, 1, 2].map((mode) => {
        const p = session(file, course(pal, mode), probe, 14)
        for (let i = 0; i < 5; i++) p.c.run_frame(0, 0)
        return Buffer.from(p.video())
      }),
    )
    assert.deepEqual(results[0], results[1])
    const [off, flat, angled] = results[0]
    assert.ok(!flat.equals(off) && !angled.equals(flat))
    assert.ok(
      new Set(new Uint32Array(angled.buffer, angled.byteOffset + 8192, 176 * 256)).size >= 3,
    )
  }
})
