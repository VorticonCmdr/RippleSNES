import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export function cartridge(path) {
  const b = readFileSync(path)
  const rom = b.length === 0x100200 ? b.subarray(512) : b
  assert.equal(
    createHash('sha256').update(rom).digest('hex'),
    '0cfea1ceee12d8276fedaf08f64e9413dccbd71ab83ae404b10276b893d46f6d',
    'Expected SD Gundam GX Japan rev 0',
  )
  return rom
}
