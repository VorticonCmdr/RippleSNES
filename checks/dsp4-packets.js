import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { program, words, data, probe, wram } from './dsp4-rom.js'
import { session, files } from './gsu-session.js'

export const bytes = (...values) => Buffer.from(values.flatMap((v) => [v & 255, (v >> 8) & 255]))

export function oracle(steps) {
  const input = Buffer.concat(
    steps.map(([values]) => Buffer.concat([Buffer.of(values.length * 2), bytes(...values)])),
  )
  const { status, stdout, stderr } = spawnSync('build/g107/dsp4-reference', [], { input })
  assert.equal(status, 0, String(stderr))
  let i = 0
  const results = steps.map(([values, out, next = 0], j) => {
    const count = stdout.readUInt16LE(i + 1)
    assert.equal(stdout[i], next, 'next input after step ' + j)
    assert.equal(count, typeof out === 'number' ? out : out.length, 'result length after step ' + j)
    i += 3
    const ref = stdout.subarray(i, i + count)
    i += count
    if (typeof out !== 'number') assert.deepEqual(out, ref, 'independent result at step ' + j)
    return ref
  })
  assert.equal(i, stdout.length)
  return results
}

// Each entry contains an input packet (in words), expected output
// bytes or count, and the next required input byte count (0 for idle).
export function packets(steps, pal = false) {
  const expected = process.env.DSP4_REFERENCE ? oracle(steps) : steps.map(([, out]) => out)
  let end = 0
  const rom = program(pal, (h) => {
    for (const [values, out] of steps) {
      words(h, ...values)
      const size = typeof out === 'number' ? out : out.length
      if (size) h.dma(data, size, 0x10000 + end, 0)
      end += size
    }
    h.write(0x7e0010, 91)
  })
  const players = files.map((file) => session(file, rom, probe, 15))
  for (const p of players) {
    for (let i = 0; i < 16 && !wram(p, 16, 1)[0]; i++) p.c.run_frame(0, 0)
    assert.equal(wram(p, 16, 1)[0], 91)
  }
  const blocks = players.map((p) => wram(p, 0x10000, end))
  assert.deepEqual(...blocks)
  let pos = 0
  return expected.map((out, i) => {
    const size = typeof out === 'number' ? out : out.length
    const actual = Buffer.from(blocks[0].subarray(pos, pos + size))
    if (typeof out !== 'number') assert.deepEqual(actual, out, 'packet ' + i)
    pos += size
    return actual
  })
}
