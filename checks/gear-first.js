import { files, session } from './gsu-session.js'
import { cartridge } from './gear-input.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boardName } from '../web/loader.js'
const rom = cartridge(process.argv[2])
for (const file of files) {
  const p = session(file, rom, 'build/g106/probe', 15)
  const { c } = p
  if (process.argv[3]) {
    assert.equal(p.load(readFileSync(process.argv[3])), 0)
    assert.equal(boardName(c.cartridge_board()), 'DSP-3')
  }
  for (let frame = 1; frame <= 6000; frame++) {
    c.run_frame(frame % 180 < 6 ? 8 : 0, 0)
    const log = Buffer.from(c.memory.buffer, c.dsp4_trace(), 262176)
    assert.equal(log.readUInt32LE(4), 0)
    if (log.readUInt32LE(12)) {
      const traffic = log.subarray(32, 32 + log.readUInt32LE(0))
      let i = 0
      while (i < traffic.length && traffic[i] === 0) {
        assert.equal(traffic[i + 1], 255)
        i += 2
      }
      assert.deepEqual(
        [frame, log.readUInt32LE(8), log.readUInt32LE(12), i / 2],
        [5740, 0x308000, 0x308001, 514],
      )
      assert.deepEqual([...traffic.subarray(i, i + 12)], [1, 0, 1, 0, 1, 0, 1, 7, 1, 2, 1, 0])
      console.log(
        file,
        frame,
        log.readUInt32LE(8).toString(16),
        log.readUInt32LE(12).toString(16),
        i / 2,
        traffic.subarray(i, i + 16),
      )
      break
    }
    assert.ok(frame < 6000)
  }
}
