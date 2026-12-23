import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { image, install, fixture } from './st011-rom.js'
import { st011Firmware } from '../web/st011.js'

const root = 'build/g' + (process.env.RIPPLE_ST011 || 126) + '/probe'
const [code, data] = fixture()
code.fill(0x5c)
data.fill(0xb7)
test('ST011 local pair rejects absent, swapped, truncated and unknown parts', async () => {
  for (const pair of [[], [code], [data, code], [code, data.subarray(1)], [code.subarray(1), data]])
    await assert.rejects(st011Firmware(...pair), /Expected st011/)
  await assert.rejects(st011Firmware(code, data), /Unrecognized st011.program/)
})
for (const file of files)
  test(file + ' ST011 explicit load and firmware isolation', () => {
    const p = session(file, cartridge(), root, 1)
    const rom = image()
    const old = p.save()
    assert.equal(p.load(rom), 0)
    assert.equal(install(p.c, cartridge(), [code, data]), 0)
    assert.equal(install(p.c, rom, [data, code]), 0)
    assert.equal(install(p.c, rom, [code, data.subarray(1)]), 0)
    sameState(old, p.save())
    assert.equal(install(p.c, rom, [code, data]), 17)
    const staging = Buffer.from(p.c.memory.buffer, p.c.rom_buffer() + rom.length, 53280)
    assert.ok(staging.every((x) => !x))
    p.c.reset()
    const saved = p.save()
    for (const part of [code, data]) assert.ok(!Buffer.from(saved.bytes).includes(part))
    assert.equal(p.load(rom), 0)
    sameState(saved, p.save())
    assert.equal(p.load(cartridge()), 1)
  })
