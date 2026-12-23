import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export function cartridge(path) {
  if (!path) throw Error('Pass the local Mega Man X2 USA revision 0 cartridge.')
  const bytes = readFileSync(path)
  const rom = bytes.length === 0x180200 ? bytes.subarray(512) : bytes
  assert.equal(createHash('sha256').update(rom).digest('hex'),
    'f3246755f608a1e1dc9c848b61da3b824c7853b29b3be40df6fc7f2793a887ed')
  return bytes
}
