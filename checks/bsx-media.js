import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { bios, size, root } from './bsx-rom.js'
import { prepareBSX, bsxLoader, mountBSX } from '../web/bsx.js'
const base = bios(),
  pack = Buffer.alloc(size, 0x55)
export const expected = createHash('sha1').update(base).digest('hex')
const prepare = bsxLoader(expected)
test('BS-X explicit roles and firmware validation', async () => {
  await assert.rejects(prepareBSX({ bios: base, slot: 'empty' }), /Unrecognized/)
  for (const invalid of [
    {},
    { slot: 'pack' },
    { slot: 'empty', pack },
    { slot: 'blank', pack },
    { slot: 'pack', pack: base },
    { slot: 'pack', pack: pack.subarray(1) },
    { slot: 'empty', bios: pack },
    { slot: 'empty', bios: base.subarray(1) },
    { slot: 'empty', seed: -1 },
  ]) {
    await assert.rejects(prepare({ bios: base, ...invalid }))
  }
  const header = Buffer.alloc(512)
  const prefixed = await prepare({
    bios: Buffer.concat([header, base]),
    slot: 'pack',
    pack: Buffer.concat([header, pack]),
  })
  assert.ok(base.equals(prefixed.base) && pack.equals(prefixed.flash))
  const blank = await prepare({ bios: base, slot: 'blank' })
  assert.ok(blank.flash.every((b) => b === 255))
  assert.equal((await prepare({ bios: base, slot: 'empty' })).flash.length, 0)
})
for (const file of files)
  test(file + ' atomic mount', async () => {
    const p = session(file, cartridge(), root, 1)
    p.t.run(0, 0)
    const old = p.save()
    for (const args of [
      [size - 1, 0, 1, 0],
      [size, 300, 1, 0],
      [size, size, 3, 0],
      [size, size, 0, 86400],
      [size, size, 1, 0],
    ]) {
      assert.equal(p.c.load_bsx(...args), 0)
      sameState(old, p.save())
    }
    assert.match(
      await mountBSX(p.c, await prepare({ bios: base, slot: 'pack', pack })),
      /^[0-9a-f]{64}$/,
    )
    assert.equal(p.c.battery_size(), 32768)
    assert.equal(p.load(cartridge()), 1)
  })
