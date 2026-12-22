import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cartridge } from './cartridge.js'
import { padText, parsePads, sha, select } from '../lab/suite.js'

test('both 12-bit masks survive LF or CRLF and reject malformed rows', () => {
  const masks = [
    [4095, 0],
    [1, 2048],
    [256, 42],
  ]
  assert.deepEqual(parsePads(padText(masks).replaceAll('\n', '\r\n')), masks)
  for (const s of ['', '000 0100', '000  200', '000 xyz', '000 001\n\n'])
    assert.throws(() => parsePads(s))
})

test('replays resolve relative to their manifest and bind to the exact input', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ripple-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const manifest = join(dir, 'saved.ripple.json')
  const rom = cartridge()
  writeFileSync(join(dir, 'local.sfc'), rom)
  writeFileSync(join(dir, 'input.txt'), '00f 003\n')
  const base = { id: 'local', rom: 'local.sfc', mapper: 1, pal: false, sha256: sha(rom) }
  const get = (fields) => {
    writeFileSync(manifest, JSON.stringify([{ ...base, ...fields }]))
    return select(manifest, 'local')[0].frames
  }
  assert.deepEqual(get({ pads: 'input.txt' }), [[15, 3]])
  assert.deepEqual(get({ inputs: 'fff 000' }), [[4095, 0]])
  assert.throws(() => get({ pads: 'input.txt', inputs: '000 000' }))
  assert.throws(() => get({ id: 'pads', inputs: '000 000' }))
  assert.throws(() => get({ sha256: 'bad', inputs: '000 000' }), /digest mismatch/)
})
