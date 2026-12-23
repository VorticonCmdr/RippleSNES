import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export function cartridge(path) {
  const input = readFileSync(path)
  const rom = input.length === 0x100200 ? input.subarray(512) : input
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '2dfc2e037679a62a960dab9682bca6d1b2737f603edd336c8b2fdf05db10cc07',
    'Expected Dungeon Master USA revision 0',
  )
  return rom
}

export const frames = 10000
export function route(skip = 0) {
  const pads = new Uint16Array(frames)
  function press(f, button, duration, count = 1, period = 0) {
    for (let i = 0; i < count; i++, f += period)
      if (f !== skip) pads.fill(button, f - 1, f - 1 + duration)
  }
  press(150, 8, 6, 6, 150)
  press(1700, 128, 45)
  press(1960, 1, 14, 4, 150)
  press(2500, 64, 15)
  press(2650, 1, 14)
  press(2810, 128, 12)
  press(2950, 1, 14, 4, 170)
  press(3600, 64, 13)
  press(3800, 1, 16)
  press(3990, 128, 12)
  press(4150, 1, 16, 5, 180)
  press(4970, 128, 13)
  press(5120, 1, 16)
  press(5240, 64, 13)
  press(5380, 1, 16, 2, 150)
  press(5660, 128, 13)
  press(5790, 1, 16)
  press(5900, 64, 13)
  press(6030, 1, 16)
  press(6170, 64, 14)
  press(6320, 1, 16)
  press(6470, 128, 14)
  press(6600, 1, 16, 2, 150)
  press(6890, 128, 14)
  press(7030, 1, 16)
  press(7150, 64, 14)
  press(7300, 1, 16)
  press(7450, 64, 14)
  press(7600, 1, 16)
  press(7800, 128, 7)
  // Face the first mirror, inspect Iaido and confirm resurrection.
  press(7970, 1, 16, 2, 150)
  press(8270, 64, 10)
  press(8410, 1, 16)
  press(8560, 64, 39)
  press(8700, 16, 23)
  press(8840, 1, 16)
  press(9120, 1, 16)
  return pads
}
