import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export function cartridge(path) {
  if (!path) throw Error('Pass the local Street Fighter Alpha 2 USA revision 0 cartridge.')
  const bytes = readFileSync(path)
  const rom = bytes.length === 0x400200 ? bytes.subarray(512) : bytes
  assert.equal(createHash('sha256').update(rom).digest('hex'),
    '910a29f834199c63c22beddc749baba746da9922196a553255deade59f4fc127')
  return rom
}
