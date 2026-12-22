// Fixed local route, USA revision 0. No cartridge bytes or SRAM required in the repository.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { digest } from './flight-input.js'

export const frames = 2150, walk = 1410, jump = 1470

export function cartridge(path) {
  if (!path) throw Error('Pass the local Kirby Super Star USA revision 0 cartridge.')
  const bytes = readFileSync(path)
  const rom = bytes.length === 0x400200 ? bytes.subarray(512) : bytes
  assert.equal(digest(rom), '4e095fbbdec4a16b075d7140385ff68b259870ca9e3357f076dfff7f3d1c4a62', 'route revision')
  return rom
}

export function route(omit = 0) {
  const pads = new Uint16Array(frames)
  function press(frame, length, button) {
    if (frame === omit) return
    for (let i = frame - 1; i < frame - 1 + length; ++i) pads[i] |= button
  }
  // Start through the title, file selection, Spring Breeze and tutorial.
  for (let f = 300; f <= 1300; f += 100) press(f, 8, 8)
  const right = 128, B = 1, Y = 2, A = 256
  press(walk, 150, right)
  press(jump, 12, B)
  press(1570, 8, A)
  press(1670, 12, B)
  press(1720, 350, right)
  press(1880, 18, B)
  press(1990, 48, Y)
  return pads
}
