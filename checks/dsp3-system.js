import test from 'node:test'
import assert from 'node:assert/strict'
import { scene } from './dsp3-scene.js'
import { ports } from './dsp3-ports.js'
import { compareGX } from './gx-compare.js'
import { probe, battery, wram } from './dsp3-rom.js'
import { crc32 } from 'node:zlib'
test('combat arithmetic, angle wrap and signed coordinates', () => {
  ports(
    ({ send, word, get, sr }) => {
      for (const [a, b] of [
        [80, 75],
        [65535, 65535],
        [512, 256],
        [16, 0],
      ]) {
        send(0)
        word(a, b)
        get(a * b, Math.floor((a * b) / 65536))
        sr(132)
      }
      for (const [a, y, x] of [
        [0, 48, -143],
        [32, -143, -48],
        [64, -48, 143],
        [96, 143, 48],
        [128, 48, -143],
      ]) {
        send(1)
        word(a, -143, 48)
        get(y, x)
        sr(132)
      }
    },
    { reference: false },
  )
})
for (const pal of [false, true])
  test('input, decode, VRAM and movement PAL=' + pal, async () => {
    const pads = Array.from({ length: 36 }, (_, i) => [+(i >= 15 && i < 25), 0])
    const images = []
    const report = await compareGX(
      scene('scene', pal),
      pads,
      probe,
      !!process.env.GX_REFERENCE,
      (i, p) => {
        if (i < 6) return
        assert.equal(battery(p)[0], pads[i - 1][0])
        assert.equal(wram(p, 80, 8).toString(), 'ABABABAB')
        assert.equal(wram(p, 144, 20).toString('hex'), '1f00012000012900013100012700011e0001ffff')
        images.push(crc32(p.video()))
      },
    )
    assert.equal(new Set(images).size, 2)
    assert.ok(report.sound > 20)
    assert.deepEqual(report.isolated, {})
    if (process.env.GX_REFERENCE) assert.deepEqual(report.counts, { samples: 36, pcm: 36 })
  })
