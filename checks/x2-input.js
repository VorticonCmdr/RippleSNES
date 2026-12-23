import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export function cartridge(path) {
  if (!path) throw Error('Pass the local Mega Man X2 USA revision 0 cartridge.')
  const bytes = readFileSync(path)
  const rom = bytes.length === 0x180200 ? bytes.subarray(512) : bytes
  assert.equal(createHash('sha256').update(rom).digest('hex'),
    'f3246755f608a1e1dc9c848b61da3b824c7853b29b3be40df6fc7f2793a887ed')
  return rom
}

export const frames = 3350, walk = 2300, jump = 2580
export function route(omit = 0) {
  const pads = new Uint16Array(frames)
  function press(frame, length, button) {
    if (frame === omit) return
    for (let i = frame - 1; i < frame - 1 + length; ++i) pads[i] |= button
  }
  press(900,8,8)
  press(1100,8,8)
  press(walk, frames - walk + 1, 128)
  for (let f = 2305; f < frames; f += 20) press(f,6,2)
  for (const f of [2350, 2440, jump, 2720, 2900, 3030, 3250]) press(f,18,1)
  return pads
}
