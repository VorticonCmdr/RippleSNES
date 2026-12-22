// Local diagnostic only. This is a shared-clock regression, not a gameplay test.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { files, session, sameState } from './gsu-session.js'
import { handoff, probe } from './sa1-rom.js'
import { cpuState } from './sa1-program.js'

if (!process.argv[2]) throw Error('Pass the local Kirby Super Star USA revision 0 cartridge.')
const bytes = readFileSync(process.argv[2])
const rom = bytes.length === 0x400200 ? bytes.subarray(512) : bytes
assert.equal(rom.length, 0x400000)
assert.deepEqual([...rom.subarray(0x7fd5, 0x7fdc)], [0x23, 0x35, 12, 3, 1, 0x33, 0])
const [a, b] = files.map((file) => session(file, bytes, probe, 7))
for (let frame = 1; frame <= 120; ++frame) {
  assert.deepEqual(a.t.run(0, 0), b.t.run(0, 0))
  assert.ok(a.video().equals(b.video()))
  const state = a.save()
  sameState(state, b.save())
  if (frame === 1 || frame % 30 === 0) {
    assert.equal(handoff(state).entry, 0x8bf4)
    const { k, pc } = cpuState(state, 47)
    console.log('Frame', frame, 'SA-1 PC', k.toString(16) + ':' + pc.toString(16))
    if (frame === 1) assert.equal(pc, 0x8c58)
    if (frame === 120) assert.equal(pc, 0x8cbd)
    b.restore(state)
  }
}
console.log('PASS matching PCM, video and full states for 120 shared-clock frames')
