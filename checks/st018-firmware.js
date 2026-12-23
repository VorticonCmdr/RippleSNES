import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { cartridge } from './cartridge.js'
import { image, install, fixture } from './st018-rom.js'
import { st018Firmware } from '../web/st018.js'

const root = 'build/g' + (process.env.RIPPLE_ST018 || 136) + '/probe'
const [code, data] = fixture()
code.fill(0x5c)
data.fill(0xb7)
test('ST018 local pair rejects absent, swapped, truncated and unknown parts', async () => {
  for (const pair of [[], [code], [data, code], [code, data.subarray(1)], [code.subarray(1), data]])
    await assert.rejects(st018Firmware(...pair), /Expected st018/)
  await assert.rejects(st018Firmware(code, data), /Unrecognized st018.program/)
})
for (const file of files)
  test(file + ' ST018 explicit load and firmware isolation', () => {
    const p = session(file, cartridge(), root, 1)
    const rom = image()
    const old = p.save()
    assert.equal(p.load(rom), 0)
    assert.equal(install(p.c, cartridge(), [code, data]), 0)
    assert.equal(install(p.c, rom, [data, code]), 0)
    assert.equal(install(p.c, rom, [code, data.subarray(1)]), 0)
    sameState(old, p.save())
    assert.equal(install(p.c, rom, [code, data]), 18)
    const staging = Buffer.from(p.c.memory.buffer, p.c.rom_buffer() + rom.length, 163872)
    assert.ok(staging.every((x) => !x))
    p.c.reset()
    const saved = p.save()
    for (const part of [code, data]) assert.ok(!Buffer.from(saved.bytes).includes(part))
    assert.equal(p.load(rom), 0)
    sameState(saved, p.save())
    assert.equal(p.load(cartridge()), 1)
  })
