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

export const frames = 4400, walk = 3870, attack = 3980
export function route(omit = 0) {
  const pads = new Uint16Array(frames)
  function press(first, n, button) {
    if (omit !== first) pads.fill(button,first-1,first-1+n)
  }
  for (const f of [1250,1450,1650]) press(f,8,8)
  press(1530,6,32)
  for (const f of [1980,2180,2380,2580]) press(f,8,1)
  press(walk,60,128)
  press(attack,8,512)
  press(4050,8,1)
  press(4080,25,64)
  press(4200,8,2)
  return Array.from(pads,(v,i)=>[v,i<2699 ? v : 0])
}
