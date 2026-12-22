import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cartridge } from './cartridge.js'
import { measure } from '../lab/measure.js'
import { suite } from '../lab/suite.js'
import { normalizedPixels } from '../lab/pixels.js'
import { playback } from '../web/playback.js'

const wasm = (file) => readFileSync('build/profile/' + file + '.wasm', 'base64')
const images = [
  ['stock', wasm('player-simd')],
  ['clock-read-bulk', wasm('clock-read-bulk/player')],
  ['clock-read-bulk-blank', wasm('clock-read-bulk-blank/player')],
]

const cases = suite(null, { g9: true })
// PAL overscan, pseudo-hires and a nonzero Mode 7 matrix during forced blank.
const rom = cartridge(1, true)
const code = [0x78]
for (const [reg, value] of [
  [0, 0x80],
  [5, 7],
  [0x33, 12],
  [0x1c, 0],
  [0x1c, 1],
  [0x1e, 0],
  [0x1e, 1],
])
  code.push(0xa9, value, 0x8d, reg, 0x21)
rom.set([...code, 0x80, 0xfe])
cases.push({ id: 'blank-mode7', mapper: 1, pal: true, rom, frames: cases[0].frames })

function options({ rom, mapper, pal, frames }) {
  return {
    images,
    rom: rom.toString('base64'),
    mapper,
    pal,
    frames: frames.slice(0, 32),
    warmup: 8,
    span: 4,
    round: 0,
    comparePlayback: true,
    overall: true,
    splitCompile: true,
  }
}

for (const item of cases)
  test(item.id + ' matches G12 and exchanges snapshots', async (t) => {
    const players = []
    globalThis.window = {
      normalizedPixels,
      playback(c) {
        const timeline = playback(c)
        players.push(timeline)
        return timeline
      },
    }
    t.after(() => {
      delete globalThis.window
    })
    await measure(options(item))
    const states = players.map((p) => p.action('save'))
    for (const [i, p] of players.entries()) {
      p.action('rewind')
      p.action('restore', states[(i + 1) % states.length])
      p.action('ahead', true)
    }
    const audio = players.map((p) => p.run(12, 34))
    const expected = players[0].action('save')
    for (const [i, p] of players.entries()) {
      assert.deepEqual(audio[i], audio[0])
      assert.deepEqual(p.action('save'), expected)
    }
  })

test('trial benchmark catches even a final state-only mismatch', async (t) => {
  let index = 0
  globalThis.window = {
    normalizedPixels,
    playback(c) {
      const timeline = playback(c)
      if (!index++) return timeline
      return {
        ...timeline,
        changed() {
          if (timeline.position === 32) {
            // Battery RAM is serialized but outside WRAM, RGBA and audio checks.
            assert.ok(c.battery_size())
            new Uint8Array(c.memory.buffer, c.battery_buffer(), 1)[0] ^= 1
          }
          return timeline.changed()
        },
      }
    },
  }
  t.after(() => {
    delete globalThis.window
  })
  await assert.rejects(measure(options(cases[0])), /final state mismatch/)
})
