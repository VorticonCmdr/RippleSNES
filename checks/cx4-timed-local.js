import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { files, session, sameState } from './gsu-session.js'
import { ports, probe } from './cx4-rom.js'
import { cartridge } from './x2-input.js'

const bytes = cartridge(process.argv[2])
const [a,b] = files.map(f => session(f, bytes, probe, 8))
for (let frame = 1; frame <= 120; ++frame) {
  assert.deepEqual(a.t.run(0,0), b.t.run(0,0))
  assert.ok(a.video().equals(b.video()))
  const snapshot = a.save()
  sameState(snapshot,b.save())
  if (frame === 62 || frame === 63) {
    const data = Buffer.from(snapshot.bytes), end = data.readUInt32LE(8)
    assert.equal(ports(snapshot)[15], frame === 62 ? 0x5c : 0x89)
    assert.equal(data[end-3172], 0) // stopped
    if (frame === 62) {
      const digest = createHash('sha256').update(data.subarray(end - 3171, end - 3171 + 48)).digest('hex')
      assert.equal(digest, '4addfd96d8611afe32ebac2c72db9dc7ed5eceff30f49bddab37136485c13c9d')
    } else assert.equal(data.readUIntLE(end - 48, 3), 0x054336)
  }
}
console.log('PASS timed X2 self-tests and 120 matching frames of video, PCM and full state')
