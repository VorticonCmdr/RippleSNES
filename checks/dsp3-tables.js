import test from 'node:test'
import assert from 'node:assert/strict'
import { ports } from './dsp3-ports.js'
import { encode, narrow, wide } from './dsp3-stream.js'
import { blank } from './obc1-scene.js'
test('refill during every table alignment and both prefix widths', () => {
  for (const lengths of [narrow, wide]) {
    const align = new Set()
    for (let n = 0; n < 16; n++) {
      const a = encode([...Array(n).fill(-33), -40, 41, 43, 46, 50, 69, 250, 0], lengths, [[0]])
      align.add(a.header % 16)
      ports(({ send, word, sr, h }) => {
        send(56)
        word(a.size, a.count)
        sr(192)
        for (const v of a.input.slice(0, Math.floor(a.header / 16))) {
          send(v)
          sr(208)
          send(v >> 8)
          sr(192)
        }
        blank(h)
        sr(192)
      })
    }
    assert.equal(align.size, 16)
  }
})
test('maximum symbol count and invalid stream headers', () => {
  ports(
    ({ send, word, sr }) => {
      for (const count of [0, 513, 65535]) {
        send(56)
        word(count)
        sr(132)
      }
      send(56)
      word(1, 0)
      sr(132)
      send(56)
      word(512, 1)
      for (let i = 0; i < 64; i++) {
        word(0x5555)
        sr(192)
      }
    },
    { reference: false },
  )
})
