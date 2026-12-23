import { race } from './dsp4-race.js'
import { compareGear } from './gear-compare.js'
import { probe, wram } from './dsp4-rom.js'
import { crc32 } from 'node:zlib'
import assert from 'node:assert/strict'
import test from 'node:test'
for (const pal of [false, true])
  test('DSP-4 scene ' + (pal ? 'PAL' : 'NTSC'), async () => {
    const pads = Array.from({ length: 60 }, (_, i) => [+(i >= 20 && i < 30), +(i >= 40 && i < 50)])
    const hashes = [],
      x = []
    const result = await compareGear(race(pal), pads, probe, process.env.DSP4_REFERENCE, (i, p) => {
      hashes.push(crc32(p.video()))
      x.push([...wram(p, 0x121d, 1), ...wram(p, 0x123e, 1)])
    })
    assert.equal(result.sound, 60)
    for (const [j, [a, b]] of pads.entries())
      if (j > 0) {
        assert.deepEqual(x[j], [128 + a * 4, 128 + b * 4])
        assert.equal(hashes[j], a ? 2174027151 : b ? 2786705073 : 2969020991)
      }
    if (process.env.DSP4_REFERENCE) {
      assert.equal(result.ops[13], 118)
      assert.deepEqual(result.first, { samples: 1, pcm: 1 })
      assert.deepEqual(result.callbacks, { 1: 60 })
      assert.deepEqual(result.ops, result.refOps)
      assert.deepEqual(result.samples, pal ? [57600, 38263] : [47920, 31912])
    }
  })
