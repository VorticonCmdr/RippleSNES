import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { session } from './gsu-session.js'

export function cartridge(path) {
  const b = readFileSync(path)
  const rom = b.length === 0x100200 ? b.subarray(512) : b
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '405c33f64701faf40963a4e6a2d0d69420e6751caf436387ddd3e145b25ed46c',
    'Expected F1 ROC II USA rev 0',
  )
  return rom
}
// Generate ordinary pad input once from an untimed G103 run. All players
// receive exactly those masks. No game memory is used to steer.
export function route(rom) {
  const p = session('player-simd.wasm', rom, 'build/g103/probe', 14)
  const masks = new Uint16Array(12600)
  masks.fill(1, 1599)
  for (const i of [300, 600, 840, 1080, 1300, 1510, 10250, 10640, 10900, 11200, 11500]) {
    masks.fill(
      8,
      i - 1,
      i - 1 + (i === 840 || i === 1300 ? 7 : i === 600 || i === 1510 ? 6 : i > 10000 ? 4 : 5),
    )
  }
  function road(y) {
    const line = p.video().subarray(1024 * (y + 8), 1024 * (y + 9))
    let min = 256,
      max = -1
    for (let x = 0; x < 256; x++) {
      const j = x * 4
      if (line[j] < 55 || line[j] > 205 || line[j] !== line[j + 1] || line[j] !== line[j + 2])
        continue
      min = Math.min(min, x)
      max = x
    }
    return max - min < 15 ? 0 : (min + max) / 2 - 128
  }
  let direction = 0
  for (let i = 0; i < masks.length; i++) {
    if (i + 1 >= 2300 && (i + 1) % 3 === 0) {
      const delta = road(66) * 0.4 + road(100) * 0.2 + road(80) * 0.4
      direction = delta > 11 ? 128 : delta < -11 ? 64 : 0
    }
    masks[i] |= direction
    p.c.run_frame(masks[i], 0)
    new DataView(p.c.memory.buffer, p.c.st010_trace()).setUint32(0, 0, true)
  }
  return masks
}
