import test from 'node:test'
import assert from 'node:assert/strict'
import { ports, oracle } from './dsp3-ports.js'
test('4×3 wrapped neighbours, clockwise from north', () => {
  ports(({ send, word, get, sr }) => {
    send(6)
    word(0x304)
    for (const [xy, around] of [
      [0, [8, 9, 1, 4, 3, 11]],
      [1, [9, 2, 6, 5, 4, 0]],
      [0x203, [7, 8, 0, 3, 2, 10]],
    ]) {
      send(3)
      word(xy)
      get(4 * (xy >> 8) + (xy & 255))
      around.forEach((v, i) => {
        send(7)
        sr(132)
        send(i)
        sr(128)
        word(xy)
        get((v % 4) + 256 * Math.floor(v / 4), v)
        sr(132)
      })
    }
    for (const [dim, offset] of [
      [0, 255],
      [65535, 0xff00],
    ]) {
      send(6)
      word(dim)
      send(3)
      word(65535)
      get(offset)
    }
  })
})
test('diagnostic word count, checksum and restart', () => {
  const bytes = ports(({ send, word, block, sr }) => {
    send(31)
    word(0x8080)
    block(2048)
    sr(132)
  })
  let sum = 0
  for (let i = 0; i < 2048; i += 2) sum += bytes.readUInt16LE(i)
  assert.equal(sum & 65535, 0x40d5)
})
test('coordinate echo, terminators and dummy words', () => {
  ports(({ send, word, get, sr }) => {
    send(2)
    word(1, 2, 3, 0x1234, 0x5678)
    get(1, 0x1234, 0x5678)
    word(5, 65535)
    sr(132)
    send(16)
    word(3, 4, 5, 65535)
    sr(132)
    send(28)
    word(1, 2, 3)
    get(0, 0)
    sr(132)
    for (const op of [12, 15]) {
      send(op)
      word(65535)
      get(0)
      sr(132)
    }
  })
})
test('documented version and actual startup bytes', () => {
  ports(
    ({ send, word, get, sr }) => {
      send(47)
      word(0xba8f)
      get(0x300)
      sr(132)
    },
    { reference: false },
  )
  if (process.env.DSP3_REFERENCE)
    assert.deepEqual([...oracle([1, 47, 1, 143, 1, 186, 0, 0, 0, 0])], [186, 186])
})
