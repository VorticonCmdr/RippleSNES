import test from 'node:test'
import assert from 'node:assert/strict'
import { files, session, sameState } from './gsu-session.js'
import { probe, storageRom } from './sdd1-rom.js'

for (const pal of [false,true]) for (const large of [false,true]) {
  test('S-DD1 cross-build restore, battery and validation '+[pal,large],()=>{
    const rom = storageRom(pal,large)
    const [a,b] = files.map(f=>session(f,rom,probe,9))
    for (const key of ['alpha_trace','alpha_full_brightness','sdd1_trace','sdd1_start'])
      assert.equal(a.c[key],undefined)
    a.t.run(0,0)
    const saved = a.save(), bytes = Buffer.from(saved.bytes), base = bytes.readUInt32LE(8)-122
    assert.equal(bytes.readUInt32LE(25),large ? 0x302 : 0x301)
    assert.equal(bytes[base],2)
    assert.equal(bytes[base+1],0)
    if (large) {
      const ram = new Uint8Array(a.c.memory.buffer,a.c.battery_buffer(),8192)
      assert.deepEqual([ram[0],ram.at(-1)],[90,165])
    }
    b.restore(saved)
    sameState(saved,b.save())
    b.t.action('ahead',true)
    for (const pad of [1,0,1]) {
      assert.deepEqual(a.t.run(pad,0),b.t.run(pad,0))
      sameState(a.save(),b.save())
    }
    a.c.reset()
    a.restore(b.save())
    const before = a.save()
    sameState(before,b.save())
    for (const [i,v] of [[25-base,0],[-9,0],[-1,1],[2,16],[9,1],[54,2],[55,9],
      [56,1],[60,1],[76,1],[84,1],[85,33],[117,16],[119,8],[120,1],[121,1]]) {
      const bad = { ...saved, bytes: saved.bytes.slice() }
      assert.notEqual(bad.bytes[base+i],v)
      bad.bytes[base+i] = v
      assert.throws(()=>a.restore(bad),/Incompatible/)
      sameState(before,a.save())
    }
    assert.equal(b.load(storageRom(pal,!large)),9)
    assert.throws(()=>b.restore(saved),/Invalid state size/)
  })
}
