import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export function cartridge(path) {
  if (!path) throw Error('Pass the local Daikaijuu Monogatari II Japan revision 0 cartridge.')
  const input = readFileSync(path)
  const rom = input.length === 0x500200 ? input.subarray(512) : input
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    'b8f31f3292609890e6321e6d925d60266c93e91f1a0e5999f7473adc7bb265f3',
  )
  return rom
}
export const frames = 13100
export function route(omit = 0) {
  const pads = new Uint16Array(frames)
  const press = (f, b = 256, n = 8) => {
    if (omit !== f) pads.fill(b, f - 1, f - 1 + n)
  }
  for (const f of [500, 700, 900, 1100, 2750, 2950]) press(f, 8)
  for (const f of [1300, 1500, 1700, 2120, 2500]) press(f)
  press(2430, 16)
  for (let i = 0; i < 355; i++) press(3110 + i * 24, 256, 7)
  press(11900, 32, 55)
  press(11975, 64, 55)
  press(12060, 16, 70)
  press(12160, 128, 60)
  press(12250, 512)
  press(12400, 1)
  press(12500, 8)
  return pads
}
