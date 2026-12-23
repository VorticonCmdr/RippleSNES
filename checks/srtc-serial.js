import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { files, session } from './gsu-session.js'
import { program, wram, probe } from './srtc-rom.js'

const date = [8, 5, 9, 5, 3, 2, 9, 2, 2, 4, 2, 10] // 2024-02-29 23:59:58
const sample = [15, ...date, 4, 15]
const reads = (n) => Array(n).fill(16)
const ops = [
  14,
  4,
  16,
  13,
  ...reads(15),
  14,
  0,
  ...date,
  16,
  13,
  ...reads(30),
  14,
  0,
  7,
  15,
  13,
  ...reads(15),
  14,
  6,
  16,
  13,
  ...reads(4),
  13,
  ...reads(15),
]
const expected = [0, 15, ...Array(13).fill(0), 15, 0, ...sample, ...sample]
const partial = sample.slice()
partial[1] = 7
expected.push(...partial, 0, ...partial.slice(0, 4), ...partial)

test('Sharp serial reference traces', () => {
  if (process.env.SRTC_REFERENCE)
    for (const name of ['ares', 'snes9x']) {
      assert.deepEqual(
        [...execFileSync('build/g78/' + name, { input: Buffer.from(ops) })],
        expected,
        name,
      )
    }
  for (const file of files) {
    const rom = program(false, ({ read, write, dma }) => {
      let n = 0
      for (const [i, op] of ops.entries()) {
        const base = [0, 0x3f0000, 0x800000, 0xbf0000][i % 4]
        if (op === 16) read(base + 0x2800, 0x10000 + n++)
        else write(base + 0x2801, op | 0x90)
      }
      write(0x2801, 13)
      write(0x2800, 14)
      read(0x802801, 16)
      read(0x3f2802, 17)
      dma(0x802800, 15, 0x12000)
      read(0x2800, 18)
    })
    const p = session(file, rom, probe, 11)
    p.c.run_frame(0, 0)
    assert.deepEqual([...wram(p, 0x10000, expected.length)], expected)
    assert.deepEqual([...wram(p, 16, 3)], [128, 63, 15])
    assert.deepEqual([...wram(p, 0x12000, 15)], partial)
  }
})

test('reset preserves date and restarts the serial read', () => {
  const rom = program(false, ({ read, write, code, dma }) => {
    code.push(0xaf, 0, 0x60, 0x20, 0xd0, 0)
    const branch = code.length - 1
    write(0x206000, 1)
    for (const v of [14, 0, ...date, 13]) write(0x2801, v)
    code[branch] = code.length - branch - 1
    dma(0x2800, 5, 0x10000)
    read(0x2800, 16)
  })
  for (const file of files) {
    const p = session(file, rom, probe, 11)
    for (let i = 0; i < 2; ++i) {
      p.c.run_frame(0, 0)
      assert.deepEqual([...wram(p, 0x10000, 5)], sample.slice(0, 5))
      p.c.reset()
    }
  }
})
