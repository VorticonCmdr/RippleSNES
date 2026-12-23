import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { image, ports, probe } from './cx4-rom.js'

function program(pal) {
  const rom = image(pal, !pal)
  const code = [0x78]
  for (const [reg, byte] of [[0x4a,0x80],[0x4b,2],[0x48,0],[0x4c,1],[0x4f,0]])
    code.push(0xa9,byte,0x8d,reg,0x7f)
  code.push(0x80,0xfe)
  rom.set(code)
  // Page 0 calls page 1. Page 1 reads sqrt(4) and returns to a locked hit.
  const page = (i, words) => words.forEach((v,j) => rom.writeUInt16LE(v, 0x10000 + 512*i + 2*j))
  page(0, [0x6701, 0x2a00, 0x6008, 0xe060, 0xfc00])
  page(1, [0x7504, 0x3c00])
  return rom
}

for (const pal of [false, true]) {
  test((pal ? 'PAL' : 'NTSC') + ' restore during a cached call and return to locked page', () => {
    const [a, b] = files.map(f => session(f, program(pal), probe, 8))
    a.t.run(0,0)
    assert.equal(ports(a.save())[8], 0)
    for (const n of [1,3,1]) assert.equal(a.c.step_cx4(), n)
    const mid = a.save()
    assert.equal(ports(mid)[8], 1)
    b.restore(mid)
    sameState(mid, b.save())
    for (const n of [3,1,1,1,0]) {
      assert.equal(a.c.step_cx4(), n)
      assert.equal(b.c.step_cx4(), n)
      sameState(a.save(), b.save())
    }
    const result = a.save()
    assert.equal(ports(result)[8], 0)
    const state = Buffer.from(result.bytes)
    assert.equal(state.readUIntLE(state.readUInt32LE(8) - 48, 3), 0x200000)
  })
}
