import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export function cartridge(path) {
  const b = readFileSync(path)
  const rom = b.length === 0x100200 ? b.subarray(512) : b
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '6be49983976564f1fd9eff2f14f5bb41d3a0ff48573e39318088ecce286aca62',
    'Expected Top Gear 3000 USA rev 0',
  )
  return rom
}
