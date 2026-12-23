import test from 'node:test'
import assert from 'node:assert/strict'
import { packets, bytes } from './dsp4-packets.js'
import { probe, wram } from './dsp4-rom.js'
import { session, files } from './gsu-session.js'
import { shapes, bounds, viewport } from './dsp4-scene.js'

test('two clipped polygons, swapped guide, single-row slope, empty span and end', () => {
  const steps = [
    [bounds(), bytes(48 | (96 << 8)), 2],
    [[8192], 0, 16],
    [
      [4, 98, -2, 79, 0, 0, 0, 0],
      bytes(2, 4096, 46 + 94 * 256, 4092, 44 + 92 * 256, 1, 6144, 2 + 255 * 256),
      2,
    ],
    [[8192], 0, 16],
    [[3, 101, -4, 80, 0, 0, 0, 0], bytes(0, 0), 2],
    [[8192], 0, 16],
    [[8, 97, 5, 77, 0xc001, 0x3fff, -9, 30], 16, 2],
    [[8192], 0, 16],
    [[0, -2, 0, -1, 0, 0, 0, 0], bytes(0, 0), 2],
    [[32768], bytes(0)],
  ]
  const r = packets(steps)
  assert.equal(r[6].readUInt16LE(0), 1)
  assert.equal(r[6].readUInt16LE(4), 65280)
})

test('vehicle impact, terrain, clipped tiles and depth occlusion', () => {
  packets([
    [[3], 0],
    [[5], 0],
    [viewport, 0, 4],
    [[144, 0], 0, 4],
    [[130, 0x9000], 0, 14],
    [[32768, 8, 24, 16, 8, 16384, 32], bytes(20), 4],
    [[32, 4], 0, 2],
    [[0x2001], 0, 4],
    [[0, 0], bytes(1, 138 + 40 * 256, 0x2005, 0), 2],
    [[0x2e00], 0, 4],
    [[0, -160], bytes(0), 2],
    [[0], 0, 2],
    [[0xe000], 0, 4],
    [[0, -140], bytes(1, 254 + 40 * 256, 0xe004, 0), 2],
    [[0], 0, 4],
    [[100, 16384], 0, 10],
    [[0, 0, 20, -16, 1], 0, 2],
    [[0x4000], 0, 4],
    [[0, 0], bytes(1, 138 + 100 * 256, 238, 1, 138 + 92 * 256, 0x4001, 0), 2],
    [[0x6000], 0, 4],
    [[12, 0], bytes(0), 2],
    [[0x1000], 0, 4],
    [[0, 0x8000], 0],
    [[6], Buffer.concat([Buffer.of(166), Buffer.alloc(31)])],
  ])
})

test('projected OAM and HDMA window reach the PPU', () => {
  for (const pal of [true, false])
    for (const file of files) {
      for (const clip of [false, true]) {
        const p = session(file, shapes(pal, clip), probe, 15)
        for (let i = 0; i < 5; i++) p.c.run_frame(0, 0)
        assert.deepEqual([...wram(p, 16, 6)], [1, 0, 0, 0, 0, 0])
        assert.deepEqual([...wram(p, 0x1001, 2)], [48, 96])
        const red = p.video()[(256 * (8 + 66) + 70) * 4]
        assert.equal(red > 200, !clip)
      }
    }
})
