import { spawnSync } from 'node:child_process'
import { files, session } from './gsu-session.js'
import { probe, program, enable, battery } from './st010-rom.js'
import { blank } from './obc1-scene.js'
import assert from 'node:assert/strict'

// Issue one request per field from the CPU. Input vectors can replace
// the shared RAM between fields without touching the execution state.
export function vectorPlayer(file) {
  const rom = program(false, (h) => {
    h.write(enable, 0)
    const { code } = h,
      loop = code.length
    blank(h)
    code.push(
      0xaf,
      255,
      15,
      104,
      0x8f,
      32,
      0,
      104,
      0xa9,
      128,
      0x8f,
      33,
      0,
      104,
      0xaf,
      33,
      0,
      104,
      0x30,
      0xfa,
      0x4c,
      loop & 255,
      128 + (loop >> 8),
    )
  })
  const p = session(file, rom, probe, 14)
  p.c.run_frame(0, 0)
  return (input) => {
    input.copy(battery(p))
    p.c.run_frame(0, 0)
    return Buffer.from(battery(p))
  }
}
export function vector(op, x = 0, y = 0, z = 0) {
  const v = Buffer.alloc(4096, 0x5a)
  v[4095] = op
  for (const [i, n] of [x, y, z].entries()) v.writeUInt16LE(n & 65535, 2 * i)
  return v
}
export function reference(inputs) {
  const data = Buffer.concat(inputs)
  const r = spawnSync('build/g101/st010-reference', [], {
    input: data,
    maxBuffer: data.length + 65536,
  })
  assert.equal(r.status, 0, String(r.error ?? r.stderr))
  assert.equal(r.stdout.length, data.length)
  return inputs.map((_, i) => r.stdout.subarray(4096 * i, 4096 * (i + 1)))
}
export function compare(inputs, verify) {
  const expected = process.env.ST010_REFERENCE ? reference(inputs) : null
  const players = files.map(vectorPlayer)
  for (const [i, input] of inputs.entries()) {
    const [a, b] = players.map((run) => run(input))
    assert.ok(a.equals(b), 'scalar/SIMD ' + i)
    if (expected && !a.equals(expected[i])) {
      const j = a.findIndex((v, k) => v !== expected[i][k])
      assert.fail(
        'vector ' +
          i +
          ' op ' +
          input[4095] +
          ' byte ' +
          j +
          ' got ' +
          a[j] +
          ' expected ' +
          expected[i][j],
      )
    }
    verify(input, a)
  }
}
