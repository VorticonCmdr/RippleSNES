import test from 'node:test'
import { ports } from './dsp3-ports.js'
import { stage } from './dsp3-rom.js'
const signed = stage >= 122
const near = [31, 32, 41, 49, 39, 30]
function start({ send, word, get }, xy = 0x404) {
  send(6)
  word(0x909)
  send(62)
  word(xy)
  get(xy ? 40 : 0)
}
function ring({ send, word, get, sr, byte }, r, cells, weights, block = false) {
  send(30)
  word(r << 8)
  for (const i of cells) {
    get(i)
    sr(132)
    send(block && i === 32 ? 129 : 0)
    sr(132)
    send(1)
    sr(128)
  }
  get(65535)
  sr(128)
  word(r << 8)
  for (const [j, i] of cells.entries()) {
    get(i)
    sr(132)
    byte(weights[j])
    sr(128)
  }
  get(65535)
  sr(132)
}
test('equal costs, obstacle, edge and origin change', () => {
  ports((h) => {
    start(h)
    ring(h, 1, near, [1, 255, 1, 1, 1, 1], true)
    start(h, 0)
    ring(h, 1, [72, 73, 1, 9, 8, 80], [1, 1, 1, 1, 1, 1])
  })
})
test('repeat and expand a completed search', () => {
  ports(
    (h) => {
      start(h)
      ring(h, 1, near, [1, 1, 1, 1, 1, 1])
      ring(h, 1, [33, 51, 58, 47, 29], Array(5).fill(255))
      ring(
        h,
        2,
        [22, 23, 33, 42, 51, 50, 58, 48, 47, 38, 29, 21],
        signed ? Array(12).fill(255) : [255, 255, 255, 255, 255, 255, 1, 1, 255, 255, 255, 255],
      )
    },
    { reference: !signed },
  )
})
test('three radii in side order', () => {
  const cells = [
    31, 22, 23, 13, 14, 24, 32, 33, 42, 25, 34, 43, 41, 51, 50, 52, 60, 59, 49, 58, 48, 67, 57, 56,
    39, 47, 38, 46, 37, 28, 30, 29, 21, 19, 20, 12,
  ]
  ports(
    (h) => {
      start(h)
      ring(
        h,
        3,
        cells,
        signed
          ? cells.map((_, j) => [1, 2, 2, 255, 255, 255][j % 6])
          : cells.map((i) => (near.includes(i) || i === 58 || i === 59 ? 1 : 255)),
      )
    },
    { reference: !signed },
  )
})
test('invalid weight index aborts safely', () => {
  ports(
    ({ send, word, sr }) => {
      send(6)
      word(0xffff)
      send(62)
      word(0x3000)
      sr(132)
      send(30)
      word(256)
      sr(132)
    },
    { reference: false },
  )
})
