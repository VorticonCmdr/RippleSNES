// Optional local replay. Each hundredth frame crosses module and milestone.
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { cartridge, route } from './gx-input.js'
import { session, sameState } from './gsu-session.js'
import { battery, wram } from './dsp3-rom.js'
const rom = cartridge(process.argv[2])
const a = session('player.wasm', rom, 'build/g124/g123', 16)
const b = session('player-simd.wasm', rom, 'build/g124/site', 16)
const pictures = new Map([
  [3, 124204615],
  [1200, 3329903899],
  [2400, 244149036],
  [2520, 1525301904],
  [2600, 2471091188],
  [3700, 2246117087],
  [5100, 1954655993],
  [7200, 2725197374],
  [17000, 3198954865],
  [24800, 4063990473],
  [26000, 3990315078],
  [26800, 824606476],
  [28000, 511470804],
  [29000, 1189484071],
])
for (const [i, pad] of route(29000).entries()) {
  const frame = i + 1
  assert.deepEqual(a.t.run(...pad), b.t.run(...pad))
  assert.ok(
    a.video().equals(b.video()) &&
      wram(a, 0, 131072).equals(wram(b, 0, 131072)) &&
      battery(a).equals(battery(b)),
    'board differs on frame ' + frame,
  )
  if (pictures.has(frame)) assert.equal(crc32(b.video()), pictures.get(frame))
  if (frame % 100 === 0) {
    const [from, to] = frame % 200 ? [b, a] : [a, b]
    const state = from.save()
    sameState(state, to.save())
    to.c.reset()
    to.restore(state)
    sameState(state, to.save())
  }
  if (frame % 5000 === 0) console.log(frame)
}
console.log('PASS 290 restores, 14 picture checksums')
