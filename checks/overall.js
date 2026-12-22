import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { measure } from '../lab/measure.js'
import { normalizedPixels } from '../lab/pixels.js'
import { playback } from '../web/playback.js'
import { cartridge } from './cartridge.js'

const release = process.env.RIPPLE_OVERALL || 'g12'
const root = release === 'g18' ? 'build/overall-g18/' : 'build/overall/'
const wasm = (file) => readFileSync(root + file + '.wasm', 'base64')
const simd = wasm(release + '/player-simd')
const options = {
  images: [
    ['stock', wasm('stock/player')],
    ['scalar', wasm(release + '/player')],
    ['simd', simd],
    ['rewind', simd],
  ],
  warmup: 2,
  span: 2,
  round: 1,
  mapper: 1,
  pal: true,
  splitCompile: true,
  overall: true,
  rom: cartridge(1, true).toString('base64'),
  frames: Array.from({ length: 6 }, (_, i) => [i & 1, (i >> 1) & 1]),
}

test('overall bench excludes warmup and rejects incorrect pictures and samples', async () => {
  globalThis.window = { playback, normalizedPixels }
  try {
    const stats = await measure(options)
    assert.deepEqual(
      stats.map((s) => s.name),
      options.images.map(([name]) => name),
    )
    for (const row of stats) {
      assert.equal(row.times.length, 2)
      assert.ok(row.times.every((t) => t > 0))
    }
    window.normalizedPixels = (c, scratch) => {
      const pixels = normalizedPixels(c, scratch)
      if (c.save_state) pixels[0] ^= 1
      return pixels
    }
    await assert.rejects(measure(options), /pixels mismatch at block ending 2/)
    window.normalizedPixels = normalizedPixels
    window.playback = (c) => {
      const t = playback(c)
      return {
        ...t,
        run(...args) {
          const samples = t.run(...args)
          samples[0] ^= 1
          return samples
        },
      }
    }
    await assert.rejects(measure(options), /rewind pcm mismatch at block ending 2/)
  } finally {
    delete globalThis.window
  }
})
