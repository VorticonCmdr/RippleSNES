import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export function cartridge(path) {
  if (!path) throw Error('Pass the local Super Power League 4 Japan revision 0 cartridge.')
  const input = readFileSync(path)
  const rom = input.length === 0x200200 ? input.subarray(512) : input
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '0847c8f8021af9c7c139c98312e4974308650c2cbcb617161bb56c46626258bb',
  )
  return rom
}

// The diagnostic asks for two power cycles. The caller preserves SRAM.
export const resets = [250, 450]
export const frames = 3300
export function route(omit = 0) {
  const pads = new Uint16Array(frames)
  function press(frame, value) {
    if (frame !== omit) pads.fill(value, frame - 1, frame + 7)
  }
  press(20, 256)
  press(290, 1)
  press(800, 8)
  press(950, 8)
  press(1100, 256)
  press(1180, 32)
  for (let i = 0; i < 16; i++) press(1250 + 120 * i, 256)
  return pads
}
