import assert from 'node:assert/strict'
import { cartridge } from './alpha-input.js'
import { files, session, sameState } from './gsu-session.js'

const rom = cartridge(process.argv[2])
const [a,b] = files.map(file => session(file, rom, 'build/g61/probe', 9))
const launch = p => [...new Uint32Array(p.c.memory.buffer, p.c.sdd1_first(), 12)]
for (let frame = 1; frame <= 1800; ++frame) {
  assert.deepEqual(a.t.run(0,0), b.t.run(0,0))
  assert.ok(a.video().equals(b.video()))
  const row = launch(a)
  assert.deepEqual(row, launch(b))
  if (row[0]) {
    sameState(a.save(), b.save())
    assert.equal(frame,9)
    assert.deepEqual(row,[2934472,0,0xda1c01,0x1a1c01,0x2118,2048,9,0x10101,0,1,2,3])
    console.log('PASS frame',frame,'channel',row[1],'source',row[2].toString(16),'length',row[5])
    break
  }
}
assert.ok(launch(a)[0])
