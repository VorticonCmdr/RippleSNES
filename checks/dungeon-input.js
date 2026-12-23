import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export function cartridge(path) {
  const input = readFileSync(path)
  const rom = input.length === 0x100200 ? input.subarray(512) : input
  assert.equal(createHash('sha256').update(rom).digest('hex'),
    '2dfc2e037679a62a960dab9682bca6d1b2737f603edd336c8b2fdf05db10cc07',
    'Expected Dungeon Master USA revision 0')
  return rom
}
