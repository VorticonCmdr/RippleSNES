import test from 'node:test'
import assert from 'node:assert/strict'
import { ports } from './dsp3-ports.js'
import { encode, narrow, wide } from './dsp3-stream.js'
import { blank } from './obc1-scene.js'
import { session, files } from './gsu-session.js'
import { probe, program, wram } from './dsp3-rom.js'
import { expand } from './dsp3-host.js'
function check({ send, sr, word, get, h }, a, pause = false) {
  send(56)
  sr(128)
  word(a.size, a.count)
  let n = 0
  for (const [end, v] of a.results) {
    while (16 * n < end) {
      sr(192)
      word(a.input[n++])
    }
    sr(128)
    get(v)
    if (pause && v >= 32768) blank(h)
  }
  sr(132)
}
test('literal and reference tokens across all alignments, back to back', () => {
  for (const widths of [narrow, wide, [1, 2, 3, 8]]) {
    for (let pad = 0; pad < 16; pad++) {
      const a = encode([12, 13, 16, 35, 256, 511, 2, 3, ...Array(pad).fill(-11)], widths, [
        [0],
        [1],
        [2],
        [3],
        [4, 255],
        [5, 4095, true],
        [4, 0],
        [6],
        [7],
      ])
      ports((h) => {
        check(h, a, pad === 0)
        check(h, a)
      })
    }
  }
})
test('undefined suffix does not index stale data', () => {
  const a = encode([1], narrow, [[7]])
  ports(
    ({ send, word, sr }) => {
      send(56)
      word(1, 1, ...a.input)
      sr(132)
    },
    { reference: false },
  )
})
test('host copies overlapping match, checks VRAM readback', () => {
  const rom = program(false, expand)
  for (const file of files) {
    const p = session(file, rom, probe, 16)
    p.c.run_frame(0, 0)
    for (const i of [64, 80]) assert.deepEqual([...wram(p, i, 8)], [65, 66, 65, 66, 65, 66, 65, 66])
  }
})
test('reset interrupts an incomplete symbol and accepts a fresh stream', () => {
  const rom = program(false, (h) => {
    expand(h)
    h.write(0x208000, 56)
    for (const v of [3, 0, 1, 0, 0, 0]) h.write(0x208000, v)
    h.read(0x20c000, 100)
  })
  for (const file of files) {
    const p = session(file, rom, probe, 16)
    for (let i = 0; i < 2; i++) {
      p.c.run_frame(0, 0)
      assert.equal(wram(p, 100, 1)[0], 192)
      assert.equal(wram(p, 71, 1)[0], 66)
      p.c.reset()
    }
  }
})
